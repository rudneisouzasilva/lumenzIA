import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  pickActiveSubscription,
  type SubscriptionRow,
} from "@/lib/billing/subscription";
import { emailConfigured, sendEmail } from "@/lib/notifications/email";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

import { deadline } from "./cron";

type Admin = SupabaseClient<Database>;

const DAY = 86_400_000;

/**
 * Resumo semanal por e-mail para a dona (segunda de manhã, pelo pg_cron): o que a assistente fez
 * nos últimos 7 dias e o que espera a equipe. Só números e nomes de procedimentos, nunca dados de
 * paciente. Vai só para quem é dona, tem a assinatura em dia e não desligou em "Minha conta".
 */
export async function runWeeklySummary(budgetMs: number) {
  if (!emailConfigured()) return { skipped: "e-mail não configurado" };
  const admin = createAdminClient();
  const hasTime = deadline(budgetMs);

  const { data: owners } = await admin
    .from("clinic_members")
    .select("clinic_id, user_id")
    .eq("role", "owner")
    .eq("weekly_summary", true)
    .throwOnError();

  let sent = 0;
  let skipped = 0;
  for (const owner of owners ?? []) {
    if (!hasTime()) break;
    try {
      // A tarefa roda mais de uma vez na segunda: quem já recebeu nesta semana fica de fora.
      const { data: claimed } = await admin
        .from("clinic_members")
        .update({ weekly_summary_sent_at: new Date().toISOString() })
        .eq("clinic_id", owner.clinic_id)
        .eq("user_id", owner.user_id)
        .or(
          `weekly_summary_sent_at.is.null,weekly_summary_sent_at.lt.${new Date(Date.now() - 5 * DAY).toISOString()}`,
        )
        .select("user_id")
        .throwOnError();
      if (!claimed.length) continue;
      const ok = await sendClinicSummary(admin, owner.clinic_id, owner.user_id);
      if (ok) sent++;
      else skipped++;
    } catch (e) {
      skipped++;
      console.error("[resumo]", owner.clinic_id, (e as Error).message);
      // Não saiu: a próxima rodada da manhã tenta de novo.
      await admin
        .from("clinic_members")
        .update({ weekly_summary_sent_at: null })
        .eq("clinic_id", owner.clinic_id)
        .eq("user_id", owner.user_id);
    }
  }
  return { sent, skipped };
}

export type WeeklyStats = {
  conversations: number;
  aiReplies: number;
  aiBookings: number;
  handedToTeam: number;
  waitingTeam: number;
  nextWeekAppointments: number;
  toFollowUp: number;
  quotaUsed: number;
  quota: number;
};

async function sendClinicSummary(
  admin: Admin,
  clinicId: string,
  userId: string,
) {
  const [{ data: clinic }, { data: subs }, { data: user }] = await Promise.all([
    admin.from("clinics").select("name").eq("id", clinicId).maybeSingle(),
    admin
      .from("subscriptions")
      .select("*, plans(code, name, message_quota)")
      .eq("clinic_id", clinicId)
      .order("created_at", { ascending: false })
      .limit(10),
    admin.auth.admin.getUserById(userId),
  ]);
  const sub = pickActiveSubscription((subs ?? []) as SubscriptionRow[]);
  const email = user?.user?.email;
  if (!clinic || !sub || !email) return false;

  const stats = await weeklyStats(admin, clinicId, sub);
  const firstName =
    String(user.user?.user_metadata?.full_name ?? "").split(" ")[0] || "Olá";
  await sendEmail({
    to: email,
    subject: `A semana da ${clinic.name} com a LumenzIA`,
    text: summaryText(clinic.name, firstName, stats),
  });
  return true;
}

export async function weeklyStats(
  admin: Admin,
  clinicId: string,
  sub: SubscriptionRow,
): Promise<WeeklyStats> {
  const now = Date.now();
  const since = new Date(now - 7 * DAY).toISOString();
  const nextWeek = new Date(now + 7 * DAY).toISOString();
  const count = { count: "exact" as const, head: true };

  const [conv, replies, bookings, handed, waiting, upcoming, follow] =
    await Promise.all([
      admin
        .from("conversations")
        .select("id", count)
        .eq("clinic_id", clinicId)
        .eq("imported", false)
        .gte("started_at", since),
      admin
        .from("messages")
        .select("id", count)
        .eq("clinic_id", clinicId)
        .eq("role", "model")
        .eq("origin", "whatsapp")
        .gte("created_at", since),
      admin
        .from("appointments")
        .select("id", count)
        .eq("clinic_id", clinicId)
        .eq("source", "ia")
        .neq("status", "cancelado")
        .gte("created_at", since),
      admin
        .from("conversations")
        .select("id", count)
        .eq("clinic_id", clinicId)
        .gte("needs_human_at", since),
      admin
        .from("conversations")
        .select("id", count)
        .eq("clinic_id", clinicId)
        .eq("attendance_state", "pendente"),
      admin
        .from("appointments")
        .select("id", count)
        .eq("clinic_id", clinicId)
        .eq("status", "agendado")
        .gte("starts_at", new Date(now).toISOString())
        .lt("starts_at", nextWeek),
      admin.rpc("potential_contacts", { p_clinic_id: clinicId, p_limit: 100 }),
    ]);

  return {
    conversations: conv.count ?? 0,
    aiReplies: replies.count ?? 0,
    aiBookings: bookings.count ?? 0,
    handedToTeam: handed.count ?? 0,
    waitingTeam: waiting.count ?? 0,
    nextWeekAppointments: upcoming.count ?? 0,
    toFollowUp: follow.data?.length ?? 0,
    quotaUsed: sub.messages_used_this_period,
    quota: sub.plans?.message_quota ?? 0,
  };
}

const n = (v: number) => v.toLocaleString("pt-BR");
const plural = (v: number, one: string, many: string) =>
  `${n(v)} ${v === 1 ? one : many}`;

export function summaryText(
  clinicName: string,
  firstName: string,
  s: WeeklyStats,
) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  const link = (path: string) => (appUrl ? `${appUrl}${path}` : path);
  const percent = s.quota ? Math.round((s.quotaUsed / s.quota) * 100) : 0;

  const lines = [
    `${firstName}, aqui está a semana da ${clinicName} (últimos 7 dias).`,
    "",
    "O QUE A ASSISTENTE FEZ",
    `• ${plural(s.conversations, "conversa nova", "conversas novas")}`,
    `• ${plural(s.aiReplies, "resposta enviada", "respostas enviadas")} pela assistente`,
    `• ${plural(s.aiBookings, "horário marcado", "horários marcados")} pela assistente`,
    `• ${plural(s.handedToTeam, "conversa passada", "conversas passadas")} para a equipe`,
    "",
    "PARA A EQUIPE",
    s.waitingTeam
      ? `• ${plural(s.waitingTeam, "pessoa esperando", "pessoas esperando")} resposta agora: ${link("/painel/atendimento")}`
      : "• Ninguém esperando resposta da equipe agora.",
    `• ${plural(s.nextWeekAppointments, "horário marcado", "horários marcados")} para os próximos 7 dias`,
    s.toFollowUp
      ? `• ${plural(s.toFollowUp, "pessoa mostrou", "pessoas mostraram")} interesse e não agendou. Vale retomar: ${link("/painel/oportunidades")}`
      : null,
    "",
    "PLANO",
    `• ${n(s.quotaUsed)} de ${n(s.quota)} respostas da IA usadas neste ciclo (${percent}%).`,
    percent >= 80
      ? `• Está perto do limite. Para a assistente não parar, troque de plano: ${link("/assinatura#trocar-plano")}`
      : null,
    "",
    `Painel: ${link("/painel")}`,
    "",
    "Para não receber mais este resumo, desligue em Minha conta, no painel.",
  ];
  return lines.filter((l) => l !== null).join("\n");
}
