/**
 * Pending decisions for an actor. Not deciding is also a decision: when a
 * decision expires, its default option (if any) is applied.
 */
import type { Day } from './calendar';
import type { Cause } from './cause';
import type { Effect } from './effects';

export interface DecisionOption {
  id: string;
  texto: string;
  efectos: Effect[];
  /** For AI-controlled actors: goal id → contribution in −1..1 (see actores/ia). */
  aportes?: Record<string, number>;
}

export interface PendingDecision {
  id: string;
  actor: string;
  tipo: string;
  titulo: string;
  descripcion?: string;
  opciones: DecisionOption[];
  creada: Day;
  /** Day on which it expires; null = never. */
  vence: Day | null;
  porDefecto?: string;
  causa: Cause;
  /** System on whose behalf the option effects run (keeps its write rights). */
  escritor?: string;
}

export class DecisionStore {
  constructor(private readonly list: PendingDecision[]) {}

  add(d: PendingDecision): void {
    if (d.opciones.length === 0) throw new Error(`La decisión ${d.id} no tiene opciones`);
    if (d.porDefecto !== undefined && !d.opciones.some((o) => o.id === d.porDefecto)) {
      throw new Error(`La opción por defecto "${d.porDefecto}" no existe en la decisión ${d.id}`);
    }
    this.list.push(d);
  }

  get(id: string): PendingDecision | undefined {
    return this.list.find((d) => d.id === id);
  }

  /** Removes a decision and returns it. */
  take(id: string): PendingDecision | undefined {
    const i = this.list.findIndex((d) => d.id === id);
    return i < 0 ? undefined : this.list.splice(i, 1)[0];
  }

  forActor(actorId: string): PendingDecision[] {
    return this.list.filter((d) => d.actor === actorId);
  }

  all(): readonly PendingDecision[] {
    return this.list;
  }

  /** Removes and returns decisions whose deadline is on or before `today`. */
  expire(today: Day): PendingDecision[] {
    const out: PendingDecision[] = [];
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i] as PendingDecision;
      if (d.vence !== null && d.vence <= today) {
        out.unshift(d);
        this.list.splice(i, 1);
      }
    }
    return out;
  }
}
