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
import type { EstadoEjecutivo, Norma } from './modelo';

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

/**
 * What undoing or restoring the decree means today. Decrees that set the same
 * variable stack up: only the last one in force counts, and taking it down goes
 * back to the value before it, skipping those that were taken down meanwhile.
 */
function efectosDe(estado: GameState, normas: Norma[], norma: Norma, vuelve: boolean): Effect[] {
  const { deshacer, rehacer, si } = norma.reversion!;
  if (!si) return vuelve ? rehacer : deshacer;
  const serie = normas.filter((n) => n.eficaz && n.reversion?.si?.ruta === si.ruta);
  const i = serie.indexOf(norma);
  if (serie.slice(i + 1).some((n) => n.vigente)) return [];
  let base = norma;
  for (let k = i - 1; k >= 0 && !serie[k]!.vigente && serie[k]!.reversion!.si!.aplicada === base.reversion!.si!.anterior; k--) base = serie[k]!;
  // Something else (a law) changed it since: it stays.
  if (leer(estado, si.ruta) !== (vuelve ? base.reversion!.si!.anterior : si.aplicada)) return [];
  return vuelve ? rehacer : base.reversion!.deshacer;
}

/** Subscription to `ejecutivo.vigencia` for a system whose measures can be undone. */
export function alCambiarVigencia(sistema: string): SignalHandler {
  return (s, ctx) => {
    const d = s.datos as { norma: string; cambio: CambioVigencia };
    const { normas } = ctx.estado.ejecutivo as EstadoEjecutivo;
    const norma = normas.find((n) => n.id === d.norma);
    if (!norma?.reversion || norma.medida.split('.')[0] !== sistema) return;
    const causa: Cause = { tipo: 'senal', id: 'ejecutivo.vigencia', ...(s.causa ? { origen: s.causa } : {}) };
    try {
      ctx.aplicar(efectosDe(ctx.estado, normas, norma, d.cambio === 'restablecida'), causa);
    } catch (err) {
      // The world moved on (the company was sold back, the ministry no longer exists): nothing to undo.
      if (!(err instanceof EffectError)) throw err;
      ctx.aplicar([{ op: 'hecho', tipo: 'fallo_sin_efecto', etiquetas: [norma.id], datos: { motivo: err.message }, importancia: 2 }], causa);
    }
  };
}
