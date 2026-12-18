/** The race for the Presidency as the player sees it (12C, D-089). */
import {
  diaHistorico, fechaPresidencial, diaDeElecciones, DIAS_CIERRE_LISTAS, espacioDe, formatAR, precandidatos, proximoVoto, toYMD,
  type DatosPalabra, type EstadoActores, type EstadoCampania, type EstadoElecciones, type Simulation,
} from '@chorichanta/motor';
import type { Accion } from './economia';
import { contenido } from './fichas';
import { plata } from './formato';

export interface Puesto { id: string; nombre: string; partido: string; parte: number; valor: string; vos: boolean }
export interface CampaniaVista {
  titulo: string;
  explicacion: string;
  /** Inside the space (until the lists close) or among the formulas (as the last poll sees it). */
  puestos: Puesto[];
  nota: string;
  /** Only for who is running. */
  caja: string | null;
  promesas: string[];
  puede: Accion[];
}

const uno = (x: number) => x.toLocaleString('es-AR', { maximumFractionDigits: 1 });

export function campania(sim: Simulation): CampaniaVista | null {
  const c = sim.state.campania as EstadoCampania;
  const e = sim.state.elecciones as EstadoElecciones;
  const personajes = (sim.state.actores as EstadoActores).personajes;
  const yo = sim.playerActors()[0]?.id ?? '';
  const puesto = (id: string, parte: number, valor: string): Puesto => ({ id, nombre: personajes[id]?.nombre ?? id, partido: personajes[id]?.partido ?? '', parte, valor, vos: id === yo });
  const { y } = toYMD(sim.today);

  if (c.etapa === 'interna') {
    const todos = precandidatos(sim.contexto, espacioDe(sim.state, yo) ?? '', y);
    const max = todos[0]?.fuerza ?? 1;
    const lugar = todos.findIndex((x) => x.id === yo);
    // The front-runners, and the player wherever they are. Only people who run can win, if anybody does.
    const corren = todos.filter((x) => e.postulados.includes(x.id));
    const apoyos = Object.values(c.avales).filter((x) => x === yo).length;
    return {
      titulo: 'La pelea por encabezar tu lista',
      explicacion: `Las listas cierran el ${formatAR(diaHistorico(sim.state,fechaPresidencial(sim.state,sim.today)-DIAS_CIERRE_LISTAS))}. Ese día, de los que se postularon en tu espacio, encabeza la fórmula quien tenga más fuerza.`,
      puestos: [...todos.slice(0, 5), ...(lugar >= 5 ? [todos[lugar]!] : [])].map((x) => puesto(x.id, (100 * x.fuerza) / max, corren.some((p) => p.id === x.id) ? 'Se postula' : 'Todavía no se postula')),
      nota: `${apoyos === 0 ? 'Todavía no te apoya nadie' : apoyos === 1 ? 'Te apoya una persona' : `Te apoyan ${apoyos} personas`}. También cuenta cuánto te conocen`,
      caja: plata(c.caja[yo] ?? 0), promesas: [],
      puede: [{ nombre: 'Pedir un apoyo', accion: 'campania.pedir_aval', params: {} }, { nombre: 'Salir en los medios', accion: 'carrera.hablar', params: {} }, { nombre: 'Juntar plata', accion: 'campania.recaudar', params: {} }],
    };
  }

  const voto = proximoVoto(sim.state, sim.today);
  if (voto === null) return null;
  const s = c.sondeos.at(-1);
  const corre = c.etapa !== 'ninguna';
  const formulas = e.formulas.filter((f) => !e.balotaje || e.balotaje.finalistas.includes(f.id));
  const sirve = !!s && formulas.every((f) => s.votos[f.id] !== undefined) && Object.keys(s.votos).length === formulas.length;
  return {
    titulo: e.balotaje ? 'La segunda vuelta' : 'La campaña',
    explicacion: `Se vota el ${formatAR(diaHistorico(sim.state,voto))}.${c.debate ? ` El debate es el ${formatAR(diaHistorico(sim.state,c.debate.dia))}.` : ''}`,
    puestos: sirve ? formulas.map((f) => puesto(f.presidente, s.votos[f.id]!, `${uno(s.votos[f.id]!)} %`)).sort((a, b) => b.parte - a.parte) : [],
    nota: sirve ? `Encuesta del ${formatAR(diaHistorico(sim.state,s.dia))}, con unos 3 puntos de error. La última semana no se publican` : 'Todavía no hay encuestas de esta vuelta',
    caja: corre ? plata(c.caja[yo] ?? 0) : null,
    promesas: (c.promesas[yo] ?? []).map((id) => contenido<DatosPalabra>(sim, 'palabra.datos').promesas.opciones.find((o) => o.id === id)?.corta ?? id),
    puede: corre ? [
      { nombre: 'Hacer un acto', accion: 'campania.acto', params: {} }, { nombre: 'Sacar un aviso', accion: 'campania.aviso', params: {} },
      { nombre: 'Prometer algo', accion: 'campania.prometer', params: {} }, { nombre: 'Juntar plata', accion: 'campania.recaudar', params: {} },
    ] : [],
  };
}
