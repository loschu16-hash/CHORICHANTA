/**
 * Utility AI for characters (D-023). A character never has shortcuts: it acts
 * through the same pipeline as the player (ctx.previsualizar / ctx.actuar /
 * ctx.decidir), with the same legality checks.
 */
import type { Verdict } from '../../core/actions';
import type { Rng } from '../../core/rng';
import type { SimContext } from '../../core/system';
import type { Personaje } from './modelo';
import { factorDificultad } from '../dificultad';

/** Minimum utility for an AI character to take an action on its own initiative. */
export const UMBRAL_ACCION = 0.2;

export function riesgoLegal(v: Verdict): number {
  if (v.nivel === 'inconstitucional') return 1;
  if (v.nivel === 'ilegal') return 0.8;
  if (v.nivel === 'gris') return 0.4;
  return 0;
}

/**
 * Σ weight(goal) × contribution(goal), minus legal risk scaled by honesty,
 * plus noise scaled by how impulsive (non-pragmatic) the character is.
 */
export function utilidad(p: Personaje, aportes: Record<string, number>, riesgo: number, ruido: number): number {
  let u = 0;
  for (const [objetivo, aporte] of Object.entries(aportes)) u += (p.objetivos[objetivo as keyof Personaje['objetivos']] ?? 0) * aporte;
  u -= riesgo * (p.rasgos.honestidad / 100);
  u += ruido * (1 - p.rasgos.pragmatismo / 100) * 0.3;
  return u;
}

export interface ResultadoPensar {
  decisiones: { decision: string; opcion: string }[];
  accion: { id: string; params: unknown; utilidad: number } | null;
}

/** One "thinking" turn of an AI character. */
export function pensar(ctx: SimContext, p: Personaje, rng: Rng): ResultadoPensar {
  const resultado: ResultadoPensar = { decisiones: [], accion: null };

  // 1) Pending decisions addressed to this character.
  for (const d of [...ctx.decisionesDe(p.id)]) {
    let mejor = d.porDefecto ?? d.opciones[0]?.id;
    let mejorU = -Infinity;
    const conAportes = d.opciones.filter((o) => o.aportes);
    if (conAportes.length > 0) {
      for (const o of conAportes) {
        const u = utilidad(p, o.aportes ?? {}, 0, rng.normal());
        if (u > mejorU) {
          mejorU = u;
          mejor = o.id;
        }
      }
    }
    if (mejor && ctx.decidir(d.id, mejor, p.id).ok) resultado.decisiones.push({ decision: d.id, opcion: mejor });
  }

  // 2) Its own initiative: the best available action, if it is worth it.
  let elegida: { id: string; params: unknown; utilidad: number; riesgo: number; urgente: boolean } | null = null;
  for (const accion of ctx.acciones()) {
    if (!accion.ia) continue;
    const actor = ctx.estado.nucleo.actores[p.id];
    if (!actor) continue;
    for (const c of accion.ia.candidatos(ctx, actor)) {
      const pv = ctx.previsualizar(p.id, accion.id, c.params);
      if (pv.estado !== 'disponible') continue;
      const riesgo = riesgoLegal(pv.veredicto);
      const u = utilidad(p, c.aportes, riesgo, rng.normal());
      const urgente = !!c.urgente && u > UMBRAL_ACCION;
      if (!elegida || (urgente === elegida.urgente ? u > elegida.utilidad : urgente)) elegida = { id: accion.id, params: c.params, utilidad: u, riesgo, urgente };
    }
  }
  // Difficulty (D-101): in Normal the others take fewer initiatives of their own; what is urgent stays urgent.
  const umbral = UMBRAL_ACCION / factorDificultad(ctx.estado, 'iniciativa');
  if (elegida && (elegida.urgente || elegida.utilidad > umbral)) {
    const r = ctx.actuar(p.id, elegida.id, elegida.params, { aceptarRiesgo: elegida.riesgo > 0 });
    if (r.estado === 'ejecutada') resultado.accion = { id: elegida.id, params: elegida.params, utilidad: elegida.utilidad };
  }
  return resultado;
}
