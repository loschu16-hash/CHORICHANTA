/**
 * Actions and legality (D-007, §2.12). Player and AI go through the same
 * pipeline. Illegal actions are not blocked: they are flagged, require
 * explicit acceptance of the risk, and leave a record others react to.
 */
import type { z } from 'zod';
import type { Actor } from './actors';
import type { Condition } from './conditions';
import type { Effect } from './effects';
import type { SimContext } from './system';

export type LegalityLevel = 'legal' | 'gris' | 'inconstitucional';

export interface Finding {
  /** Id of the check that produced it. */
  control: string;
  nivel: LegalityLevel;
  /** Rule ids from 04-MARCO-CONSTITUCIONAL (e.g. 'CN-099-3'). */
  fuentes: string[];
  motivo: string;
}

export interface Verdict {
  /** `sin_evaluar` when no registered check applied to the action. */
  nivel: LegalityLevel | 'sin_evaluar';
  hallazgos: Finding[];
}

export interface ActionDef<P = Record<string, unknown>> {
  id: string;
  /** System that defines it; its effects may write that system's own variables. */
  sistema: string;
  nombre: string;
  descripcion?: string;
  /** Role patterns allowed to perform it (see roleMatches). */
  roles: string[];
  etiquetas?: string[];
  parametros?: z.ZodType<P>;
  /** Declarative availability. */
  condicion?: Condition;
  /** Coded availability: returns reasons why it is NOT available (empty = available). */
  disponible?(ctx: SimContext, actor: Actor, params: P): string[];
  /** Effects to apply, costs included. */
  ejecutar(ctx: SimContext, actor: Actor, params: P): Effect[];
  /**
   * How AI-controlled actors consider this action: concrete parameter sets and
   * how much each one contributes (−1..1) to goals (`reeleccion`,
   * `fondos_provincia`, ...). Without it, the AI never takes this action.
   */
  ia?: { candidatos(ctx: SimContext, actor: Actor): AICandidate<P>[] };
}

export interface AICandidate<P> {
  params: P;
  /** Goal id → contribution in −1..1. */
  aportes: Record<string, number>;
}

/** Result of checking an action without executing it. */
export type ActPreview =
  | { estado: 'imposible'; motivos: string[] }
  | { estado: 'no_disponible'; motivos: string[] }
  | { estado: 'disponible'; veredicto: Verdict };

export interface LegalityCheck {
  id: string;
  /** System that registers it (the constitutional system, from Etapa 3). */
  dueno: string;
  aplica(action: ActionDef<unknown>, params: unknown, actor: Actor, ctx: SimContext): boolean;
  evaluar(action: ActionDef<unknown>, params: unknown, actor: Actor, ctx: SimContext): Omit<Finding, 'control'>;
}

export interface ActOptions {
  /** Required to execute an action judged `gris` or `inconstitucional`. */
  aceptarRiesgo?: boolean;
}

export type ActOutcome =
  | { estado: 'imposible'; motivos: string[] }
  | { estado: 'no_disponible'; motivos: string[] }
  | { estado: 'requiere_confirmacion'; veredicto: Verdict }
  | { estado: 'ejecutada'; veredicto: Verdict; efectos: Effect[] };

const SEVERITY: Record<LegalityLevel, number> = { legal: 0, gris: 1, inconstitucional: 2 };

export function combineFindings(findings: Finding[]): Verdict {
  if (findings.length === 0) return { nivel: 'sin_evaluar', hallazgos: [] };
  let worst: LegalityLevel = 'legal';
  for (const f of findings) if (SEVERITY[f.nivel] > SEVERITY[worst]) worst = f.nivel;
  return { nivel: worst, hallazgos: findings };
}

export function isRisky(v: Verdict): boolean {
  return v.nivel === 'gris' || v.nivel === 'inconstitucional';
}
