"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getAdminActionContext } from "@/lib/admin/context";
import type { FormResult } from "@/lib/auth/validation";
import { applyApprovedDiscount } from "@/lib/billing/discount";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Cupons, descontos e margem dos vendedores. Quem decide de verdade é o banco (migração 0050):
 * acima da margem de quem pede, o cupom ou o desconto fica "pendente" até o dono aprovar. Aqui só
 * se conferem os campos e, quando já vale, aplica-se o desconto no Mercado Pago.
 */

const fail = (error: string): FormResult => ({ ok: false, error });

/** Erros do banco que a pessoa entende (os que as funções levantam); o resto vira genérico. */
function friendly(error: { code?: string; message: string }, fallback: string) {
  if (error.code && ["22023", "23505", "P0002", "42501"].includes(error.code))
    return error.message.charAt(0).toUpperCase() + error.message.slice(1) + ".";
  console.error("[admin/cupons]", error.message);
  return fallback;
}

const int = (min: number, max: number, msg: string) =>
  z.coerce.number().int(msg).min(min, msg).max(max, msg);

const couponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        /^[A-Z0-9-]{3,30}$/,
        "Código de 3 a 30 letras, números ou hífen (sem espaço nem acento).",
      ),
    kind: z.enum(["acesso", "desconto"]),
    percent: int(1, 100, "Desconto de 1% a 100%.").nullable(),
    months: int(1, 36, "De 1 a 36 meses.").nullable(),
    grantDays: int(1, 365, "De 1 a 365 dias.").nullable(),
    grantPlanCode: z.string().nullable(),
    planCodes: z.array(z.string()).nullable(),
    expiresOn: z.iso.date("Data inválida.").nullable(),
    maxUses: int(1, 10000, "Limite de usos de 1 a 10.000.").nullable(),
    note: z.string().trim().max(500, "Anotação muito longa."),
  })
  .refine((v) => v.kind !== "desconto" || v.percent !== null, {
    message: "Informe o desconto em %.",
  })
  .refine((v) => v.kind !== "acesso" || (v.grantDays && v.grantPlanCode), {
    message: "Informe os dias e o plano liberado.",
  });

export async function createCoupon(input: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("vendas");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = couponSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Confira os campos.");
  const v = parsed.data;

  const { data, error } = await ctx.supabase.rpc("admin_coupon_create", {
    p_code: v.code,
    p_kind: v.kind,
    p_percent: v.kind === "desconto" ? v.percent : null,
    p_months: v.kind === "desconto" ? v.months : null,
    p_grant_days: v.kind === "acesso" ? v.grantDays : null,
    p_grant_plan_code: v.kind === "acesso" ? v.grantPlanCode : null,
    p_plan_codes: v.planCodes?.length ? v.planCodes : null,
    // Vale até o fim do dia escolhido, no horário de Brasília.
    p_expires_at: v.expiresOn ? `${v.expiresOn}T23:59:59-03:00` : null,
    p_max_uses: v.maxUses,
    p_note: v.note,
  });
  if (error) return fail(friendly(error, "Não foi possível criar o cupom."));
  refresh();
  return data === "pendente"
    ? {
        ok: true,
        message: `Cupom ${v.code} enviado para aprovação: passa da sua margem.`,
      }
    : { ok: true, message: `Cupom ${v.code} criado.` };
}

const statusSchema = z.object({
  id: z.uuid(),
  status: z.enum(["ativo", "pausado", "recusado"]),
});

/** Pausar ou reativar o próprio cupom; o dono também aprova e recusa. */
export async function setCouponStatus(input: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("vendas");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return fail("Pedido inválido.");
  const { error } = await ctx.supabase.rpc("admin_coupon_set_status", {
    p_id: parsed.data.id,
    p_status: parsed.data.status,
  });
  if (error) return fail(friendly(error, "Não foi possível mudar o cupom."));
  refresh();
  return { ok: true };
}

const discountSchema = z
  .object({
    clinicId: z.uuid(),
    kind: z.enum(["desconto", "dias"]),
    percent: int(1, 100, "Desconto de 1% a 100%.").nullable(),
    months: int(1, 36, "De 1 a 36 meses.").nullable(),
    days: int(1, 365, "De 1 a 365 dias.").nullable(),
    note: z.string().trim().max(500, "Anotação muito longa."),
  })
  .refine((v) => v.kind !== "desconto" || v.percent !== null, {
    message: "Informe o desconto em %.",
  })
  .refine((v) => v.kind !== "dias" || v.days !== null, {
    message: "Informe os dias.",
  });

/** "Dar desconto" ou "liberar dias" na aba Vendas. Dentro da margem, já aplica. */
export async function requestDiscount(input: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("vendas");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = discountSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Confira os campos.");
  const v = parsed.data;

  const { data, error } = await ctx.supabase.rpc("admin_discount_request", {
    p_clinic_id: v.clinicId,
    p_kind: v.kind,
    p_percent: v.kind === "desconto" ? v.percent : null,
    p_months: v.kind === "desconto" ? v.months : null,
    p_days: v.kind === "dias" ? v.days : null,
    p_note: v.note,
  });
  if (error) return fail(friendly(error, "Não foi possível fazer o pedido."));
  const row = data?.[0];
  if (!row) return fail("Não foi possível fazer o pedido.");
  if (row.status === "pendente") {
    refresh();
    return {
      ok: true,
      message: "Passa da sua margem: o pedido foi para aprovação.",
    };
  }
  const applied = await applyApprovedDiscount(createAdminClient(), row.id);
  refresh();
  if (!applied.ok) return fail(applied.error);
  return {
    ok: true,
    message: v.kind === "dias" ? "Dias liberados." : "Desconto aplicado.",
  };
}

const decideSchema = z.object({ id: z.uuid(), approve: z.boolean() });

/** O dono aprova (e já aplica) ou recusa um pedido de desconto. */
export async function decideDiscount(input: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("equipe");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = decideSchema.safeParse(input);
  if (!parsed.success) return fail("Pedido inválido.");
  const { error } = await ctx.supabase.rpc("admin_discount_decide", {
    p_id: parsed.data.id,
    p_approve: parsed.data.approve,
  });
  if (error) return fail(friendly(error, "Não foi possível decidir agora."));
  if (!parsed.data.approve) {
    refresh();
    return { ok: true, message: "Pedido recusado." };
  }
  const applied = await applyApprovedDiscount(
    createAdminClient(),
    parsed.data.id,
  );
  refresh();
  if (!applied.ok) return fail(applied.error);
  return { ok: true, message: "Aprovado e aplicado." };
}

/** Tenta de novo um desconto aprovado que deu erro ao aplicar (Mercado Pago fora do ar, etc.). */
export async function retryDiscount(id: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("vendas");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return fail("Pedido inválido.");
  // Confere pelo banco (com a sessão de quem pede) que o pedido existe e está visível para a aba.
  const { data: list, error } = await ctx.supabase.rpc("admin_discounts");
  if (error) return fail("Não foi possível tentar agora.");
  const d = list?.find((x) => x.id === parsed.data);
  if (!d || d.status !== "erro") return fail("Pedido não está com erro.");
  const applied = await applyApprovedDiscount(createAdminClient(), d.id);
  refresh();
  if (!applied.ok) return fail(applied.error);
  return { ok: true, message: "Aplicado." };
}

const limitsSchema = z.object({
  userId: z.uuid(),
  maxPercent: int(0, 100, "Desconto máximo de 0% a 100%."),
  maxMonths: int(0, 36, "Meses de 0 a 36."),
  maxGrantDays: int(0, 365, "Dias de 0 a 365."),
  maxActiveCoupons: int(0, 100, "Cupons ativos de 0 a 100."),
});

/** Margem de um vendedor (tela Quem acessa, só o dono). */
export async function setSellerLimits(input: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("equipe");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = limitsSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Confira os campos.");
  const v = parsed.data;
  const { error } = await ctx.supabase.rpc("admin_seller_limits_set", {
    p_user_id: v.userId,
    p_max_percent: v.maxPercent,
    p_max_months: v.maxMonths,
    p_max_grant_days: v.maxGrantDays,
    p_max_active_coupons: v.maxActiveCoupons,
  });
  if (error) return fail(friendly(error, "Não foi possível salvar a margem."));
  refresh();
  return { ok: true, message: "Margem salva." };
}
