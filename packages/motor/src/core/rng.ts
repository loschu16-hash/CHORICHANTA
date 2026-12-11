/**
 * Seeded, splittable randomness (D-009).
 *
 * Each system draws from its own named stream so that adding randomness in one
 * system never shifts the sequence of another. Stream states live inside the
 * game state (`meta.rng`) and are therefore saved with the game.
 */

import { dlog, dsqrt } from './dmath';

export type RngState = [number, number, number, number];

export interface RngStore {
  semilla: string;
  flujos: Record<string, RngState>;
}

/** cyrb128 string hash → four 32-bit words. */
export function hashToState(text: string): RngState {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** A stream backed by a state array that is mutated in place (so it is saved). */
export class Rng {
  constructor(private readonly s: RngState) {}

  /** sfc32. */
  nextUint32(): number {
    let a = this.s[0] >>> 0;
    let b = this.s[1] >>> 0;
    let c = this.s[2] >>> 0;
    let d = this.s[3] >>> 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    this.s[0] = a >>> 0;
    this.s[1] = b >>> 0;
    this.s[2] = c >>> 0;
    this.s[3] = d >>> 0;
    return t >>> 0;
  }

  /** Uniform in [0, 1). */
  float(): number {
    return this.nextUint32() / 4294967296;
  }

  /** Uniform integer in [min, max] (inclusive). */
  int(min: number, max: number): number {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
      throw new Error(`Rango entero inválido: [${min}, ${max}]`);
    }
    return min + Math.floor(this.float() * (max - min + 1));
  }

  /** Uniform real in [min, max). */
  range(min: number, max: number): number {
    return min + this.float() * (max - min);
  }

  /** True with probability p. */
  chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return this.float() < p;
  }

  /**
   * Normal distribution: Marsaglia's polar method with deterministic math
   * (D-019). No trigonometry; no hidden cache (the second value is discarded).
   */
  normal(mean = 0, sd = 1): number {
    let u: number;
    let s: number;
    do {
      u = 2 * this.float() - 1;
      const v = 2 * this.float() - 1;
      s = u * u + v * v;
    } while (s >= 1 || s === 0);
    return mean + sd * u * dsqrt((-2 * dlog(s)) / s);
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('No se puede elegir de una lista vacía');
    return items[Math.floor(this.float() * items.length)] as T;
  }

  /** Weighted pick; weights must be >= 0 and not all zero. */
  weighted<T>(items: readonly T[], weight: (item: T) => number): T {
    let total = 0;
    for (const it of items) {
      const w = weight(it);
      if (w < 0 || !Number.isFinite(w)) throw new Error(`Peso inválido: ${w}`);
      total += w;
    }
    if (total <= 0) throw new Error('La suma de pesos es cero');
    let r = this.float() * total;
    for (const it of items) {
      r -= weight(it);
      if (r < 0) return it;
    }
    return items[items.length - 1] as T;
  }
}

/** Returns (creating if needed) the named stream stored in `store`. */
export function rngStream(store: RngStore, name: string): Rng {
  let state = store.flujos[name];
  if (!state) {
    state = hashToState(`${store.semilla}::${name}`);
    store.flujos[name] = state;
    const warm = new Rng(state);
    for (let i = 0; i < 12; i++) warm.nextUint32();
  }
  return new Rng(state);
}
