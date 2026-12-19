/**
 * What a measure would change, worked out on a copy of the game (D-111): the same engine, so what is shown before
 * signing is what happens. For a bill, what would happen if it were promulgated as presented.
 */
import type { SimulationConfig } from './core/simulation';
import { deserialize, serialize } from './core/persistence';
import type { Simulation } from './core/simulation';
import type { Norma } from './sistemas/ejecutivo';

export interface Ensayo {
  /** The copy before and after; null when it cannot be done. */
  antes: Simulation;
  despues: Simulation;
  /** `firma`: it applies on signing. `promulgacion`: only if Congress passes it. `traba`: it would be signed and not carried out. */
  cuando: 'firma' | 'promulgacion' | 'traba';
  traba: string | null;
}

export function ensayar(sim: Simulation, config: SimulationConfig, actor: string, accion: string, params: unknown): Ensayo | { motivos: string[] } {
  const guardada = serialize(sim);
  const antes = deserialize(guardada, config).sim;
  const despues = deserialize(guardada, config).sim;
  const r = despues.act(actor, accion, params, { aceptarRiesgo: true });
  if (r.estado !== 'ejecutada') return { motivos: 'motivos' in r ? r.motivos : ['Hay que confirmarla'] };
  const norma = (r.efectos.find((e) => e.op === 'registrar_norma') as { norma?: Norma } | undefined)?.norma;
  if (norma?.traba) return { antes, despues, cuando: 'traba', traba: norma.traba };
  const proyectos = r.efectos.filter((e) => e.op === 'presentar_proyecto') as unknown as { titulo: string; accion: string; params: unknown; autor: string; partes?: { titulo: string; accion: string; params: unknown }[] }[];
  if (proyectos.length === 0) return { antes, despues, cuando: 'firma', traba: null };
  for (const p of proyectos) {
    for (const m of p.partes ?? [p]) despues.bus.emit({ nombre: 'congreso.leyPromulgada', dia: despues.today, datos: { proyecto: 'ensayo', titulo: m.titulo, accion: m.accion, params: m.params, ley: 'Ensayo', autor: p.autor } });
  }
  despues.bus.flush();
  return { antes, despues, cuando: 'promulgacion', traba: null };
}
