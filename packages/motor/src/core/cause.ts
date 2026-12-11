/**
 * Every change in the game carries a cause (CON-04). Causes chain through
 * `origen`, which is how "why did this happen?" is answered.
 */
export type CauseKind =
  | 'accion' // an actor (player or AI) performed an action
  | 'decision' // an actor resolved (or let expire) a pending decision
  | 'proceso' // a system process (a model) produced it
  | 'agendado' // a deferred consequence came due
  | 'senal' // a reaction to a signal
  | 'escenario'; // initial conditions of the scenario

export interface Cause {
  tipo: CauseKind;
  id: string;
  actor?: string;
  origen?: Cause;
}

/** Depth of a cause chain, guarding against accidental cycles. */
export function causeChain(cause: Cause, max = 50): Cause[] {
  const chain: Cause[] = [];
  let cur: Cause | undefined = cause;
  while (cur && chain.length < max) {
    chain.push(cur);
    cur = cur.origen;
  }
  return chain;
}

export function describeCause(cause: Cause): string {
  return causeChain(cause)
    .map((c) => `${c.tipo}:${c.id}${c.actor ? `@${c.actor}` : ''}`)
    .join(' ← ');
}
