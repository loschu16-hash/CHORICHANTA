/**
 * Small helpers shared by the systems of the living country (Etapa 14, D-101):
 * who governs, what they think of each other, and the presidential agenda.
 */
import type { Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { EstadoActores, Personaje } from '../actores';
import type { EstadoEjecutivo } from '../ejecutivo';
import { opinionEntre, presidenteActual } from '../provincias/dinamica';

export { opinionEntre, presidenteActual };

export const personajes = (estado: GameState): Record<string, Personaje> => (estado.actores as EstadoActores).personajes;
export const nombreDe = (estado: GameState, id: string): string => personajes(estado)[id]?.nombre ?? id;

/** Party (or nothing) next to a name, as the game always shows it. */
export function nombreConPartido(estado: GameState, id: string): string {
  const p = personajes(estado)[id];
  if (!p) return id;
  const partido = p.partido ? (estado.partidos as { partidos: Record<string, { nombre?: string; sigla?: string }> } | undefined)?.partidos[p.partido] : undefined;
  const etiqueta = partido?.sigla ?? partido?.nombre;
  return etiqueta ? `${p.nombre} (${etiqueta})` : p.nombre;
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

/** Whether the player is the one deciding for this actor. */
export const esJugador = (estado: GameState, id: string): boolean => estado.nucleo.actores[id]?.controlador === 'jugador';
