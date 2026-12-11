/**
 * Permanent memory of the game (§2.9, CON-03): facts with type, tags, actors,
 * data, cause and importance. Conditions, AI and media query it.
 */
import type { Day } from './calendar';
import type { Cause } from './cause';

export interface Fact {
  id: string;
  dia: Day;
  tipo: string;
  etiquetas: string[];
  actores: string[];
  datos?: Record<string, unknown>;
  importancia: number;
  causa: Cause;
}

export interface FactQuery {
  tipo?: string;
  etiqueta?: string;
  actor?: string;
  /** Inclusive. */
  desde?: Day;
  /** Inclusive. */
  hasta?: Day;
}

export class History {
  private readonly byType = new Map<string, Fact[]>();

  constructor(private readonly facts: Fact[]) {
    for (const f of facts) this.index(f);
  }

  private index(f: Fact): void {
    let list = this.byType.get(f.tipo);
    if (!list) {
      list = [];
      this.byType.set(f.tipo, list);
    }
    list.push(f);
  }

  add(fact: Fact): Fact {
    this.facts.push(fact);
    this.index(fact);
    return fact;
  }

  private matches(f: Fact, q: FactQuery): boolean {
    if (q.desde !== undefined && f.dia < q.desde) return false;
    if (q.hasta !== undefined && f.dia > q.hasta) return false;
    if (q.etiqueta !== undefined && !f.etiquetas.includes(q.etiqueta)) return false;
    if (q.actor !== undefined && !f.actores.includes(q.actor)) return false;
    return true;
  }

  /** Matching facts, newest first. */
  query(q: FactQuery = {}, limit = Infinity): Fact[] {
    const source = q.tipo !== undefined ? (this.byType.get(q.tipo) ?? []) : this.facts;
    const out: Fact[] = [];
    for (let i = source.length - 1; i >= 0 && out.length < limit; i--) {
      const f = source[i] as Fact;
      if (q.desde !== undefined && f.dia < q.desde) break; // facts are appended in day order
      if (this.matches(f, q)) out.push(f);
    }
    return out;
  }

  count(q: FactQuery = {}): number {
    return this.query(q).length;
  }

  last(q: FactQuery = {}): Fact | undefined {
    return this.query(q, 1)[0];
  }

  get size(): number {
    return this.facts.length;
  }
}
