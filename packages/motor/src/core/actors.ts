/**
 * Actors (D-007): persons or institutions with roles and a controller. The
 * engine never knows who "the player" is beyond `controlador`. Personality,
 * goals and relations arrive with the `actores` system (Etapa 2) keyed by the
 * same id.
 */

export type Controller = 'jugador' | 'ia';

export interface Actor {
  id: string;
  nombre: string;
  tipo: 'persona' | 'institucion';
  /** e.g. `presidente`, `gobernador:cordoba`, `ministro:economia`. */
  roles: string[];
  controlador: Controller;
}

/** Role patterns use `:`-separated segments; `*` matches one segment. */
export function roleMatches(pattern: string, role: string): boolean {
  if (pattern === '*') return true;
  const p = pattern.split(':');
  const r = role.split(':');
  if (p.length !== r.length) return false;
  return p.every((seg, i) => seg === '*' || seg === r[i]);
}

export function hasRole(actor: Actor, pattern: string): boolean {
  // '*' is anybody, with or without an office.
  return pattern === '*' || actor.roles.some((r) => roleMatches(pattern, r));
}
