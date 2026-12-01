/** Preço com desconto em %, arredondado ao centavo (R$ 197 com 20% = R$ 157,60). */
export function discountedPrice(priceCents: number, percent: number | null) {
  if (!percent) return priceCents;
  return Math.max(0, Math.round((priceCents * (100 - percent)) / 100));
}

/** "20% por 3 meses" / "20% enquanto assinar". */
export function discountLabel(percent: number, months: number | null) {
  return months
    ? `${percent}% por ${months} ${months === 1 ? "mês" : "meses"}`
    : `${percent}% enquanto assinar`;
}

/** Aviso mínimo, em dias, antes de um aumento valer (Termos de Uso). Baixar o preço não precisa. */
export const PRICE_NOTICE_DAYS = 30;

/** Primeira data (AAAA-MM-DD, Brasília) em que um reajuste agendado hoje pode começar a valer. */
export function earliestEffectiveDate(
  oldCents: number,
  newCents: number,
  now = Date.now(),
) {
  const days = newCents > oldCents ? PRICE_NOTICE_DAYS : 1;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date(now + days * 86_400_000));
}

/** "2027-01-15" → começo do dia em Brasília, em ISO. */
export function brazilDayStart(ymd: string) {
  return `${ymd}T00:00:00-03:00`;
}

/** Lembrete sai 7 dias antes, se o aviso foi mandado antes disso (senão seria repetido). */
export function reminderDue(
  effectiveAt: string,
  noticeAt: string,
  now = Date.now(),
) {
  const remindFrom = Date.parse(effectiveAt) - 7 * 86_400_000;
  return now >= remindFrom && Date.parse(noticeAt) < remindFrom;
}
