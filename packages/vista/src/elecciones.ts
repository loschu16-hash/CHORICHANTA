import { duracionPresidencial, diaHistorico, historicoDe, formatISO, fromYMD } from '@chorichanta/motor';
/** Elections for the screen (10F, D-081): what is coming, and every result district by district. */
import {
  diaDeElecciones, formatAR, toYMD,
  type EstadoActores, type EstadoElecciones, type EstadoPartidos, type EstadoProvinciales, type Simulation, type Votos,
} from '@chorichanta/motor';
import { campania, type CampaniaVista } from './campania';
import type { Accion } from './economia';

export interface OpcionElectoral {
  id: string;
  nombre: string;
  /** Party whose colour it wears. */
  partido: string;
  persona: { id: string; nombre: string } | null;
  votos: number;
  porcentaje: number;
  /** Seats won in the whole country; null when what is voted is not seats. */
  diputados: number | null;
  senadores: number | null;
}
export interface DistritoElectoral {
  id: string;
  nombre: string;
  votos: Votos;
  ganador: string;
  diputados: Record<string, number>;
  senadores: Record<string, number>;
}
export interface EleccionVista {
  id: string;
  titulo: string;
  /** Most voted first. */
  opciones: OpcionElectoral[];
  /** In the order they are counted on the night: the small ones first. Empty in results from before 10F. */
  distritos: DistritoElectoral[];
  conclusion: string;
}
export interface EleccionesVista {
  proxima: string;
  campania: CampaniaVista | null;
  formulas: { id: string; nombre: string; partido: string; presidente: { id: string; nombre: string }; vice: string }[];
  resultados: EleccionVista[];
  provinciales: { provincia: string; fecha: string; ganador: string; partido: string; porcentaje: string }[];
  puede: Accion[];
}

const el = (sim: Simulation) => sim.state.elecciones as EstadoElecciones;
const nombreDe = (sim: Simulation, id: string) => (sim.state.actores as EstadoActores).personajes[id]?.nombre ?? id;
const partidos = (sim: Simulation) => sim.state.partidos as EstadoPartidos;
const provincia = (sim: Simulation, id: string) => (sim.contenido['provincias.jurisdicciones'] as { jurisdicciones: { id: string; nombre: string }[] }).jurisdicciones.find((j) => j.id === id)?.nombre ?? id;
const suma = (v: Votos) => Object.values(v).reduce((s, x) => s + x, 0);
const primero = (v: Votos) => Object.entries(v).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
const uno = (x: number) => x.toLocaleString('es-AR', { maximumFractionDigits: 1 });

const idLegislativa = (anio: number) => `legislativas-${anio}`;
const idPresidencial = (anio: number, vuelta: number) => `presidencial-${anio}-${vuelta}`;

/** The last national election held, so that the screen knows when there is a new one. */
export function ultimaEleccion(sim: Simulation): string | null {
  const h = el(sim).historial;
  const p = h.presidenciales.at(-1);
  const l = h.legislativas.at(-1);
  if (p && (!l || p.anio >= l.anio)) return idPresidencial(p.anio, p.vuelta);
  return l ? idLegislativa(l.anio) : null;
}

function distritos(sim: Simulation, porDistrito: Record<string, Votos> | undefined, dip: Record<string, Record<string, number>> = {}, sen: Record<string, Record<string, number>> = {}): DistritoElectoral[] {
  return Object.entries(porDistrito ?? {})
    .sort((a, b) => suma(a[1]) - suma(b[1]))
    .map(([id, votos]) => ({ id, nombre: provincia(sim, id), votos, ganador: primero(votos), diputados: dip[id] ?? {}, senadores: sen[id] ?? {} }));
}

function resultados(sim: Simulation): EleccionVista[] {
  const { legislativas, presidenciales } = el(sim).historial;
  const p = partidos(sim);
  const total = (camara: Record<string, Record<string, number>>, partido: string) => Object.values(camara).reduce((s, d) => s + (d[partido] ?? 0), 0);
  const leg = legislativas.map((r): EleccionVista & { orden: number } => {
    const t = suma(r.votos);
    const opciones = Object.entries(r.votos).sort((a, b) => b[1] - a[1]).map(([id, votos]): OpcionElectoral => ({
      id, nombre: p.partidos[id]?.nombre ?? id, partido: id, persona: null, votos, porcentaje: (100 * votos) / t, diputados: total(r.diputados, id), senadores: total(r.senado, id),
    }));
    return { id: idLegislativa(r.anio), titulo: `Elecciones legislativas de ${toYMD(diaHistorico(sim.state,fromYMD(r.anio,10,1))).y}`, orden: r.anio, opciones, distritos: distritos(sim, r.distritos, r.diputados, r.senado), conclusion: `${opciones[0]!.nombre} fue el más votado, con el ${uno(opciones[0]!.porcentaje)} %` };
  });
  const pres = presidenciales.map((r): EleccionVista & { orden: number } => {
    const t = suma(r.votos);
    // Results from before 10F do not say who ran: the name of the party or coalition is all that is left.
    const formula = (id: string) => r.formulas?.find((f) => f.id === id);
    const opciones = Object.entries(r.votos).sort((a, b) => b[1] - a[1]).map(([id, votos]): OpcionElectoral => {
      const f = formula(id);
      return {
        id, nombre: f?.nombre ?? p.coaliciones[id]?.nombre ?? p.partidos[id]?.nombre ?? id, partido: f?.partido ?? p.coaliciones[id]?.partidos[0] ?? id,
        persona: f ? { id: f.presidente, nombre: nombreDe(sim, f.presidente) } : null, votos, porcentaje: (100 * votos) / t, diputados: null, senadores: null,
      };
    });
    const quien = (o: OpcionElectoral | undefined) => o?.persona?.nombre ?? o?.nombre ?? '';
    const gano = opciones.find((o) => o.id === r.ganador);
    return {
      id: idPresidencial(r.anio, r.vuelta), titulo: `Elección presidencial de ${toYMD(diaHistorico(sim.state,r.dia??fromYMD(r.anio,10,1))).y}, ${r.vuelta === 1 ? 'primera' : 'segunda'} vuelta`, orden: r.anio + r.vuelta / 10, opciones, distritos: distritos(sim, r.distritos),
      conclusion: gano ? `${quien(gano)} gana la Presidencia con el ${uno(gano.porcentaje)} %` : `Nadie llegó: hay segunda vuelta entre ${quien(opciones[0])} y ${quien(opciones[1])}`,
    };
  });
  return [...leg, ...pres].sort((a, b) => b.orden - a.orden).map(({ orden: _, ...x }) => x);
}

export function elecciones(sim: Simulation): EleccionesVista {
  const e = el(sim);
  const p = partidos(sim);
  const { y } = toYMD(sim.today);
  const anio = [y, y + 1, y + 2].find((a) => a % 2 === 1 && diaDeElecciones(a) > sim.today)!;
  const presidencial = e.mandatos.at(-1) !== undefined && anio === e.mandatos.at(-1)!.inicio + duracionPresidencial(e);
  const calendario=e.calendarioHistorico;
  const proximaLeg=diaDeElecciones(anio);
  const yo = sim.playerActors()[0];
  return {
    proxima: e.balotaje ? `La segunda vuelta es el ${formatAR(diaHistorico(sim.state,e.balotaje.fecha))}` : calendario && calendario.eleccion>sim.today && calendario.eleccion<=proximaLeg ? `Elección presidencial alternativa: ${formatAR(diaHistorico(sim.state,calendario.eleccion))}. Asunción prevista: ${formatAR(diaHistorico(sim.state,calendario.asuncion))}.` : `El ${formatAR(diaHistorico(sim.state,diaDeElecciones(anio)))} se ${presidencial && !calendario ? 'eligen presidente, la mitad de Diputados y un tercio del Senado' : 'renuevan la mitad de Diputados y un tercio del Senado'}`,
    campania: campania(sim),
    formulas: e.formulas.filter((f) => !e.balotaje || e.balotaje.finalistas.includes(f.id)).map((f) => ({ id: f.id, nombre: f.nombre, partido: f.partidos[0] ?? f.id, presidente: { id: f.presidente, nombre: nombreDe(sim, f.presidente) }, vice: nombreDe(sim, f.vicepresidente) })),
    resultados: resultados(sim),
    provinciales: (sim.state.provinciales as EstadoProvinciales).historial.slice(-24).reverse().map((r) => ({
      provincia: provincia(sim, r.provincia), fecha: `${r.anio}${r.vuelta === 2 ? ', segunda vuelta' : ''}`, partido: r.ganador ?? primero(r.votos),
      ganador: r.ganador ? (p.partidos[r.ganador]?.nombre ?? r.ganador) : 'Hubo segunda vuelta', porcentaje: `${uno((100 * (r.votos[r.ganador ?? primero(r.votos)] ?? 0)) / suma(r.votos))} %`,
    })),
    puede: yo ? [...(sim.preview(yo.id, 'elecciones.postularse', {}).estado === 'disponible' ? [{ nombre: 'Postularme a presidente', accion: 'elecciones.postularse', params: {} }] : []), ...(yo.roles.includes('presidente') ? [{ nombre: 'Respaldar a un candidato a gobernador', accion: 'provinciales.respaldar', params: {} }] : [])] : [],
  };
}
