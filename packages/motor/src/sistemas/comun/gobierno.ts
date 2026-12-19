/**
 * Small helpers shared by the systems of the living country (Etapa 14, D-101):
 * who governs, what they think of each other, and the presidential agenda.
 */
import type { Effect } from '../../core/effects';
import { historicoDe } from '../../core/regimen';
import type { GameState } from '../../core/state';
import type { EstadoActores, Personaje } from '../actores';
import type { EstadoEjecutivo } from '../ejecutivo';
import { opinionEntre, presidenteActual } from '../provincias/dinamica';

export { opinionEntre, presidenteActual };

export const personajes = (estado: GameState): Record<string, Personaje> => (estado.actores as EstadoActores).personajes;
export const nombreDe = (estado: GameState, id: string): string => personajes(estado)[id]?.nombre ?? id;

/** Party next to a name, with its whole name (D-120); whoever holds a political office and has none, says so. */
export function nombreConPartido(estado: GameState, id: string): string {
  const p = personajes(estado)[id];
  if (!p) return id;
  const partido = p.partido ? (estado.partidos as { partidos: Record<string, { nombre?: string; sigla?: string }> } | undefined)?.partidos[p.partido] : undefined;
  const etiqueta = partido?.nombre ?? partido?.sigla;
  if (etiqueta) return `${p.nombre} (${etiqueta})`;
  const politico = estado.nucleo.actores[id]?.roles.some((r) => /^(presidente$|vicepresidente$|jefe_gabinete$|ministro:|gobernador:|interventor:|diputado:|senador:)/.test(r));
  return politico ? `${p.nombre} (sin partido)` : p.nombre;
}

/** Active characters holding a role that matches a prefix such as "ministro:" or an exact role. */
export function conRol(estado: GameState, prefijo: string): string[] {
  const out: string[] = [];
  for (const a of Object.values(estado.nucleo.actores)) {
    if (!personajes(estado)[a.id]?.activo) continue;
    if (a.roles.some((r) => (prefijo.endsWith(':') ? r.startsWith(prefijo) : r === prefijo))) out.push(a.id);
  }
  return out.sort();
}
export const rolCon = (estado: GameState, id: string, prefijo: string): string | null =>
  estado.nucleo.actores[id]?.roles.find((r) => r.startsWith(prefijo)) ?? null;

export const agendaLibre = (estado: GameState): number => (estado.ejecutivo as EstadoEjecutivo | undefined)?.agenda.disponibles ?? 0;
/** Takes one turn of this week's agenda, if there is any left (sistema ejecutivo). */
export const usarAgenda: Effect = { op: 'usar_agenda' };

/** Prefix of the ids of documented ministers (historia/gabinetes.ts). */
export const MINISTRO_HISTORICO = 'hist_min_';
/**
 * Whether a character carries the name of somebody who really existed: the ruler of a historical game and
 * the documented ministers. The game does not make up crimes or accusations about them (D-108).
 */
export function esPersonaReal(estado: GameState, id: string): boolean {
  const h = historicoDe(estado);
  return !!h && (id.startsWith(MINISTRO_HISTORICO) || personajes(estado)[id]?.nombre === h.nombre);
}

/** Whether the player is the one deciding for this actor. */
export const esJugador = (estado: GameState, id: string): boolean => estado.nucleo.actores[id]?.controlador === 'jugador';
