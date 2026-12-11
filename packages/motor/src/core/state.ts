/**
 * The single serializable game state (§2.3). `meta` and `nucleo` belong to the
 * engine; every other top-level key is the slice of the system with that id.
 */
import type { Actor } from './actors';
import type { Day } from './calendar';
import type { PendingDecision } from './decisions';
import type { Fact } from './history';
import type { LedgerEntry } from './ledger';
import type { Modifier } from './modifiers';
import type { RngStore } from './rng';
import type { ScheduledItem } from './scheduler';

export interface ActorSeed {
  id: string;
  nombre: string;
  tipo: 'persona' | 'institucion';
  roles: string[];
  controlador: 'jugador' | 'ia';
}

/** Scenario definition as loaded from content (`content/escenarios`). */
export interface Scenario {
  id: string;
  nombre: string;
  descripcion?: string;
  /** 'YYYY-MM-DD': the first day simulated. */
  fecha_inicio: string;
  semilla?: string;
  /** Free parameters read by systems (e.g. `paso_vigentes`). */
  parametros: Record<string, unknown>;
  /** Institutional actors defined directly by the scenario (persons come from the `actores` system). */
  actores: ActorSeed[];
  /**
   * Initial data of each system, by system id (one YAML file per system in the
   * scenario folder), validated with the system's `esquemaEscenario`.
   */
  datos: Record<string, unknown>;
}

export interface MetaState {
  formato: 'chorichanta';
  escenario: Scenario;
  fechaInicio: Day;
  /** Last simulated day (fechaInicio - 1 before the first step). */
  dia: Day;
  semilla: string;
  rng: RngStore;
  /** Counter for deterministic ids. */
  secuencia: number;
}

export interface CoreState {
  flags: Record<string, boolean | number | string>;
  actores: Record<string, Actor>;
  agenda: ScheduledItem[];
  modificadores: Modifier[];
  decisiones: PendingDecision[];
  historial: Fact[];
  libro: LedgerEntry[];
}

export type GameState = { meta: MetaState; nucleo: CoreState } & Record<string, unknown>;

export const CORE_KEYS = new Set(['meta', 'nucleo']);
