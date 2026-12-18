/** What a government says and what it does (13B, D-100): its ideological profile, and what its own people propose. */
import { aCalendario } from './fechas';
import {
  contradicciones, cumple, EJES, ideologiaEfectiva, POLOS,
  type DatosDoctrina, type EstadoActores, type EstadoDoctrina, type EstadoPartidos, type Eje, type Simulation, abiertos, credibilidad } from '@chorichanta/motor';
import type { Params } from './fichas';

export interface EjeVista { eje: Eje; izquierda: string; derecha: string; declarada: number; partido: number | null; efectiva: number | null; contradiccion: boolean }
export interface PerfilVista {
  nombre: string;
  partido: string | null;
  ejes: EjeVista[];
  medidas: { dia: string; titulo: string }[];
  /** Enough has been done to judge. */
  hayDatos: boolean;
  /** 0..100 from kept and broken commitments (Etapa 14), and the open ones, the closest deadline first. */
  credibilidad: number;
  compromisos: { id: string; objetivo: string; con: string; vence: string; dias: number; renegociado: boolean }[];
}
export interface Propuesta { texto: string; accion: string; params: Params; porque: string }

const NOMBRE_EJE: Record<Eje, string> = { economia: 'la economía', social: 'lo social', institucional: 'las instituciones', federal: 'las provincias', internacional: 'el mundo' };
const fecha = (sim: Simulation, d: number) => new Date(aCalendario(sim, d) * 86_400_000).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function perfil(sim: Simulation, actor: string): PerfilVista | null {
  const p = (sim.state.actores as EstadoActores).personajes[actor];
  if (!p) return null;
  const partido = p.partido ? (sim.state.partidos as EstadoPartidos).partidos[p.partido] : undefined;
  const d = sim.contenido['doctrina.medidas'] as DatosDoctrina;
  const h = (sim.state.doctrina as EstadoDoctrina).huellas[actor];
  const efectiva = ideologiaEfectiva(h, d.minimo_de_medidas);
  const malos = new Set(contradicciones({ estado: sim.state, contenido: <T,>(t: string) => sim.contenido[t] as T }, actor).map((c) => c.eje));
  return {
    nombre: p.nombre, partido: partido?.nombre ?? null,
    ejes: EJES.map((eje) => ({ eje, izquierda: POLOS[eje][0], derecha: POLOS[eje][1], declarada: Math.round(p.ideologia[eje]), partido: partido ? Math.round(partido.ideologia[eje]) : null, efectiva: efectiva[eje] === undefined ? null : Math.round(efectiva[eje]!), contradiccion: malos.has(eje) })),
    medidas: [...(h?.medidas ?? [])].reverse().slice(0, 6).map((m) => ({ dia: fecha(sim, m.dia), titulo: m.titulo })),
    hayDatos: Object.keys(efectiva).length > 0,
    credibilidad: credibilidad(sim.state, actor),
    compromisos: abiertos(sim.state, actor).sort((a, b) => a.plazo - b.plazo).slice(0, 6).map((c) => ({
      id: c.id, objetivo: c.objetivo, con: (sim.state.actores as EstadoActores).personajes[c.destinatario]?.nombre ?? c.destinatario, vence: fecha(sim, c.plazo), dias: c.plazo - sim.today, renegociado: c.renegociaciones > 0,
    })),
  };
}

/** What a government of these ideas is offered by its people: available today, and in line with what it says. */
export function propuestas(sim: Simulation, actor: string): Propuesta[] {
  const p = (sim.state.actores as EstadoActores).personajes[actor];
  if (!p) return [];
  const d = sim.contenido['doctrina.medidas'] as DatosDoctrina;
  return d.medidas
    .flatMap((r) => (r.propuesta && cumple(r, r.propuesta.params) ? [{ r, propuesta: r.propuesta }] : []))
    .map(({ r, propuesta }) => {
      const ejes = Object.entries(r.orientacion) as [Eje, number][];
      const afinidad = ejes.reduce((s, [e, v]) => s + (v * p.ideologia[e]) / 100, 0) / ejes.length;
      const [eje] = ejes.sort((a, b) => Math.abs(b[1] * p.ideologia[b[0]]) - Math.abs(a[1] * p.ideologia[a[0]]))[0]!;
      return { afinidad, eje, r, propuesta };
    })
    .filter((x) => x.afinidad > 5 && sim.preview(actor, x.r.accion, x.propuesta.params).estado === 'disponible')
    .sort((a, b) => b.afinidad - a.afinidad)
    .slice(0, 3)
    .map((x) => ({ texto: x.propuesta.texto, accion: x.r.accion, params: x.propuesta.params as Params, porque: `Va con lo que decís sobre ${NOMBRE_EJE[x.eje]}: «${POLOS[x.eje][p.ideologia[x.eje] < 0 ? 0 : 1]}».` }));
}
