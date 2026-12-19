/**
 * Archive (Etapa 10E, D-080): once a week it writes down what anybody could
 * read in the markets page, so that the screens can draw how it changed. No
 * other system reads it: it changes nothing in the game.
 */
import { weekday, type Day } from '../../core/calendar';
import type { SystemDef } from '../../core/system';
import type { EstadoConflictos } from '../conflictos';
import type { EstadoEconomia } from '../economia';

export interface SemanaDeMercado {
  dia: Day;
  oficial: number;
  paralelo: number;
  /** MUSD. */
  reservas: number;
  riesgo: number;
  /** Policy rate, % per year. */
  tasa: number;
  /** 0..100. */
  pazSocial: number;
  /** What was pushing the risk and the gap that week (D-119). Absent in older weeks. */
  causas?: { riesgo: Record<string, number>; brecha: Record<string, number> };
}
export interface EstadoArchivo {
  /** Newest last. */
  semanas: SemanaDeMercado[];
}

/** Two terms. */
const MAXIMO = 420;
const redondo = (x: number, decimales: number) => Number(x.toFixed(decimales));

const redondear = (x: Record<string, number>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, redondo(v, 4)]));

export const sistemaArchivo: SystemDef<EstadoArchivo> = {
  id: 'archivo',
  version: 1,
  dependeDe: ['economia', 'conflictos'],
  estadoInicial: () => ({ semanas: [] }),
  procesos: [
    {
      id: 'archivo.anotar',
      fase: 'cierre',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const { semanas } = ctx.propio;
        // Mondays, and the first day there is one to write down.
        if (semanas.length > 0 && weekday(ctx.hoy) !== 1) return;
        const eco = ctx.estado.economia as EstadoEconomia;
        semanas.push({
          dia: ctx.hoy, oficial: redondo(eco.cambio.oficial, 1), paralelo: redondo(eco.cambio.paralelo, 1), reservas: redondo(eco.externo.reservas, 0),
          riesgo: redondo(eco.mercado.riesgoPais, 0), tasa: eco.politica.tasaPolitica, pazSocial: redondo((ctx.estado.conflictos as EstadoConflictos).pazSocial, 1),
          ...(eco.mercado.causas ? { causas: { riesgo: redondear(eco.mercado.causas.riesgo), brecha: redondear(eco.mercado.causas.brecha) } } : {}),
        });
        if (semanas.length > MAXIMO) semanas.splice(0, semanas.length - MAXIMO);
      },
    },
  ],
};
