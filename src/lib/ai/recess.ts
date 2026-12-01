/**
 * Recesso da clínica: um período marcado no painel (Horários) em que a clínica fica fechada.
 * A IA não oferece nem marca horário nesse período. Datas em "AAAA-MM-DD" (dias de Brasília).
 */
export type Recess = {
  recess_start?: string | null;
  recess_end?: string | null;
  recess_note?: string | null;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** O período do recesso, ou null quando não tem (ou as datas não servem). */
export function recessPeriod(clinic: Recess) {
  const start = String(clinic.recess_start ?? "").slice(0, 10);
  const end = String(clinic.recess_end ?? "").slice(0, 10);
  if (!ISO.test(start) || !ISO.test(end) || end < start) return null;
  return { start, end, note: String(clinic.recess_note ?? "").trim() };
}

/** O dia ("AAAA-MM-DD", ou um "AAAA-MM-DDTHH:mm") cai no recesso? */
export function inRecess(day: unknown, clinic: Recess) {
  const period = recessPeriod(clinic);
  const d = String(day ?? "").slice(0, 10);
  return Boolean(period && ISO.test(d) && d >= period.start && d <= period.end);
}

/** "24/12/2026" */
export function brDate(day: string) {
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
}

/** O dia seguinte a um "AAAA-MM-DD". */
export function nextDay(day: string, n = 1) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** "de 24/12/2026 a 02/01/2027 (férias coletivas)" */
export function recessLabel(clinic: Recess) {
  const period = recessPeriod(clinic);
  if (!period) return "";
  return `de ${brDate(period.start)} a ${brDate(period.end)}${period.note ? ` (${period.note})` : ""}`;
}

/** O recesso ainda vale (termina hoje ou depois)? Recesso que já passou não entra no prompt. */
export function recessAhead(clinic: Recess, today: string) {
  const period = recessPeriod(clinic);
  return Boolean(period && period.end >= today);
}

/** A explicação para a IA: por que não dá e a partir de quando volta. */
export function recessReason(clinic: Recess) {
  const period = recessPeriod(clinic);
  if (!period) return "";
  return `A clínica estará de recesso ${recessLabel(clinic)} e não atende nesse período. Os atendimentos voltam em ${brDate(nextDay(period.end))}.`;
}

/**
 * Tira do resultado de consultar_disponibilidade os horários que caem no recesso (vale para
 * qualquer agenda: Google, Clínica Experts ou a de outro sistema) e marca o horário pedido como
 * não livre se ele cai no recesso.
 */
export function withoutRecess<T extends Record<string, unknown>>(
  result: T,
  clinic: Recess,
): T {
  if (!recessPeriod(clinic)) return result;
  const out: Record<string, unknown> = { ...result };
  if (Array.isArray(result.horarios_livres)) {
    out.horarios_livres = (
      result.horarios_livres as { data_hora?: unknown }[]
    ).filter((s) => !inRecess(s?.data_hora, clinic));
  }
  if (result.horario_pedido && inRecess(result.horario_pedido, clinic)) {
    out.horario_pedido_livre = false;
  }
  return out as T;
}

/**
 * O período pedido toca o recesso? Então a próxima consulta começa no dia seguinte ao fim do
 * recesso (uma semana), para a IA já oferecer os primeiros horários da volta.
 */
export function afterRecessParams(
  params: Record<string, unknown>,
  clinic: Recess,
) {
  const period = recessPeriod(clinic);
  if (!period) return null;
  const from = String(params.data_inicio ?? "").slice(0, 10);
  if (!ISO.test(from)) return null;
  const toRaw = String(params.data_fim ?? "").slice(0, 10);
  const to = ISO.test(toRaw) ? toRaw : nextDay(from, 6);
  if (to < period.start || from > period.end) return null;
  const start = nextDay(period.end);
  return { ...params, data_inicio: start, data_fim: nextDay(start, 6) };
}
