import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { phoneVariants } from "@/lib/format";
import type { Database } from "@/lib/supabase/database.types";

import { sendText, type Sender } from "./client";

type Admin = SupabaseClient<Database>;

/** "5", "nota 4", "5!", "5 ⭐": a resposta à pergunta do pós-atendimento. */
const SCORE = /^\s*(?:nota\s*)?([1-5])\s*(?:[!.⭐️]|estrelas?)*\s*$/iu;

/** Quantos dias depois da pergunta uma nota ainda vale como resposta. */
const ANSWER_DAYS = 3;

/**
 * Se a mensagem é a nota do pós-atendimento (pergunta enviada nos últimos dias e ainda sem nota),
 * grava, responde e devolve a nota; senão devolve null e a conversa segue com a assistente.
 * Nota 4 ou 5 recebe o link de avaliação do Google; 1 a 3 é chamada a equipe (quem chama
 * escalateToStaff é o inbound).
 */
export async function handleFeedbackReply(
  admin: Admin,
  clinicId: string,
  sender: Sender | null,
  conversationId: number,
  from: string,
  body: string,
): Promise<number | null> {
  const match = SCORE.exec(body);
  if (!match) return null;
  const score = Number(match[1]);

  const since = new Date(Date.now() - ANSWER_DAYS * 86_400_000).toISOString();
  const { data: appt } = await admin
    .from("appointments")
    .select("id")
    .eq("clinic_id", clinicId)
    .in("contact_phone", phoneVariants(from))
    .gte("feedback_requested_at", since)
    .is("feedback_score", null)
    .order("feedback_requested_at", { ascending: false })
    .limit(1)
    .maybeSingle()
    .throwOnError();
  if (!appt) return null;

  const { data: claimed } = await admin
    .from("appointments")
    .update({ feedback_score: score })
    .eq("id", appt.id)
    .is("feedback_score", null)
    .select("id")
    .throwOnError();
  if (!claimed.length) return null;
  await admin
    .from("appointment_log")
    .update({ feedback_score: score })
    .eq("appointment_id", appt.id)
    .throwOnError();

  const { data: clinic } = await admin
    .from("clinics")
    .select("google_review_url")
    .eq("id", clinicId)
    .single()
    .throwOnError();

  const text =
    score >= 4
      ? clinic.google_review_url
        ? `Que bom saber! Obrigada pela nota ${score}. 💜 Se puder, deixe sua avaliação no Google, leva menos de um minuto e ajuda muito a clínica: ${clinic.google_review_url}`
        : `Que bom saber! Obrigada pela nota ${score}. 💜`
      : `Obrigada por avisar, e sentimos muito que não foi como você esperava. Vou chamar a equipe para conversar com você.`;
  // Sem WhatsApp conectado a nota fica gravada, só sem a resposta.
  if (!sender) return score;
  await sendText(sender, from, text);
  await admin
    .from("messages")
    .insert({
      clinic_id: clinicId,
      conversation_id: conversationId,
      contact_phone: from,
      role: "model",
      content: text,
    })
    .throwOnError();
  return score;
}
