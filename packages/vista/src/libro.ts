/** Reserved reports and the history book of the game (D-122, D-123): everything in it happened in this game, not in the real one. */
import { historicoDe, informesDe, mandatosDe, type DatosInteligencia, type Evaluacion, type Fact, type Simulation } from '@chorichanta/motor';
import type { Accion } from './economia';
import { CLASES, tituloDelHecho } from './archivo-partida';
import { fechaAR } from './fechas';
import { legados } from './legado';

export interface InformeVista {
  id: string;
  fecha: string;
  titulo: string;
  texto: string;
  fuente: string;
  nivel: string;
  confianza: 'confirmado' | 'indicio' | 'rumor' | 'especulacion';
  situacion: string;
  ver: string;
  verificar: Accion | null;
}

export function informes(sim: Simulation): InformeVista[] {
  const d = sim.contenido['inteligencia.datos'] as DatosInteligencia;
  return informesDe(sim.state).slice().reverse().map((i) => {
    const f = d.fuentes.find((x) => x.id === i.fuente);
    const nivel = f?.nivel ?? 'rumor';
    return {
      id: i.id, fecha: fechaAR(sim, i.dia), titulo: i.titulo, texto: i.texto, fuente: f?.nombre ?? 'Fuente desconocida', nivel: d.niveles[nivel]!, confianza: nivel, ver: d.temas[i.tema]!.ver,
      situacion: i.resultado === 'cierto' ? 'Verificado: era cierto cuando llegó' : i.resultado === 'falso' ? 'Verificado: era falso' : i.verificando !== null ? `Lo están verificando: hay respuesta el ${fechaAR(sim, i.verificando)}` : 'Sin verificar',
      verificar: i.resultado || i.verificando !== null ? null : { nombre: 'Verificar (usa una reunión)', accion: 'inteligencia.verificar', params: { informe: i.id } },
    };
  });
}

export interface Capitulo {
  titulo: string;
  bajada: string;
  /** Still in office. */
  enCurso: boolean;
  /** How the government ended up, area by area: never one score. */
  balance: string[];
  hechos: { fecha: string; texto: string; clase: string }[];
}
export interface LibroVista { titulo: string; capitulos: Capitulo[]; alternativo: string[] }

/** Heavy enough for a history book; opinions and small things stay in the archive. */
const FUERA = new Set(['critica', 'acontecimiento', 'embajador_designado', 'visita_oficial', 'fundamento_remocion']);

function balanceDe(e: Evaluacion): string[] {
  return [...e.sintesis, ...e.areas.filter((a) => a.detalles.length > 0).map((a) => `${a.nombre}: ${a.detalles.join(' ')}`)];
}

/** The whole game as a book: one chapter per government, with what it did and how it left things. */
export function libro(sim: Simulation): LibroVista {
  const h = historicoDe(sim.state);
  const todos = sim.history.query().filter((f) => f.tipo in CLASES && !FUERA.has(f.tipo) && f.importancia >= 3 && tituloDelHecho(sim, f) && !(f.datos as { titulo?: string } | undefined)?.titulo?.startsWith('Referencia de la historia real')).slice().sort((a, b) => a.dia - b.dia);
  const gobiernos = legados(sim).map((e, i) => ({ ...e, ...mandatosDe(sim.state)[i]! }));
  const capitulos = gobiernos.map((g, i): Capitulo => {
    const fin = gobiernos[i + 1]?.desde ?? Infinity;
    // The same thing may be in the record twice, when it happened and when it was answered: told once.
    const dichos = new Set<string>();
    const suyos = todos.filter((f) => f.dia >= (i === 0 ? -Infinity : g.desde) && f.dia < fin && !dichos.has(`${f.dia}${tituloDelHecho(sim, f)}`) && dichos.add(`${f.dia}${tituloDelHecho(sim, f)}`));
    // At most this many per heading, the weightiest first, told in order.
    const porClase = new Map<string, Fact[]>();
    for (const f of [...suyos].sort((a, b) => b.importancia - a.importancia || a.dia - b.dia)) {
      const c = CLASES[f.tipo]!;
      const x = porClase.get(c) ?? [];
      if (x.length < 12) porClase.set(c, [...x, f]);
    }
    return {
      titulo: g.nombre, enCurso: g.hasta === null, bajada: `${fechaAR(sim, g.desde)} – ${g.hasta === null ? 'hoy' : fechaAR(sim, g.hasta)}${g.defacto ? '. Gobierno de facto' : ''}`, balance: balanceDe(g),
      hechos: [...porClase.values()].flat().sort((a, b) => a.dia - b.dia).map((f) => ({ fecha: fechaAR(sim, f.dia), texto: tituloDelHecho(sim, f), clase: CLASES[f.tipo]! })),
    };
  });
  return {
    titulo: h ? `La Argentina de ${h.nombre}, según esta partida` : 'La Argentina según esta partida',
    capitulos,
    alternativo: todos.filter((f) => f.tipo === 'hito_evitado' || (f.tipo === 'hito_historico' && !f.etiquetas.includes('como_en_la_historia'))).map((f) => `${fechaAR(sim, f.dia)}. ${tituloDelHecho(sim, f)}. ${String((f.datos as { motivo?: string } | undefined)?.motivo ?? '')}`),
  };
}
