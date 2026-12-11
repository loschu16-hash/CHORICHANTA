/**
 * Ledger of applied changes: path, before, after, cause, day.
 * Detailed entries are kept for a recent window; permanent memory lives in
 * `History` (facts).
 */
import type { Day } from './calendar';
import type { Cause } from './cause';

export interface LedgerEntry {
  dia: Day;
  ruta: string;
  antes: unknown;
  despues: unknown;
  causa: Cause;
}

export const LEDGER_RETENTION_DAYS = 120;

export class Ledger {
  constructor(
    private readonly entries: LedgerEntry[],
    private readonly retentionDays = LEDGER_RETENTION_DAYS,
  ) {}

  add(entry: LedgerEntry): void {
    this.entries.push(entry);
  }

  /** Drops entries older than the retention window (entries are in day order). */
  prune(today: Day): void {
    const limit = today - this.retentionDays;
    let drop = 0;
    while (drop < this.entries.length && (this.entries[drop] as LedgerEntry).dia < limit) drop++;
    if (drop > 0) this.entries.splice(0, drop);
  }

  /** Entries whose path equals `path` or starts with `path.`. Newest first. */
  forPath(path: string, sinceDay?: Day): LedgerEntry[] {
    const out: LedgerEntry[] = [];
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i] as LedgerEntry;
      if (sinceDay !== undefined && e.dia < sinceDay) break;
      if (e.ruta === path || e.ruta.startsWith(`${path}.`)) out.push(e);
    }
    return out;
  }

  onDay(day: Day): LedgerEntry[] {
    return this.entries.filter((e) => e.dia === day);
  }

  get size(): number {
    return this.entries.length;
  }
}
