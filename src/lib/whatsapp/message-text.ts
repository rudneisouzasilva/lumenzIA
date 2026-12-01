/** O que guardar de cada tipo de mensagem do WhatsApp (o painel mostra só texto). */

import { formatPhone, normalizePhone } from "@/lib/format";

/** Resposta a áudio, figurinha, foto sem legenda etc. (a IA só lê texto). */
export const TEXT_ONLY_NOTICE =
  "Por enquanto consigo responder apenas mensagens de texto. Pode escrever sua dúvida por aqui? 😊";

const LABELS: Record<string, string> = {
  image: "📷 Foto",
  video: "🎬 Vídeo",
  audio: "🎤 Áudio",
  voice: "🎤 Áudio",
  document: "📄 Documento",
  sticker: "Figurinha",
  location: "📍 Localização",
  contacts: "👤 Contato",
  reaction: "Reação",
};

/** Um contato compartilhado (cartão de contato do WhatsApp). */
type SharedContact = {
  name?: { formatted_name?: string; first_name?: string };
  phones?: { phone?: string; wa_id?: string }[];
};

type AnyMessage = {
  type?: string;
  contacts?: SharedContact[];
  text?: { body?: string };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string; filename?: string };
  button?: { text?: string };
  interactive?: {
    button_reply?: { title?: string };
    list_reply?: { title?: string };
  };
};

/**
 * "Nome: +55 (43) 99671-9900" de cada contato compartilhado. O `wa_id` já vem com o código do
 * país; o número digitado na agenda do celular pode vir sem ele (aí vale a regra do Brasil).
 */
export function sharedContactsText(contacts: SharedContact[] = []) {
  return contacts
    .map((c) => {
      const name = (c.name?.formatted_name || c.name?.first_name || "").trim();
      const phones = (c.phones ?? [])
        .map((p) =>
          p.wa_id
            ? normalizePhone(`+${p.wa_id}`)
            : normalizePhone(String(p.phone ?? "")),
        )
        .filter((p): p is string => Boolean(p))
        .map(formatPhone);
      return [name, [...new Set(phones)].join(", ")].filter(Boolean).join(": ");
    })
    .filter(Boolean)
    .join("; ");
}

/**
 * Mensagens que a IA entende como texto (contato compartilhado vira nome e número). Foto ou vídeo
 * com legenda também: a IA responde à legenda ("📷 Foto: quanto custa isso?"), sem ver a imagem,
 * como já acontece no Instagram.
 */
export function isTextLike(msg: AnyMessage) {
  const type = msg.type ?? "";
  if (["text", "button", "interactive"].includes(type)) return true;
  if (type === "image") return Boolean(msg.image?.caption?.trim());
  if (type === "video") return Boolean(msg.video?.caption?.trim());
  return type === "contacts" && Boolean(sharedContactsText(msg.contacts));
}

/** Texto da mensagem; para fotos, áudios etc., um rótulo com a legenda quando houver. */
export function messageText(msg: AnyMessage) {
  const type = msg.type ?? "";
  if (type === "text") return msg.text?.body?.trim() || "";
  if (type === "button") return msg.button?.text?.trim() || "Botão";
  if (type === "interactive") {
    return (
      msg.interactive?.button_reply?.title?.trim() ||
      msg.interactive?.list_reply?.title?.trim() ||
      "Resposta"
    );
  }
  if (type === "contacts") {
    const shared = sharedContactsText(msg.contacts);
    return shared ? `${LABELS.contacts}: ${shared}` : LABELS.contacts;
  }
  const label = LABELS[type] ?? "Mensagem não suportada";
  const caption =
    (type === "image" && msg.image?.caption) ||
    (type === "video" && msg.video?.caption) ||
    (type === "document" &&
      (msg.document?.caption || msg.document?.filename)) ||
    "";
  return caption.trim() ? `${label}: ${caption.trim()}` : label;
}
