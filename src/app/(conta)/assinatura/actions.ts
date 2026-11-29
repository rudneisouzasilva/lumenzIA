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
  pickActiveSubscription,
} from "@/lib/billing/subscription";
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

  // Durante um acesso liberado pela equipe dá para assinar: os dias que faltavam passam para o
  // plano pago quando o primeiro pagamento é aprovado.
  const subs = await getClinicSubscriptions(supabase, clinic.id);
  if (pickActiveSubscription(subs.filter((s) => !s.is_grant))) {
    return { error: fail("Sua clínica já tem uma assinatura ativa.") };
  }

  const { data: plan } = await supabase
    .from("plans")
    .select("id, name, price_cents")
    .eq("code", planCode)
    .eq("active", true)
    .maybeSingle();
  if (!plan) return { error: fail("Plano não encontrado.") };

  const admin = createAdminClient();
  const { data: sub, error } = await admin
    .from("subscriptions")
    .insert({ clinic_id: clinic.id, plan_id: plan.id, status: "pending" })
    .select("id")
    .single();
  if (error) {
    console.error("[assinatura] criar:", error.message);
    return {
      error: fail("Não foi possível iniciar a assinatura. Tente de novo."),
    };
  }
  return {
    mode,
    user,
    plan,
    admin,
    subscriptionId: sub.id,
    returnPath: `/pagamento?assinatura=${sub.id}`,
  };
}

/**
 * Cria a assinatura (pendente) e manda para o pagamento: no modo de teste, para a nossa página de
 * confirmação; no Mercado Pago, para a página onde a pessoa autoriza a cobrança mensal.
 */
export async function startCheckout(planCode: string): Promise<FormResult> {
  const ctx = await createPendingSubscription(planCode);
  if ("error" in ctx) return ctx.error!;
  const { mode, user, plan, admin, subscriptionId, returnPath } = ctx;
  if (mode === "mock") redirect(returnPath);

  let initPoint: string;
  try {
    const preapproval = await createPreapproval({
      subscriptionId,
      planName: plan.name,
      priceCents: plan.price_cents,
      payerEmail: user.email!,
      backUrl: `${await getAppUrl()}${returnPath}`,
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
  const { mode, plan, admin, subscriptionId, returnPath } = ctx;
  if (mode !== "mercadopago") redirect(returnPath);

  try {
    const preapproval = await createPreapproval({
      subscriptionId,
      planName: plan.name,
      priceCents: plan.price_cents,
      payerEmail: v.email,
      backUrl: `${await getAppUrl()}${returnPath}`,
      cardTokenId: v.token,
    });
    await admin
      .from("subscriptions")
      .update({ mp_preapproval_id: preapproval.id, status: "authorized" })
      .eq("id", subscriptionId)
      .throwOnError();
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
    .select("id, plans(price_cents)")
    .eq("id", subscriptionId)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle();
  if (!sub) return fail("Assinatura não encontrada.");

  const { error } = await createAdminClient().rpc(
    "apply_subscription_payment",
    {
      p_subscription_id: sub.id,
      p_provider_payment_id: `mock-${randomUUID()}`,
      p_amount_cents: sub.plans?.price_cents ?? 0,
      p_approved: true,
    },
  );
  if (error) {
    console.error("[assinatura] mock:", error.message);
    return fail("Não foi possível confirmar o pagamento de teste.");
  }
  redirect(`/pagamento?assinatura=${sub.id}`);
}

/**
 * Cancela a renovação automática. O acesso continua até o fim do período já pago.
 */
export async function cancelRenewal(): Promise<FormResult> {
  const ctx = await requireOwner();
  if ("error" in ctx) return ctx.error!;

  const active = pickActiveSubscription(
    await getClinicSubscriptions(ctx.supabase, ctx.clinic.id),
  );
  if (!active) return fail("Não há assinatura ativa para cancelar.");
  if (active.is_grant) {
    return fail("Este acesso foi liberado pela equipe e não se renova.");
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
 * Troca o plano de uma assinatura paga.
 *  - Plano maior: vale na hora (a cota nova já conta neste ciclo) e o novo valor entra na
 *    próxima cobrança. Depois de subir, só dá para descer no ciclo seguinte.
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
          current.price_cents,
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

    if (upgrade) {
      if (preapproval)
        await updatePreapprovalAmount(
          preapproval,
          target.price_cents,
          target.name,
        );
      await admin
        .from("subscriptions")
        .update({
          plan_id: target.id,
          next_plan_id: null,
          plan_upgraded_at: new Date().toISOString(),
          // Com a cota maior, os avisos de cota valem de novo para o plano novo.
          quota_alert_sent_at: null,
          quota_warning_sent_at: null,
        })
        .eq("id", active.id)
        .throwOnError();
      return {
        ok: true,
        message: `Pronto! Você já está no ${target.name}. O novo valor entra na próxima cobrança, em ${renewal}.`,
      };
    }

    const upgradedThisCycle =
      active.plan_upgraded_at &&
      active.current_period_start &&
      Date.parse(active.plan_upgraded_at) >
        Date.parse(active.current_period_start);
    if (upgradedThisCycle) {
      return {
        ok: false,
        error: `Você subiu de plano neste ciclo. A troca para um plano menor fica disponível depois de ${renewal}.`,
      };
    }
    if (preapproval)
      await updatePreapprovalAmount(
        preapproval,
        target.price_cents,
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
