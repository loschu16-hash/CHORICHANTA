/**
 * How each official statistic is measured from the real economy (D-030).
 * A measure reads some values every day and aggregates them over the period:
 *  - `fin`: value at the end of the period (price and wage indices);
 *  - `promedio`: average over the period (activity, unemployment, poverty);
 *  - `suma`: total over the period (monthly trade flows, read as per-day amounts).
 * `variaciones` lists the values whose change against the previous period (and
 * the same period a year before) is published too.
 */
import { DIAS_MES, type EstadoEconomia } from '../economia/modelo';

export type Agregacion = 'fin' | 'promedio' | 'suma';

export interface Medida {
  agregacion: Agregacion;
  leer(e: EstadoEconomia): Record<string, number>;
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
};
