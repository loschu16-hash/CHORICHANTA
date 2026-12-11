/**
 * How each official statistic is measured from the real economy (D-030).
 * A measure reads some values every day and aggregates them over the period:
 *  - `fin`: value at the end of the period (price and wage indices);
 *  - `promedio`: average over the period (activity, unemployment, poverty);
 *  - `suma`: total over the period (monthly trade flows, read as per-day amounts).
 * `variaciones` lists the values whose change against the previous period (and
 * the same period a year before) is published too.
 */
import type { GameState } from '../../core/state';
import { DIAS_MES, type EstadoEconomia } from '../economia/modelo';
import type { EstadoFiscal } from '../fiscal/modelo';

export type Agregacion = 'fin' | 'promedio' | 'suma';

export interface Medida {
  agregacion: Agregacion;
  /** `estado` gives access to other systems (the Treasury) that may not exist: then it returns {} and nothing is measured. */
  leer(e: EstadoEconomia, estado: GameState): Record<string, number>;
  variaciones: string[];
  /** Values derived from the aggregated ones (e.g. the trade balance). */
  derivar?(v: Record<string, number>): Record<string, number>;
}

export const MEDIDAS: Record<string, Medida> = {
  ipc: { agregacion: 'fin', leer: (e) => ({ indice: e.precios.nivel }), variaciones: ['indice'] },
  salarios: { agregacion: 'fin', leer: (e) => ({ indice: e.trabajo.salarioNominal }), variaciones: ['indice'] },
  emae: { agregacion: 'promedio', leer: (e) => ({ indice: e.actividad.emae }), variaciones: ['indice'] },
  ipi: { agregacion: 'promedio', leer: (e) => ({ indice: e.actividad.industria }), variaciones: ['indice'] },
  pbi: { agregacion: 'promedio', leer: (e) => ({ indice: e.actividad.emae }), variaciones: ['indice'] },
  desocupacion: { agregacion: 'promedio', leer: (e) => ({ tasa: e.trabajo.desempleo }), variaciones: [] },
  pobreza: { agregacion: 'promedio', leer: (e) => ({ pobreza: e.social.pobreza, indigencia: e.social.indigencia }), variaciones: [] },
  ica: {
    agregacion: 'suma',
    leer: (e) => ({ exportaciones: e.externo.exportaciones / DIAS_MES, importaciones: e.externo.importaciones / DIAS_MES }),
    variaciones: ['exportaciones', 'importaciones'],
    derivar: (v) => ({ saldo: (v.exportaciones ?? 0) - (v.importaciones ?? 0) }),
  },
  // Etapa 4B: the Treasury (MARS per day, summed over the month).
  recaudacion: {
    agregacion: 'suma',
    leer: (_e, s) => {
      const h = (s.fiscal as EstadoFiscal | undefined)?.hoy;
      return h ? { total: h.recaudacionTotal } : ({} as Record<string, number>);
    },
    variaciones: ['total'],
  },
  resultado_fiscal: {
    agregacion: 'suma',
    leer: (_e, s) => {
      const h = (s.fiscal as EstadoFiscal | undefined)?.hoy;
      return h ? { primario: h.resultadoPrimario, financiero: h.resultadoFinanciero } : ({} as Record<string, number>);
    },
    variaciones: [],
  },
};
