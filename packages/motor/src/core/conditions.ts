/**
 * Declarative conditions (§2.10, D-011). One evaluator serves events, actions,
 * AI and endings. No `eval`: conditions are data.
 *
 * Inside `contar`, paths starting with `$.` are relative to the current item.
 */
import { parseISO, toYMD, weekday, type Day } from './calendar';
import type { History } from './history';
import { getPath } from './paths';
import type { Rng } from './rng';
import type { GameState } from './state';

export type ValueRef = { var: string };
export type Comparable = number | string | boolean | null | ValueRef;

export interface VarCondition {
  var: string;
  mayor?: Comparable;
  mayor_igual?: Comparable;
  menor?: Comparable;
  menor_igual?: Comparable;
  igual?: Comparable;
  distinto?: Comparable;
}

export interface HistoryCondition {
  historial: {
    tipo?: string;
    etiqueta?: string;
    actor?: string;
    ultimos_dias?: number;
    /** Default 1. */
    minimo?: number;
    maximo?: number;
  };
}

type OneOrMany = number | number[];

export interface DateCondition {
  fecha: {
    mes?: OneOrMany;
    dia?: OneOrMany;
    /** 0 = domingo ... 6 = sábado. */
    dia_semana?: OneOrMany;
    /** 'YYYY-MM-DD', inclusive. */
    desde?: string;
    hasta?: string;
  };
}

export interface CountCondition {
  contar: {
    /** Path to a collection (object of entities or array). */
    en: string;
    donde: Condition;
    minimo?: number;
    maximo?: number;
  };
}

export type Condition =
  | { todas: Condition[] }
  | { alguna: Condition[] }
  | { no: Condition }
  | VarCondition
  | { flag: string }
  | HistoryCondition
  | DateCondition
  | CountCondition
  | { azar: number }
  | { siempre: boolean };

export interface ConditionContext {
  state: GameState;
  today: Day;
  history: History;
  /** Required only if the condition uses `azar`. */
  rng?: Rng;
  /** Current item inside `contar`. */
  self?: unknown;
}

export class ConditionError extends Error {}

const COMPARATORS = ['mayor', 'mayor_igual', 'menor', 'menor_igual', 'igual', 'distinto'] as const;

function readVar(path: string, ctx: ConditionContext): unknown {
  if (path.startsWith('$.')) {
    if (ctx.self === undefined) throw new ConditionError(`"${path}" solo puede usarse dentro de "contar"`);
    return getPath(ctx.self, path.slice(2));
  }
  return getPath(ctx.state, path);
}

function resolve(value: Comparable, ctx: ConditionContext): unknown {
  if (value !== null && typeof value === 'object') return readVar(value.var, ctx);
  return value;
}

function compare(op: (typeof COMPARATORS)[number], a: unknown, b: unknown): boolean {
  switch (op) {
    case 'igual':
      return a === b;
    case 'distinto':
      return a !== b;
    default: {
      if (typeof a !== 'number' || typeof b !== 'number') return false;
      if (op === 'mayor') return a > b;
      if (op === 'mayor_igual') return a >= b;
      if (op === 'menor') return a < b;
      return a <= b;
    }
  }
}

function inSet(value: number, spec: OneOrMany | undefined): boolean {
  if (spec === undefined) return true;
  return Array.isArray(spec) ? spec.includes(value) : spec === value;
}

const isoCache = new Map<string, Day>();
function iso(text: string): Day {
  let d = isoCache.get(text);
  if (d === undefined) {
    d = parseISO(text);
    isoCache.set(text, d);
  }
  return d;
}

export function evaluate(cond: Condition, ctx: ConditionContext): boolean {
  if ('todas' in cond) return cond.todas.every((c) => evaluate(c, ctx));
  if ('alguna' in cond) return cond.alguna.some((c) => evaluate(c, ctx));
  if ('no' in cond) return !evaluate(cond.no, ctx);
  if ('siempre' in cond) return cond.siempre;
  if ('flag' in cond) return Boolean(ctx.state.nucleo.flags[cond.flag]);
  if ('azar' in cond) {
    if (!ctx.rng) throw new ConditionError('La condición "azar" necesita un generador aleatorio');
    return ctx.rng.chance(cond.azar);
  }
  if ('var' in cond) {
    const value = readVar(cond.var, ctx);
    let anyComparator = false;
    for (const op of COMPARATORS) {
      const ref = cond[op];
      if (ref === undefined) continue;
      anyComparator = true;
      if (!compare(op, value, resolve(ref, ctx))) return false;
    }
    if (!anyComparator) throw new ConditionError(`La condición sobre "${cond.var}" no tiene comparador`);
    return true;
  }
  if ('historial' in cond) {
    const h = cond.historial;
    const n = ctx.history.count({
      ...(h.tipo !== undefined ? { tipo: h.tipo } : {}),
      ...(h.etiqueta !== undefined ? { etiqueta: h.etiqueta } : {}),
      ...(h.actor !== undefined ? { actor: h.actor } : {}),
      ...(h.ultimos_dias !== undefined ? { desde: ctx.today - h.ultimos_dias + 1 } : {}),
    });
    if (n < (h.minimo ?? 1)) return false;
    return h.maximo === undefined || n <= h.maximo;
  }
  if ('fecha' in cond) {
    const f = cond.fecha;
    const { m, d } = toYMD(ctx.today);
    if (!inSet(m, f.mes) || !inSet(d, f.dia) || !inSet(weekday(ctx.today), f.dia_semana)) return false;
    if (f.desde !== undefined && ctx.today < iso(f.desde)) return false;
    if (f.hasta !== undefined && ctx.today > iso(f.hasta)) return false;
    return true;
  }
  if ('contar' in cond) {
    const c = cond.contar;
    const coll = getPath(ctx.state, c.en);
    if (coll === null || typeof coll !== 'object') {
      throw new ConditionError(`"${c.en}" no es una colección`);
    }
    const items = Array.isArray(coll) ? coll : Object.values(coll);
    let n = 0;
    for (const item of items) if (evaluate(c.donde, { ...ctx, self: item })) n++;
    if (c.minimo !== undefined && n < c.minimo) return false;
    if (c.maximo !== undefined && n > c.maximo) return false;
    return true;
  }
  throw new ConditionError(`Condición no reconocida: ${JSON.stringify(cond)}`);
}

/**
 * Absolute variable paths a condition reads, for static validation. Relative
 * `$.x` paths inside `contar` are reported as `<en>.*.x`.
 */
export function conditionPaths(cond: Condition): string[] {
  const out: string[] = [];
  const walk = (c: Condition, coll?: string): void => {
    // A `$.` path outside `contar` is reported as-is so validation rejects it.
    const add = (p: string): void => {
      out.push(p.startsWith('$.') && coll ? `${coll}.*.${p.slice(2)}` : p);
    };
    if ('todas' in c) c.todas.forEach((x) => walk(x, coll));
    else if ('alguna' in c) c.alguna.forEach((x) => walk(x, coll));
    else if ('no' in c) walk(c.no, coll);
    else if ('var' in c) {
      add(c.var);
      for (const op of COMPARATORS) {
        const ref = c[op];
        if (ref !== null && typeof ref === 'object') add(ref.var);
      }
    } else if ('contar' in c) walk(c.contar.donde, c.contar.en);
  };
  walk(cond);
  return out;
}
