/**
 * The contract every system implements (§3). Adding a system means writing a
 * module with this shape and registering it; the engine does not change.
 */
import type { z } from 'zod';
import type { ActionDef, ActOptions, ActOutcome, ActPreview, LegalityCheck } from './actions';
import type { PendingDecision } from './decisions';
import type { Signal } from './bus';
import type { Day } from './calendar';
import type { Cause } from './cause';
import type { Frequency, FaseNombre } from './clock';
import type { Condition } from './conditions';
import type { Effect, EffectTypeDef } from './effects';
import type { History } from './history';
import type { ModifierStore } from './modifiers';
import type { Rng } from './rng';
import type { SchemaHelpers } from './schemas';
import type { ActorSeed, GameState, Scenario } from './state';
import type { FactorDef, VariableDef } from './variables';

/** Validated content, by content type (see ContentDef.tipo). */
export type ContentBundle = Record<string, unknown>;

/** What any running code (process, action, listener) can see and do. */
export interface SimContext {
  readonly hoy: Day;
  readonly estado: GameState;
  aplicar(efectos: readonly Effect[], causa: Cause): void;
  emitir(nombre: string, datos?: unknown, causa?: Cause): void;
  evaluar(condicion: Condition, self?: unknown): boolean;
  readonly historial: History;
  readonly modificadores: ModifierStore;
  /** Named random stream (shared by name across the game). */
  rng(flujo: string): Rng;
  parametro<T = unknown>(clave: string): T | undefined;
  contenido<T = unknown>(tipo: string): T;
  servicio<T = unknown>(sistemaId: string): T;
  nuevoId(prefijo: string): string;
  // --- Acting on behalf of actors (used by the AI; same pipeline as the player, D-007) ---
  acciones(): ActionDef<any>[];
  /** Availability and legality of an action, without executing it. */
  previsualizar(actorId: string, accionId: string, params?: unknown): ActPreview;
  actuar(actorId: string, accionId: string, params?: unknown, opciones?: ActOptions): ActOutcome;
  decisionesDe(actorId: string): readonly PendingDecision[];
  decidir(decisionId: string, opcionId: string, actorId: string): { ok: boolean; motivo?: string };
}

/** What code outside the systems (tools, UI) may use: it can look, not change. */
export type ReadContext = Pick<
  SimContext,
  'hoy' | 'estado' | 'evaluar' | 'historial' | 'modificadores' | 'parametro' | 'contenido' | 'servicio'
>;

export interface ProcessContext<P> extends SimContext {
  /** The system's own slice (writable directly by its processes, D-008). */
  readonly propio: P;
  /** The system's own random stream. */
  readonly rngPropio: Rng;
}

export interface ProcessDef<P> {
  id: string;
  fase: FaseNombre;
  frecuencia: Frequency;
  ejecutar(ctx: ProcessContext<P>): void;
}

export interface ContentDef {
  /** Key in the content bundle, e.g. 'calendario.feriados'. */
  tipo: string;
  /**
   * Path relative to content/:
   *  - a .yaml file;
   *  - a directory ending in '/': its files are merged into one list;
   *  - with `carpetas: true`, a directory whose SUBFOLDERS are items: the
   *    subfolder's `indice.yaml` is the item and every other `x.yaml` becomes
   *    `item.datos.x` (used for scenarios).
   */
  archivo: string;
  carpetas?: boolean;
  esquema(h: SchemaHelpers): z.ZodType;
  opcional?: boolean;
}

export interface InitContext {
  escenario: Scenario;
  fechaInicio: Day;
  contenido: ContentBundle;
  rng: Rng;
}

export type SignalHandler = (signal: Signal, ctx: SimContext) => void;

export interface SystemDef<P = unknown> {
  id: string;
  /** Version of this system's state shape, for save migrations. */
  version: number;
  dependeDe?: string[];
  /** `dueno` is filled in with the system id. */
  variables?: Omit<VariableDef, 'dueno'>[];
  factores?: Omit<FactorDef, 'dueno'>[];
  contenido?: ContentDef[];
  /**
   * Schema of this system's data inside a scenario (`escenario.datos[id]`,
   * the file `<id>.yaml` of the scenario folder). If declared, the data is
   * required unless the schema itself accepts `undefined`.
   */
  esquemaEscenario?(h: SchemaHelpers): z.ZodType;
  estadoInicial(init: InitContext): P;
  /** Actors (persons, institutions) this system brings into the game at creation. */
  actoresIniciales?(init: InitContext, estado: P): ActorSeed[];
  procesos?: ProcessDef<P>[];
  acciones?: ActionDef<any>[];
  tiposEfecto?: (Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType })[];
  controlesLegalidad?: Omit<LegalityCheck, 'dueno'>[];
  suscripciones?: Record<string, SignalHandler>;
  /**
   * A read-only API offered to other systems (via ctx.servicio). Built once per
   * simulation; `propio` reads this system's current slice.
   */
  servicio?(contenido: ContentBundle, escenario: Scenario, propio: () => P): unknown;
  /** migraciones[v] turns a slice of version v into version v + 1. */
  migraciones?: Record<number, (viejo: unknown) => unknown>;
}
