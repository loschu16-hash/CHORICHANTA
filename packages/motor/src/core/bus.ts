/**
 * Internal signals (§2.11). Emission only queues; `flush` delivers in FIFO
 * order, including signals emitted by listeners, with a guard against loops.
 * Signals are ephemeral: whatever must be remembered becomes a history fact.
 */
import type { Day } from './calendar';
import type { Cause } from './cause';

export interface Signal {
  nombre: string;
  datos: unknown;
  dia: Day;
  causa?: Cause;
}

export type Listener = (signal: Signal) => void;

/** Pattern: exact name, `prefix.*`, or `*`. */
export function signalMatches(pattern: string, name: string): boolean {
  if (pattern === '*') return true;
  if (pattern.endsWith('.*')) return name.startsWith(pattern.slice(0, -1));
  return pattern === name;
}

export const MAX_SIGNALS_PER_FLUSH = 10_000;

export class Bus {
  private readonly queue: Signal[] = [];
  private readonly subs: { pattern: string; listener: Listener }[] = [];
  private flushing = false;

  on(pattern: string, listener: Listener): () => void {
    const sub = { pattern, listener };
    this.subs.push(sub);
    return () => {
      const i = this.subs.indexOf(sub);
      if (i >= 0) this.subs.splice(i, 1);
    };
  }

  emit(signal: Signal): void {
    this.queue.push(signal);
  }

  flush(): void {
    if (this.flushing) return; // re-entrant flush: the outer loop will deliver
    this.flushing = true;
    try {
      let delivered = 0;
      while (this.queue.length > 0) {
        if (++delivered > MAX_SIGNALS_PER_FLUSH) {
          this.queue.length = 0;
          throw new Error('Demasiadas señales encadenadas: probable ciclo entre suscripciones');
        }
        const signal = this.queue.shift() as Signal;
        for (const sub of [...this.subs]) {
          if (signalMatches(sub.pattern, signal.nombre)) sub.listener(signal);
        }
      }
    } catch (err) {
      // Never leak undelivered signals into a later flush (possibly another day).
      this.queue.length = 0;
      throw err;
    } finally {
      this.flushing = false;
    }
  }

  get pendingCount(): number {
    return this.queue.length;
  }
}
