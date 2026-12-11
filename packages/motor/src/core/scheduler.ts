/**
 * Agenda of deferred consequences (§2.8). Items are plain data, never
 * functions, so they are saved with the game.
 */
import type { Day } from './calendar';
import type { Cause } from './cause';
import type { Effect } from './effects';

export interface ScheduledItem {
  id: string;
  dia: Day;
  /** Insertion sequence: items on the same day run in insertion order. */
  orden: number;
  efectos?: Effect[];
  /** Event id, delivered as the signal `agenda.evento` (the events system arrives in Etapa 9). */
  evento?: string;
  senal?: { nombre: string; datos?: unknown };
  causa: Cause;
  /** System on whose behalf the effects were scheduled (keeps its write rights). */
  escritor?: string;
}

export class Scheduler {
  constructor(private readonly items: ScheduledItem[]) {}

  add(item: ScheduledItem): void {
    // Keep sorted by (dia, orden): binary search for the insertion point.
    let lo = 0;
    let hi = this.items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const it = this.items[mid] as ScheduledItem;
      if (it.dia < item.dia || (it.dia === item.dia && it.orden < item.orden)) lo = mid + 1;
      else hi = mid;
    }
    this.items.splice(lo, 0, item);
  }

  /** Removes and returns everything due on or before `today`. */
  takeDue(today: Day): ScheduledItem[] {
    let n = 0;
    while (n < this.items.length && (this.items[n] as ScheduledItem).dia <= today) n++;
    return n === 0 ? [] : this.items.splice(0, n);
  }

  cancel(id: string): boolean {
    const i = this.items.findIndex((it) => it.id === id);
    if (i < 0) return false;
    this.items.splice(i, 1);
    return true;
  }

  pending(): readonly ScheduledItem[] {
    return this.items;
  }
}
