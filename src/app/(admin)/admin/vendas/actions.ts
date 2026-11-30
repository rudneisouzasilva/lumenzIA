"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getAdminActionContext } from "@/lib/admin/context";
import type { FormResult } from "@/lib/auth/validation";

/**
 * Aba Vendas: salva quem cuida da clínica, o próximo contato, a anotação e quem vendeu. Quem
 * decide de verdade é o banco (admin_sales_save recusa quem não tem a aba Vendas e responsável
 * de fora da equipe); aqui só se conferem os campos.
 */

const fail = (error: string): FormResult => ({ ok: false, error });

const followupSchema = z.object({
  clinicId: z.uuid(),
  assignedTo: z.uuid().nullable(),
  nextContactOn: z.iso.date("Data inválida.").nullable(),
  note: z.string().trim().max(2000, "Anotação muito longa (até 2.000 letras)."),
  soldBy: z.uuid().nullable(),
});

export async function saveSalesFollowup(input: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("vendas");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = followupSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Confira os campos.");
  const v = parsed.data;

  const { error } = await ctx.supabase.rpc("admin_sales_save", {
    p_clinic_id: v.clinicId,
    p_assigned_to: v.assignedTo,
    p_next_contact_on: v.nextContactOn,
    p_note: v.note,
    p_sold_by: v.soldBy,
  });
  if (error) {
    if (error.message.includes("equipe LumenzIA"))
      return fail("Escolha alguém da equipe LumenzIA.");
    console.error("[admin/vendas]", error.message);
    return fail("Não foi possível salvar agora. Tente de novo.");
  }
  refresh();
  return { ok: true };
}
