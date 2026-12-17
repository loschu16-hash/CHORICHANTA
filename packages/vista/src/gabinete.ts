/** The Cabinet as the President knows it: who they are and how they get along, not their hidden numbers (D-010). */
import { opinionEntre, toYMD, type EstadoActores, type EstadoEjecutivo, type EstadoPartidos, type Simulation } from '@chorichanta/motor';

export interface Integrante {
  cargo: string;
  nombreCargo: string;
  persona: { id: string; nombre: string; edad: number; partido: string; perfil: string; descripcion: string; trato: string } | null;
}

const trato = (x: number) => (x > 45 ? 'Te defiende en todos lados' : x > 15 ? 'Se llevan bien' : x > -15 ? 'Trato correcto' : x > -45 ? 'Hay tensión' : 'No se pueden ni ver');

export function gabinete(sim: Simulation): Integrante[] {
  const s = sim.state;
  const e = s.ejecutivo as EstadoEjecutivo;
  const { personajes } = s.actores as EstadoActores;
  const { partidos } = s.partidos as EstadoPartidos;
  const { arquetipos } = sim.contenido['actores.arquetipos'] as { arquetipos: { id: string; nombre: string; descripcion: string }[] };
  const presidente = Object.values(s.nucleo.actores).find((a) => a.roles.includes('presidente'))?.id;
  const fila = (cargo: string, m: { nombre: string; titular: string | null }): Integrante => {
    const p = m.titular ? personajes[m.titular] : undefined;
    const tipo = arquetipos.find((a) => a.id === p?.arquetipo);
    return {
      cargo,
      nombreCargo: m.nombre,
      persona: p
        ? {
            id: p.id, nombre: p.nombre, edad: toYMD(sim.today).y - p.nacimiento, partido: partidos[p.partido ?? '']?.nombre ?? 'Sin partido',
            perfil: tipo?.nombre ?? '', descripcion: tipo?.descripcion ?? '', trato: presidente ? trato(opinionEntre(s, p.id, presidente, sim.today)) : '',
          }
        : null,
    };
  };
  return [fila('jefe_gabinete', e.jefatura), ...Object.values(e.ministerios).map((m) => fila(`ministro:${m.id}`, m))];
}
