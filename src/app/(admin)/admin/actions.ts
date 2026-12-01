"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { getAdminActionContext } from "@/lib/admin/context";
import { INTERNAL_PLAN_CODE } from "@/lib/admin/sales";
import {
  agendaSchema,
  grantSchema,
  parseActionsConfig,
  planSchema,
  templatesSchema,
  whatsappTechSchema,
} from "@/lib/admin/validation";
import type { FormResult } from "@/lib/auth/validation";
import { isSubscriptionActive } from "@/lib/billing/active";
import { getPaymentMode } from "@/lib/billing/config";
import { PLANS_CACHE_TAG } from "@/lib/data/plans";
import { formatPrice } from "@/lib/format";
import { mediaLimitsSchema } from "@/lib/painel/validation";
import { cancelPreapproval, getPreapproval } from "@/lib/billing/mercadopago";
import { IMAGES_BUCKET } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { disconnectWhatsapp } from "@/lib/whatsapp/embedded-signup";
import { activateOwnAppWhatsapp } from "@/lib/whatsapp/own-app";

/**
 * Ações da equipe LumenzIA. Cada uma confere de novo que quem chama é admin, grava com a chave
 * secreta (as colunas técnicas não aceitam escrita do navegador) e registra na auditoria o que
 * mudou, sem nunca guardar o valor de um segredo.
 */

const fail = (error: string): FormResult => ({ ok: false, error });
const clinicIdSchema = z.uuid();

type Admin = ReturnType<typeof createAdminClient>;

async function start(
  clinicId: unknown,
): Promise<
  { error: string } | { userId: string; clinicId: string; admin: Admin }
> {
  const ctx = await getAdminActionContext("clientes");
  if ("error" in ctx) return { error: ctx.error };
  const id = clinicIdSchema.safeParse(clinicId);
  if (!id.success) return { error: "Clínica inválida." };
  return { userId: ctx.user.id, clinicId: id.data, admin: createAdminClient() };
}

async function audit(
  admin: Admin,
  adminId: string,
  clinicId: string | null,
  action: string,
  details: string,
) {
  const { error } = await admin
    .from("admin_audit_log")
    .insert({ admin_id: adminId, clinic_id: clinicId, action, details });
  if (error) console.error("[admin] auditoria:", error.message);
}

/** "campo: antes → depois" só do que mudou. */
function diff(
  labels: Record<string, string>,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
) {
  const show = (v: unknown) =>
    v == null || v === ""
      ? "vazio"
      : typeof v === "object"
        ? "JSON"
        : String(v);
  return Object.keys(labels)
    .filter(
      (k) =>
        JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null),
    )
    .map((k) =>
      typeof after[k] === "object" && after[k] !== null
        ? `${labels[k]} alterado`
        : `${labels[k]}: ${show(before[k])} → ${show(after[k])}`,
    );
}

const saveError = (where: string, message: string) => {
  console.error(`[admin] ${where}:`, message);
  return fail("Não foi possível salvar agora. Tente de novo.");
};

export async function saveClinicWhatsapp(
  clinicId: unknown,
  input: unknown,
): Promise<FormResult> {
  const ctx = await start(clinicId);
  if ("error" in ctx) return fail(ctx.error);
  const parsed = whatsappTechSchema.safeParse(input);
  if (!parsed.success) return fail("Confira os campos destacados.");
  const v = parsed.data;

  const { data: before, error: readError } = await ctx.admin
    .from("clinics")
    .select(
      "whatsapp_phone_number_id, whatsapp_waba_id, whatsapp_display_phone",
    )
    .eq("id", ctx.clinicId)
    .single();
  if (readError) return saveError("ler whatsapp", readError.message);

  const after = {
    whatsapp_phone_number_id: v.phoneNumberId || null,
    whatsapp_waba_id: v.wabaId || null,
    whatsapp_display_phone: v.displayPhone || null,
  };
  const { error } = await ctx.admin
    .from("clinics")
    .update({
      ...after,
      // Número trocado ou removido: a assistente pausa até alguém conferir e ligar de novo.
      ...(after.whatsapp_phone_number_id !== before.whatsapp_phone_number_id
        ? {
            is_active: false,
            whatsapp_connected_at: after.whatsapp_phone_number_id
              ? new Date().toISOString()
              : null,
            whatsapp_verified_name: null,
          }
        : {}),
    })
    .eq("id", ctx.clinicId);
  if (error?.code === "23505") {
    return fail("Este Phone Number ID já está em outra clínica.");
  }
  if (error) return saveError("salvar whatsapp", error.message);

  const changes = diff(
    {
      whatsapp_phone_number_id: "Phone Number ID",
      whatsapp_waba_id: "WABA",
      whatsapp_display_phone: "número exibido",
    },
    before,
    after,
  );
  if (v.token || v.removeToken) {
    const { error: secretError } = await ctx.admin.rpc("set_clinic_secret", {
      p_clinic_id: ctx.clinicId,
      p_kind: "whatsapp_token",
      p_value: v.removeToken ? "" : v.token,
    });
    if (secretError) return saveError("token whatsapp", secretError.message);
    changes.push(v.removeToken ? "token removido" : "token trocado");
  }
  if (v.appSecret || v.removeAppSecret) {
    const { error: secretError } = await ctx.admin.rpc("set_clinic_secret", {
      p_clinic_id: ctx.clinicId,
      p_kind: "whatsapp_app_secret",
      p_value: v.removeAppSecret ? "" : v.appSecret,
    });
    if (secretError) return saveError("chave do app", secretError.message);
    changes.push(
      v.removeAppSecret
        ? "chave secreta do app removida"
        : "chave secreta do app trocada",
    );
  }

  if (changes.length) {
    await audit(
      ctx.admin,
      ctx.userId,
      ctx.clinicId,
      "whatsapp.editado",
      changes.join("; "),
    );
  }
  refresh();
  return { ok: true };
}

/**
 * Clínica ligada pelo app dela mesma: confere o número na Meta, inscreve o app nos avisos da
 * conta e traz/envia os templates. Devolve observações para mostrar na tela.
 */
export async function activateClinicWhatsapp(
  clinicId: unknown,
): Promise<{ ok: true; notes: string[] } | { ok: false; error: string }> {
  const ctx = await start(clinicId);
  if ("error" in ctx) return { ok: false, error: ctx.error };
  try {
    const result = await activateOwnAppWhatsapp(ctx.clinicId, ctx.userId);
    refresh();
    return result;
  } catch (e) {
    console.error("[admin] ativar whatsapp:", (e as Error).message);
    return {
      ok: false,
      error: "Não foi possível conferir na Meta agora. Tente de novo.",
    };
  }
}

export async function saveClinicTemplates(
  clinicId: unknown,
  input: unknown,
): Promise<FormResult> {
  const ctx = await start(clinicId);
  if ("error" in ctx) return fail(ctx.error);
  const parsed = templatesSchema.safeParse(input);
  if (!parsed.success) return fail("Confira os campos destacados.");
  const v = parsed.data;

  const { data: before, error: readError } = await ctx.admin
    .from("clinics")
    .select(
      "reminder_template_name, staff_alert_template_name, template_language",
    )
    .eq("id", ctx.clinicId)
    .single();
  if (readError) return saveError("ler templates", readError.message);

  const after = {
    reminder_template_name: v.reminderTemplate || null,
    staff_alert_template_name: v.staffAlertTemplate || null,
    template_language: v.language,
  };
  const { error } = await ctx.admin
    .from("clinics")
    .update(after)
    .eq("id", ctx.clinicId);
  if (error) return saveError("salvar templates", error.message);

  const changes = diff(
    {
      reminder_template_name: "lembrete",
      staff_alert_template_name: "aviso à equipe",
      template_language: "idioma",
    },
    before,
    after,
  );
  if (changes.length) {
    await audit(
      ctx.admin,
      ctx.userId,
      ctx.clinicId,
      "templates.editado",
      changes.join("; "),
    );
  }
  refresh();
  return { ok: true };
}

export async function saveClinicAgenda(
  clinicId: unknown,
  input: unknown,
): Promise<FormResult> {
  const ctx = await start(clinicId);
  if ("error" in ctx) return fail(ctx.error);
  const parsed = agendaSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      parsed.error.issues[0]?.message ?? "Confira os campos destacados.",
    );
  }
  const v = parsed.data;
  const config = parseActionsConfig(v.actionsConfig);
  if (!config.ok) return fail(config.error);

  const { data: before, error: readError } = await ctx.admin
    .from("integrations")
    .select("provider_name, mode, webhook_url, actions_config, enabled")
    .eq("clinic_id", ctx.clinicId)
    .single();
  if (readError) return saveError("ler agenda", readError.message);

  const after = {
    provider_name: v.providerName,
    mode: v.mode,
    webhook_url: v.webhookUrl || null,
    actions_config: config.value as Json,
    enabled: v.enabled,
  };
  const { error } = await ctx.admin
    .from("integrations")
    .update(after)
    .eq("clinic_id", ctx.clinicId);
  if (error) return saveError("salvar agenda", error.message);

  const changes = diff(
    {
      provider_name: "sistema",
      mode: "modo",
      webhook_url: "webhook",
      actions_config: "ações",
      enabled: "ativa",
    },
    before,
    after,
  );
  if (v.apiKey || v.removeApiKey) {
    const { error: secretError } = await ctx.admin.rpc("set_clinic_secret", {
      p_clinic_id: ctx.clinicId,
      p_kind: "agenda_api_key",
      p_value: v.removeApiKey ? "" : v.apiKey,
    });
    if (secretError) return saveError("chave da agenda", secretError.message);
    changes.push(v.removeApiKey ? "chave removida" : "chave trocada");
  }

  if (changes.length) {
    await audit(
      ctx.admin,
      ctx.userId,
      ctx.clinicId,
      "agenda.editada",
      changes.join("; "),
    );
  }
  refresh();
  return { ok: true };
}

export async function setClinicAssistant(
  clinicId: unknown,
  active: boolean,
): Promise<FormResult> {
  const ctx = await start(clinicId);
  if ("error" in ctx) return fail(ctx.error);
  if (active) {
    const { data } = await ctx.admin
      .from("clinics")
      .select("whatsapp_phone_number_id")
      .eq("id", ctx.clinicId)
      .single();
    if (!data?.whatsapp_phone_number_id) {
      return fail("A clínica ainda não tem WhatsApp conectado.");
    }
  }
  const { error } = await ctx.admin
    .from("clinics")
    .update({ is_active: Boolean(active) })
    .eq("id", ctx.clinicId);
  if (error) return saveError("assistente", error.message);
  await audit(
    ctx.admin,
    ctx.userId,
    ctx.clinicId,
    active ? "assistente.ligada" : "assistente.pausada",
    active ? "Ligada pela equipe." : "Pausada pela equipe.",
  );
  refresh();
  return { ok: true };
}

const testLimitSchema = z.coerce.number().int().min(0).max(100000);

/** Limite mensal de mensagens do Testar assistente desta clínica (0 pausa o Testar). */
export async function setClinicTestLimit(
  clinicId: unknown,
  limit: unknown,
): Promise<FormResult> {
  const ctx = await start(clinicId);
  if ("error" in ctx) return fail(ctx.error);
  const parsed = testLimitSchema.safeParse(limit);
  if (!parsed.success) {
    return fail("Use um número inteiro entre 0 e 100.000.");
  }
  const { data: before, error: readError } = await ctx.admin
    .from("clinics")
    .select("test_monthly_limit")
    .eq("id", ctx.clinicId)
    .single();
  if (readError) return saveError("limite de testes", readError.message);
  if (before.test_monthly_limit === parsed.data) return { ok: true };
  const { error } = await ctx.admin
    .from("clinics")
    .update({ test_monthly_limit: parsed.data })
    .eq("id", ctx.clinicId);
  if (error) return saveError("limite de testes", error.message);
  await audit(
    ctx.admin,
    ctx.userId,
    ctx.clinicId,
    "testar.limite",
    `Mensagens de teste por mês: ${before.test_monthly_limit} → ${parsed.data}`,
  );
  refresh();
  return { ok: true };
}

/** Quantas fotos, vídeos e links a clínica pode cadastrar (baixar não apaga o que já existe). */
export async function setClinicMediaLimits(
  clinicId: unknown,
  limits: unknown,
): Promise<FormResult> {
  const ctx = await start(clinicId);
  if ("error" in ctx) return fail(ctx.error);
  const parsed = mediaLimitsSchema.safeParse(limits);
  if (!parsed.success) {
    return fail("Use números inteiros: até 500 fotos, 100 vídeos e 200 links.");
  }
  const { data: before, error: readError } = await ctx.admin
    .from("clinics")
    .select("photo_limit, video_limit, link_limit")
    .eq("id", ctx.clinicId)
    .single();
  if (readError) return saveError("limites de mídia", readError.message);
  const labels = {
    photo_limit: "Fotos",
    video_limit: "Vídeos",
    link_limit: "Links",
  } as const;
  const changes = (Object.keys(labels) as (keyof typeof labels)[])
    .filter((k) => before[k] !== parsed.data[k])
    .map((k) => `${labels[k]}: ${before[k]} → ${parsed.data[k]}`);
  if (!changes.length) return { ok: true };
  const { error } = await ctx.admin
    .from("clinics")
    .update(parsed.data)
    .eq("id", ctx.clinicId);
  if (error) return saveError("limites de mídia", error.message);
  await audit(
    ctx.admin,
    ctx.userId,
    ctx.clinicId,
    "midia.limites",
    changes.join(" · "),
  );
  refresh();
  return { ok: true };
}

export async function adminDisconnectWhatsapp(
  clinicId: unknown,
): Promise<FormResult> {
  const ctx = await start(clinicId);
  if ("error" in ctx) return fail(ctx.error);
  try {
    await disconnectWhatsapp(ctx.clinicId, {
      userId: ctx.userId,
      reason: "Desconectado pela equipe LumenzIA",
    });
  } catch (e) {
    return saveError("desconectar whatsapp", (e as Error).message);
  }
  refresh();
  return { ok: true };
}

/** Aponta os jobs do pg_cron para NEXT_PUBLIC_APP_URL (ao trocar para o domínio próprio). */
export async function syncCronAppUrl(): Promise<FormResult> {
  const ctx = await getAdminActionContext("lancamento");
  if ("error" in ctx) return fail(ctx.error);
  const url = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (!url?.startsWith("https://")) {
    return fail("Defina NEXT_PUBLIC_APP_URL com https:// na Vercel primeiro.");
  }
  const admin = createAdminClient();
  const { error } = await admin.rpc("set_cron_app_url", { p_url: url });
  if (error) return saveError("endereço dos jobs", error.message);
  await audit(
    admin,
    ctx.user.id,
    null,
    "jobs.endereco",
    `Jobs passam a chamar ${url}.`,
  );
  refresh();
  return { ok: true };
}

/**
 * Libera um plano por alguns dias, sem cobrança (demonstração ou cortesia). Se a clínica já tem
 * um acesso liberado em vigor, ele é ajustado (plano e novo fim, contado a partir de agora) em vez
 * de abrir outro, e o uso do ciclo continua o mesmo.
 */
export async function grantAccess(input: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("cortesias");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = grantSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Confira os campos.");
  }
  const v = parsed.data;
  const admin = createAdminClient();
  const now = new Date();
  const end = new Date(now.getTime() + v.days * 86400_000).toISOString();

  const [{ data: plan }, { data: subs, error: subsError }] = await Promise.all([
    admin.from("plans").select("name").eq("id", v.planId).maybeSingle(),
    admin
      .from("subscriptions")
      .select("id, is_grant, current_period_end, grace_until")
      .eq("clinic_id", v.clinicId),
  ]);
  if (subsError) return saveError("ler assinaturas", subsError.message);
  if (!plan) return fail("Plano não encontrado.");
  const active = (subs ?? []).filter((s) => isSubscriptionActive(s));
  if (active.some((s) => !s.is_grant)) {
    return fail("Esta clínica já tem uma assinatura paga em dia.");
  }

  const grant = {
    plan_id: v.planId,
    current_period_end: end,
    grant_note: v.note || null,
    granted_by: ctx.user.id,
  };
  const current = active.find((s) => s.is_grant);
  const { error } = current
    ? await admin.from("subscriptions").update(grant).eq("id", current.id)
    : await admin.from("subscriptions").insert({
        ...grant,
        clinic_id: v.clinicId,
        status: "authorized",
        is_grant: true,
        current_period_start: now.toISOString(),
      });
  if (error) return saveError("liberar acesso", error.message);

  await audit(
    admin,
    ctx.user.id,
    v.clinicId,
    current ? "acesso.ajustado" : "acesso.liberado",
    `${plan.name} por ${v.days} ${v.days === 1 ? "dia" : "dias"}${v.note ? ` (${v.note})` : ""}.`,
  );
  refresh();
  return { ok: true };
}

/** Encerra agora um acesso liberado pela equipe. Assinaturas pagas não passam por aqui. */
export async function endGrant(subscriptionId: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("cortesias");
  if ("error" in ctx) return fail(ctx.error);
  const id = z.uuid().safeParse(subscriptionId);
  if (!id.success) return fail("Acesso inválido.");
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("subscriptions")
    .update({ current_period_end: new Date().toISOString() })
    .eq("id", id.data)
    .eq("is_grant", true)
    .gt("current_period_end", new Date().toISOString())
    .select("clinic_id")
    .maybeSingle();
  if (error) return saveError("encerrar acesso", error.message);
  if (data) {
    await audit(
      admin,
      ctx.user.id,
      data.clinic_id,
      "acesso.encerrado",
      "Acesso liberado encerrado pela equipe.",
    );
  }
  refresh();
  return { ok: true };
}

/**
 * Garante que a assinatura no Mercado Pago não cobra mais. Devolve o motivo para não excluir, ou
 * null quando pode seguir: cancelada agora, já cancelada, ainda "pending" (o checkout nunca foi
 * concluído, então não há cartão para cobrar e o Mercado Pago costuma recusar cancelar) ou
 * inexistente nesta conta do Mercado Pago (criada com outra credencial, como a de teste).
 */
async function stopMpCharges(preapprovalId: string): Promise<string | null> {
  try {
    await cancelPreapproval(preapprovalId);
    return null;
  } catch (e) {
    console.error("[admin] cancelar assinatura:", (e as Error).message);
  }
  try {
    const current = await getPreapproval(preapprovalId);
    if (current.status === "cancelled" || current.status === "pending") {
      return null;
    }
    return `A assinatura ${preapprovalId} está "${current.status}" no Mercado Pago e não consegui cancelar. Cancele por lá e tente de novo. Nada foi apagado.`;
  } catch (e) {
    const message = (e as Error).message;
    console.error("[admin] consultar assinatura:", message);
    if (/^Mercado Pago 404\b/.test(message)) return null;
    return `Não consegui falar com o Mercado Pago sobre a assinatura ${preapprovalId} (${message.slice(0, 120)}). Nada foi apagado.`;
  }
}

/**
 * Exclui a clínica de vez (contas de teste ou pedido de exclusão de dados). Apagar a linha da
 * clínica leva junto, pelo banco, conversas, contatos, funil, agenda, assinaturas e os segredos do
 * Vault. Antes disso: para a cobrança no Mercado Pago, solta o número do WhatsApp e apaga as fotos.
 * Depois, apaga os logins de quem só estava nesta clínica. Admins nunca são apagados.
 */
export async function deleteClinic(
  clinicId: unknown,
  confirmName: unknown,
): Promise<FormResult> {
  const ctx = await start(clinicId);
  if ("error" in ctx) return fail(ctx.error);
  const { admin, clinicId: id } = ctx;

  const [clinicRes, membersRes, subsRes] = await Promise.all([
    admin
      .from("clinics")
      .select("name, whatsapp_phone_number_id")
      .eq("id", id)
      .maybeSingle(),
    admin
      .from("clinic_members")
      .select("user_id, profiles(is_admin)")
      .eq("clinic_id", id),
    admin
      .from("subscriptions")
      .select("mp_preapproval_id, status, is_grant")
      .eq("clinic_id", id),
  ]);
  for (const r of [clinicRes, membersRes, subsRes]) {
    if (r.error) return saveError("ler clínica para excluir", r.error.message);
  }
  const clinic = clinicRes.data;
  if (!clinic) return fail("Clínica não encontrada.");
  if (
    typeof confirmName !== "string" ||
    confirmName.trim() !== clinic.name.trim()
  ) {
    return fail("Digite o nome da clínica exatamente como aparece.");
  }

  // 1. Cobrança: sem conseguir cancelar no Mercado Pago, não apaga (senão a cobrança continuaria
  //    sem a clínica existir aqui).
  const toCancel = (subsRes.data ?? []).filter(
    (s) => !s.is_grant && s.mp_preapproval_id && s.status !== "cancelled",
  );
  if (toCancel.length > 0) {
    let mode: ReturnType<typeof getPaymentMode>;
    try {
      mode = getPaymentMode();
    } catch (e) {
      return saveError("modo de pagamento", (e as Error).message);
    }
    if (mode === "mercadopago") {
      for (const s of toCancel) {
        const blocker = await stopMpCharges(s.mp_preapproval_id!);
        if (blocker) return fail(blocker);
      }
    }
  }

  // 2. WhatsApp: tira a inscrição da LumenzIA na conta da Meta (falha aqui não impede excluir).
  if (clinic.whatsapp_phone_number_id) {
    try {
      await disconnectWhatsapp(id, {
        userId: ctx.userId,
        reason: "Clínica excluída pela equipe LumenzIA",
      });
    } catch (e) {
      console.error("[admin] excluir: whatsapp:", (e as Error).message);
    }
  }

  // 3. Fotos da pasta {clinic_id}/ no Storage.
  const bucket = admin.storage.from(IMAGES_BUCKET);
  for (;;) {
    const { data: files, error } = await bucket.list(id, { limit: 1000 });
    if (error) return saveError("listar fotos", error.message);
    if (!files?.length) break;
    const { error: rmError } = await bucket.remove(
      files.map((f) => `${id}/${f.name}`),
    );
    if (rmError) return saveError("apagar fotos", rmError.message);
    if (files.length < 1000) break;
  }

  // 4. A clínica (o resto vai junto por "on delete cascade").
  const { error: delError } = await admin.from("clinics").delete().eq("id", id);
  if (delError) return saveError("excluir clínica", delError.message);

  // 5. Logins de quem não é admin e não participa de outra clínica.
  const candidates = (membersRes.data ?? [])
    .filter((m) => !m.profiles?.is_admin && m.user_id !== ctx.userId)
    .map((m) => m.user_id);
  let removed = 0;
  let kept = 0;
  let failed = 0;
  if (candidates.length > 0) {
    const { data: still, error } = await admin
      .from("clinic_members")
      .select("user_id")
      .in("user_id", candidates);
    if (error) console.error("[admin] excluir: membros:", error.message);
    const elsewhere = new Set((still ?? []).map((m) => m.user_id));
    for (const userId of candidates) {
      if (error || elsewhere.has(userId)) {
        kept++;
        continue;
      }
      const { error: authError } = await admin.auth.admin.deleteUser(userId);
      if (authError) {
        console.error("[admin] excluir login:", authError.message);
        failed++;
      } else removed++;
    }
  }

  const people = [
    `${removed} ${removed === 1 ? "login apagado" : "logins apagados"}`,
    kept > 0 && `${kept} mantido(s) por estar em outra clínica`,
    failed > 0 && `${failed} não apagado(s) por erro`,
  ]
    .filter(Boolean)
    .join(", ");
  await audit(
    admin,
    ctx.userId,
    null,
    "clinica.excluida",
    `Clínica “${clinic.name}” (${id}) excluída com todos os dados; ${people}.`,
  );

  return failed > 0
    ? {
        ok: true,
        message: `Clínica excluída, mas ${failed} login(s) não puderam ser apagados. Veja em Authentication no Supabase.`,
      }
    : { ok: true, message: `Clínica excluída; ${people}.` };
}

/**
 * Muda o preço e a cota de mensagens de um plano. Vale para as próximas assinaturas: quem já
 * assinou continua sendo cobrado pelo valor que autorizou no Mercado Pago.
 */
export async function updatePlan(input: unknown): Promise<FormResult> {
  const ctx = await getAdminActionContext("planos");
  if ("error" in ctx) return fail(ctx.error);
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Confira os campos.");
  }
  const v = parsed.data;
  const admin = createAdminClient();
  const { data: before, error: readError } = await admin
    .from("plans")
    .select("code, name, price_cents, message_quota")
    .eq("id", v.planId)
    .maybeSingle();
  if (readError) return saveError("ler plano", readError.message);
  if (!before || before.code === INTERNAL_PLAN_CODE)
    return fail("Plano não encontrado.");
  if (
    before.price_cents === v.priceCents &&
    before.message_quota === v.messageQuota
  ) {
    return { ok: true };
  }
  if (before.price_cents !== v.priceCents) {
    const { count } = await admin
      .from("price_changes")
      .select("id", { count: "exact", head: true })
      .eq("plan_id", v.planId)
      .eq("status", "agendado");
    if (count)
      return fail(
        "Este plano tem um reajuste agendado. Cancele o reajuste antes de mudar o preço aqui.",
      );
  }

  const { error } = await admin
    .from("plans")
    .update({ price_cents: v.priceCents, message_quota: v.messageQuota })
    .eq("id", v.planId);
  if (error) return saveError("salvar plano", error.message);

  const changes = [
    before.price_cents !== v.priceCents &&
      `preço: ${formatPrice(before.price_cents)} → ${formatPrice(v.priceCents)}`,
    before.message_quota !== v.messageQuota &&
      `mensagens: ${before.message_quota} → ${v.messageQuota}`,
  ].filter(Boolean);
  await audit(
    admin,
    ctx.user.id,
    null,
    "plano alterado",
    `${before.name}: ${changes.join("; ")}`,
  );
  // Site, cadastro e assinatura mostram o novo valor na hora, sem esperar o cache de horas.
  updateTag(PLANS_CACHE_TAG);
  refresh();
  return { ok: true };
}

const noteSchema = z
  .string()
  .max(5000, "A nota pode ter até 5.000 caracteres.");

/** Anotação interna sobre a clínica (combinados, promessas). A clínica nunca vê. */
export async function saveAdminNote(
  clinicId: unknown,
  note: unknown,
): Promise<FormResult> {
  const ctx = await start(clinicId);
  if ("error" in ctx) return fail(ctx.error);
  const parsed = noteSchema.safeParse(
    typeof note === "string" ? note.trim() : note,
  );
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Nota inválida.");

  const { error } = await ctx.admin.from("clinic_admin_notes").upsert({
    clinic_id: ctx.clinicId,
    note: parsed.data,
    updated_at: new Date().toISOString(),
    updated_by: ctx.userId,
  });
  if (error) {
    console.error("[admin] nota interna:", error.message);
    return fail("Não foi possível salvar a nota.");
  }
  refresh();
  return { ok: true };
}

/**
 * Marca (ou desmarca) a clínica interna da LumenzIA: a clínica do atendimento comercial, com o
 * WhatsApp e o Instagram da própria LumenzIA. Só o dono principal; o banco confere e libera o
 * acesso interno (sem cobrança) ou encerra esse acesso.
 */
export async function setInternalClinic(
  clinicId: unknown,
  internal: unknown,
): Promise<FormResult> {
  const ctx = await getAdminActionContext("equipe");
  if ("error" in ctx) return fail(ctx.error);
  const id = clinicIdSchema.safeParse(clinicId);
  if (!id.success || typeof internal !== "boolean")
    return fail("Clínica inválida.");
  const { error } = await ctx.supabase.rpc("admin_set_internal", {
    p_clinic_id: id.data,
    p_internal: internal,
  });
  if (error) {
    if (error.message.includes("assinatura paga"))
      return fail(
        "Esta clínica tem uma assinatura paga em dia. Cancele antes de marcar como interna.",
      );
    return saveError("marcar clínica interna", error.message);
  }
  refresh();
  return { ok: true };
}
