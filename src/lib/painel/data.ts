import "server-only";

import { publicImageUrl } from "@/lib/storage";
import type { TemplatePurpose } from "@/lib/whatsapp/template-pack";

import { getPanelContext } from "./context";
import { LIST_COLUMNS, type ListItem, type ListKind } from "./validation";

/** Itens de uma lista da clínica, na ordem definida pela própria clínica. */
export async function getListItems(kind: ListKind): Promise<ListItem[]> {
  const { supabase, clinic } = await getPanelContext();
  const { data, error } = await supabase
    .from(kind as "faqs")
    .select(LIST_COLUMNS[kind])
    .eq("clinic_id", clinic.id)
    .order("sort_order")
    .order("id");
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as ListItem[];
}

/** Dados da clínica que as telas de configuração usam. */
export async function getClinicSettings() {
  const { supabase, clinic } = await getPanelContext();
  const { data, error } = await supabase
    .from("clinics")
    .select(
      "name, assistant_name, tone, business_info, past_conversations, behavior_rules, is_active, whatsapp_ai_active, instagram_ai_active, conversation_timeout_hours, work_days, work_hours_start, work_hours_end, works_on_holidays, extra_closed_dates, recess_start, recess_end, recess_note, whatsapp_phone_number_id",
    )
    .eq("id", clinic.id)
    .single();
  if (error) throw new Error(error.message);
  return data;
}

/** Horários no formato do formulário ("08:00", sem segundos). */
export async function getHours() {
  const settings = await getClinicSettings();
  return {
    workDays: settings.work_days,
    start: settings.work_hours_start?.slice(0, 5) ?? "",
    end: settings.work_hours_end?.slice(0, 5) ?? "",
    worksOnHolidays: settings.works_on_holidays,
    extraClosedDates: settings.extra_closed_dates,
    recessOn: Boolean(settings.recess_start && settings.recess_end),
    recessStart: settings.recess_start ?? "",
    recessEnd: settings.recess_end ?? "",
    recessNote: settings.recess_note,
  };
}

/**
 * Os agendamentos que já estavam marcados dentro do recesso (de hoje em diante): a clínica precisa
 * remarcar. Só os que a LumenzIA conhece (feitos pela assistente ou na agenda do painel).
 */
export async function getRecessConflicts() {
  const { supabase, clinic } = await getPanelContext();
  const { data: settings } = await supabase
    .from("clinics")
    .select("recess_start, recess_end, recess_note")
    .eq("id", clinic.id)
    .single()
    .throwOnError();
  if (!settings.recess_start || !settings.recess_end) return null;
  // Os dias são de Brasília (-03:00).
  const from = new Date(
    Math.max(Date.parse(`${settings.recess_start}T00:00:00-03:00`), Date.now()),
  );
  const to = new Date(`${settings.recess_end}T23:59:59-03:00`);
  if (to.getTime() < Date.now()) return null;
  const { data } = await supabase
    .from("appointments")
    .select("id, starts_at, patient_name, procedure_name, professional_name")
    .eq("clinic_id", clinic.id)
    .eq("status", "agendado")
    .gte("starts_at", from.toISOString())
    .lte("starts_at", to.toISOString())
    .order("starts_at")
    .limit(50)
    .throwOnError();
  return {
    start: settings.recess_start,
    end: settings.recess_end,
    appointments: data,
  };
}

/** O que a caixa de entrada precisa (a tela Conversas e a janela flutuante do chat). */
export async function getInboxData() {
  const [{ supabase, clinic }, settings] = await Promise.all([
    getPanelContext(),
    getClinicSettings(),
  ]);
  const [{ data: images }, { data: templates }, { data: instagram }] =
    await Promise.all([
      supabase
        .from("images")
        .select("id, storage_path, description")
        .eq("clinic_id", clinic.id)
        .eq("kind", "foto") // a equipe manda só fotos pela conversa
        .order("created_at"),
      supabase
        .from("message_templates")
        .select("id, purpose, name, body")
        .eq("clinic_id", clinic.id)
        .eq("status", "APPROVED")
        .neq("category", "AUTHENTICATION")
        .neq("purpose", "aviso_equipe")
        .order("created_at"),
      supabase
        .from("instagram_accounts")
        .select("status")
        .eq("clinic_id", clinic.id)
        .maybeSingle(),
    ]);
  return {
    clinicId: clinic.id,
    whatsappConnected: Boolean(settings.whatsapp_phone_number_id),
    instagramConnected: instagram?.status === "ativo",
    images: (images ?? []).map((img) => ({
      id: img.id,
      url: publicImageUrl(img.storage_path),
      description: img.description,
    })),
    templates: (templates ?? []).map((t) => ({
      ...t,
      purpose: t.purpose as TemplatePurpose,
    })),
    clinic: { name: settings.name, assistantName: settings.assistant_name },
  };
}
