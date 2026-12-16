/**
 * Whether someone has a final sentence that disqualifies them from office (Etapa 6C). Read from the state, so that the
 * systems the Justice depends on (Congress, elections) can ask without importing it.
 */
import type { GameState } from '../../core/state';

export function condenadoFirme(estado: GameState, personaje: string): boolean {
  const penales = (estado.justicia as { penales?: Record<string, { imputado: string; etapa: string; delito: string }> } | undefined)?.penales ?? {};
  return Object.values(penales).some((c) => c.imputado === personaje && c.etapa === 'firme' && c.delito !== 'desobediencia');
}
