"use server";

import { normalizeTypedPhone } from "@/lib/format";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { z } from "zod";

import { resetPasswordSchema, type FormResult } from "@/lib/auth/validation";
import type { Area } from "@/lib/painel/areas";
import { getActionContext } from "@/lib/painel/context";
import {
  getMediaLimits,
  linkLimitMessage,
  mediaLimitMessage,
} from "@/lib/painel/media-limits";
import { brasiliaDatePlus, setPendingFollowUp } from "@/lib/ai/follow-up";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import {
  clinicNameSchema,
  LIST_COLUMNS,
  closureSchema,
  hoursSchema,
  identitySchema,
  imageDescriptionSchema,
  knowledgeSchema,
  LIST_KINDS,
  LIST_LIMITS,
  listSchemas,
  pastConversationsSchema,
  profileSchema,
  rulesSchema,
  type ListItem,
  type ListKind,
} from "@/lib/painel/validation";

type Failure = { ok: false; error: string };
type ActionContext = Exclude<
  Awaited<ReturnType<typeof getActionContext>>,
  { error: string }
>;

function fail(error: string): Failure {
  return { ok: false, error };
}

/** Área do painel de cada lista (a mesma das políticas do banco, migração 0023). */
const LIST_AREAS: Record<ListKind, Area> = {
  faqs: "conhecimento",
  ai_questions: "roteiro",
  contact_reasons: "relatorios",
  services: "procedimentos",
  professionals: "profissionais",
  clinic_links: "conhecimento",
};

const invalid = () => fail("Confira os campos destacados.");
const saveError = (where: string, message: string) => {
  console.error(`[painel] ${where}:`, message);
  return fail("Não foi possível salvar agora. Tente de novo.");
};

/** Atualiza colunas de conteúdo da própria clínica (o RLS e o GRANT por coluna conferem de novo). */
async function updateClinic(
  area: Area | "owner",
  where: string,
  values: {
    name?: string;
    assistant_name?: string;
    tone?: string;
    business_info?: string;
    past_conversations?: string;
    behavior_rules?: string;
    conversation_timeout_hours?: number | null;
    work_days?: number[];
    work_hours_start?: string | null;
    work_hours_end?: string | null;
    works_on_holidays?: boolean;
    extra_closed_dates?: string;
    is_active?: boolean;
    whatsapp_ai_active?: boolean;
    instagram_ai_active?: boolean;
  },
  existing?: ActionContext,
): Promise<FormResult> {
  const ctx = existing ?? (await getActionContext(area));
  if ("error" in ctx) return fail(ctx.error);

  const { error } = await ctx.supabase
    .from("clinics")
    .update(values)
    .eq("id", ctx.clinic.id);
  if (error) return saveError(where, error.message);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Assistente
// ---------------------------------------------------------------------------------------------

export async function saveIdentity(input: unknown) {
  const parsed = identitySchema.safeParse(input);
  if (!parsed.success) return invalid();
  return updateClinic("assistente", "identidade", {
    assistant_name: parsed.data.assistantName,
    tone: parsed.data.tone,
  });
}

export async function saveKnowledge(input: unknown) {
  const parsed = knowledgeSchema.safeParse(input);
  if (!parsed.success) return invalid();
  return updateClinic("assistente", "informações", {
    business_info: parsed.data.businessInfo,
  });
}

export async function saveRules(input: unknown) {
  const parsed = rulesSchema.safeParse(input);
  if (!parsed.success) return invalid();
  return updateClinic("assistente", "regras", {
    behavior_rules: parsed.data.behaviorRules,
    conversation_timeout_hours: parsed.data.timeoutHours
      ? Number(parsed.data.timeoutHours)
      : null,
  });
}

export async function savePastConversations(input: unknown) {
  const parsed = pastConversationsSchema.safeParse(input);
  if (!parsed.success) return invalid();
  return updateClinic("conhecimento", "conversas anteriores", {
    past_conversations: parsed.data.pastConversations,
  });
}

/** Liga ou desliga a assistente em todos os canais (só depois que algum canal foi conectado). */
export async function setAssistantActive(active: boolean): Promise<FormResult> {
  const ctx = await getActionContext(["assistente", "whatsapp"]);
  if ("error" in ctx) return fail(ctx.error);

  if (active) {
    const [{ data }, { data: instagram }] = await Promise.all([
      ctx.supabase
        .from("clinics")
        .select("whatsapp_phone_number_id")
        .eq("id", ctx.clinic.id)
        .single(),
      ctx.supabase
        .from("instagram_accounts")
        .select("clinic_id")
        .eq("clinic_id", ctx.clinic.id)
        .eq("status", "ativo")
        .maybeSingle(),
    ]);
    if (!data?.whatsapp_phone_number_id && !instagram) {
      return fail(
        "Conecte o WhatsApp ou o Instagram da clínica antes de ligar a assistente.",
      );
    }
  }
  return updateClinic(
    "assistente",
    "ligar assistente",
    { is_active: Boolean(active) },
    ctx,
  );
}

/** Pausa ou religa a assistente só em um canal; o botão geral continua valendo para os dois. */
export async function setChannelAssistant(
  channel: unknown,
  active: boolean,
): Promise<FormResult> {
  if (channel !== "whatsapp" && channel !== "instagram") return invalid();
  const ctx = await getActionContext(["assistente", "whatsapp"]);
  if ("error" in ctx) return fail(ctx.error);
  return updateClinic(
    "assistente",
    `assistente no ${channel === "whatsapp" ? "WhatsApp" : "Instagram"}`,
    channel === "whatsapp"
      ? { whatsapp_ai_active: Boolean(active) }
      : { instagram_ai_active: Boolean(active) },
    ctx,
  );
}

// ---------------------------------------------------------------------------------------------
// Horários
// ---------------------------------------------------------------------------------------------

export async function saveHours(input: unknown): Promise<FormResult> {
  const parsed = hoursSchema.safeParse(input);
  if (!parsed.success) return invalid();
  const v = parsed.data;

  const ctx = await getActionContext("horarios");
  if ("error" in ctx) return fail(ctx.error);

  const { error } = await ctx.supabase
    .from("clinics")
    .update({
      work_days: [...new Set(v.workDays)].sort(),
      work_hours_start: v.start || null,
      work_hours_end: v.end || null,
      works_on_holidays: v.worksOnHolidays,
      extra_closed_dates: v.extraClosedDates,
    })
    .eq("id", ctx.clinic.id);
  if (error) return saveError("horários", error.message);
  refresh();
  return { ok: true };
}

/** Cadastra um dia (ou período) em que a clínica fecha. */
export async function addClosure(input: unknown): Promise<FormResult> {
  const parsed = closureSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Confira as datas.");
  }
  const v = parsed.data;
  const ctx = await getActionContext("horarios");
  if ("error" in ctx) return fail(ctx.error);
  const { error } = await ctx.supabase.from("clinic_closures").insert({
    clinic_id: ctx.clinic.id,
    starts_on: v.start,
    ends_on: v.end || v.start,
    note: v.note,
  });
  if (error) return saveError("dia fechado", error.message);
  refresh();
  return { ok: true };
}

/** Tira um dia (ou período) fechado. */
export async function removeClosure(id: unknown): Promise<FormResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return invalid();
  const ctx = await getActionContext("horarios");
  if ("error" in ctx) return fail(ctx.error);
  const { error } = await ctx.supabase
    .from("clinic_closures")
    .delete()
    .eq("id", parsed.data)
    .eq("clinic_id", ctx.clinic.id);
  if (error) return saveError("dia fechado", error.message);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Listas: FAQs, perguntas da IA, motivos de contato, procedimentos e profissionais
// ---------------------------------------------------------------------------------------------

const kindSchema = z.enum(LIST_KINDS as [ListKind, ...ListKind[]]);
const idSchema = z.uuid();

export type ListResult = { ok: true; item: ListItem } | Failure;

/**
 * As cinco listas têm a mesma forma (id, clinic_id, sort_order e os campos do schema), então
 * usamos uma só consulta, tipada como "faqs"; o Zod garante que só vão as colunas certas.
 */
function listTable(supabase: SupabaseClient<Database>, kind: ListKind) {
  return supabase.from(kind as "faqs");
}

/** Cria (id = null) ou altera um item de uma lista. */
export async function saveListItem(
  kind: ListKind,
  id: string | null,
  input: unknown,
): Promise<ListResult> {
  if (!kindSchema.safeParse(kind).success) return invalid();
  if (id !== null && !idSchema.safeParse(id).success) return invalid();
  const parsed = listSchemas[kind].safeParse(input);
  if (!parsed.success) return invalid();

  const ctx = await getActionContext(LIST_AREAS[kind]);
  if ("error" in ctx) return { ok: false, error: ctx.error };
  const table = listTable(ctx.supabase, kind);
  const values = parsed.data as unknown as { question: string; answer: string };

  // Procedimento: a avaliação exigida precisa ser uma avaliação desta clínica (e não ele mesmo).
  if (kind === "services") {
    const service = parsed.data as unknown as {
      kind: string;
      required_evaluation_id: string | null;
    };
    if (service.kind !== "procedimento") service.required_evaluation_id = null;
    if (service.required_evaluation_id) {
      const { data: evaluation } = await ctx.supabase
        .from("services")
        .select("id")
        .eq("id", service.required_evaluation_id)
        .eq("clinic_id", ctx.clinic.id)
        .eq("kind", "avaliacao")
        .maybeSingle();
      if (!evaluation || evaluation.id === id)
        return { ok: false, error: "Escolha uma avaliação da lista." };
    }
  }

  if (id) {
    const { data, error } = await table
      .update(values)
      .eq("id", id)
      .eq("clinic_id", ctx.clinic.id)
      .select(LIST_COLUMNS[kind])
      .maybeSingle();
    if (error) return saveError(kind, error.message);
    if (!data) return { ok: false, error: "Este item não existe mais." };
    refresh();
    return { ok: true, item: data as unknown as ListItem };
  }

  const { data: last, count } = await listTable(ctx.supabase, kind)
    .select("sort_order", { count: "exact" })
    .eq("clinic_id", ctx.clinic.id)
    .order("sort_order", { ascending: false })
    .limit(1);
  if ((count ?? 0) >= LIST_LIMITS[kind]) {
    return {
      ok: false,
      error: `Esta lista aceita até ${LIST_LIMITS[kind]} itens.`,
    };
  }
  // Links: o limite é o desta clínica, definido pela equipe LumenzIA (o banco confere de novo).
  if (kind === "clinic_links") {
    const limit = (await getMediaLimits(ctx.supabase, ctx.clinic.id)).link;
    if ((count ?? 0) >= limit)
      return { ok: false, error: linkLimitMessage(limit) };
  }

  const { data, error } = await table
    .insert({
      ...values,
      clinic_id: ctx.clinic.id,
      sort_order: (last?.[0]?.sort_order ?? -1) + 1,
    })
    .select(LIST_COLUMNS[kind])
    .single();
  if (error?.hint === "media_limit") {
    const limit = (await getMediaLimits(ctx.supabase, ctx.clinic.id)).link;
    return { ok: false, error: linkLimitMessage(limit) };
  }
  if (error) return saveError(kind, error.message);
  refresh();
  return { ok: true, item: data as unknown as ListItem };
}

export async function deleteListItem(
  kind: ListKind,
  id: string,
): Promise<FormResult> {
  if (!kindSchema.safeParse(kind).success || !idSchema.safeParse(id).success)
    return invalid();
  const ctx = await getActionContext(LIST_AREAS[kind]);
  if ("error" in ctx) return fail(ctx.error);

  const { error } = await listTable(ctx.supabase, kind)
    .delete()
    .eq("id", id)
    .eq("clinic_id", ctx.clinic.id);
  if (error) return saveError(`apagar ${kind}`, error.message);
  refresh();
  return { ok: true };
}

/** Grava a nova ordem depois de arrastar (ids na ordem em que aparecem na tela). */
export async function reorderList(
  kind: ListKind,
  ids: string[],
): Promise<FormResult> {
  const parsed = z
    .object({ kind: kindSchema, ids: z.array(idSchema).max(200) })
    .safeParse({ kind, ids });
  if (!parsed.success) return invalid();

  const ctx = await getActionContext(LIST_AREAS[kind]);
  if ("error" in ctx) return fail(ctx.error);

  const results = await Promise.all(
    parsed.data.ids.map((itemId, index) =>
      listTable(ctx.supabase, kind)
        .update({ sort_order: index })
        .eq("id", itemId)
        .eq("clinic_id", ctx.clinic.id),
    ),
  );
  const error = results.find((r) => r.error)?.error;
  if (error) return saveError(`ordem ${kind}`, error.message);
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Fotos (o navegador envia o arquivo direto para o Storage; aqui só registramos)
// ---------------------------------------------------------------------------------------------

export type ImageResult =
  | {
      ok: true;
      image: {
        id: string;
        storage_path: string;
        description: string;
        album: string;
        kind: string;
      };
    }
  | Failure;

export async function createImage(input: {
  storagePath: string;
  originalName: string;
  description: string;
  album?: string;
  kind?: "foto" | "video";
}): Promise<ImageResult> {
  const kind = input.kind === "video" ? "video" : "foto";
  const label = kind === "video" ? "o vídeo" : "a foto";
  const parsed = imageDescriptionSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: `Descreva quando enviar ${label}.` };

  const ctx = await getActionContext("conhecimento");
  if ("error" in ctx) return { ok: false, error: ctx.error };

  // Só aceita arquivos na pasta da própria clínica, com o nome gerado pelo painel.
  const ext = kind === "video" ? "mp4" : "jpg";
  const pathPattern = new RegExp(`^${ctx.clinic.id}/[0-9a-f-]{36}\\.${ext}$`);
  if (!pathPattern.test(input.storagePath))
    return { ok: false, error: "Arquivo inválido." };

  const removeFile = () =>
    ctx.supabase.storage.from("clinic-images").remove([input.storagePath]);
  const limits = await getMediaLimits(ctx.supabase, ctx.clinic.id);
  const limit = kind === "video" ? limits.video : limits.photo;
  const tooMany = () => ({
    ok: false as const,
    error: mediaLimitMessage(kind, limit),
  });

  const { count } = await ctx.supabase
    .from("images")
    .select("id", { count: "exact", head: true })
    .eq("clinic_id", ctx.clinic.id)
    .eq("kind", kind);
  if ((count ?? 0) >= limit) {
    await removeFile();
    return tooMany();
  }

  const { data, error } = await ctx.supabase
    .from("images")
    .insert({
      clinic_id: ctx.clinic.id,
      storage_path: input.storagePath,
      original_name: String(input.originalName ?? "").slice(0, 200),
      description: parsed.data.description,
      // Vídeo vai sempre sozinho.
      album: kind === "video" ? "" : parsed.data.album,
      kind,
    })
    .select("id, storage_path, description, album, kind")
    .single();
  if (error) {
    await removeFile();
    if (error.hint === "media_limit") return tooMany();
    console.error("[painel] foto/vídeo:", error.message);
    return { ok: false, error: `Não foi possível salvar ${label}.` };
  }
  refresh();
  return { ok: true, image: data };
}

export async function updateImageDescription(
  id: string,
  input: unknown,
): Promise<FormResult> {
  const parsed = imageDescriptionSchema.safeParse(input);
  if (!parsed.success || !idSchema.safeParse(id).success) return invalid();
  const ctx = await getActionContext("conhecimento");
  if ("error" in ctx) return fail(ctx.error);

  const { data: current } = await ctx.supabase
    .from("images")
    .select("kind")
    .eq("id", id)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle();
  const { error } = await ctx.supabase
    .from("images")
    .update({
      description: parsed.data.description,
      album: current?.kind === "video" ? "" : parsed.data.album,
    })
    .eq("id", id)
    .eq("clinic_id", ctx.clinic.id);
  if (error) return saveError("descrição da foto", error.message);
  refresh();
  return { ok: true };
}

export async function deleteImage(id: string): Promise<FormResult> {
  if (!idSchema.safeParse(id).success) return invalid();
  const ctx = await getActionContext("conhecimento");
  if ("error" in ctx) return fail(ctx.error);

  const { data, error } = await ctx.supabase
    .from("images")
    .delete()
    .eq("id", id)
    .eq("clinic_id", ctx.clinic.id)
    .select("storage_path")
    .maybeSingle();
  if (error) return saveError("apagar foto", error.message);
  if (data) {
    const { error: storageError } = await ctx.supabase.storage
      .from("clinic-images")
      .remove([data.storage_path]);
    if (storageError)
      console.error("[painel] arquivo da foto:", storageError.message);
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Conta
// ---------------------------------------------------------------------------------------------

export async function saveProfile(input: unknown): Promise<FormResult> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return invalid();
  const ctx = await getActionContext();
  if ("error" in ctx) return fail(ctx.error);

  // Sempre com o código do país: "(13) 99703-3517" vira "5513997033517"; "+1 ..." fica como veio.
  const phone = parsed.data.phone.trim()
    ? normalizeTypedPhone(parsed.data.phone)
    : null;
  const { error } = await ctx.supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName, phone })
    .eq("id", ctx.user.id);
  if (error) return saveError("perfil", error.message);
  refresh();
  return { ok: true };
}

export async function saveClinicName(input: unknown): Promise<FormResult> {
  const parsed = clinicNameSchema.safeParse(input);
  if (!parsed.success) return invalid();
  const ctx = await getActionContext("owner");
  if ("error" in ctx) return fail(ctx.error);
  return updateClinic(
    "owner",
    "nome da clínica",
    { name: parsed.data.name },
    ctx,
  );
}

export async function changePassword(input: unknown): Promise<FormResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return invalid();
  const ctx = await getActionContext();
  if ("error" in ctx) return fail(ctx.error);

  const { error } = await ctx.supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error) {
    if (error.code === "same_password")
      return fail("A nova senha precisa ser diferente da atual.");
    if (error.code === "weak_password")
      return fail("Senha fraca: misture letras e números.");
    if (error.code === "reauthentication_needed")
      return fail(
        "Por segurança, saia e entre de novo antes de trocar a senha.",
      );
    return saveError("senha", `${error.code} ${error.message}`);
  }
  return { ok: true };
}

/** A dona escolhe se recebe o resumo semanal da clínica por e-mail (toda segunda de manhã). */
export async function setWeeklySummary(on: boolean): Promise<FormResult> {
  const ctx = await getActionContext("owner");
  if ("error" in ctx) return fail(ctx.error);
  // Cada pessoa só muda a própria escolha; a tabela de membros não aceita escrita do navegador.
  const { error } = await createAdminClient()
    .from("clinic_members")
    .update({ weekly_summary: Boolean(on) })
    .eq("clinic_id", ctx.clinic.id)
    .eq("user_id", ctx.user.id);
  if (error) {
    console.error("[painel] resumo semanal:", error.message);
    return fail("Não foi possível salvar. Tente de novo.");
  }
  refresh();
  return { ok: true };
}

const attendanceSchema = z.object({
  id: z.number().int().positive(),
  value: z.enum(["compareceu", "faltou"]).nullable(),
});

/**
 * Marca se a pessoa veio ao horário (só horários que já começaram). "Faltou" agenda uma retomada
 * para o dia seguinte, para remarcar; ela aparece em Retomadas e pode ser cancelada lá.
 */
export async function markAttendance(
  input: unknown,
): Promise<{ ok: true; message: string } | Failure> {
  const parsed = attendanceSchema.safeParse(input);
  if (!parsed.success) return fail("Agendamento inválido.");
  const ctx = await getActionContext(["agenda", "conversas", "funil"]);
  if ("error" in ctx) return fail(ctx.error);
  const { id, value } = parsed.data;

  const admin = createAdminClient();
  const { data: appt } = await admin
    .from("appointments")
    .select(
      "id, status, starts_at, contact_id, procedure_name, conversation_id",
    )
    .eq("id", id)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle();
  if (!appt) return fail("Agendamento não encontrado.");
  if (appt.status === "cancelado") return fail("Este horário foi cancelado.");
  if (Date.parse(appt.starts_at) > Date.now())
    return fail("Dá para marcar a presença depois que o horário começar.");

  try {
    await admin
      .from("appointments")
      .update({
        attendance: value,
        attendance_marked_at: value ? new Date().toISOString() : null,
        // Quem veio passa a "concluído" na hora (e o funil anda para "Compareceu").
        ...(value === "compareceu" ? { status: "concluido" as const } : {}),
      })
      .eq("id", id)
      .throwOnError();
    await admin
      .from("appointment_log")
      .update({ attendance: value })
      .eq("appointment_id", id)
      .throwOnError();
  } catch (e) {
    console.error("[painel] presença:", (e as Error).message);
    return fail("Não foi possível salvar. Tente de novo.");
  }

  let message =
    value === "compareceu"
      ? "Presença marcada."
      : value === "faltou"
        ? "Falta marcada."
        : "Marcação desfeita.";
  if (value === "faltou" && appt.contact_id) {
    try {
      await setPendingFollowUp(admin, {
        clinicId: ctx.clinic.id,
        contactId: appt.contact_id,
        conversationId: appt.conversation_id,
        date: brasiliaDatePlus(1),
        source: "manual",
        reason: appt.procedure_name || "o seu horário",
        note: "Faltou ao horário: oferecer para remarcar.",
        createdBy: ctx.user.id,
      });
      message =
        "Falta marcada. Amanhã a assistente chama a pessoa para remarcar (dá para cancelar em Retomadas).";
    } catch (e) {
      console.error("[painel] retomada da falta:", (e as Error).message);
    }
  }
  refresh();
  return { ok: true, message };
}

const pushSchema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({
    p256dh: z.string().min(10).max(200),
    auth: z.string().min(8).max(100),
  }),
});

/** Este aparelho passa a receber os avisos do painel (paciente esperando, cota...). */
export async function savePushSubscription(
  input: unknown,
): Promise<FormResult> {
  const parsed = pushSchema.safeParse(input);
  if (!parsed.success) return fail("Não foi possível ativar neste aparelho.");
  const ctx = await getActionContext();
  if ("error" in ctx) return fail(ctx.error);
  const { endpoint, keys } = parsed.data;
  const { error } = await createAdminClient().from("push_subscriptions").upsert(
    {
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      user_id: ctx.user.id,
      clinic_id: ctx.clinic.id,
    },
    { onConflict: "endpoint" },
  );
  if (error) {
    console.error("[push] salvar:", error.message);
    return fail("Não foi possível ativar neste aparelho.");
  }
  return { ok: true };
}

/** Para de mandar avisos para este aparelho. */
export async function removePushSubscription(
  endpoint: unknown,
): Promise<FormResult> {
  const parsed = z.url().max(1000).safeParse(endpoint);
  if (!parsed.success) return { ok: true };
  const ctx = await getActionContext();
  if ("error" in ctx) return fail(ctx.error);
  await createAdminClient()
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", parsed.data)
    .eq("user_id", ctx.user.id);
  return { ok: true };
}
