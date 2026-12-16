/**
 * A decree's life after it is issued (Etapa 6A, D-050). When a court suspends or
 * annuls it, or Congress repeals it, the system that owns the measure undoes it
 * with its own write rights (D-008); if the suspension is lifted, it applies it
 * again. Each decree carries how to do it, worked out the day it was signed.
 */
import type { Cause } from '../../core/cause';
import { EffectError, type Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { SignalHandler } from '../../core/system';
import type { EstadoEjecutivo } from './modelo';

export interface Reversion {
  deshacer: Effect[];
  rehacer: Effect[];
  /** Only undone while the variable still has the value this decree gave it: a later decree may have changed it. */
  si?: { ruta: string; aplicada: number; anterior: number };
}

export type CambioVigencia = 'suspendida' | 'restablecida' | 'nula' | 'derogada';

function leer(estado: GameState, ruta: string): unknown {
  return ruta.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], estado);
}

/** Subscription to `ejecutivo.vigencia` for a system whose measures can be undone. */
export function alCambiarVigencia(sistema: string): SignalHandler {
  return (s, ctx) => {
    const d = s.datos as { norma: string; cambio: CambioVigencia };
    const norma = (ctx.estado.ejecutivo as EstadoEjecutivo).normas.find((n) => n.id === d.norma);
    if (!norma?.reversion || norma.medida.split('.')[0] !== sistema) return;
    const { deshacer, rehacer, si } = norma.reversion;
    const vuelve = d.cambio === 'restablecida';
    if (si && leer(ctx.estado, si.ruta) !== (vuelve ? si.anterior : si.aplicada)) return;
    const causa: Cause = { tipo: 'senal', id: 'ejecutivo.vigencia', ...(s.causa ? { origen: s.causa } : {}) };
    try {
      ctx.aplicar(vuelve ? rehacer : deshacer, causa);
    } catch (err) {
      // The world moved on (the company was sold back, the ministry no longer exists): nothing to undo.
      if (!(err instanceof EffectError)) throw err;
      ctx.aplicar([{ op: 'hecho', tipo: 'fallo_sin_efecto', etiquetas: [norma.id], datos: { motivo: err.message }, importancia: 2 }], causa);
    }
  };
}
