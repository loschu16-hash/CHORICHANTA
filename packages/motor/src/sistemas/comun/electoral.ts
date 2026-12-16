/**
 * Seat allocation rules (04-MARCO-CONSTITUCIONAL §6). Pure functions: the
 * Congress uses them to build its initial composition (D-022) and the
 * elections system will use them in Etapa 5.
 */

export type Votos = Record<string, number>;

/** Lists sorted by votes (desc), ties broken by id so results are deterministic. */
function ordenar(votos: Votos): [string, number][] {
  return Object.entries(votos)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * D'Hondt (Ley 19.945 arts. 160 and 161, Diputados). The law's threshold is 3 % of
 * the electoral roll: `minimo`, in votes. `umbral`, a fraction of the valid votes,
 * is the proxy for the scenario's past elections, which have no roll.
 * Ties between quotients are broken by total votes, then by id (the law uses a draw).
 */
export function dhondt(votos: Votos, bancas: number, umbral = 0, minimo = 0): Record<string, number> {
  if (!Number.isInteger(bancas) || bancas < 0) throw new Error(`Cantidad de bancas inválida: ${bancas}`);
  const total = Object.values(votos).reduce((s, v) => s + Math.max(0, v), 0);
  const listas = ordenar(votos).filter(([, v]) => total > 0 && v / total >= umbral && v >= minimo);
  const resultado: Record<string, number> = Object.fromEntries(listas.map(([id]) => [id, 0]));
  if (listas.length === 0) return resultado;
  const cocientes: { id: string; valor: number; votos: number }[] = [];
  for (const [id, v] of listas) for (let d = 1; d <= bancas; d++) cocientes.push({ id, valor: v / d, votos: v });
  cocientes.sort((a, b) => b.valor - a.valor || b.votos - a.votos || a.id.localeCompare(b.id));
  for (const c of cocientes.slice(0, bancas)) resultado[c.id] = (resultado[c.id] ?? 0) + 1;
  return resultado;
}

/** Senate (CN art. 54): two seats for the most voted list, one for the second. */
export function repartoSenado(votos: Votos): Record<string, number> {
  const [primero, segundo] = ordenar(votos);
  if (!primero) return {};
  const r: Record<string, number> = { [primero[0]]: 2 };
  if (segundo) r[segundo[0]] = 1;
  else r[primero[0]] = 3; // a single list cannot really happen; keep 3 seats filled
  return r;
}

/** Majorities of a chamber with `miembros` members (CN arts. 30, 53, 59, 64, 77, 83). */
export function mayorias(miembros: number) {
  return {
    miembros,
    /** Art. 64: quorum = absolute majority of members. */
    quorum: Math.floor(miembros / 2) + 1,
    absolutaMiembros: Math.floor(miembros / 2) + 1,
    /** Art. 30: two thirds of members (reform necessity). */
    dosTerciosMiembros: Math.ceil((2 * miembros) / 3),
  };
}

/** Two thirds of the members present (arts. 53, 59, 99 inc. 4). */
export function dosTercios(presentes: number): number {
  return Math.ceil((2 * presentes) / 3);
}
