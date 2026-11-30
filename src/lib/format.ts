/** R$ 197 (sem centavos quando redondo) ou R$ 197,50. */
export function formatPrice(cents: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/** 19 de novembro de 2026 */
export function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}

const TZ = "America/Sao_Paulo";

/** 5541999998888 → +55 (41) 99999-8888 (números de fora do Brasil ficam só com o +). */
export function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const br = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return br ? `+55 (${br[1]}) ${br[2]}-${br[3]}` : `+${digits}`;
}

/**
 * O número que a pessoa informou no cadastro ou na conta, já com o código do país, só dígitos.
 * O campo de celular manda "+<código> <número>": "+55 (13) 99703-3517" → "5513997033517" e
 * "+1 555 123 4567" → "15551234567". Sem "+", considera Brasil. Número inválido → null.
 */
export function normalizeTypedPhone(raw: string) {
  const text = raw.trim();
  const digits = text.replace(/\D/g, "");
  if (!text.startsWith("+")) {
    return digits.length === 10 || digits.length === 11 ? `55${digits}` : null;
  }
  // Brasil: DDD + 8 ou 9 dígitos.
  if (digits.startsWith("55")) {
    return /^55[1-9]\d{9,10}$/.test(digits) ? digits : null;
  }
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** Mostra um número que talvez não seja telefone (ex.: "número exibido" digitado no admin). */
export function formatPhoneIfNumber(value: string) {
  return value.replace(/\D/g, "").length >= 10 ? formatPhone(value) : value;
}

/** Como mostrar o contato: o telefone, ou o @ do Instagram de quem ainda não informou o número. */
export function contactHandle(contact: {
  phone: string | null;
  instagram_username?: string | null;
}) {
  if (contact.phone) return formatPhone(contact.phone);
  return contact.instagram_username
    ? `@${contact.instagram_username}`
    : "Instagram";
}

/** 19/10, 14:30 */
export function formatDateTime(value: string | Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  }).format(new Date(value));
}

/** 14:30 */
export function formatTime(value: string | Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  }).format(new Date(value));
}

/** "agora", "há 5 min", "há 3 h", "ontem" ou a data, para listas de conversas. */
export function formatRelative(value: string | Date, now = Date.now()) {
  const minutes = Math.floor((now - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  if (minutes < 24 * 60) return `há ${Math.floor(minutes / 60)} h`;
  if (minutes < 48 * 60) return "ontem";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: TZ,
  }).format(new Date(value));
}

/** Data de hoje (ou de `date`) no horário de Brasília, no formato AAAA-MM-DD. */
export function isoDateInBrasilia(date: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(date);
}

/**
 * As formas com que um celular brasileiro pode chegar do WhatsApp: com e sem o nono dígito
 * ("5541999990000" e "554199990000"). Outros países voltam como estão.
 */
export function phoneVariants(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (!digits.startsWith("55")) return [digits];
  const ddd = digits.slice(2, 4);
  const local = digits.slice(4);
  if (local.length === 9 && local.startsWith("9")) {
    return [digits, `55${ddd}${local.slice(1)}`];
  }
  if (local.length === 8) return [digits, `55${ddd}9${local}`];
  return [digits];
}

/** O mesmo número, com ou sem o nono dígito. */
export function samePhone(a: string, b: string) {
  const other = b.replace(/\D/g, "");
  return Boolean(other) && phoneVariants(a).includes(other);
}

/**
 * "(41) 99999-0000" → "5541999990000". Sem o código do país, considera Brasil.
 * Com "+" (ou "00") na frente, o número já traz o código do país e fica como veio:
 * "+1 305 555-1234" → "13055551234" (sem o "+", seria lido como DDD 13 do Brasil).
 */
export function normalizePhone(raw: string) {
  const text = raw.trim();
  const digits = text.replace(/\D/g, "");
  if (text.startsWith("+") || text.startsWith("00")) {
    const intl = text.startsWith("+") ? digits : digits.slice(2);
    return /^[1-9]\d{7,14}$/.test(intl) ? intl : null;
  }
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return /^\d{12,15}$/.test(digits) ? digits : null;
}
