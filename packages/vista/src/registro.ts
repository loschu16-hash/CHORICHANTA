/** What the player confirmed, and where each thing stands today (D-118): sent, approved, in force and carried out are told apart. */
import {
  ordenesDe, politicasDe, poderSupremo,
  type DatosAyuda, type EstadoCongreso, type EstadoEjecutivo, type Orden, type Simulation,
} from '@chorichanta/motor';
import { diferencias, fotografia, type CambioVista } from './ensayo';
import { fechaAR } from './fechas';
import { detalleDe } from './gobernar';

export type EstadoOrden = 'aplicada' | 'tramite' | 'espera' | 'sin_efecto' | 'rechazada' | 'terminada';
export interface OrdenVista {
  id: string;
  fecha: string;
  nombre: string;
  detalle: string;
  estado: EstadoOrden;
  situacion: string;
  ver: string;
}
export interface ReciboVista {
  id: string;
  titulo: string;
  estado: EstadoOrden;
  situacion: string;
  cambios: CambioVista[];
  /** What to expect, and when: possible, never promised. */
  despues: { que: string; plazo: string }[];
  ver: string;
}

export const ayudaDe = (sim: Simulation, accion: string): DatosAyuda['medidas'][string] | null => (sim.contenido['registro.ayuda'] as DatosAyuda).medidas[accion] ?? null;
export const glosario = (contenido: Record<string, unknown>): DatosAyuda['glosario'] => (contenido['registro.ayuda'] as DatosAyuda).glosario;

const CAMARA = { diputados: 'Diputados', senado: 'el Senado' } as const;

/** Where an order stands today. */
export function situacionDe(sim: Simulation, o: Orden): { estado: EstadoOrden; situacion: string } {
  const s = sim.state;
  if (o.proyecto) {
    const p = (s.congreso as EstadoCongreso).proyectos[o.proyecto];
    if (!p) return { estado: 'terminada', situacion: 'Terminó su trámite' };
    if (p.etapa === 'comision' || p.etapa === 'orden_del_dia') return { estado: 'tramite', situacion: `Enviada, todavía no aprobada: la tiene ${CAMARA[p.camara]}${p.etapa === 'comision' ? ', en comisión' : ', lista para votarse'}` };
    if (p.etapa === 'sancionado') return { estado: 'tramite', situacion: 'Aprobada por el Congreso. Falta tu firma para que rija' };
    if (p.etapa === 'desechado') return { estado: 'rechazada', situacion: 'La rechazó el Congreso: no cambió nada' };
    const g = politicasDe(s).find((x) => x.ley === p.ley);
    if (g?.etapa === 'aprobada') return { estado: 'espera', situacion: `Rige como ${p.ley}, pero falta reglamentarla` };
    if (g && g.etapa !== 'implementada') return { estado: 'aplicada', situacion: `Rige como ${p.ley ?? 'ley'}. En ejecución: ${Math.round(g.avance)} %` };
    return { estado: 'aplicada', situacion: p.ley ? `Rige como ${p.ley}` : 'Aprobada' };
  }
  if (o.norma) {
    const n = (s.ejecutivo as EstadoEjecutivo).normas.find((x) => x.id === o.norma);
    if (!n) return { estado: 'terminada', situacion: 'Ya no figura entre las normas' };
    if (!n.eficaz) return { estado: 'sin_efecto', situacion: 'Firmada sin efecto: faltaron firmas del Gabinete' };
    if (n.fin) return { estado: 'terminada', situacion: `Dejó de regir el ${fechaAR(sim, n.fin.dia)}` };
    if (n.suspendida) return { estado: 'sin_efecto', situacion: 'Suspendida por la Justicia' };
    if (!n.vigente) return { estado: 'terminada', situacion: 'Ya no rige' };
    if (n.traba) return { estado: 'espera', situacion: `Firmada, todavía no se cumple. ${n.traba}` };
    return { estado: 'aplicada', situacion: `Rige: ${n.titulo}` };
  }
  if (o.espera && s.nucleo.decisiones.some((d) => d.id === o.espera)) return { estado: 'espera', situacion: 'Falta que la otra parte conteste' };
  return { estado: 'aplicada', situacion: o.espera ? 'Ya te contestaron' : 'Aplicada' };
}

const nombreDe = (sim: Simulation, accion: string) => sim.listActions().find((a) => a.id === accion)?.nombre ?? accion;

export function ordenes(sim: Simulation, cuantas = 60): OrdenVista[] {
  return ordenesDe(sim.state).slice(-cuantas).reverse().map((o) => ({
    id: o.id, fecha: fechaAR(sim, o.dia), nombre: nombreDe(sim, o.accion), detalle: detalleDe(sim, o.accion, o.params), ...situacionDe(sim, o), ver: ayudaDe(sim, o.accion)?.ver ?? 'archivo',
  }));
}

/** What is told right after confirming: `antes` is the picture taken just before. */
export function recibo(sim: Simulation, antes: Map<string, string>): ReciboVista | null {
  const o = ordenesDe(sim.state).at(-1);
  if (!o) return null;
  const a = ayudaDe(sim, o.accion);
  const { estado, situacion } = situacionDe(sim, o);
  const listo = !a ? `Hecho: ${nombreDe(sim, o.accion).toLowerCase()}` : typeof a.listo === 'string' ? a.listo : (o.params as Record<string, unknown> | null)?.[a.listo.param] ? a.listo.si : a.listo.no;
  // Without a Congress nothing is «sent»: what the help says about bills does not apply.
  const directo = poderSupremo(sim.state, sim.today) && /enviad|en marcha$|al Senado|propuesto/i.test(listo) && estado === 'aplicada';
  return {
    id: o.id, titulo: directo ? 'Firmada y en vigor' : listo, estado, situacion,
    cambios: diferencias(antes, fotografia(sim)), despues: a?.despues ?? [], ver: a?.ver ?? 'archivo',
  };
}
