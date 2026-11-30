import { after, NextResponse, type NextRequest } from "next/server";

import { alertAdmins } from "@/lib/alerts";
import { getPaymentMode } from "@/lib/billing/config";
import {
  cancelPreapproval,
  getAuthorizedPayment,
  getPreapproval,
  refundPayment,
  isValidWebhookSignature,
} from "@/lib/billing/mercadopago";
import { afterApprovedPayment } from "@/lib/billing/discount";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Notificações de assinatura do Mercado Pago. O corpo não é confiável: usamos só o tipo e o id e
 * buscamos os dados na API do Mercado Pago.
 *  - subscription_preapproval: a autorização mudou (autorizada, pausada, cancelada). Só atualiza o
 *    status; não libera acesso.
 *  - subscription_authorized_payment: uma cobrança mensal foi processada. É ela que libera (ou não)
 *    o próximo ciclo.
 * Responde 500 quando algo falha, para o Mercado Pago tentar de novo (aplicar é idempotente).
 */
export async function POST(request: NextRequest) {
  let mode;
  try {
    mode = getPaymentMode();
  } catch {
    mode = null;
  }
  if (mode !== "mercadopago") {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    type?: string;
    data?: { id?: string | number };
  };
  const query = request.nextUrl.searchParams;
  const type = body.type ?? query.get("type") ?? query.get("topic");
  const id = String(
    body.data?.id ?? query.get("data.id") ?? query.get("id") ?? "",
  );

  // Em produção a assinatura é obrigatória: sem a chave, ninguém de fora pode mandar avisos.
  const secret = process.env.MP_WEBHOOK_SECRET?.trim();
  if (!secret && process.env.VERCEL_ENV === "production") {
    console.error(
      "[mercadopago] MP_WEBHOOK_SECRET não configurado: aviso recusado.",
    );
    after(() =>
      alertAdmins({
        kind: "webhook",
        scope: "mercadopago",
        detail:
          "MP_WEBHOOK_SECRET não configurado na Vercel: avisos de pagamento estão sendo recusados.",
      }),
    );
    return NextResponse.json({ error: "not configured" }, { status: 401 });
  }
  if (
    secret &&
    !isValidWebhookSignature({
      secret,
      signature: request.headers.get("x-signature"),
      requestId: request.headers.get("x-request-id"),
      dataId: query.get("data.id") ?? (id || null),
    })
  ) {
    after(() =>
      alertAdmins({
        kind: "webhook",
        scope: "mercadopago",
        detail: "Aviso do Mercado Pago com assinatura inválida (recusado).",
      }),
    );
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  if (!id) return NextResponse.json({ ok: true });

  try {
    if (type === "subscription_preapproval") {
      await syncPreapproval(id);
    } else if (type === "subscription_authorized_payment") {
      await applyAuthorizedPayment(id);
    }
  } catch (e) {
    console.error(`[mercadopago] ${type} ${id}:`, (e as Error).message);
    after(() =>
      alertAdmins({
        kind: "pagamento",
        detail: `${type} ${id}: ${(e as Error).message} (o Mercado Pago vai tentar de novo)`,
      }),
    );
    return NextResponse.json({ error: "retry" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

async function syncPreapproval(preapprovalId: string) {
  const preapproval = await getPreapproval(preapprovalId);
  await createAdminClient()
    .from("subscriptions")
    .update({ status: preapproval.status })
    .eq("mp_preapproval_id", preapprovalId)
    .throwOnError();
}

async function applyAuthorizedPayment(authorizedPaymentId: string) {
  const payment = await getAuthorizedPayment(authorizedPaymentId);
  // Cada tentativa de cobrança gera um pagamento próprio (payment.id): uma recusa seguida de uma
  // nova tentativa aprovada conta como dois registros, e o mesmo aviso reenviado, como um só.
  const attempt = payment.payment;
  let approved: boolean;
  if (attempt?.status === "approved") approved = true;
  else if (
    attempt?.status === "rejected" ||
    payment.status === "recycling" ||
    payment.status === "cancelled"
  )
    approved = false;
  else return; // agendada ou ainda em processamento
  const providerPaymentId = attempt?.id
    ? String(attempt.id)
    : `${payment.id}-${payment.status}`;

  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("id, clinic_id, replaced_by, mp_preapproval_id")
    .eq("mp_preapproval_id", payment.preapproval_id)
    .maybeSingle()
    .throwOnError();
  if (!sub) return; // assinatura de outro ambiente: ignora

  const { data: isNew } = await admin
    .rpc("apply_subscription_payment", {
      p_subscription_id: sub.id,
      p_provider_payment_id: providerPaymentId,
      p_amount_cents: Math.round((payment.transaction_amount ?? 0) * 100),
      p_approved: approved,
    })
    .throwOnError();
  if (approved && sub.replaced_by) {
    // O plano antigo cobrou depois da troca para um plano maior: o pagamento volta sozinho para
    // o cartão. Se o Mercado Pago não devolver, vira dias a mais no plano novo.
    if (isNew && attempt?.id)
      await settleReplacedCharge(admin, {
        paymentId: String(attempt.id),
        amountCents: Math.round((payment.transaction_amount ?? 0) * 100),
        newSubscriptionId: sub.replaced_by,
        clinicId: sub.clinic_id,
      });
    await cancelReplacedCharges(admin, sub.replaced_by);
    return;
  }
  if (approved) {
    await cancelReplacedCharges(admin, sub.id);
    // Cupom usado, vendedor da venda e fim do desconto por tempo.
    await afterApprovedPayment(admin, sub.id);
  }
}

/**
 * Cobrança do plano antigo que chegou depois da troca: devolve ao cartão; se o Mercado Pago
 * recusar a devolução, o valor vira dias a mais na assinatura nova (na proporção do preço).
 */
async function settleReplacedCharge(
  admin: ReturnType<typeof createAdminClient>,
  input: {
    paymentId: string;
    amountCents: number;
    newSubscriptionId: string;
    clinicId: string;
  },
) {
  try {
    await refundPayment(input.paymentId);
    await admin
      .from("payments")
      .update({ status: "refunded" })
      .eq("provider_payment_id", input.paymentId)
      .throwOnError();
    return;
  } catch (e) {
    console.error("[mp] devolução:", (e as Error).message);
  }
  const { data: next } = await admin
    .from("subscriptions")
    .select("current_period_end, plans(price_cents)")
    .eq("id", input.newSubscriptionId)
    .maybeSingle()
    .throwOnError();
  const price = next?.plans?.price_cents ?? 0;
  if (!next?.current_period_end || price <= 0) return;
  const extraMs = (input.amountCents / price) * 30 * 86_400_000;
  await admin
    .from("subscriptions")
    .update({
      current_period_end: new Date(
        Date.parse(next.current_period_end) + extraMs,
      ).toISOString(),
    })
    .eq("id", input.newSubscriptionId)
    .throwOnError();
  await alertAdmins({
    kind: "pagamento",
    scope: "troca-de-plano",
    clinicId: input.clinicId,
    detail: `O plano antigo cobrou depois da troca e o Mercado Pago não aceitou devolver (${input.paymentId}). O valor virou ${Math.round(extraMs / 86_400_000)} dias a mais no plano novo. Nada a fazer.`,
  });
}

/**
 * Depois da troca para um plano maior, a assinatura antiga não pode continuar cobrando. Roda a
 * cada cobrança aprovada (o Mercado Pago reenvia o aviso se algo falhar) e só cancela o que ainda
 * está ativo lá.
 */
async function cancelReplacedCharges(
  admin: ReturnType<typeof createAdminClient>,
  subscriptionId: string,
) {
  const { data: replaced } = await admin
    .from("subscriptions")
    .select("id, clinic_id, mp_preapproval_id")
    .eq("replaced_by", subscriptionId)
    .not("mp_preapproval_id", "is", null)
    .throwOnError();
  for (const old of replaced ?? []) {
    try {
      const current = await getPreapproval(old.mp_preapproval_id!);
      if (current.status !== "cancelled")
        await cancelPreapproval(old.mp_preapproval_id!);
    } catch (e) {
      await alertAdmins({
        kind: "pagamento",
        scope: "troca-de-plano",
        clinicId: old.clinic_id,
        detail: `Não foi possível cancelar a cobrança do plano antigo (${old.mp_preapproval_id}) depois da troca de plano: ${(e as Error).message}. Cancele no Mercado Pago para não cobrar duas vezes.`,
      });
      throw e;
    }
  }
}
