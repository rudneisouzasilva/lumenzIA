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

/** Fim do acesso "para sempre" de um cupom de 100% sem prazo. */
export const FREE_FOREVER_UNTIL = "2099-12-31T23:59:59Z";

/**
 * Período grátis de um cupom de 100% por `months` meses. Começa quando termina o acesso que a
 * clínica já tem (`accessEnds`: dias liberados, ou período pago de quem cancelou), para ela não
 * perder nada. A primeira cobrança sai um dia antes do fim, para o acesso não parar enquanto o
 * Mercado Pago processa. Sem prazo, não há cobrança nenhuma.
 */
export function freeCouponPeriod(
  months: number | null,
  accessEnds: number[] = [],
  now = Date.now(),
) {
  if (!months) return { until: FREE_FOREVER_UNTIL, firstCharge: null };
  const until = new Date(Math.max(now, ...accessEnds));
  until.setUTCMonth(until.getUTCMonth() + months);
  return {
    until: until.toISOString(),
    firstCharge: new Date(until.getTime() - 86_400_000).toISOString(),
  };
}

/**
 * Quanto tempo um cupom de desconto aplicado continua valendo sem assinar. Quem sai e volta
 * depois digita o cupom de novo.
 */
export const PENDING_COUPON_MS = 60 * 60 * 1000;

/** O cupom aplicado ainda vale (aplicado há menos de PENDING_COUPON_MS)? */
export function pendingCouponValid(appliedAt: string | null, now = Date.now()) {
  return Boolean(appliedAt && now - Date.parse(appliedAt) < PENDING_COUPON_MS);
}
