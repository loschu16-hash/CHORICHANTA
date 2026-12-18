/** The Cabinet as the President knows it: who they are and how they get along, not their hidden numbers (D-010). */
import { ministerioHistoricoDisponible, historicoDe, anioHistorico, opinionEntre, toYMD, type EstadoActores, type EstadoEjecutivo, type EstadoPartidos, type Simulation } from '@chorichanta/motor';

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
            perfil: p.id.startsWith('hist_min_') ? 'Titular histórico' : tipo?.nombre ?? '', descripcion: p.id.startsWith('hist_min_') ? 'Identidad documentada; atributos y comportamiento simulados.' : historicoDe(s) ? 'Personaje ficticio de la simulación.' : tipo?.descripcion ?? '', trato: presidente ? trato(opinionEntre(s, p.id, presidente, sim.today)) : '',
          }
        : null,
    };
  };
  return [...(historicoDe(s)&&anioHistorico(s,sim.today)<1995?[]:[fila('jefe_gabinete', e.jefatura)]), ...Object.values(e.ministerios).filter(m=>ministerioHistoricoDisponible(s,sim.today,'ministro:'+m.id)).map(m=>{
    const y=anioHistorico(s,sim.today);
    const nombres:Record<string,string>={interior:'Gobierno / Interior',economia:'Hacienda',defensa:'Guerra y Marina',justicia:'Justicia, Culto e Instrucción Pública',relaciones_exteriores:'Relaciones Exteriores'};
    return fila('ministro:'+m.id,historicoDe(s)&&y<1898?{...m,nombre:nombres[m.id]??m.nombre}:m);
  })];
}
