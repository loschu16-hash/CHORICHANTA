/**
 * Effects: the only way to change state across systems (D-008, §2.5).
 * They are plain data (written in YAML content too) and always carry a cause.
 */
import type { Bus } from './bus';
import type { Day } from './calendar';
import type { Cause } from './cause';
import type { DecisionStore } from './decisions';
import type { History } from './history';
import type { Ledger } from './ledger';
import type { ModifierStore } from './modifiers';
import { getPath, setPath } from './paths';
import type { Scheduler } from './scheduler';
import type { GameState } from './state';
import type { FactorRegistry, VariableDef, VariableRegistry } from './variables';

export type Scalar = number | string | boolean | null;

export interface SetEffect { op: 'fijar'; ruta: string; valor: Scalar }
export interface AddEffect { op: 'sumar'; ruta: string; valor: number }
export interface MulEffect { op: 'multiplicar'; ruta: string; valor: number }
export interface ScheduleEffect {
  op: 'agendar';
  en_dias: number;
  efectos?: Effect[];
  evento?: string;
  senal?: { nombre: string; datos?: unknown };
}
export interface ModifierEffect { op: 'modificador'; id: string; clave: string; valor: number; dias?: number }
export interface RemoveModifierEffect { op: 'quitar_modificador'; id: string }
export interface FactEffect {
  op: 'hecho';
  tipo: string;
  etiquetas?: string[];
  actores?: string[];
  datos?: Record<string, unknown>;
  importancia?: number;
}
export interface SignalEffect { op: 'senal'; nombre: string; datos?: unknown }
export interface DecisionEffect {
  op: 'decision';
  actor: string;
  tipo: string;
  titulo: string;
  descripcion?: string;
  opciones: { id: string; texto: string; efectos: Effect[]; aportes?: Record<string, number> }[];
  vence_en_dias?: number;
  por_defecto?: string;
}
/** Gives or takes roles from an actor (appointments, removals, succession). */
export interface RolesEffect { op: 'roles'; actor: string; agregar?: string[]; quitar?: string[] }
/** Effects registered by systems (e.g. `abrirCausa` from the judiciary). */
export interface CustomEffect { op: string; [k: string]: unknown }

export type BuiltinEffect =
  | SetEffect | AddEffect | MulEffect | ScheduleEffect | ModifierEffect
  | RemoveModifierEffect | FactEffect | SignalEffect | DecisionEffect | RolesEffect;

export type Effect = BuiltinEffect | CustomEffect;

export const BUILTIN_OPS = new Set([
  'fijar', 'sumar', 'multiplicar', 'agendar', 'modificador',
  'quitar_modificador', 'hecho', 'senal', 'decision', 'roles',
]);

/** What the resolver needs from the running simulation. */
export interface EffectRuntime {
  readonly state: GameState;
  readonly today: Day;
  readonly variables: VariableRegistry;
  readonly factors: FactorRegistry;
  readonly modifiers: ModifierStore;
  readonly scheduler: Scheduler;
  readonly history: History;
  readonly bus: Bus;
  readonly ledger: Ledger;
  readonly decisions: DecisionStore;
  effectType(op: string): EffectTypeDef | undefined;
  nextId(prefix: string): string;
}

export interface EffectTypeDef {
  op: string;
  /** System that registers it. */
  dueno: string;
  /**
   * Checks the effect against the current state WITHOUT changing anything;
   * throws EffectError if it cannot be applied. Runs for the whole list before
   * any effect is applied, so custom effects keep lists atomic too.
   */
  verificar(effect: CustomEffect, rt: EffectRuntime, writer?: string): void;
  /** Applies the effect. `writer` is the system authorized to write, if any. */
  aplicar(effect: CustomEffect, cause: Cause, rt: EffectRuntime, writer?: string): void;
}

export class EffectError extends Error {}

function writable(rt: EffectRuntime, path: string, writer?: string): VariableDef {
  const def = rt.variables.find(path);
  if (!def) throw new EffectError(`Ruta no registrada como variable: "${path}"`);
  if (!def.escribible && writer !== def.dueno) {
    throw new EffectError(`La variable "${path}" solo la modifica su sistema dueño (${def.dueno})`);
  }
  return def;
}

function writeValue(rt: EffectRuntime, path: string, value: unknown, cause: Cause): void {
  const before = getPath(rt.state, path);
  if (Object.is(before, value)) return;
  setPath(rt.state, path, value);
  rt.ledger.add({ dia: rt.today, ruta: path, antes: before, despues: value, causa: cause });
}

function numericValue(path: string, current: unknown): number {
  if (typeof current !== 'number' || !Number.isFinite(current)) {
    throw new EffectError(`La variable "${path}" no tiene un valor numérico (vale ${String(current)})`);
  }
  return current;
}

/**
 * Checks an effect against the current state without changing anything, so
 * that a list is rejected as a whole instead of being half-applied.
 * Custom effect types are checked with their own `verificar`.
 */
export function precheckEffect(rt: EffectRuntime, effect: Effect, writer?: string): void {
  switch (effect.op) {
    case 'fijar': {
      const e = effect as SetEffect;
      const def = writable(rt, e.ruta, writer);
      const v = e.valor;
      if (def.tipo === 'numero' && (typeof v !== 'number' || !Number.isFinite(v))) throw new EffectError(`"${e.ruta}" espera un número`);
      if (def.tipo === 'booleano' && typeof v !== 'boolean') throw new EffectError(`"${e.ruta}" espera verdadero/falso`);
      if (def.tipo === 'texto' && typeof v !== 'string' && v !== null) throw new EffectError(`"${e.ruta}" espera un texto`);
      return;
    }
    case 'sumar':
    case 'multiplicar': {
      const e = effect as AddEffect | MulEffect;
      const def = writable(rt, e.ruta, writer);
      if (def.tipo !== 'numero') throw new EffectError(`"${e.ruta}" no es numérica`);
      if (typeof e.valor !== 'number' || !Number.isFinite(e.valor)) throw new EffectError(`${e.op}: valor no numérico`);
      numericValue(e.ruta, getPath(rt.state, e.ruta));
      return;
    }
    case 'agendar': {
      const e = effect as ScheduleEffect;
      if (!Number.isInteger(e.en_dias) || e.en_dias < 1) throw new EffectError('agendar: en_dias debe ser un entero >= 1');
      if (!e.efectos && !e.evento && !e.senal) throw new EffectError('agendar: falta qué agendar (efectos, evento o señal)');
      return;
    }
    case 'modificador': {
      const e = effect as ModifierEffect;
      if (!rt.factors.has(e.clave)) throw new EffectError(`Factor no registrado: "${e.clave}"`);
      if (e.dias !== undefined && (!Number.isInteger(e.dias) || e.dias < 1)) throw new EffectError('modificador: dias debe ser un entero >= 1');
      return;
    }
    case 'decision': {
      const e = effect as DecisionEffect;
      if (!rt.state.nucleo.actores[e.actor]) throw new EffectError(`decision: actor inexistente "${e.actor}"`);
      if (e.opciones.length === 0) throw new EffectError('decision: no tiene opciones');
      if (e.por_defecto !== undefined && !e.opciones.some((o) => o.id === e.por_defecto)) {
        throw new EffectError(`decision: la opción por defecto "${e.por_defecto}" no existe`);
      }
      return;
    }
    case 'roles': {
      const e = effect as RolesEffect;
      const actor = rt.state.nucleo.actores[e.actor];
      if (!actor) throw new EffectError(`roles: actor inexistente "${e.actor}"`);
      for (const r of e.quitar ?? []) {
        if (!actor.roles.includes(r)) throw new EffectError(`roles: "${e.actor}" no tiene el rol "${r}"`);
      }
      return;
    }
    case 'quitar_modificador':
    case 'hecho':
    case 'senal':
      return;
    default: {
      const def = rt.effectType(effect.op);
      if (!def) throw new EffectError(`Tipo de efecto desconocido: "${effect.op}"`);
      def.verificar(effect as CustomEffect, rt, writer);
    }
  }
}

/**
 * Applies effects in order, after checking all of them first (a list is
 * applied entirely or not at all). `writer` is the system on whose behalf they
 * run: it may write its own non-writable variables.
 */
export function applyEffects(rt: EffectRuntime, effects: readonly Effect[], cause: Cause, writer?: string): void {
  for (const effect of effects) precheckEffect(rt, effect, writer);
  for (const effect of effects) applyEffect(rt, effect, cause, writer);
}

export function applyEffect(rt: EffectRuntime, effect: Effect, cause: Cause, writer?: string): void {
  switch (effect.op) {
    case 'fijar': {
      const e = effect as SetEffect;
      const def = writable(rt, e.ruta, writer);
      let value: Scalar = e.valor;
      if (def.tipo === 'numero') {
        if (typeof value !== 'number' || !Number.isFinite(value)) throw new EffectError(`"${e.ruta}" espera un número`);
        value = rt.variables.clamp(def, value);
      } else if (def.tipo === 'booleano' && typeof value !== 'boolean') {
        throw new EffectError(`"${e.ruta}" espera verdadero/falso`);
      } else if (def.tipo === 'texto' && typeof value !== 'string' && value !== null) {
        throw new EffectError(`"${e.ruta}" espera un texto`);
      }
      writeValue(rt, e.ruta, value, cause);
      return;
    }
    case 'sumar':
    case 'multiplicar': {
      const e = effect as AddEffect | MulEffect;
      const def = writable(rt, e.ruta, writer);
      if (def.tipo !== 'numero') throw new EffectError(`"${e.ruta}" no es numérica`);
      const current = numericValue(e.ruta, getPath(rt.state, e.ruta));
      const next = e.op === 'sumar' ? current + e.valor : current * e.valor;
      writeValue(rt, e.ruta, rt.variables.clamp(def, next), cause);
      return;
    }
    case 'agendar': {
      const e = effect as ScheduleEffect;
      if (!Number.isInteger(e.en_dias) || e.en_dias < 1) throw new EffectError('agendar: en_dias debe ser un entero >= 1');
      if (!e.efectos && !e.evento && !e.senal) throw new EffectError('agendar: falta qué agendar (efectos, evento o señal)');
      const id = rt.nextId('agenda');
      rt.scheduler.add({
        id,
        dia: rt.today + e.en_dias,
        orden: rt.state.meta.secuencia, // the counter value nextId just used
        ...(e.efectos ? { efectos: e.efectos } : {}),
        ...(e.evento ? { evento: e.evento } : {}),
        ...(e.senal ? { senal: e.senal } : {}),
        causa: cause,
        ...(writer ? { escritor: writer } : {}),
      });
      return;
    }
    case 'modificador': {
      const e = effect as ModifierEffect;
      if (!rt.factors.has(e.clave)) throw new EffectError(`Factor no registrado: "${e.clave}"`);
      if (e.dias !== undefined && (!Number.isInteger(e.dias) || e.dias < 1)) {
        throw new EffectError('modificador: dias debe ser un entero >= 1');
      }
      rt.modifiers.add({
        id: e.id,
        clave: e.clave,
        valor: e.valor,
        desde: rt.today,
        hasta: e.dias === undefined ? null : rt.today + e.dias,
        causa: cause,
      });
      return;
    }
    case 'quitar_modificador': {
      rt.modifiers.remove((effect as RemoveModifierEffect).id);
      return;
    }
    case 'hecho': {
      const e = effect as FactEffect;
      rt.history.add({
        id: rt.nextId('hecho'),
        dia: rt.today,
        tipo: e.tipo,
        etiquetas: e.etiquetas ?? [],
        actores: e.actores ?? (cause.actor ? [cause.actor] : []),
        ...(e.datos ? { datos: e.datos } : {}),
        importancia: e.importancia ?? 1,
        causa: cause,
      });
      return;
    }
    case 'senal': {
      const e = effect as SignalEffect;
      rt.bus.emit({ nombre: e.nombre, datos: e.datos ?? null, dia: rt.today, causa: cause });
      return;
    }
    case 'decision': {
      const e = effect as DecisionEffect;
      if (!rt.state.nucleo.actores[e.actor]) throw new EffectError(`decision: actor inexistente "${e.actor}"`);
      const id = rt.nextId('decision');
      rt.decisions.add({
        id,
        actor: e.actor,
        tipo: e.tipo,
        titulo: e.titulo,
        ...(e.descripcion ? { descripcion: e.descripcion } : {}),
        opciones: e.opciones,
        creada: rt.today,
        vence: e.vence_en_dias === undefined ? null : rt.today + e.vence_en_dias,
        ...(e.por_defecto ? { porDefecto: e.por_defecto } : {}),
        causa: cause,
        ...(writer ? { escritor: writer } : {}),
      });
      rt.bus.emit({ nombre: 'nucleo.decisionPendiente', datos: { id, actor: e.actor, tipo: e.tipo }, dia: rt.today, causa: cause });
      return;
    }
    case 'roles': {
      const e = effect as RolesEffect;
      const actor = rt.state.nucleo.actores[e.actor];
      if (!actor) throw new EffectError(`roles: actor inexistente "${e.actor}"`);
      const quitar = e.quitar ?? [];
      const agregar = (e.agregar ?? []).filter((r) => !actor.roles.includes(r) || quitar.includes(r));
      const antes = [...actor.roles];
      actor.roles = [...actor.roles.filter((r) => !quitar.includes(r)), ...agregar];
      rt.ledger.add({ dia: rt.today, ruta: `nucleo.actores.${e.actor}.roles`, antes, despues: [...actor.roles], causa: cause });
      rt.bus.emit({ nombre: 'nucleo.rolesCambiados', datos: { actor: e.actor, agregados: agregar, quitados: quitar }, dia: rt.today, causa: cause });
      return;
    }
    default: {
      const def = rt.effectType(effect.op);
      if (!def) throw new EffectError(`Tipo de efecto desconocido: "${effect.op}"`);
      def.aplicar(effect as CustomEffect, cause, rt, writer);
    }
  }
}
