/** Fictional alternate scenario, independent from the ordinary constitutional game.
 * Fixed transition before the 2029 elections: no permanent authoritarian endgame.
 */
import { fromYMD, type Day } from './calendar';
import type { GameState } from './state';
export const RETORNO_DEMOCRATICO = fromYMD(2029, 3, 1);
export const dictaduraVigente = (estado: GameState, hoy: Day): boolean =>
  (estado.modos as { modo?: string } | undefined)?.modo === 'dictadura' && hoy < RETORNO_DEMOCRATICO;
