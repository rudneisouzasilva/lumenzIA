"use server";

import { after } from "next/server";
import { refresh } from "next/cache";
import { z } from "zod";

import { getAdminActionContext } from "@/lib/admin/context";
import { INTERNAL_PLAN_CODE } from "@/lib/admin/sales";
import type { FormResult } from "@/lib/auth/validation";
import { brazilDayStart, earliestEffectiveDate } from "@/lib/billing/price";
import { runPriceChanges } from "@/lib/billing/price-change";
import { formatPrice } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Reajuste geral: agenda o novo preço de um plano para uma data. Quem assina recebe o aviso por
 * e-mail logo em seguida (a tarefa diária repete o que faltar) e o valor muda no Mercado Pago na
 * data. Aumento precisa de 30 dias de aviso, como dizem os Termos de Uso.
 */

const fail = (error: string): FormResult => ({ ok: false, error });

async function audit(adminId: string, action: string, details: string) {
  const { error } = await createAdminClient()
    .from("admin_audit_log")
    .insert({ admin_id: adminId, clinic_id: null, action, details });
  if (error) console.error("[admin/reajuste] auditoria:", error.message);
}

/** Manda os avisos agora, sem esperar a tarefa da manhã. */
function sendNoticesSoon() {
  after(async () => {
    try {
      await runPriceChanges(50_000);
    } catch (e) {
      console.error("[admin/reajuste] avisos:", (e as Error).message);
    }
  });
}

const scheduleSchema = z.object({
  planId: z.number().int().positive(),
  newPriceCents: z
    .number()
    .int()
    .min(100, "O preço precisa ser de pelo menos R$ 1,00.")
    .max(10_000_000, "Preço alto demais."),
  effectiveOn: z.iso.date("Escolha a data."),
});

export async function schedulePriceChange(input: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("planos");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = scheduleSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Confira os campos.");
  const v = parsed.data;
  const admin = createAdminClient();

  const { data: plan } = await admin
    .from("plans")
    .select("id, code, name, price_cents")
    .eq("id", v.planId)
    .maybeSingle();
  if (!plan || plan.code === INTERNAL_PLAN_CODE)
    return fail("Plano não encontrado.");
  if (plan.price_cents === v.newPriceCents)
    return fail("O novo preço é igual ao de hoje.");
  const earliest = earliestEffectiveDate(plan.price_cents, v.newPriceCents);
  if (v.effectiveOn < earliest)
    return fail(
      v.newPriceCents > plan.price_cents
        ? `Aumento precisa de 30 dias de aviso: escolha a partir de ${earliest.split("-").reverse().join("/")}.`
        : "Escolha uma data a partir de amanhã.",
    );

  const { error } = await admin.from("price_changes").insert({
    plan_id: plan.id,
    old_price_cents: plan.price_cents,
    new_price_cents: v.newPriceCents,
    effective_at: brazilDayStart(v.effectiveOn),
    created_by: ctx.user.id,
  });
  if (error) {
    if (error.code === "23505")
      return fail("Este plano já tem um reajuste agendado.");
    console.error("[admin/reajuste]", error.message);
    return fail("Não foi possível agendar agora. Tente de novo.");
  }
  await audit(
    ctx.user.id,
    "reajuste agendado",
    `${plan.name}: ${formatPrice(plan.price_cents)} → ${formatPrice(v.newPriceCents)} a partir de ${v.effectiveOn.split("-").reverse().join("/")}`,
  );
  sendNoticesSoon();
  refresh();
  return {
    ok: true,
    message: "Reajuste agendado. Os avisos por e-mail estão saindo agora.",
  };
}

export async function cancelPriceChange(id: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("planos");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return fail("Pedido inválido.");
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("price_changes")
    .update({ status: "cancelado", cancelled_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .eq("status", "agendado")
    .gt("effective_at", new Date().toISOString())
    .select("plan_id")
    .maybeSingle();
  if (error) {
    console.error("[admin/reajuste]", error.message);
    return fail("Não foi possível cancelar agora.");
  }
  if (!data)
    return fail("Esse reajuste já começou a valer ou já foi cancelado.");
  await audit(ctx.user.id, "reajuste cancelado", `plano ${data.plan_id}`);
  sendNoticesSoon();
  refresh();
  return {
    ok: true,
    message:
      "Reajuste cancelado. Quem recebeu o aviso vai receber outro e-mail.",
  };
}
