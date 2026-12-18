/** Fictional alternate scenario. Ordinary games keep their constitutional rules. */
import { fromYMD, parseISO, type Day } from './calendar';
import type { GameState } from './state';
export const RETORNO_DEMOCRATICO = fromYMD(2029, 3, 1);
export type PasoTransicion = 'observacion' | 'dialogo' | 'garantias' | 'convocatoria';
export interface ConsejoRegimen {
  pasos: Partial<Record<PasoTransicion, { dia: Day; motivo: string }>>;
  retorno: Day;
  completado: boolean;
}
export const nuevoConsejo = (): ConsejoRegimen => ({ pasos: {}, retorno: RETORNO_DEMOCRATICO, completado: false });
export const consejoDe = (estado: GameState): ConsejoRegimen =>
  (estado.modos as { consejo?: ConsejoRegimen } | undefined)?.consejo ?? nuevoConsejo();
/** Historical identity and institutional context; the economic model is an alternate simulation. */
export interface RegimenHistorico {
  id: string; nombre: string; cargo: string; partido: string | null; desde: string; hasta: string | null;
  tipo: string; regimen: string; ambito: string;
  congreso: 'nacional' | 'sin_congreso' | 'clausurado';
  apertura?: string;
}
export const historicoDe = (estado: GameState): RegimenHistorico | undefined =>
  (estado.modos as { historico?: RegimenHistorico } | undefined)?.historico;
export function diaHistorico(estado: GameState, hoy: Day): Day {
  const h = historicoDe(estado);
  return h ? parseISO(h.desde) + hoy - estado.meta.fechaInicio : hoy;
}
/** True when ordinary legislative/electoral machinery must not operate. Also covers pre-national scenarios, without calling them dictatorships in the UI. */
export const dictaduraVigente = (estado: GameState, hoy: Day): boolean => {
  const h = historicoDe(estado);
  if (h?.congreso === 'sin_congreso') return !h.apertura || diaHistorico(estado,hoy) < parseISO(h.apertura);
  if (h?.congreso === 'clausurado') return hoy < consejoDe(estado).retorno;
  return (estado.modos as { modo?: string } | undefined)?.modo === 'dictadura' && hoy < consejoDe(estado).retorno;
};
export const consejoDisponible = (estado: GameState, hoy: Day): boolean =>
  dictaduraVigente(estado,hoy) && historicoDe(estado)?.congreso !== 'sin_congreso';
