"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getAppUrl } from "@/lib/app-url";
import type { FormResult } from "@/lib/auth/validation";
import { requireUser } from "@/lib/auth/user";
import { getPaymentMode } from "@/lib/billing/config";
import {
  cancelPreapproval,
  cardErrorMessage,
  createPreapproval,
  updatePreapprovalAmount,
} from "@/lib/billing/mercadopago";
import {
  getClinicSubscriptions,
  getMyClinic,
  findScheduledResume,
  pickActiveSubscription,
} from "@/lib/billing/subscription";
import {
  afterApprovedPayment,
  confirmCouponUse,
  discountedPrice,
  pendingCouponFor,
} from "@/lib/billing/discount";
import { freeCouponPeriod } from "@/lib/billing/price";
import { formatDate } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

function fail(error: string): FormResult {
  return { ok: false, error };
}

/** Só a dona da clínica assina ou cancela. */
async function requireOwner() {
  const { supabase, user } = await requireUser();
  const clinic = await getMyClinic(supabase, user.id);
  if (!clinic)
    return { error: fail("Sua conta não está ligada a uma clínica.") };
  if (clinic.role !== "owner")
    return { error: fail("Só a dona da conta pode mudar a assinatura.") };
  return { supabase, user, clinic };
}

/** Confere que dá para assinar e cria a assinatura pendente do plano escolhido. */
async function createPendingSubscription(planCode: string) {
  const ctx = await requireOwner();
  if ("error" in ctx) return { error: ctx.error! };
  const { supabase, user, clinic } = ctx;

  let mode;
  try {
    mode = getPaymentMode();
  } catch (e) {
    console.error("[assinatura]", (e as Error).message);
    return {
      error: fail("A cobrança não está configurada. Fale com o suporte."),
    };
  }

  const { data: plan } = await supabase
    .from("plans")
    .select("id, name, price_cents")
    .eq("code", planCode)
    .eq("active", true)
    .maybeSingle();
  if (!plan) return { error: fail("Plano não encontrado.") };

  // Durante um acesso liberado pela equipe dá para assinar: os dias que faltavam passam para o
  // plano pago quando o primeiro pagamento é aprovado. Com um plano pago ativo, só dá para
  // assinar um plano mais caro (subir de plano): ele é pago na hora e os dias que sobravam viram
  // crédito (apply_subscription_payment).
  const subs = await getClinicSubscriptions(supabase, clinic.id);
  const paid = pickActiveSubscription(subs.filter((s) => !s.is_grant));
  // Quem cancelou a renovação pode voltar a assinar qualquer plano: a cobrança só volta quando o
  // período já pago termina (um dia antes, para o acesso não parar enquanto a cobrança processa).
  const resumeFrom =
    paid?.status === "cancelled" && paid.current_period_end
      ? new Date(Date.parse(paid.current_period_end) - 86_400_000)
      : null;
  const startDate =
    resumeFrom && resumeFrom.getTime() > Date.now()
      ? resumeFrom.toISOString()
      : null;
  if (startDate && findScheduledResume(subs, paid!.id)) {
    return {
      error: fail("A renovação já foi reativada. Ela aparece nesta página."),
    };
  }
  if (paid && paid.status !== "cancelled") {
    const { data: current } = await supabase
      .from("plans")
      .select("price_cents")
      .eq("id", paid.plan_id)
      .maybeSingle();
    if (!current || plan.price_cents <= current.price_cents) {
      return {
        error: fail(
          "Sua clínica já tem uma assinatura ativa. Para um plano menor, use Trocar de plano.",
        ),
      };
    }
  }

  const admin = createAdminClient();
  // Cupom de desconto aplicado antes: vale para este plano? A cobrança já sai com desconto.
  const coupon = await pendingCouponFor(admin, clinic.id, planCode);

  // Cupom de 100%: nada é cobrado durante o período do cupom. O acesso entra na hora (como um
  // acesso liberado) e o cartão fica cadastrado numa assinatura pelo preço cheio, cuja primeira
  // cobrança só sai quando o período grátis acaba. Sem prazo ("enquanto assinar"), não há
  // cobrança nenhuma, então não pede cartão.
  const free =
    coupon && coupon.percent >= 100
      ? freePeriod(subs, coupon.months, paid?.status === "cancelled")
      : null;

  const { data: sub, error } = await admin
    .from("subscriptions")
    .insert({
      clinic_id: clinic.id,
      plan_id: plan.id,
      status: "pending",
      ...(coupon && free
        ? { discount_coupon_id: coupon.id }
        : coupon
          ? {
              discount_percent: coupon.percent,
              discount_months: coupon.months,
              discount_started_at: new Date().toISOString(),
              discount_coupon_id: coupon.id,
            }
          : {}),
    })
    .select("id")
    .single();
  if (error) {
    console.error("[assinatura] criar:", error.message);
    return {
      error: fail("Não foi possível iniciar a assinatura. Tente de novo."),
    };
  }
  if (free) {
    return {
      mode,
      user,
      plan,
      admin,
      subscriptionId: sub.id,
      startDate: free.firstCharge,
      returnPath: "/assinatura?cupom-gratis=ativado",
      free: {
        ...free,
        clinicId: clinic.id,
        planId: plan.id,
        couponId: coupon!.id,
        couponCode: coupon!.code,
      },
    };
  }
  return {
    mode,
    user,
    plan: {
      ...plan,
      price_cents: discountedPrice(plan.price_cents, coupon?.percent ?? null),
    },
    admin,
    subscriptionId: sub.id,
    startDate,
    returnPath: startDate
      ? "/assinatura?renovacao=reativada"
      : `/pagamento?assinatura=${sub.id}`,
    free: null,
  };
}

/** Período grátis do cupom de 100%, depois do acesso que a clínica já tem. */
function freePeriod(
  subs: Awaited<ReturnType<typeof getClinicSubscriptions>>,
  months: number | null,
  includePaid: boolean,
) {
  const ends = subs
    .filter((s) => s.status !== "pending" && (s.is_grant || includePaid))
    .map((s) => (s.current_period_end ? Date.parse(s.current_period_end) : 0));
  return { ...freeCouponPeriod(months, ends), months };
}

/**
 * Libera o acesso do cupom de 100% (estende o acesso liberado que já existir) e tira o cupom da
 * lista de pendentes. O vendedor do cupom é registrado na primeira cobrança de verdade.
 */
async function activateFreePeriod(
  admin: ReturnType<typeof createAdminClient>,
  free: {
    until: string;
    clinicId: string;
    planId: number;
    couponId: string;
    couponCode: string;
  },
) {
  const { data: coupon } = await admin
    .from("coupons")
    .select("created_by")
    .eq("id", free.couponId)
    .maybeSingle();
  const { data: grants } = await admin
    .from("subscriptions")
    .select("id, current_period_end")
    .eq("clinic_id", free.clinicId)
    .eq("is_grant", true)
    .gt("current_period_end", new Date().toISOString())
    .order("current_period_end", { ascending: false })
    .limit(1);
  const note = `Cupom ${free.couponCode}`;
  if (grants?.[0]) {
    await admin
      .from("subscriptions")
      .update({
        plan_id: free.planId,
        current_period_end: free.until,
        grant_note: note,
      })
      .eq("id", grants[0].id)
      .throwOnError();
  } else {
    await admin
      .from("subscriptions")
      .insert({
        clinic_id: free.clinicId,
        plan_id: free.planId,
        status: "authorized",
        is_grant: true,
        current_period_start: new Date().toISOString(),
        current_period_end: free.until,
        grant_note: note,
        granted_by: coupon?.created_by ?? null,
      })
      .throwOnError();
  }
  await confirmCouponUse(admin, free.clinicId, free.couponId);
  await admin
    .from("clinics")
    .update({ pending_coupon_id: null })
    .eq("id", free.clinicId)
    .eq("pending_coupon_id", free.couponId);
}

/**
 * Cria a assinatura (pendente) e manda para o pagamento: no modo de teste, para a nossa página de
 * confirmação; no Mercado Pago, para a página onde a pessoa autoriza a cobrança mensal.
 */
export async function startCheckout(planCode: string): Promise<FormResult> {
  const ctx = await createPendingSubscription(planCode);
  if ("error" in ctx) return ctx.error!;
  const {
    mode,
    user,
    plan,
    admin,
    subscriptionId,
    startDate,
    returnPath,
    free,
  } = ctx;

  // Cupom de 100% sem prazo: nunca há cobrança, então não passa pelo Mercado Pago.
  if (free && !free.firstCharge) {
    try {
      await activateFreePeriod(admin, free);
      await admin
        .from("subscriptions")
        .update({ status: "cancelled" })
        .eq("id", subscriptionId);
    } catch (e) {
      console.error("[assinatura] cupom 100%:", (e as Error).message);
      return fail("Não foi possível ativar o cupom. Tente de novo.");
    }
    redirect(returnPath);
  }

  if (mode === "mock") {
    // Modo de teste: a renovação fica marcada, sem cobrança nenhuma.
    if (startDate)
      await admin
        .from("subscriptions")
        .update({ status: "authorized" })
        .eq("id", subscriptionId);
    if (free) await activateFreePeriod(admin, free);
    redirect(returnPath);
  }

  // Cupom de 100% com prazo pelo Mercado Pago: o cartão é cadastrado no formulário da LumenzIA
  // (subscribeWithCard), para o acesso só entrar com o cartão já autorizado.
  if (free) {
    await admin
      .from("subscriptions")
      .update({ status: "cancelled" })
      .eq("id", subscriptionId);
    return fail(
      "Para usar este cupom, cadastre o cartão no formulário desta página.",
    );
  }

  let initPoint: string;
  try {
    const preapproval = await createPreapproval({
      subscriptionId,
      planName: plan.name,
      priceCents: plan.price_cents,
      payerEmail: user.email!,
      backUrl: `${await getAppUrl()}${returnPath}`,
      startDate,
    });
    await admin
      .from("subscriptions")
      .update({ mp_preapproval_id: preapproval.id })
      .eq("id", subscriptionId)
      .throwOnError();
    initPoint = preapproval.initPoint;
  } catch (e) {
    console.error("[assinatura] Mercado Pago:", (e as Error).message);
    return fail(
      "O Mercado Pago não respondeu. Tente novamente em alguns instantes.",
    );
  }
  redirect(initPoint);
}

const cardSchema = z.object({
  planCode: z.string().min(1).max(64),
  token: z.string().trim().min(8).max(200),
  email: z.email("Informe um e-mail válido.").max(254),
});

/**
 * Assina com o cartão digitado na LumenzIA (formulário seguro do Mercado Pago: o número do
 * cartão nunca passa pelo nosso servidor, só um token de uso único). Não exige conta no Mercado
 * Pago. A assinatura já nasce autorizada; o acesso é liberado quando a primeira cobrança é
 * aprovada, pelo webhook.
 */
export async function subscribeWithCard(input: unknown): Promise<FormResult> {
  const parsed = cardSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      parsed.error.issues[0]?.message ?? "Confira os dados do cartão.",
    );
  }
  const v = parsed.data;
  const ctx = await createPendingSubscription(v.planCode);
  if ("error" in ctx) return ctx.error!;
  const { mode, plan, admin, subscriptionId, startDate, returnPath, free } =
    ctx;
  if (mode !== "mercadopago") redirect(returnPath);

  try {
    const preapproval = await createPreapproval({
      subscriptionId,
      planName: plan.name,
      priceCents: plan.price_cents,
      payerEmail: v.email,
      backUrl: `${await getAppUrl()}${returnPath}`,
      cardTokenId: v.token,
      startDate,
    });
    await admin
      .from("subscriptions")
      .update({ mp_preapproval_id: preapproval.id, status: "authorized" })
      .eq("id", subscriptionId)
      .throwOnError();
    if (free) await activateFreePeriod(admin, free);
  } catch (e) {
    console.error("[assinatura] cartão:", (e as Error).message);
    // A tentativa não vira assinatura: some da lista para não ficar uma pendente sem dono.
    await admin
      .from("subscriptions")
      .update({ status: "cancelled" })
      .eq("id", subscriptionId)
      .is("mp_preapproval_id", null);
    return fail(cardErrorMessage(e));
  }
  redirect(returnPath);
}

/** Modo de teste: aprova a primeira cobrança sem cobrar nada. */
export async function confirmMockPayment(
  subscriptionId: string,
): Promise<FormResult> {
  let mode;
  try {
    mode = getPaymentMode();
  } catch {
    mode = null;
  }
  if (mode !== "mock") return fail("O modo de teste está desligado.");

  const ctx = await requireOwner();
  if ("error" in ctx) return ctx.error!;

  // Lida pelo RLS: só encontra assinaturas da própria clínica.
  const { data: sub } = await ctx.supabase
    .from("subscriptions")
    .select("id, discount_percent, plans(price_cents)")
    .eq("id", subscriptionId)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle();
  if (!sub) return fail("Assinatura não encontrada.");

  const { error } = await createAdminClient().rpc(
    "apply_subscription_payment",
    {
      p_subscription_id: sub.id,
      p_provider_payment_id: `mock-${randomUUID()}`,
      p_amount_cents: discountedPrice(
        sub.plans?.price_cents ?? 0,
        sub.discount_percent,
      ),
      p_approved: true,
    },
  );
  if (error) {
    console.error("[assinatura] mock:", error.message);
    return fail("Não foi possível confirmar o pagamento de teste.");
  }
  await afterApprovedPayment(createAdminClient(), sub.id);
  redirect(`/pagamento?assinatura=${sub.id}`);
}

/**
 * Cancela a renovação automática. O acesso continua até o fim do período já pago.
 */
export async function cancelRenewal(): Promise<FormResult> {
  const ctx = await requireOwner();
  if ("error" in ctx) return ctx.error!;

  const subs = await getClinicSubscriptions(ctx.supabase, ctx.clinic.id);
  const active = pickActiveSubscription(subs);
  if (!active) return fail("Não há assinatura ativa para cancelar.");
  if (active.is_grant) {
    // Acesso liberado com o cartão já cadastrado para depois (cupom de 100%): cancela a
    // cobrança agendada. O acesso liberado continua até o fim.
    const scheduled = findScheduledResume(subs, active.id);
    if (!scheduled)
      return fail("Este acesso foi liberado pela equipe e não se renova.");
    try {
      if (getPaymentMode() === "mercadopago" && scheduled.mp_preapproval_id)
        await cancelPreapproval(scheduled.mp_preapproval_id);
      await createAdminClient()
        .from("subscriptions")
        .update({ status: "cancelled" })
        .eq("id", scheduled.id)
        .throwOnError();
    } catch (e) {
      console.error("[assinatura] cancelar agendada:", (e as Error).message);
      return fail("Não foi possível cancelar agora. Tente de novo.");
    }
    return { ok: true };
  }
  if (active.status === "cancelled") return { ok: true };

  try {
    if (getPaymentMode() === "mercadopago" && active.mp_preapproval_id) {
      await cancelPreapproval(active.mp_preapproval_id);
    }
    await createAdminClient()
      .from("subscriptions")
      .update({ status: "cancelled" })
      .eq("id", active.id)
      .throwOnError();
  } catch (e) {
    console.error("[assinatura] cancelar:", (e as Error).message);
    return fail("Não foi possível cancelar agora. Tente de novo.");
  }
  return { ok: true };
}

export type PlanChangeResult =
  { ok: true; message: string } | { ok: false; error: string };

/**
 * Troca para um plano menor numa assinatura paga (subir de plano é uma assinatura nova, paga na
 * hora, pelo mesmo caminho de assinar).
 *  - Plano menor: fica marcado e passa a valer na renovação; o valor da próxima cobrança já é o
 *    do plano novo.
 *  - O plano atual: desmarca uma troca para um plano menor que estava agendada.
 */
export async function changePlan(planCode: unknown): Promise<PlanChangeResult> {
  const code = z.string().min(1).max(64).safeParse(planCode);
  if (!code.success) return { ok: false, error: "Plano inválido." };
  const ctx = await requireOwner();
  if ("error" in ctx) {
    const e = ctx.error!;
    return { ok: false, error: e.ok ? "Sem permissão." : e.error };
  }

  let mode;
  try {
    mode = getPaymentMode();
  } catch (e) {
    console.error("[assinatura]", (e as Error).message);
    return {
      ok: false,
      error: "A cobrança não está configurada. Fale com o suporte.",
    };
  }

  const active = pickActiveSubscription(
    await getClinicSubscriptions(ctx.supabase, ctx.clinic.id),
  );
  if (!active || active.is_grant) {
    return { ok: false, error: "Não há assinatura paga para trocar de plano." };
  }
  if (active.status === "cancelled") {
    return {
      ok: false,
      error:
        "A renovação está cancelada. Assine de novo quando o período terminar.",
    };
  }

  const admin = createAdminClient();
  const { data: current } = await admin
    .from("plans")
    .select("id, code, name, price_cents, message_quota")
    .eq("id", active.plan_id)
    .maybeSingle();
  const { data: target } = await admin
    .from("plans")
    .select("id, code, name, price_cents, message_quota")
    .eq("code", code.data)
    .eq("active", true)
    .maybeSingle();
  if (!target || !current) return { ok: false, error: "Plano não encontrado." };

  const preapproval = mode === "mercadopago" ? active.mp_preapproval_id : null;
  if (mode === "mercadopago" && !preapproval) {
    return {
      ok: false,
      error: "Não encontramos a cobrança no Mercado Pago. Fale com o suporte.",
    };
  }
  const renewal = active.current_period_end
    ? formatDate(active.current_period_end)
    : "a renovação";

  try {
    if (target.id === current.id) {
      if (!active.next_plan_id)
        return { ok: true, message: "Esse já é o seu plano." };
      if (preapproval)
        await updatePreapprovalAmount(
          preapproval,
          discountedPrice(current.price_cents, active.discount_percent),
          current.name,
        );
      await admin
        .from("subscriptions")
        .update({ next_plan_id: null })
        .eq("id", active.id)
        .throwOnError();
      return {
        ok: true,
        message: `Troca desmarcada: você continua no ${current.name}.`,
      };
    }

    const upgrade =
      target.price_cents > current.price_cents ||
      (target.price_cents === current.price_cents &&
        target.message_quota > current.message_quota);
    // Subir de plano é uma assinatura nova, paga na hora (startCheckout/subscribeWithCard).
    if (upgrade) {
      return {
        ok: false,
        error: "Para subir de plano, conclua o pagamento do plano novo.",
      };
    }

    if (preapproval)
      await updatePreapprovalAmount(
        preapproval,
        discountedPrice(target.price_cents, active.discount_percent),
        target.name,
      );
    await admin
      .from("subscriptions")
      .update({ next_plan_id: target.id })
      .eq("id", active.id)
      .throwOnError();
    return {
      ok: true,
      message: `Combinado: o ${target.name} começa em ${renewal}. Até lá, continua o ${current.name}.`,
    };
  } catch (e) {
    console.error("[assinatura] trocar plano:", (e as Error).message);
    return {
      ok: false,
      error: "Não foi possível trocar de plano agora. Tente de novo.",
    };
  }
}

const COUPON_ERRORS: [string, string][] = [
  ["só a dona", "Só a dona da conta usa cupons."],
  ["venceu", "Este cupom venceu."],
  ["número máximo", "Este cupom já foi usado o número máximo de vezes."],
  ["já usou", "Sua clínica já usou este cupom."],
  [
    "assinatura paga",
    "Sua clínica já tem uma assinatura paga, e o cupom vale só para começar.",
  ],
  [
    "assinatura nova",
    "Este cupom vale para uma assinatura nova. Para quem já assina, fale com a LumenzIA.",
  ],
];

/** Usa um cupom: acesso liberado entra na hora; desconto fica guardado para a assinatura. */
export async function redeemCoupon(code: unknown): Promise<FormResult> {
  const parsed = z
    .string()
    .trim()
    .min(3, "Digite o código do cupom.")
    .max(30, "Código inválido.")
    .safeParse(code);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Código inválido.");
  const ctx = await requireOwner();
  if ("error" in ctx) return ctx.error!;
  const { data, error } = await ctx.supabase.rpc("redeem_coupon", {
    p_code: parsed.data,
  });
  if (error) {
    const known = COUPON_ERRORS.find(([k]) => error.message.includes(k));
    if (!known && !error.message.includes("inválido"))
      console.error("[assinatura] cupom:", error.message);
    return fail(known?.[1] ?? "Cupom inválido ou pausado. Confira o código.");
  }
  return {
    ok: true,
    message:
      data === "acesso"
        ? "Cupom aplicado: seu acesso está liberado."
        : "Cupom aplicado: o desconto aparece nos planos abaixo.",
  };
}
