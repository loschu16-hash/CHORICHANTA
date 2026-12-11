/**
 * Modifiers: factors with a duration that MODELS read (§2.7). They never write
 * variables directly. A modifier with `hasta: null` lasts until removed (e.g.
 * while the norm that created it is in force, §2.6).
 */
import type { Day } from './calendar';
import type { Cause } from './cause';

export interface Modifier {
  id: string;
  clave: string;
  valor: number;
  desde: Day;
  /** First day on which it is no longer active; null = indefinite. */
  hasta: Day | null;
  causa: Cause;
}

export class ModifierStore {
  constructor(private readonly list: Modifier[]) {}

  /** Adds a modifier; an existing one with the same id is replaced. */
  add(mod: Modifier): void {
    const i = this.list.findIndex((m) => m.id === mod.id);
    if (i >= 0) this.list.splice(i, 1, mod);
    else this.list.push(mod);
  }

  remove(id: string): Modifier | undefined {
    const i = this.list.findIndex((m) => m.id === id);
    if (i < 0) return undefined;
    return this.list.splice(i, 1)[0];
  }

  get(id: string): Modifier | undefined {
    return this.list.find((m) => m.id === id);
  }

  /** Sum of active values for a key. */
  total(clave: string): number {
    let sum = 0;
    for (const m of this.list) if (m.clave === clave) sum += m.valor;
    return sum;
  }

  byKey(clave: string): Modifier[] {
    return this.list.filter((m) => m.clave === clave);
  }

  all(): readonly Modifier[] {
    return this.list;
  }

  /** Removes and returns modifiers that end on or before `today`. */
  expire(today: Day): Modifier[] {
    const expired: Modifier[] = [];
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i] as Modifier;
      if (m.hasta !== null && m.hasta <= today) {
        expired.unshift(m);
        this.list.splice(i, 1);
      }
    }
    return expired;
  }
}
