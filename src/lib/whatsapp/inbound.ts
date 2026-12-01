import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  generateReply,
  loadAssistantContext,
  type ChatTurn,
} from "@/lib/ai/engine";
import {
  pickActiveSubscription,
  type SubscriptionRow,
} from "@/lib/billing/subscription";
import { formatDate, samePhone } from "@/lib/format";
import { notifyStaff, recordStaffInbound } from "@/lib/notifications/staff";
import { publicImageUrl } from "@/lib/storage";
import { alertAdmins } from "@/lib/alerts";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

import { sendImage, sendText, sendVideo, type Sender } from "./client";
import {
  handleContactsSync,
  handleHistory,
  handleMessageEchoes,
  type ContactSync,
  type HistoryChunk,
  type MessageEcho,
} from "./coexistence";
import {
  clinicByPhoneNumberId,
  findOrCreateConversation,
  whatsappTime,
  type InboundClinic,
  isStaleDelivery,
} from "./conversations";
import { handlePartnerRemoved } from "./embedded-signup";
import { handleFeedbackReply } from "./feedback";
import { isTextLike, messageText, TEXT_ONLY_NOTICE } from "./message-text";

export { DEFAULT_CONVERSATION_TIMEOUT_HOURS } from "./conversations";

const HISTORY_SIZE = 20;
// Resumos das últimas conversas com a mesma pessoa, para a IA dar continuidade.
const PREVIOUS_SUMMARIES = 3;
// A mensagem inteira, sem mais nada: "SAIR", "parar", "stop"...
export const OPT_OUT =
  /^(sair|parar|stop|pare|descadastrar|cancelar inscri[cç][aã]o)[.!]*$/i;

type Admin = SupabaseClient<Database>;

export type InboundMessage = {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  contacts?: {
    name?: { formatted_name?: string; first_name?: string };
    phones?: { phone?: string; wa_id?: string }[];
  }[];
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string; filename?: string };
  button?: { text?: string };
  interactive?: {
    button_reply?: { title?: string };
    list_reply?: { title?: string };
  };
};

export type WhatsappEvent = {
  object?: string;
  entry?: {
    id?: string; // a conta do WhatsApp Business (WABA)
    changes?: {
      field?: string;
      value?: {
        event?: string; // field = "account_update" ou "message_template_status_update"
        waba_info?: { waba_id?: string };
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: InboundMessage[];
        statuses?: {
          id?: string;
          status?: string;
          recipient_id?: string;
          errors?: { code?: number; title?: string }[];
        }[];
        // Coexistência com o app WhatsApp Business
        history?: HistoryChunk[];
        message_echoes?: MessageEcho[];
        state_sync?: ContactSync[];
        // Status dos templates (mensagens prontas)
        message_template_id?: number | string;
        message_template_name?: string;
        message_template_language?: string;
        reason?: string | null;
      };
    }[];
  }[];
};

export type TemplateStatusEvent = {
  wabaId: string | undefined;
  templateId: string;
  status: string;
  reason: string | null;
};

/**
 * Processa um aviso do webhook do WhatsApp: mensagens recebidas, falhas de entrega e, na
 * coexistência, o histórico e as mensagens que a equipe manda pelo celular. Roda depois de
 * responder 200 à Meta, então cada falha é só registrada no log.
 */
export async function handleWhatsappEvent(
  body: WhatsappEvent,
  onTemplateStatus?: (event: TemplateStatusEvent) => Promise<void>,
) {
  if (body?.object !== "whatsapp_business_account") return;
  const admin = createAdminClient();

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;
      const phoneNumberId = value.metadata?.phone_number_id;

      try {
        if (change.field === "account_update") {
          const wabaId = value.waba_info?.waba_id ?? entry.id;
          if (value.event === "PARTNER_REMOVED" && wabaId) {
            await handlePartnerRemoved(wabaId);
          }
          continue;
        }
        if (change.field === "message_template_status_update") {
          if (onTemplateStatus && value.message_template_id && value.event) {
            await onTemplateStatus({
              wabaId: entry.id,
              templateId: String(value.message_template_id),
              status: value.event,
              reason: value.reason ?? null,
            });
          }
          continue;
        }
        if (change.field === "history" && phoneNumberId) {
          await handleHistory(admin, phoneNumberId, value.history ?? []);
          continue;
        }
        if (change.field === "smb_message_echoes" && phoneNumberId) {
          await handleMessageEchoes(
            admin,
            phoneNumberId,
            value.message_echoes ?? [],
          );
          continue;
        }
        if (change.field === "smb_app_state_sync" && phoneNumberId) {
          await handleContactsSync(
            admin,
            phoneNumberId,
            value.state_sync ?? [],
          );
          continue;
        }
      } catch (e) {
        console.error(
          `[whatsapp] falha no aviso ${change.field}:`,
          (e as Error).message,
        );
        continue;
      }

      for (const st of value.statuses ?? []) {
        if (st.status === "failed") {
          const why = (st.errors ?? [])
            .map((e) => `${e.code} ${e.title}`)
            .join(" | ");
          console.error(
            // Só o fim do número: o log não guarda o telefone do paciente.
            `[whatsapp] entrega falhou (mensagem ${st.id}, para …${String(st.recipient_id ?? "").slice(-4)}): ${why}`,
          );
          const failedClinic = phoneNumberId
            ? await clinicByPhoneNumberId(admin, phoneNumberId).catch(
                () => null,
              )
            : null;
          await alertAdmins({
            kind: "entrega",
            scope: "whatsapp",
            clinicId: failedClinic?.id ?? null,
            detail: `WhatsApp: ${why || "sem motivo informado pela Meta"}`,
          });
        }
      }

      if (!value.messages?.length || !phoneNumberId) continue;
      try {
        await handleMessages(
          admin,
          phoneNumberId,
          value.messages,
          profileNames(value.contacts),
        );
      } catch (e) {
        console.error("[whatsapp] falha no webhook:", (e as Error).message);
        await alertAdmins({
          kind: "mensagem",
          scope: "whatsapp",
          detail: `WhatsApp (número ${phoneNumberId}): ${(e as Error).message}`,
        });
      }
    }
  }
}

/** Nome do perfil de WhatsApp de cada remetente, quando a Meta manda junto com a mensagem. */
function profileNames(
  contacts: { wa_id?: string; profile?: { name?: string } }[] = [],
) {
  const names = new Map<string, string>();
  for (const c of contacts) {
    const phone = String(c.wa_id ?? "").replace(/\D/g, "");
    const name = c.profile?.name?.trim();
    if (phone && name) names.set(phone, name.slice(0, 120));
  }
  return names;
}

/**
 * Por que a IA não pode responder agora (null = pode). As mensagens são guardadas mesmo assim:
 * o painel é o histórico real da clínica, inclusive quando a assistente está pausada.
 */
type AiGate =
  | { ok: true; sender: Sender; subscriptionId: string }
  | { ok: false; sender: Sender | null };

async function aiGate(
  admin: Admin,
  clinic: InboundClinic,
  phoneNumberId: string,
): Promise<AiGate> {
  const { data: accessToken } = await admin
    .rpc("get_clinic_secret", {
      p_clinic_id: clinic.id,
      p_kind: "whatsapp_token",
    })
    .throwOnError();
  const sender: Sender | null = accessToken
    ? { phoneNumberId, accessToken }
    : null;
  if (!sender || !clinic.is_active || !clinic.whatsapp_ai_active)
    return { ok: false, sender };

  const subscriptionId = await subscriptionWithQuota(admin, clinic.id, sender);
  return subscriptionId
    ? { ok: true, sender, subscriptionId }
    : { ok: false, sender };
}

/**
 * A assinatura em dia e com cota de mensagens, ou null (a assistente não responde). Vale para
 * todos os canais: a cota é uma só. `alertSender` é o WhatsApp da clínica, para o aviso de cota.
 */
export async function subscriptionWithQuota(
  admin: Admin,
  clinicId: string,
  alertSender: Sender | null,
): Promise<string | null> {
  const { data: subs } = await admin
    .from("subscriptions")
    .select("*, plans(code, name, message_quota)")
    .eq("clinic_id", clinicId)
    .order("created_at", { ascending: false })
    .limit(10)
    .throwOnError();
  const sub = pickActiveSubscription(subs as SubscriptionRow[]);
  if (!sub) return null; // sem assinatura em dia, a assistente não responde

  if (sub.messages_used_this_period >= (sub.plans?.message_quota ?? 0)) {
    await notifyQuotaExceeded(admin, clinicId, alertSender, sub.id).catch((e) =>
      console.error("[whatsapp] aviso de cota:", (e as Error).message),
    );
    return null; // cota do ciclo acabou: só volta a responder na renovação
  }
  const quota = sub.plans?.message_quota ?? 0;
  if (
    !sub.quota_warning_sent_at &&
    sub.messages_used_this_period >= Math.ceil(quota * QUOTA_WARNING_SHARE)
  ) {
    await notifyQuotaWarning(admin, clinicId, alertSender, sub).catch((e) =>
      console.error("[whatsapp] aviso de 80% da cota:", (e as Error).message),
    );
  }
  return sub.id;
}

/** A partir de quanto da cota usada a equipe recebe o aviso para trocar de plano a tempo. */
const QUOTA_WARNING_SHARE = 0.8;

/** Avisa a equipe uma vez por ciclo que a cota está quase no fim, com o caminho para trocar de plano. */
async function notifyQuotaWarning(
  admin: Admin,
  clinicId: string,
  sender: Sender | null,
  sub: SubscriptionRow,
) {
  const { data: claimed } = await admin
    .from("subscriptions")
    .update({ quota_warning_sent_at: new Date().toISOString() })
    .eq("id", sub.id)
    .is("quota_warning_sent_at", null)
    .select("id")
    .throwOnError();
  if (!claimed?.length) return;
  const quota = sub.plans?.message_quota ?? 0;
  const left = Math.max(0, quota - sub.messages_used_this_period);
  await notifyStaff(admin, clinicId, sender, {
    title: "80% das mensagens do plano usadas",
    url: "/assinatura#trocar-plano",
    params: [
      "80% das mensagens do plano usadas",
      `Faltam ${left.toLocaleString("pt-BR")} respostas da IA neste ciclo. Para não parar, troque de plano em Assinatura no painel`,
    ],
  });
}

/** A cota conta as respostas da IA, não as mensagens recebidas. */
export async function countAiMessage(admin: Admin, subscriptionId: string) {
  const { error } = await admin.rpc("count_ai_message", {
    p_subscription_id: subscriptionId,
  });
  if (error) console.error("[ia] contar na cota:", error.message);
}

async function handleMessages(
  admin: Admin,
  phoneNumberId: string,
  messages: InboundMessage[],
  names: Map<string, string>,
) {
  const clinic = await clinicByPhoneNumberId(admin, phoneNumberId);
  if (!clinic) return; // número desconhecido

  const gate = await aiGate(admin, clinic, phoneNumberId);
  for (const msg of messages) {
    try {
      await processMessage(admin, clinic, gate, msg, names);
    } catch (e) {
      console.error("[whatsapp] falha na mensagem:", (e as Error).message);
      await alertAdmins({
        kind: "mensagem",
        scope: "whatsapp",
        clinicId: clinic.id,
        detail: `WhatsApp: ${(e as Error).message}`,
      });
    }
  }
}

/** Avisa a equipe uma vez por ciclo que a cota de mensagens acabou. */
async function notifyQuotaExceeded(
  admin: Admin,
  clinicId: string,
  sender: Sender | null,
  subscriptionId: string,
) {
  // Marca antes de avisar, e só se ninguém marcou: dois avisos chegando juntos mandam um só.
  const { data: claimed } = await admin
    .from("subscriptions")
    .update({ quota_alert_sent_at: new Date().toISOString() })
    .eq("id", subscriptionId)
    .is("quota_alert_sent_at", null)
    .select("id")
    .throwOnError();
  if (!claimed?.length) return;
  await notifyStaff(admin, clinicId, sender, {
    title: "Limite de mensagens do plano atingido",
    params: [
      "Limite de mensagens do plano atingido",
      "A assistente parou de responder até a renovação da assinatura",
    ],
  });
}

/**
 * Põe a conversa na fila de atendimento humano e avisa a equipe pelos canais da clínica. Vale tanto quando
 * a IA pede ([[ESCALAR]]) quanto quando ela falha: nos dois casos alguém precisa assumir.
 * `who` identifica o paciente no aviso ("+55 41 9...", "@fulana no Instagram").
 */
export async function escalateToStaff(
  admin: Admin,
  clinicId: string,
  sender: Sender | null,
  conversationId: number,
  who: string,
  patientMessage: string,
) {
  try {
    await admin
      .from("conversations")
      .update({
        attendance_state: "pendente",
        needs_human_at: new Date().toISOString(),
      })
      .eq("id", conversationId)
      .neq("attendance_state", "equipe")
      .throwOnError();
  } catch (e) {
    console.error("[whatsapp] marcar pendente:", (e as Error).message);
  }

  try {
    await notifyStaff(admin, clinicId, sender, {
      title: "Paciente pedindo atendimento",
      params: [who, patientMessage.slice(0, 200)],
      url: "/painel/atendimento",
    });
  } catch (e) {
    console.error("[whatsapp] aviso à equipe:", (e as Error).message);
  }
}

async function processMessage(
  admin: Admin,
  clinic: InboundClinic,
  gate: AiGate,
  msg: InboundMessage,
  names: Map<string, string>,
) {
  const from = String(msg.from ?? "").replace(/\D/g, "");
  if (!from) return;

  // WhatsApp da equipe: a assistente não responde (é a equipe respondendo um aviso ou testando).
  if (clinic.staff_phone_numbers.some((p) => samePhone(p, from))) {
    await recordStaffInbound(
      admin,
      clinic.id,
      from,
      new Date(whatsappTime(msg.timestamp) ?? Date.now()),
    );
    return;
  }

  const body = messageText(msg);
  if (!body) return;
  // Botões de um template e contatos compartilhados também são texto para a IA.
  const isText = isTextLike(msg);

  const conversation = await findOrCreateConversation(
    admin,
    clinic,
    from,
    gate.ok ? "ia" : "equipe",
  );
  await saveProfileName(admin, conversation.contact_id, names.get(from));

  // O id da Meta é único: um reenvio da mesma mensagem para aqui.
  const { error: insertError } = await admin.from("messages").insert({
    clinic_id: clinic.id,
    conversation_id: conversation.id,
    contact_phone: from,
    role: "user",
    content: body.slice(0, 2000),
    wa_message_id: msg.id ?? null,
    created_at: whatsappTime(msg.timestamp),
  });
  if (insertError?.code === "23505") return;
  if (insertError) throw new Error(insertError.message);
  await admin
    .from("conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", conversation.id)
    .throwOnError();

  if (OPT_OUT.test(body.trim()) && conversation.contact_id) {
    await optOut(admin, clinic, gate.sender, conversation, from);
    return;
  }

  // Resposta à pergunta do pós-atendimento ("como foi?"): nota tratada aqui, sem a IA, e
  // gravada mesmo com a assistente pausada ou sem cota.
  const score = await handleFeedbackReply(
    admin,
    clinic.id,
    gate.sender,
    conversation.id,
    from,
    body,
  );
  if (score !== null) {
    if (score <= 3 && gate.sender)
      await escalateToStaff(
        admin,
        clinic.id,
        gate.sender,
        conversation.id,
        `+${from}`,
        `Nota ${score} no pós-atendimento`,
      );
    return;
  }

  // Assistente pausada, sem assinatura ou sem cota: a mensagem fica no painel para a equipe.
  if (!gate.ok) return;
  // Alguém da equipe assumiu a conversa: a IA fica quieta até devolverem para ela.
  if (conversation.attendance_state === "equipe") return;
  // Reentrega atrasada da Meta: fica no painel, sem resposta da IA.
  if (isStaleDelivery(Number(msg.timestamp) * 1000)) return;

  const { sender, subscriptionId } = gate;
  if (!isText) {
    // Um aviso só, mesmo que a pessoa mande vários áudios seguidos; e ele fica no painel.
    if (await lastClinicMessageIs(admin, conversation.id, TEXT_ONLY_NOTICE)) {
      return;
    }
    await sendText(sender, from, TEXT_ONLY_NOTICE);
    await admin
      .from("messages")
      .insert({
        clinic_id: clinic.id,
        conversation_id: conversation.id,
        contact_phone: from,
        role: "model",
        content: TEXT_ONLY_NOTICE,
      })
      .throwOnError();
    return;
  }

  let reply;
  try {
    const [
      { integration, ...context },
      history,
      sentImageIds,
      previousSummaries,
    ] = await Promise.all([
      loadAssistantContext(admin, clinic.id),
      loadHistory(admin, conversation.id),
      loadSentImageIds(admin, conversation.id),
      loadPreviousSummaries(admin, conversation),
    ]);
    reply = await generateReply({
      context,
      history,
      sentImageIds,
      previousSummaries,
      closing: { kind: "live", conversationId: conversation.id },
      followUp: conversation.contact_id
        ? {
            kind: "live",
            clinicId: clinic.id,
            contactId: conversation.contact_id,
            conversationId: conversation.id,
          }
        : null,
      agenda: integration?.enabled
        ? {
            kind: "live",
            integration,
            contactPhone: from,
            contactId: conversation.contact_id,
            conversationId: conversation.id,
          }
        : null,
    });
  } catch (e) {
    console.error("[whatsapp] a IA falhou:", (e as Error).message);
    await alertAdmins({
      kind: "ia",
      clinicId: clinic.id,
      detail: `WhatsApp: ${(e as Error).message}`,
    });
    await sendText(
      sender,
      from,
      "Desculpe, tive um problema para responder agora. Nossa equipe vai te retornar em breve.",
    );
    // Prometemos que a equipe vai retornar: a conversa precisa cair na fila e alguém ser avisado.
    await escalateToStaff(
      admin,
      clinic.id,
      sender,
      conversation.id,
      `+${from}`,
      body,
    );
    return;
  }

  await sendText(sender, from, reply.text);

  let sentImageId: string | null = null;
  for (const image of reply.images) {
    try {
      const url = publicImageUrl(image.storage_path);
      if (image.kind === "video") await sendVideo(sender, from, url);
      else await sendImage(sender, from, url);
      sentImageId = image.id;
    } catch (e) {
      console.error("[whatsapp] envio da foto/vídeo:", (e as Error).message);
    }
  }

  await admin
    .from("messages")
    .insert({
      clinic_id: clinic.id,
      conversation_id: conversation.id,
      contact_phone: from,
      role: "model",
      content: reply.text,
      sent_image_id: sentImageId,
    })
    .throwOnError();
  await countAiMessage(admin, subscriptionId);

  if (reply.needsHuman) {
    await escalateToStaff(
      admin,
      clinic.id,
      sender,
      conversation.id,
      `+${from}`,
      body,
    );
  }
}

/**
 * A pessoa pediu para não receber mais mensagens: registra no contato (cancela as retomadas) e
 * confirma uma vez. Ela continua podendo escrever para a clínica normalmente.
 */
async function optOut(
  admin: Admin,
  clinic: InboundClinic,
  sender: Sender | null,
  conversation: { id: number; contact_id: string | null },
  from: string,
) {
  if (!(await markOptedOut(admin, conversation.contact_id!)) || !sender) return;

  const text = OPT_OUT_REPLY;
  await sendText(sender, from, text);
  await admin
    .from("messages")
    .insert({
      clinic_id: clinic.id,
      conversation_id: conversation.id,
      contact_phone: from,
      role: "model",
      content: text,
    })
    .throwOnError();
}

export const OPT_OUT_REPLY =
  "Tudo certo, você não vai mais receber nossas mensagens automáticas. Se quiser falar com a clínica, é só escrever por aqui.";

/** Marca o pedido para sair no contato. true na primeira vez (para confirmar uma vez só). */
export async function markOptedOut(admin: Admin, contactId: string) {
  const { data: changed } = await admin
    .from("contacts")
    .update({ opted_out_at: new Date().toISOString() })
    .eq("id", contactId)
    .is("opted_out_at", null)
    .select("id")
    .throwOnError();
  return changed.length > 0;
}

/** Os resumos das últimas conversas encerradas com o mesmo contato, da mais nova para a mais antiga. */
export async function loadPreviousSummaries(
  admin: Admin,
  conversation: { id: number; contact_id: string | null },
) {
  if (!conversation.contact_id) return [];
  const { data } = await admin
    .from("conversations")
    .select("summary, last_message_at")
    .eq("contact_id", conversation.contact_id)
    .neq("id", conversation.id)
    .neq("status", "aberta")
    .not("summary", "is", null)
    .order("last_message_at", { ascending: false })
    .limit(PREVIOUS_SUMMARIES)
    .throwOnError();
  return data.map((c) => `${formatDate(c.last_message_at)}: ${c.summary}`);
}

/** Guarda o nome do perfil de WhatsApp no contato (só quando mudou). */
async function saveProfileName(
  admin: Admin,
  contactId: string | null,
  name: string | undefined,
) {
  if (!contactId || !name) return;
  const { error } = await admin
    .from("contacts")
    .update({ whatsapp_name: name })
    .eq("id", contactId)
    .neq("whatsapp_name", name);
  if (error) console.error("[whatsapp] nome do contato:", error.message);
}

/** As últimas mensagens da conversa, da mais antiga para a mais nova. */
export async function loadHistory(
  admin: Admin,
  conversationId: number,
): Promise<ChatTurn[]> {
  const { data } = await admin
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(HISTORY_SIZE)
    .throwOnError();
  // O que a equipe escreveu à mão também é a clínica falando.
  return data.reverse().map((m) => ({
    role: m.role === "user" ? "user" : "model",
    text: m.content,
  }));
}

/**
 * A última mensagem da clínica nesta conversa (IA ou equipe) é exatamente este texto? Serve para
 * não repetir o aviso de "só texto" a cada áudio.
 */
export async function lastClinicMessageIs(
  admin: Admin,
  conversationId: number,
  text: string,
) {
  const { data } = await admin
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .neq("role", "user")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .throwOnError();
  return data[0]?.content === text;
}

export async function loadSentImageIds(admin: Admin, conversationId: number) {
  const { data } = await admin
    .from("messages")
    .select("sent_image_id")
    .eq("conversation_id", conversationId)
    .not("sent_image_id", "is", null)
    .throwOnError();
  return data.map((m) => m.sent_image_id!);
}
