/** Fictional alternate scenario. Ordinary games keep their constitutional rules. */
import { formatAR, fromYMD, parseISO, type Day } from './calendar';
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
/** Days between the engine's calendar and the historical one: 0 outside a historical game. */
export function desfaseHistorico(estado: GameState): number {
  const h = historicoDe(estado);
  return h ? parseISO(h.desde) - estado.meta.fechaInicio : 0;
}
export function diaHistorico(estado: GameState, hoy: Day): Day {
  return hoy + desfaseHistorico(estado);
}
/** A day as the player reads it ('dd/mm/aaaa'): the historical date in a historical game. */
export function fechaTexto(estado: GameState, dia: Day): string {
  return formatAR(diaHistorico(estado, dia));
}
/** True when ordinary legislative/electoral machinery must not operate. Also covers pre-national scenarios, without calling them dictatorships in the UI. */
export const dictaduraVigente = (estado: GameState, hoy: Day): boolean => {
  const h = historicoDe(estado);
  if (h?.congreso === 'sin_congreso') return !h.apertura || diaHistorico(estado,hoy) < parseISO(h.apertura);
  if (h?.congreso === 'clausurado') return hoy < consejoDe(estado).retorno;
  return (estado.modos as { modo?: string } | undefined)?.modo === 'dictadura' && hoy < consejoDe(estado).retorno;
};
/** What only exists with a sitting Congress and elections. The engine refuses it and the menu hides it
 * while dictaduraVigente; besides, the engine refuses any measure framed as a law. */
export const SISTEMAS_CON_CONGRESO: readonly string[] = ['congreso', 'elecciones', 'campania'];
export const ACCIONES_CON_CONGRESO: readonly string[] = [
  'ejecutivo.vetar_parcial', 'ejecutivo.pedir_apoyo', 'ejecutivo.discurso_apertura', 'ejecutivo.informe_jgm', 'ejecutivo.enviar_ley_convenio', 'presupuesto.presentar_proyecto',
];
export const requiereCongreso = (a: { id: string; sistema: string }): boolean => SISTEMAS_CON_CONGRESO.includes(a.sistema) || ACCIONES_CON_CONGRESO.includes(a.id);
export const consejoDisponible = (estado: GameState, hoy: Day): boolean =>
  dictaduraVigente(estado,hoy) && historicoDe(estado)?.congreso !== 'sin_congreso';
