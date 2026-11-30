"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getAdminActionContext } from "@/lib/admin/context";
import { ADMIN_AREA_IDS } from "@/lib/admin/areas";
import type { FormResult } from "@/lib/auth/validation";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Aba "Quem acessa": só o dono principal. Quem decide de verdade é o banco (admin_team_set e
 * admin_team_remove recusam quem não é o dono); aqui só se conferem os campos e se manda o
 * convite por e-mail para quem ainda não tem login.
 */

const fail = (error: string): FormResult => ({ ok: false, error });

const memberSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Confira o e-mail.")),
  name: z.string().trim().max(120, "Nome muito longo.").optional().default(""),
  areas: z
    .array(z.enum(ADMIN_AREA_IDS as [string, ...string[]]))
    .min(1, "Escolha pelo menos uma aba."),
});

function dbError(message: string) {
  if (message.includes("dono principal"))
    return message.charAt(0).toUpperCase() + message.slice(1) + ".";
  if (message.includes("pelo menos uma aba"))
    return "Escolha pelo menos uma aba.";
  console.error("[admin/equipe]", message);
  return "Não foi possível salvar agora. Tente de novo.";
}

/** Dá acesso (ou muda as abas) de alguém. Sem login ainda: manda o convite por e-mail. */
export async function saveTeamMember(input: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("equipe");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = memberSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Confira os campos.");
  const { email, name, areas } = parsed.data;

  const first = await ctx.supabase.rpc("admin_team_set", {
    p_email: email,
    p_areas: areas,
  });
  if (first.error) return fail(dbError(first.error.message));
  if (first.data) {
    refresh();
    return { ok: true };
  }

  // Ainda não tem conta: o Supabase cria o login e manda o e-mail "Aceitar convite" (modelo
  // convite.html), que leva para criar a senha. Sem nome da clínica, nenhuma clínica é criada.
  const invited = await createAdminClient().auth.admin.inviteUserByEmail(
    email,
    { data: { full_name: name } },
  );
  if (invited.error) {
    console.error("[admin/equipe] convite:", invited.error.message);
    return fail("Não foi possível enviar o convite para esse e-mail.");
  }
  const second = await ctx.supabase.rpc("admin_team_set", {
    p_email: email,
    p_areas: areas,
  });
  if (second.error) return fail(dbError(second.error.message));
  if (!second.data)
    return fail("O convite saiu, mas o acesso não foi salvo. Tente de novo.");
  refresh();
  return { ok: true };
}

/** Tira o acesso ao admin. A conta continua; se a pessoa for de uma clínica, segue no painel dela. */
export async function removeTeamMember(userId: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("equipe");
  if ("error" in ctx) return fail(ctx.error);
  const id = z.uuid().safeParse(userId);
  if (!id.success) return fail("Pessoa inválida.");
  const { error } = await ctx.supabase.rpc("admin_team_remove", {
    p_user_id: id.data,
  });
  if (error) return fail(dbError(error.message));
  refresh();
  return { ok: true };
}
