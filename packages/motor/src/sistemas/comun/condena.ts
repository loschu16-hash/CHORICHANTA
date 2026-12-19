/**
 * Whether someone cannot hold office or run because of a sentence (Etapa 6C, D-113). Read from the state, so that the
 * systems the Justice depends on (Congress, elections) can ask without importing it. It lasts as long as the
 * disqualification does: once a temporary one has been served, they can come back.
 */
import type { GameState } from '../../core/state';

interface Justicia {
  penales?: Record<string, { imputado: string; etapa: string; delito: string; cumplida?: boolean }>;
  inhabilitados?: Record<string, number | null>;
}
export function condenadoFirme(estado: GameState, personaje: string): boolean {
  const j = estado.justicia as Justicia | undefined;
  if (j?.inhabilitados && personaje in j.inhabilitados) return true;
  return Object.values(j?.penales ?? {}).some((c) => c.imputado === personaje && c.etapa === 'firme' && c.delito !== 'desobediencia' && !c.cumplida);
}
