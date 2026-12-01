/**
 * Trava do dia da semana
 * ----------------------
 * Os modelos às vezes erram o dia da semana ("amanhã, quarta-feira, 01/12" quando 01/12 é
 * terça). Antes de enviar, o texto é conferido aqui: sempre que um dia da semana aparece colado
 * a uma data (01/12) ou a "hoje"/"amanhã", ele é trocado pelo dia certo. Não depende da IA.
 */

const NAMES = [
  "domingo",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
];
const WEEKDAY =
  "(segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)([-\u2010\u2011]feira)?";

/** Dia da semana certo, no mesmo estilo do original (maiúscula e "-feira"). */
function rewrite(original: string, feira: string | undefined, day: number) {
  let name = NAMES[day];
  if (feira && day >= 1 && day <= 5) name += "-feira";
  if (original[0] === original[0].toUpperCase()) {
    name = name[0].toUpperCase() + name.slice(1);
  }
  return name;
}

/** Hoje em Brasília, como data UTC ao meio-dia (só o dia importa). */
function todayInBrasilia(now: Date) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  })
    .format(now)
    .split("-")
    .map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** dd/mm sem ano: a próxima ocorrência a partir de hoje (até 1 ano), ou com o ano informado. */
function resolveDate(
  day: number,
  month: number,
  year: string | undefined,
  today: Date,
) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let y = year
    ? Number(year.length === 2 ? `20${year}` : year)
    : today.getUTCFullYear();
  let date = new Date(Date.UTC(y, month - 1, day, 12));
  if (date.getUTCDate() !== day) return null;
  // Sem ano e já passou há mais de uma semana: é do ano que vem (ex.: em dezembro, "05/01").
  if (!year && date.getTime() < today.getTime() - 7 * 86_400_000) {
    y += 1;
    date = new Date(Date.UTC(y, month - 1, day, 12));
    if (date.getUTCDate() !== day) return null;
  }
  return date;
}

export function fixWeekdays(text: string, now = new Date()) {
  const today = todayInBrasilia(now);

  // "amanhã, quarta-feira, 01/12" com 01/12 que não é amanhã: vale a data, sai o "amanhã".
  let out = text.replace(
    new RegExp(
      `\\b(hoje|amanh[ãa]),?\\s+(${WEEKDAY},?\\s*\\(?\\s*(?:dia\\s+)?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?)`,
      "gi",
    ),
    (match, when: string, rest: string, _n, _f, d, m, y) => {
      const date = resolveDate(Number(d), Number(m), y, today);
      if (!date) return match;
      const offset = /^hoje$/i.test(when) ? 0 : 1;
      const expected = today.getTime() + offset * 86_400_000;
      return date.getTime() === expected ? match : rest;
    },
  );

  // "quarta-feira, 01/12", "quarta, dia 01/12", "quarta (01/12)"
  out = out.replace(
    new RegExp(
      `\\b${WEEKDAY}(,?\\s*\\(?\\s*(?:dia\\s+)?)(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?`,
      "gi",
    ),
    (match, name: string, feira, sep, d, m, y) => {
      const date = resolveDate(Number(d), Number(m), y, today);
      if (!date) return match;
      return match.replace(
        `${name}${feira ?? ""}`,
        rewrite(name, feira, date.getUTCDay()),
      );
    },
  );

  // "01/12, quarta-feira", "01/12 (quarta)"
  out = out.replace(
    new RegExp(
      `\\b(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?(\\s*\\(\\s*|,\\s*|\\s+-\\s+)${WEEKDAY}`,
      "gi",
    ),
    (match, d, m, y, sep, name: string, feira) => {
      const date = resolveDate(Number(d), Number(m), y, today);
      if (!date) return match;
      return match.replace(
        new RegExp(`${name}${feira ?? ""}$`),
        rewrite(name, feira, date.getUTCDay()),
      );
    },
  );

  // "amanhã, quarta-feira", "hoje (sexta)". Quando há uma data logo depois, vale a data
  // (ela é o que vai para a agenda) e a troca acima já cuidou do dia da semana.
  out = out.replace(
    new RegExp(
      `\\b(hoje|amanh[ãa])(,?\\s*\\(?\\s*)${WEEKDAY}(?![-\\w])(?!,?\\s*\\(?\\s*(?:dia\\s+)?\\d{1,2}\\/)`,
      "gi",
    ),
    (match, when: string, sep, name: string, feira) => {
      const offset = /^hoje$/i.test(when) ? 0 : 1;
      const day = new Date(today.getTime() + offset * 86_400_000).getUTCDay();
      return `${when}${sep}${rewrite(name, feira, day)}`;
    },
  );
  return out;
}
