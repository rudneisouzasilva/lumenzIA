/**
 * O que guardar (e mandar para a IA) de cada mensagem do Direct. Sem acesso a banco: dá para
 * testar sozinho.
 *
 * Quando a pessoa digita um telefone, o Instagram manda junto um cartão "Número de telefone"
 * (com os botões WhatsApp e Ligar). Ele chega como uma mensagem separada, sem texto: um anexo
 * de tipo que não é foto nem vídeo, ou só `is_unsupported`. Esse cartão não é mídia: não pede o
 * aviso de "só texto" e, quando traz o número, vale como se a pessoa tivesse escrito o número.
 */

import { formatPhone, normalizePhone } from "@/lib/format";

export type InstagramAttachment = {
  type?: string;
  payload?: Record<string, unknown> & { url?: string };
  title?: string;
};

export type InstagramMessage = {
  text?: string;
  is_unsupported?: boolean;
  attachments?: InstagramAttachment[];
  reply_to?: { story?: { url?: string; id?: string } };
};

/** Mídia de verdade: a IA não vê o conteúdo, então pede para a pessoa escrever. */
const MEDIA_LABELS: Record<string, string> = {
  image: "📷 Foto",
  video: "🎬 Vídeo",
  audio: "🎤 Áudio",
  file: "📄 Arquivo",
  share: "🔗 Compartilhou uma publicação",
  ig_reel: "🎬 Compartilhou um reel",
  reel: "🎬 Compartilhou um reel",
  ig_post: "🔗 Compartilhou uma publicação",
};

const STORY_MENTION = "📣 Marcou a clínica num story";

/** Rótulo do cartão de telefone que o Instagram cria sozinho. */
export const PHONE_CARD_LABEL = "📞 Número de telefone";

/** Todos os textos de dentro do anexo (título, links, campos do cartão). */
function strings(value: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 5) return out;
  if (typeof value === "string") out.push(value);
  else if (typeof value === "number") out.push(String(value));
  else if (Array.isArray(value))
    value.forEach((v) => strings(v, out, depth + 1));
  else if (value && typeof value === "object") {
    Object.values(value).forEach((v) => strings(v, out, depth + 1));
  }
  return out;
}

// "(43) 99671-9900", "+55 43 99671 9900", "43996719900"
const PHONE_LIKE = /\+?\(?\d[\d\s().-]{7,}\d/g;

/** Os telefones que aparecem num texto livre, já normalizados (com o código do país). */
export function phonesInText(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.match(PHONE_LIKE) ?? []) {
    const phone = normalizePhone(match.replace(/^\(/, "").trim());
    if (phone) found.add(phone);
  }
  return [...found];
}

/** O telefone de um texto de link ou de cartão ("tel:", "wa.me/", "phone=" ou o número solto). */
function phoneInString(value: string): string | null {
  const decoded = (() => {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  })();
  // wa.me e api.whatsapp.com trazem o número já com o código do país, sem o "+".
  const wa =
    decoded.match(/wa\.me\/\+?(\d{8,15})/i) ??
    decoded.match(/[?&]phone=\+?(\d{8,15})/i);
  if (wa) return normalizePhone(`+${wa[1]}`);
  const tel = decoded.match(/tel:([+\d\s().-]{8,})/i);
  if (tel) return normalizePhone(tel[1]);
  if (/^https?:\/\//i.test(decoded)) return null; // outro link: os números dele não são telefone
  return phonesInText(decoded)[0] ?? null;
}

/** O telefone de um cartão "Número de telefone" (ou de qualquer anexo que não seja mídia). */
export function phoneFromAttachments(msg: InstagramMessage): string | null {
  for (const a of msg.attachments ?? []) {
    if (MEDIA_LABELS[a.type ?? ""] || a.type === "story_mention") continue;
    for (const value of strings([a.title, a.payload])) {
      const phone = phoneInString(value);
      if (phone) return phone;
    }
  }
  return null;
}

/** Foto, vídeo, áudio, arquivo ou publicação compartilhada. */
export function hasMedia(msg: InstagramMessage) {
  return (msg.attachments ?? []).some((a) => MEDIA_LABELS[a.type ?? ""]);
}

export function isStoryMention(msg: InstagramMessage) {
  return (msg.attachments ?? []).some((a) => a.type === "story_mention");
}

/**
 * O texto da mensagem para o painel e para a IA. Mídia vira um rótulo; o cartão de telefone vira
 * "📞 Número de telefone: +55 (43) 99671-9900". Anexos desconhecidos só aparecem como "Anexo"
 * quando não há texto (junto com o texto, atrapalhariam a IA).
 */
export function instagramText(msg: InstagramMessage) {
  const text = msg.text?.trim() ?? "";
  const labels: string[] = [];
  let unknown = false;
  for (const a of msg.attachments ?? []) {
    const label =
      MEDIA_LABELS[a.type ?? ""] ??
      (a.type === "story_mention" ? STORY_MENTION : null);
    if (label) labels.push(label);
    else unknown = true;
  }
  const phone = unknown ? phoneFromAttachments(msg) : null;
  if (phone && !text) labels.push(`${PHONE_CARD_LABEL}: ${formatPhone(phone)}`);
  else if (unknown && !text && !labels.length) labels.push("Anexo");
  const story = msg.reply_to?.story ? "↩️ Respondeu a um story" : "";
  return [story, ...labels, text].filter(Boolean).join(": ");
}

const ASKED_FOR_PHONE = /telefone|whats|celular|n[úu]mero|contato/i;
const CPF_SHAPE = /\d{3}\.\d{3}\.\d{3}-\d{2}/;

/**
 * O WhatsApp que a pessoa mandou no Direct, para guardar no contato mesmo sem agendar (assim a
 * clínica consegue chamar depois pelo WhatsApp). Vale o cartão "Número de telefone" ou um único
 * número num texto que responde a um pedido de telefone. CPF e textos com vários números ficam
 * de fora.
 */
export function phoneToSave(
  text: string,
  cardPhone: string | null,
  previousClinicMessage: string | null,
): string | null {
  if (cardPhone) return cardPhone;
  if (!previousClinicMessage || !ASKED_FOR_PHONE.test(previousClinicMessage)) {
    return null;
  }
  if (CPF_SHAPE.test(text)) return null;
  const phones = phonesInText(text);
  if (phones.length !== 1) return null;
  const phone = phones[0];
  // Celular do Brasil: DDD + 9 + 8 dígitos. Fixo: DDD + 2 a 5 + 7 dígitos. Fora do Brasil: com +.
  if (phone.startsWith("55")) {
    return /^55[1-9]\d(9\d{8}|[2-5]\d{7})$/.test(phone) ? phone : null;
  }
  return /\+/.test(text) ? phone : null;
}
