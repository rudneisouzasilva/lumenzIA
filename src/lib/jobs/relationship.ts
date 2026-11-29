import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  pickActiveSubscription,
  type SubscriptionRow,
} from "@/lib/billing/subscription";
import { isoDateInBrasilia } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import type { Sender } from "@/lib/whatsapp/client";
import { getClinicSender } from "@/lib/whatsapp/sender";
import { sendTemplateMessage, templateFor } from "@/lib/whatsapp/templates";

import { deadline } from "./cron";

type Admin = SupabaseClient<Database>;
type Template = { name: string; language: string; body: string };

const HOUR = 3_600_000;
const DEFAULT_BIRTHDAY_LINE = "Que o seu novo ano seja cheio de alegria.";

/**
 * Relacionamento com o paciente, uma vez por dia (09:00 em Brasília, pelo pg_cron):
 *  - pós-atendimento: quem teve horário entre 12 e 36 horas atrás (e não faltou) recebe a pergunta
 *    "como foi?"; a nota é tratada em src/lib/whatsapp/feedback.ts;
 *  - aniversário: parabéns para quem faz aniversário hoje, uma vez por ano.
 * Só para clínicas que ligaram cada um em "Lembretes e avisos", com assinatura em dia, WhatsApp
 * conectado e a mensagem pronta aprovada. Nunca para quem pediu para não receber mensagens.
 */
export async function runRelationship(budgetMs: number) {
  const admin = createAdminClient();
  const hasTime = deadline(budgetMs);
  const { data: clinics } = await admin
    .from("clinics")
    .select(
      "id, name, feedback_enabled, google_review_url, birthday_enabled, birthday_message",
    )
    .or("feedback_enabled.eq.true,birthday_enabled.eq.true")
    .throwOnError();

  const counts = { feedback: 0, birthday: 0, skipped: 0, failed: 0 };
  for (const clinic of clinics ?? []) {
    if (!hasTime()) break;
    try {
      const ready = await prepare(admin, clinic.id);
      if (!ready) {
        counts.skipped++;
        continue;
      }
      if (clinic.feedback_enabled && clinic.google_review_url) {
        const template = await templateFor(admin, clinic.id, "pos_atendimento");
        if (template)
          counts.feedback += await sendFeedback(
            admin,
            clinic,
            ready,
            template,
            hasTime,
          );
      }
      if (clinic.birthday_enabled) {
        const template = await templateFor(admin, clinic.id, "aniversario");
        if (template)
          counts.birthday += await sendBirthdays(
            admin,
            clinic,
            ready,
            template,
            hasTime,
          );
      }
    } catch (e) {
      counts.failed++;
      console.error("[relacionamento]", clinic.id, (e as Error).message);
    }
  }
  return counts;
}

async function prepare(admin: Admin, clinicId: string) {
  const { data: subs } = await admin
    .from("subscriptions")
    .select("*, plans(code, name, message_quota)")
    .eq("clinic_id", clinicId)
    .order("created_at", { ascending: false })
    .limit(10)
    .throwOnError();
  if (!pickActiveSubscription(subs as SubscriptionRow[])) return null;
  return getClinicSender(admin, clinicId);
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || "tudo bem";

/** Guarda a mensagem enviada numa conversa nova: a resposta da pessoa cai nela. */
async function recordSent(
  admin: Admin,
  clinicId: string,
  phone: string,
  text: string,
) {
  const now = new Date().toISOString();
  const { data: conversation } = await admin
    .from("conversations")
    .insert({
      clinic_id: clinicId,
      contact_phone: phone,
      attendance_state: "ia",
      last_message_at: now,
    })
    .select("id")
    .single()
    .throwOnError();
  await admin
    .from("messages")
    .insert({
      clinic_id: clinicId,
      conversation_id: conversation.id,
      contact_phone: phone,
      role: "model",
      origin: "template",
      content: text,
    })
    .throwOnError();
}

async function sendFeedback(
  admin: Admin,
  clinic: { id: string; name: string },
  sender: Sender,
  template: Template,
  hasTime: () => boolean,
) {
  const now = Date.now();
  const { data: due } = await admin
    .from("appointments")
    .select(
      "id, contact_phone, patient_name, procedure_name, contacts(opted_out_at)",
    )
    .eq("clinic_id", clinic.id)
    .neq("status", "cancelado")
    .or("attendance.is.null,attendance.eq.compareceu")
    .is("feedback_requested_at", null)
    .gte("starts_at", new Date(now - 36 * HOUR).toISOString())
    .lte("starts_at", new Date(now - 12 * HOUR).toISOString())
    .limit(100)
    .throwOnError();

  let sent = 0;
  const seen = new Set<string>();
  for (const appt of due ?? []) {
    if (!hasTime()) break;
    // Dois horários da mesma pessoa no mesmo dia: uma pergunta só.
    if (!appt.contact_phone || seen.has(appt.contact_phone)) continue;
    seen.add(appt.contact_phone);
    if (appt.contacts?.opted_out_at) continue;

    const { data: claimed } = await admin
      .from("appointments")
      .update({ feedback_requested_at: new Date().toISOString() })
      .eq("id", appt.id)
      .is("feedback_requested_at", null)
      .select("id")
      .throwOnError();
    if (!claimed.length) continue;
    try {
      const text = await sendTemplateMessage(
        sender,
        appt.contact_phone,
        template,
        [
          firstName(appt.patient_name),
          appt.procedure_name || "consulta",
          clinic.name,
        ],
      );
      await recordSent(
        admin,
        clinic.id,
        appt.contact_phone,
        text || `Mensagem pronta "${template.name}" enviada.`,
      );
      sent++;
    } catch (e) {
      console.error(
        `[relacionamento] pós-atendimento ${appt.id}:`,
        (e as Error).message,
      );
    }
  }
  return sent;
}

/**
 * Dias (MM-DD) cujos aniversários caem hoje. Quem nasceu em 29/02 comemora em 01/03 nos anos que
 * não são bissextos (como conta o Código Civil, art. 132, § 3º).
 */
export function birthdayKeys(today: string) {
  const year = Number(today.slice(0, 4));
  const day = today.slice(5);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return day === "03-01" && !leap ? [day, "02-29"] : [day];
}

async function sendBirthdays(
  admin: Admin,
  clinic: { id: string; name: string; birthday_message: string },
  sender: Sender,
  template: Template,
  hasTime: () => boolean,
) {
  const today = isoDateInBrasilia();
  const year = Number(today.slice(0, 4));
  const contacts = [];
  for (const day of birthdayKeys(today)) {
    const { data } = await admin
      .from("contacts")
      .select("id, phone, name, whatsapp_name, birthday_sent_year")
      .eq("clinic_id", clinic.id)
      .is("opted_out_at", null)
      .not("phone", "is", null)
      .like("patient_data->>data_nascimento", `%-${day}`)
      .limit(200)
      .throwOnError();
    contacts.push(...data);
  }

  let sent = 0;
  for (const c of contacts) {
    if (!hasTime()) break;
    if (c.birthday_sent_year === year || !c.phone) continue;
    const { data: claimed } = await admin
      .from("contacts")
      .update({ birthday_sent_year: year })
      .eq("id", c.id)
      .or(`birthday_sent_year.is.null,birthday_sent_year.neq.${year}`)
      .select("id")
      .throwOnError();
    if (!claimed.length) continue;
    try {
      const text = await sendTemplateMessage(sender, c.phone, template, [
        firstName(c.name || c.whatsapp_name),
        clinic.name,
        clinic.birthday_message.trim() || DEFAULT_BIRTHDAY_LINE,
      ]);
      await recordSent(
        admin,
        clinic.id,
        c.phone,
        text || `Mensagem pronta "${template.name}" enviada.`,
      );
      sent++;
    } catch (e) {
      console.error(
        `[relacionamento] aniversário ${c.id}:`,
        (e as Error).message,
      );
    }
  }
  return sent;
}
