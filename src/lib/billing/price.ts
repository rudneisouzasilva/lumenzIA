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
