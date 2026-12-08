/**
 * Fechamentos da clínica: dias ou períodos cadastrados em Horários (recesso, férias, um dia
 * pontual). A IA não oferece nem marca horário neles. Datas em "AAAA-MM-DD" (dias de Brasília).
 */
export type Closure = {
  starts_on: string;
  ends_on: string;
  note?: string | null;
};
export type WithClosures = { closures?: Closure[] | null };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** "24/12/2026" */
export function brDate(day: string) {
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
}

/** O dia N dias depois de um "AAAA-MM-DD". */
export function nextDay(day: string, n = 1) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** Os fechamentos válidos, em ordem. */
function list(clinic: WithClosures) {
  return (clinic.closures ?? [])
    .map((c) => ({
      start: String(c.starts_on ?? "").slice(0, 10),
      end: String(c.ends_on ?? "").slice(0, 10),
      note: String(c.note ?? "").trim(),
    }))
    .filter((c) => ISO.test(c.start) && ISO.test(c.end) && c.end >= c.start)
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** O fechamento em que o dia ("AAAA-MM-DD" ou "AAAA-MM-DDTHH:mm") cai, ou null. */
export function closureOn(day: unknown, clinic: WithClosures) {
  const d = String(day ?? "").slice(0, 10);
  if (!ISO.test(d)) return null;
  return list(clinic).find((c) => d >= c.start && d <= c.end) ?? null;
}

export const isClosedOn = (day: unknown, clinic: WithClosures) =>
  closureOn(day, clinic) !== null;

type Period = ReturnType<typeof list>[number];

/** "de 24/12/2026 a 02/01/2027 (férias coletivas)" ou "em 20/01/2027 (padroeiro)" */
function label(c: Period) {
  const when =
    c.start === c.end
      ? `em ${brDate(c.start)}`
      : `de ${brDate(c.start)} a ${brDate(c.end)}`;
  return `${when}${c.note ? ` (${c.note})` : ""}`;
}

/** A volta: o primeiro dia depois do fechamento que não cai em outro fechamento. */
function reopening(c: Period, clinic: WithClosures) {
  let day = nextDay(c.end);
  for (let i = 0; i < 30; i++) {
    const next = closureOn(day, clinic);
    if (!next) break;
    day = nextDay(next.end);
  }
  return day;
}

/** A explicação para a IA: por que não dá e a partir de quando volta. */
export function closureReason(day: unknown, clinic: WithClosures) {
  const c = closureOn(day, clinic);
  if (!c) return "";
  return `A clínica estará fechada ${label(c)} e não atende nesse período. Os atendimentos voltam em ${brDate(reopening(c, clinic))}.`;
}

/** Os fechamentos de hoje em diante, para o prompt ("de X a Y (motivo)"). */
export function upcomingClosures(clinic: WithClosures, today: string) {
  return list(clinic)
    .filter((c) => c.end >= today)
    .map(label);
}

/**
 * Tira do resultado de consultar_disponibilidade os horários que caem num fechamento (vale para
 * qualquer agenda: Google, Clínica Experts ou a de outro sistema) e marca o horário pedido como
 * não livre se ele cai num fechamento.
 */
export function withoutClosures<T extends Record<string, unknown>>(
  result: T,
  clinic: WithClosures,
): T {
  if (!list(clinic).length) return result;
  const out: Record<string, unknown> = { ...result };
  if (Array.isArray(result.horarios_livres)) {
    out.horarios_livres = (
      result.horarios_livres as { data_hora?: unknown }[]
    ).filter((s) => !isClosedOn(s?.data_hora, clinic));
  }
  if (result.horario_pedido && isClosedOn(result.horario_pedido, clinic)) {
    out.horario_pedido_livre = false;
  }
  return out as T;
}

/**
 * O período pedido começa num fechamento? Então a próxima consulta começa na volta (uma semana),
 * para a IA já oferecer os primeiros horários depois dele. Devolve também o motivo.
 */
export function afterClosureParams(
  params: Record<string, unknown>,
  clinic: WithClosures,
) {
  const from = String(params.data_inicio ?? "").slice(0, 10);
  const c = closureOn(from, clinic);
  if (!c) return null;
  const start = reopening(c, clinic);
  return {
    params: { ...params, data_inicio: start, data_fim: nextDay(start, 6) },
    reason: closureReason(from, clinic),
  };
}
