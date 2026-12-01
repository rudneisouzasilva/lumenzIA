import "server-only";

import { getPaymentMode } from "@/lib/billing/config";
import { updatePreapprovalAmount } from "@/lib/billing/mercadopago";
import { discountedPrice, pendingCouponValid } from "@/lib/billing/price";
import type { createAdminClient } from "@/lib/supabase/admin";

export { discountedPrice };

type Admin = ReturnType<typeof createAdminClient>;

function mercadoPagoOn() {
  try {
    return getPaymentMode() === "mercadopago";
  } catch {
    return false;
  }
}

/** Cupom de desconto que a clínica aplicou há pouco e ainda não usou numa assinatura, ou null. */
export async function pendingCoupon(admin: Admin, clinicId: string) {
  const { data: clinic } = await admin
    .from("clinics")
    .select("pending_coupon_id, pending_coupon_at")
    .eq("id", clinicId)
    .maybeSingle();
  if (!clinic?.pending_coupon_id) return null;
  if (!pendingCouponValid(clinic.pending_coupon_at)) return null;
  const { data: coupon } = await admin
    .from("coupons")
    .select("id, code, kind, percent_off, months, plan_codes")
    .eq("id", clinic.pending_coupon_id)
    .maybeSingle();
  if (!coupon || coupon.kind !== "desconto" || !coupon.percent_off) return null;
  return {
    id: coupon.id,
    code: coupon.code,
    percent: coupon.percent_off,
    months: coupon.months,
    planCodes: coupon.plan_codes,
  };
}

/** Marca o cupom como usado pela clínica (uma vez só; repetir não conta de novo). */
export async function confirmCouponUse(
  admin: Admin,
  clinicId: string,
  couponId: string,
) {
  const { error } = await admin.rpc("confirm_coupon_use", {
    p_clinic_id: clinicId,
    p_coupon_id: couponId,
  });
  if (error) console.error("[cupom] confirmar uso:", error.message);
}

/** O mesmo, só se vale para o plano escolhido. */
export async function pendingCouponFor(
  admin: Admin,
  clinicId: string,
  planCode: string,
) {
  const coupon = await pendingCoupon(admin, clinicId);
  if (!coupon) return null;
  if (coupon.planCodes && !coupon.planCodes.includes(planCode)) return null;
  return coupon;
}

/**
 * Depois de uma cobrança aprovada: tira o cupom pendente da clínica, registra quem vendeu (o
 * vendedor do cupom) e, quando o desconto por tempo acabou, volta o valor ao preço cheio no
 * Mercado Pago. Pode rodar mais de uma vez para o mesmo pagamento: conta as cobranças aprovadas
 * desde o começo do desconto em vez de descontar uma a uma.
 */
export async function afterApprovedPayment(
  admin: Admin,
  subscriptionId: string,
) {
  const { data: sub } = await admin
    .from("subscriptions")
    .select(
      "id, clinic_id, status, plan_id, next_plan_id, mp_preapproval_id, discount_percent, discount_months, discount_started_at, discount_coupon_id",
    )
    .eq("id", subscriptionId)
    .maybeSingle();
  if (!sub) return;

  if (sub.discount_coupon_id) {
    // Só agora, com a assinatura concluída, o cupom conta como usado.
    await confirmCouponUse(admin, sub.clinic_id, sub.discount_coupon_id);
    await admin
      .from("clinics")
      .update({ pending_coupon_id: null })
      .eq("id", sub.clinic_id)
      .eq("pending_coupon_id", sub.discount_coupon_id);
    const { data: coupon } = await admin
      .from("coupons")
      .select("created_by")
      .eq("id", sub.discount_coupon_id)
      .maybeSingle();
    if (coupon?.created_by) {
      const { data: follow } = await admin
        .from("sales_followups")
        .select("sold_by")
        .eq("clinic_id", sub.clinic_id)
        .maybeSingle();
      if (!follow?.sold_by)
        await admin.from("sales_followups").upsert({
          clinic_id: sub.clinic_id,
          sold_by: coupon.created_by,
          sold_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
    }
  }

  if (!sub.discount_percent || !sub.discount_months || !sub.discount_started_at)
    return;
  const { count } = await admin
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("subscription_id", sub.id)
    .eq("status", "approved")
    .gte("created_at", sub.discount_started_at);
  if ((count ?? 0) < sub.discount_months) return;

  // Desconto acabou: a próxima cobrança já sai pelo preço cheio do plano (ou do plano agendado).
  const { data: plan } = await admin
    .from("plans")
    .select("name, price_cents")
    .eq("id", sub.next_plan_id ?? sub.plan_id)
    .maybeSingle();
  if (!plan) return;
  if (mercadoPagoOn() && sub.mp_preapproval_id && sub.status === "authorized")
    await updatePreapprovalAmount(
      sub.mp_preapproval_id,
      plan.price_cents,
      plan.name,
    );
  await admin
    .from("subscriptions")
    .update({
      discount_percent: null,
      discount_months: null,
      discount_started_at: null,
      discount_id: null,
    })
    .eq("id", sub.id)
    .throwOnError();
}

/**
 * Aplica um pedido já aprovado (pela margem do vendedor ou pelo dono):
 *  - desconto: muda o valor das próximas cobranças no Mercado Pago e marca a assinatura;
 *  - dias: libera (ou estende) o acesso sem cobrança.
 * Em caso de erro, o pedido fica com status "erro" e o motivo, para tentar de novo.
 */
export async function applyApprovedDiscount(
  admin: Admin,
  discountId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: d } = await admin
    .from("discounts")
    .select("*")
    .eq("id", discountId)
    .maybeSingle();
  if (!d || (d.status !== "aprovado" && d.status !== "erro"))
    return { ok: false, error: "Pedido não encontrado ou não aprovado." };

  const fail = async (error: string) => {
    await admin
      .from("discounts")
      .update({ status: "erro", error })
      .eq("id", d.id);
    return { ok: false as const, error };
  };
  const now = new Date();

  try {
    if (d.kind === "dias") {
      const { data: grants } = await admin
        .from("subscriptions")
        .select("id, current_period_end")
        .eq("clinic_id", d.clinic_id)
        .eq("is_grant", true)
        .gt("current_period_end", now.toISOString())
        .order("current_period_end", { ascending: false })
        .limit(1);
      const current = grants?.[0];
      const from = current?.current_period_end
        ? Math.max(Date.parse(current.current_period_end), now.getTime())
        : now.getTime();
      const end = new Date(from + d.days! * 86_400_000).toISOString();
      if (current)
        await admin
          .from("subscriptions")
          .update({ current_period_end: end })
          .eq("id", current.id)
          .throwOnError();
      else
        await admin
          .from("subscriptions")
          .insert({
            clinic_id: d.clinic_id,
            plan_id: d.plan_id!,
            status: "authorized",
            is_grant: true,
            current_period_start: now.toISOString(),
            current_period_end: end,
            grant_note: d.note || "Liberado pela aba Vendas",
            granted_by: d.requested_by,
          })
          .throwOnError();
    } else {
      const { data: subs } = await admin
        .from("subscriptions")
        .select(
          "id, status, mp_preapproval_id, plan_id, next_plan_id, current_period_end, grace_until",
        )
        .eq("clinic_id", d.clinic_id)
        .eq("is_grant", false)
        .eq("status", "authorized")
        .order("current_period_end", { ascending: false, nullsFirst: false })
        .limit(1);
      const sub = subs?.[0];
      if (!sub) return await fail("A clínica não tem assinatura paga ativa.");
      const { data: plan } = await admin
        .from("plans")
        .select("name, price_cents")
        .eq("id", sub.next_plan_id ?? sub.plan_id)
        .maybeSingle();
      if (!plan) return await fail("Plano não encontrado.");
      if (mercadoPagoOn()) {
        if (!sub.mp_preapproval_id)
          return await fail("Assinatura sem cobrança no Mercado Pago.");
        await updatePreapprovalAmount(
          sub.mp_preapproval_id,
          discountedPrice(plan.price_cents, d.percent!),
          plan.name,
        );
      }
      await admin
        .from("subscriptions")
        .update({
          discount_percent: d.percent,
          discount_months: d.months,
          discount_started_at: now.toISOString(),
          discount_id: d.id,
          discount_coupon_id: null,
        })
        .eq("id", sub.id)
        .throwOnError();
    }
  } catch (e) {
    console.error("[desconto] aplicar:", (e as Error).message);
    return await fail(
      "Não foi possível aplicar agora (Mercado Pago ou banco). Tente de novo.",
    );
  }

  await admin
    .from("discounts")
    .update({ status: "aplicado", error: null, applied_at: now.toISOString() })
    .eq("id", d.id)
    .throwOnError();
  return { ok: true };
}
