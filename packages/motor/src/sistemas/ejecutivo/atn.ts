/**
 * ATN offered in a negotiation (Etapas 5C1 and 5C4): the same limits, legality
 * check (L-23548-5) and consequences as `fiscal.asignar_atn`, paid only if the
 * governor accepts.
 */
import type { Encuadre } from '../../core/actions';
import { clamp } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import type { SimContext } from '../../core/system';
import { DIAS_MES } from '../economia/modelo';
import { coparticipacionVigente } from '../fiscal/convenio';
import { participaciones, type EstadoFiscal } from '../fiscal/modelo';

const fiscal = (ctx: Pick<SimContext, 'estado'>) => ctx.estado.fiscal as EstadoFiscal | undefined;

/** An ATN against what the province gets each month from coparticipation. */
export function relativoAtn(ctx: SimContext, provincia: string, monto: number): number {
  const f = fiscal(ctx);
  if (!f) return 0;
  return monto / Math.max(1, f.hoy.coparticipable * DIAS_MES * (participaciones(coparticipacionVigente(ctx))[provincia] ?? 0));
}

export function motivosAtn(ctx: SimContext, monto: number): string[] {
  const f = fiscal(ctx);
  const motivos: string[] = [];
  if (!f || monto > f.fondoAtn) motivos.push(`El Fondo ATN tiene ${Math.floor(f?.fondoAtn ?? 0).toLocaleString('es-AR')} MARS`);
  if (!Object.values(ctx.estado.nucleo.actores).some((a) => a.roles.includes('ministro:interior'))) {
    motivos.push('No hay ministro del Interior: es quien asigna los ATN (Ley 23.548 art. 5)');
  }
  return motivos;
}

export const encuadreAtn = (ctx: SimContext, provincia: string): Encuadre => ({
  instrumento: 'decision_administrativa', materias: ['federal', 'presupuestaria'], facultad: 'atn', ministerio: 'interior',
  datos: { provincia, desequilibrio: fiscal(ctx)?.provincias[provincia]?.desequilibrio ?? false },
});

export function efectosAtn(ctx: SimContext, presidente: string, gobernador: string, provincia: string, monto: number, etiquetas: string[] = []): Effect[] {
  const relativo = relativoAtn(ctx, provincia, monto);
  return [
    { op: 'asignar_atn', provincia, monto },
    { op: 'sumar', ruta: `provincias.jurisdicciones.${provincia}.alineamiento`, valor: clamp(20 * relativo, 1, 15) },
    { op: 'relacion', de: gobernador, hacia: presidente, valor: clamp(25 * relativo, 2, 20), texto: 'Le giró ATN', dias: 180 },
    { op: 'hecho', tipo: 'atn', etiquetas: [provincia, 'atn', ...etiquetas], actores: [presidente, gobernador], datos: { provincia, monto }, importancia: 2 },
  ];
}
