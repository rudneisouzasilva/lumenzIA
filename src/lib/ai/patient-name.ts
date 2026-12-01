/** Comparação de nomes de pacientes (sem acentos, maiúsculas nem "de/da/do"). */

const CONNECTORS = new Set(["de", "da", "do", "das", "dos", "e"]);

/** "Regiane de Souza Silva" → ["regiane", "souza", "silva"]. */
export function nameTokens(name: unknown): string[] {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !CONNECTORS.has(t));
}

/**
 * É a mesma pessoa? O primeiro nome igual e as partes do nome mais curto presentes no mais longo
 * ("Regiane Silva" e "Regiane de Souza Silva" sim; "Regiane" e "Maria Silva", não). Só o primeiro
 * nome dos dois lados também vale.
 */
export function samePatientName(a: unknown, b: unknown) {
  const x = nameTokens(a);
  const y = nameTokens(b);
  if (!x.length || !y.length || x[0] !== y[0]) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.every((t) => long.includes(t));
}
