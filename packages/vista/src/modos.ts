/** Game modes for the start screen, and how the objectives are going (12A, D-086). */
import { fechaAR } from './fechas';
import { buscarModo, cumpleHoy, DE_SIEMPRE, elegibles, parseISO, type CatalogoModos, type ContentBundle, type EstadoModos, type Simulation } from '@chorichanta/motor';

export interface ModoVista {
  id: string;
  nombre: string;
  descripcion: string;
  dificultad: string;
  objetivos: string[];
  /** How the country starts, when the player decides it (12D). */
  ajustes: { id: string; nombre: string; opciones: { id: string; texto: string }[]; defecto: string }[];
  /** Who can be played; a single one when the mode decides it. */
  personajes: { id: string; nombre: string; cargo: string; descripcion: string }[];
}
export interface ObjetivoVista {
  texto: string;
  cuando: string;
  estado: 'pendiente' | 'cumplido' | 'fallado';
  /** Only for what the player can see for themselves: whether they hold the office today. */
  hoy: boolean | null;
}

/** Offices as the scenario gives them, before there is a game to ask. */
function cargoInicial(contenido: ContentBundle, cargos: string[]): string {
  const [clase, lugar] = (cargos.find((c) => !c.startsWith('lider:')) ?? '').split(':') as [string, string?];
  const provincia = (contenido['provincias.jurisdicciones'] as { jurisdicciones: { id: string; nombre: string }[] }).jurisdicciones.find((j) => j.id === lugar)?.nombre ?? '';
  return { gobernador: provincia, diputado: `Diputados por ${provincia}`, senador: `Senado por ${provincia}`, vicepresidente: 'Vicepresidencia', presidente: 'Presidencia' }[clase] ?? 'sin cargo';
}

export const modos = (contenido: ContentBundle): ModoVista[] =>
  (contenido['modos.catalogo'] as CatalogoModos).modos.filter((m) => !m.en_obra).map((m) => ({
    id: m.id, nombre: m.nombre, descripcion: m.descripcion, dificultad: m.dificultad, objetivos: m.objetivos.map((o) => o.texto),
    ajustes: m.a_medida ? (contenido['modos.catalogo'] as CatalogoModos).ajustes.map((a) => ({ id: a.id, nombre: a.nombre, opciones: a.opciones.map(({ id, texto }) => ({ id, texto })), defecto: DE_SIEMPRE })) : [],
    personajes: elegibles(contenido, m).map((p) => ({ id: p.id, nombre: p.nombre, cargo: cargoInicial(contenido, p.cargos ?? []), descripcion: (p as { descripcion?: string }).descripcion ?? '' })),
  }));

export function objetivos(sim: Simulation): { modo: string; lista: ObjetivoVista[] } {
  const e = sim.state.modos as EstadoModos;
  const modo = buscarModo(sim.contenido, e.modo);
  return {
    modo: modo.nombre,
    lista: modo.objetivos.map((o, i) => {
      const r = e.resultados[i];
      return {
        texto: o.texto, cuando: fechaAR(sim, parseISO(o.al)), estado: r === undefined ? 'pendiente' : r ? 'cumplido' : 'fallado',
        hoy: r === undefined && !o.condicion ? cumpleHoy(sim.state, (x) => sim.evaluate(x), o) : null,
      };
    }),
  };
}
