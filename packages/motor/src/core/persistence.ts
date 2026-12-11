/**
 * Save files (§2.13, TEC-02): the complete state plus the versions needed to
 * migrate it. Loading then continuing must equal never having saved.
 */
import { rngStream } from './rng';
import { Simulation, type SimulationConfig } from './simulation';
import type { GameState } from './state';

export const FORMATO_PARTIDA = 'chorichanta-partida';
export const VERSION_PARTIDA = 1;

export interface SaveFile {
  formato: typeof FORMATO_PARTIDA;
  version: number;
  /** Version of each system's slice. */
  sistemas: Record<string, number>;
  hashContenido: string | null;
  estado: GameState;
}

export function serialize(sim: Simulation): string {
  const file: SaveFile = {
    formato: FORMATO_PARTIDA,
    version: VERSION_PARTIDA,
    sistemas: Object.fromEntries(sim.registries.ordered.map((s) => [s.id, s.version])),
    hashContenido: sim.config.hashContenido ?? null,
    estado: sim.state,
  };
  return JSON.stringify(file);
}

export class SaveError extends Error {}

export function deserialize(text: string, config: SimulationConfig): { sim: Simulation; advertencias: string[] } {
  let file: SaveFile;
  try {
    file = JSON.parse(text) as SaveFile;
  } catch {
    throw new SaveError('El archivo de partida no es JSON válido');
  }
  if (file?.formato !== FORMATO_PARTIDA) throw new SaveError('El archivo no es una partida de CHORICHANTA');
  if (file.version > VERSION_PARTIDA) {
    throw new SaveError(`La partida es de una versión más nueva del juego (${file.version} > ${VERSION_PARTIDA})`);
  }

  const advertencias: string[] = [];
  const prepared = Simulation.prepare(config);
  const state = file.estado;

  if ((config.hashContenido ?? null) !== file.hashContenido) {
    advertencias.push('El contenido del juego cambió desde que se guardó la partida.');
  }

  for (const s of prepared.registries.ordered) {
    const saved = file.sistemas[s.id];
    if (saved === undefined) {
      const init = {
        escenario: state.meta.escenario,
        fechaInicio: state.meta.fechaInicio,
        contenido: prepared.contenido,
        rng: rngStream(state.meta.rng, `init:${s.id}`),
      };
      state[s.id] = s.estadoInicial(init);
      // The actors a new system brings must exist too, exactly as in a new game.
      for (const a of s.actoresIniciales?.(init, state[s.id]) ?? []) {
        if (state.nucleo.actores[a.id]) throw new SaveError(`El sistema nuevo "${s.id}" aporta un actor que ya existe: "${a.id}"`);
        state.nucleo.actores[a.id] = { ...a, roles: [...a.roles] };
      }
      advertencias.push(`El sistema "${s.id}" no existía en la partida guardada: se inicializó.`);
      continue;
    }
    if (saved > s.version) {
      throw new SaveError(`La partida tiene el sistema "${s.id}" en una versión más nueva (${saved} > ${s.version})`);
    }
    let slice = state[s.id];
    for (let v = saved; v < s.version; v++) {
      const migrate = s.migraciones?.[v];
      if (!migrate) throw new SaveError(`Falta la migración del sistema "${s.id}" de la versión ${v} a la ${v + 1}`);
      slice = migrate(slice);
    }
    state[s.id] = slice;
  }

  for (const id of Object.keys(file.sistemas)) {
    if (!prepared.registries.ordered.some((s) => s.id === id)) {
      advertencias.push(`La partida tiene datos del sistema "${id}", que ya no existe; se conservan sin uso.`);
    }
  }

  return { sim: Simulation.fromState(prepared, state), advertencias };
}
