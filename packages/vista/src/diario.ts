/** The press, the courts and the world for the screen (10F, D-081). */
import { fechaAR } from './fechas';
import {
  CERRADAS, corte, DELITOS, expedientesDe, finDelMandato, formatoHistoricoDisponible, nombreConPartido, mayoriaCorte, MERCADOS, parseISO, proximaEleccionExterior, toYMD,
  type CatalogoExterior, type Causa, type CausaPenal, type DatosDiplomacia, type DatosMedios, type DatosMundo, type DatosPalabra, type DatosTratados, type EstadoActores, type EstadoDiplomacia,
  type EstadoEjecutivo, type EstadoExterior, type EstadoJusticia, type EstadoMedios, type EstadoPalabra, type EtapaExpediente, type Instancia, type Norma, type ServicioProvincias, type Simulation,
} from '@chorichanta/motor';
import type { Accion } from './economia';
import { pct } from './formato';

const nombreDe = (sim: Simulation, id: string | null | undefined) => (id ? ((sim.state.actores as EstadoActores).personajes[id]?.nombre ?? id) : 'Vacante');
const gobierna = (sim: Simulation) => !!sim.playerActors()[0]?.roles.includes('presidente');
const si = (cuando: boolean, a: Accion[]): Accion[] => (cuando ? a : []);
interface Persona {
  id: string;
  nombre: string;
}

// ---------------------------------------------------------------- the press

export interface MedioVista {
  id: string;
  nombre: string;
  formato: string;
  descripcion: string;
  tono: string;
  credibilidad: number;
  pauta: string;
  /** Newest first. */
  noticias: { dia: string; titular: string; enfoque: string }[];
}
export interface DiarioVista {
  medios: MedioVista[];
  frases: { dia: string; quien: Persona; texto: string }[];
  promesas: { quien: string; que: string; vence: string }[];
  puede: Accion[];
}

const FORMATOS: Record<string, string> = { television: 'Televisión', diario: 'Diario', portal: 'Portal', radio: 'Radio', streaming: 'Streaming' };
const tono = (t: number) => (t > 0.5 ? 'Oficialista' : t > 0.15 ? 'Amable con el Gobierno' : t > -0.15 ? 'Equilibrado' : t > -0.5 ? 'Crítico' : 'Opositor');

export function diario(sim: Simulation): DiarioVista {
  const s = sim.state.medios as EstadoMedios;
  const palabra = sim.state.palabra as EstadoPalabra;
  const { opciones } = (sim.contenido['palabra.datos'] as DatosPalabra).promesas;
  return {
    medios: (sim.contenido['medios.medios'] as DatosMedios).medios.filter((m) => formatoHistoricoDisponible(sim.state, sim.today, m.formato)).map((m) => ({
      id: m.id, nombre: m.nombre, formato: FORMATOS[m.formato] ?? m.formato, descripcion: m.descripcion ?? '', tono: tono(s.medios[m.id]!.tono), credibilidad: Math.round(s.medios[m.id]!.credibilidad),
      pauta: pct(100 * (s.pauta.partes[m.id] ?? 0)),
      noticias: s.noticias.filter((n) => n.medio === m.id).slice(-30).reverse().map((n) => ({ dia: fechaAR(sim, n.dia), titular: n.titular, enfoque: n.enfoque })),
    })),
    frases: palabra.frases.slice(-12).reverse().map((f) => ({ dia: fechaAR(sim, f.dia), quien: { id: f.quien, nombre: nombreConPartido(sim.state, f.quien) }, texto: f.texto })),
    promesas: palabra.promesas.map((p) => ({ quien: nombreConPartido(sim.state, p.quien), que: opciones.find((o) => o.id === p.id)?.corta ?? p.id, vence: fechaAR(sim, p.vence) })),
    puede: si(gobierna(sim), [
      { nombre: 'Dar un discurso', accion: 'palabra.discurso', params: {} }, { nombre: 'Conferencia de prensa', accion: 'medios.conferencia_de_prensa', params: {} },
      { nombre: 'Cadena nacional', accion: 'medios.cadena_nacional', params: {} }, { nombre: 'Repartir la pauta', accion: 'medios.distribuir_pauta', params: {} },
    ]),
  };
}

// ---------------------------------------------------------------- the courts

/** A file on public money, step by step (D-113). */
export interface ExpedienteVista { id: string; titulo: string; etapa: string; explica: string; abierta: boolean; pasos: { dia: string; texto: string }[] }

export interface JusticiaVista {
  expedientes: ExpedienteVista[];
  inhabilitados: { id: string; nombre: string; hasta: string }[];
  corte: { jueces: (Persona & { preside: boolean; hasta: string; enComision: boolean })[]; miembros: number; mayoria: number; vacantes: number };
  vacancia: string;
  juristas: Persona[];
  /** Against the Government's decrees, and for money. */
  causas: { id: string; titulo: string; situacion: string; abierta: boolean }[];
  penales: { id: string; imputado: Persona; delito: string; situacion: string; abierta: boolean; puede: Accion[] }[];
  normas: { id: string; titulo: string; resumen: string; dia: string; situacion: string; rige: boolean }[];
  puede: Accion[];
}

const TRIBUNAL: Record<Instancia, string> = { primera: 'un juez federal', camara: 'la Cámara', corte: 'la Corte' };
function situacionCausa(sim: Simulation, c: Causa): string {
  if (c.resultado) return { nula: 'La Justicia anuló la medida', valida: 'La medida quedó firme', abstracta: 'Se archivó: la medida ya no existe' }[c.resultado];
  const anterior = c.fallos.at(-1);
  return `${c.cautelar ? `La medida está suspendida hasta el ${fechaAR(sim, c.cautelar.vence)}. ` : ''}La tiene ${TRIBUNAL[c.instancia]}${anterior ? `; el último fallo fue ${anterior.contra ? 'en contra' : 'a favor'} del Gobierno` : ''}`;
}
function situacionPenal(c: CausaPenal): string {
  if (c.etapa === 'cerrada') return { condena: 'Cumplió la condena', absolucion: 'Fue absuelto', sobreseimiento: 'Fue sobreseído', indulto: 'Fue indultado' }[c.resultado ?? 'sobreseimiento'];
  return { investigacion: c.procesado !== null ? 'Procesado' : 'En investigación', juicio: 'En juicio oral', casacion: 'Condenado, con recurso en Casación', corte: 'Condenado, espera a la Corte', firme: 'Con condena firme' }[c.etapa];
}
function situacionNorma(sim: Simulation, n: Norma): string {
  if (!n.eficaz) return `Sin efecto: ${[...(n.negativas.length ? [`no lo firmó ${n.negativas.map((id) => nombreDe(sim, id)).join(', ')}`] : []), ...(n.vacantes.length ? [`no hay titular en ${n.vacantes.join(', ')}`] : [])].join('; ') || 'le faltan firmas'}`;
  return n.suspendida ? 'Suspendido por la Justicia' : n.vigente ? 'Rige' : 'Ya no rige';
}

const ETAPA_EXPEDIENTE: Record<EtapaExpediente, [string, string]> = {
  obra_frenada: ['Obra frenada', 'Todavía nadie revisó por qué.'],
  auditoria: ['Auditoría', 'Encontró indicios. Nadie denunció todavía.'],
  denuncia: ['Denuncia', 'Alguien la llevó a la Justicia. Falta que un juez la tome.'],
  investigacion: ['Investigación', 'Un juez busca pruebas. Investigar no es condenar.'],
  archivo: ['Archivado', 'No siguió, pero archivar no es absolver: puede volver.'],
  absolucion: ['Absolución', 'Terminó: no se puede juzgar dos veces lo mismo.'],
  sancion: ['Sanción administrativa', 'Multa, cesantía o inhabilitación por un tiempo. No es una condena penal.'],
  inhabilitacion: ['Condena con inhabilitación', 'No puede ocupar cargos públicos.'],
};
const expedientes = (sim: Simulation): ExpedienteVista[] =>
  expedientesDe(sim.state).slice().reverse().map((e) => ({
    id: e.id, titulo: `${e.obra.replace(/^./, (x) => x.toUpperCase())} (${sim.contexto.servicio<ServicioProvincias>('provincias').get(e.provincia).nombre})`, etapa: ETAPA_EXPEDIENTE[e.etapa][0], explica: ETAPA_EXPEDIENTE[e.etapa][1],
    abierta: !CERRADAS.includes(e.etapa), pasos: e.pasos.map((p) => ({ dia: fechaAR(sim, p.dia), texto: p.texto })),
  })).sort((a, b) => Number(b.abierta) - Number(a.abierta));

export function justicia(sim: Simulation): JusticiaVista {
  const j = sim.state.justicia as EstadoJusticia;
  const actores = sim.state.nucleo.actores;
  const jueces = corte(sim.state);
  const manda = gobierna(sim);
  const vacantes = Math.max(0, j.miembros - jueces.length);
  return {
    expedientes: expedientes(sim),
    inhabilitados: Object.entries(j.inhabilitados).map(([id, hasta]) => ({ id, nombre: nombreConPartido(sim.state, id), hasta: hasta === null ? 'De por vida' : `Hasta el ${fechaAR(sim, hasta)}` })),
    corte: {
      miembros: j.miembros, mayoria: mayoriaCorte(sim.state), vacantes,
      jueces: jueces.map((id) => ({ id, nombre: nombreDe(sim, id), preside: !!actores[id]?.roles.includes('presidente_corte'), hasta: fechaAR(sim, finDelMandato(sim.state, id)), enComision: !!j.mandatos[id]?.norma })),
    },
    vacancia: pct(100 * j.tribunales.vacancia),
    juristas: Object.values(actores).filter((a) => a.roles.includes('jurista')).map((a) => ({ id: a.id, nombre: a.nombre })),
    causas: [
      ...Object.values(j.causas).map((c) => ({ id: c.id, titulo: `${c.actora.provincia ? 'Una provincia' : 'Afectados'} contra el ${c.caratula}`, situacion: situacionCausa(sim, c), abierta: c.resultado === null })),
      ...Object.values(j.patrimoniales).map((c) => ({
        id: c.id, titulo: `Reclamo de plata por ${c.caratula}`, abierta: c.resultado === null,
        situacion: c.resultado ? { acuerdo: 'Hubo acuerdo', condena: 'El Estado tiene que pagar', rechazada: 'Se rechazó', abstracta: 'Se archivó' }[c.resultado] : 'Espera sentencia',
      })),
    ].reverse().sort((a, b) => Number(b.abierta) - Number(a.abierta)),
    penales: Object.values(j.penales).reverse().map((c) => ({
      id: c.id, imputado: { id: c.imputado, nombre: nombreConPartido(sim.state, c.imputado) }, delito: DELITOS[c.delito].nombre.replace(/^./, (x) => x.toUpperCase()), situacion: situacionPenal(c), abierta: c.etapa !== 'cerrada',
      puede: si(manda && c.etapa !== 'cerrada', [{ nombre: 'Indultar', accion: 'justicia.indultar', params: { causa: c.id } }]),
    })).sort((a, b) => Number(b.abierta) - Number(a.abierta)),
    normas: (sim.state.ejecutivo as EstadoEjecutivo).normas.slice(-30).reverse().map((n) => ({ id: n.id, titulo: n.titulo, resumen: n.resumen, dia: fechaAR(sim, n.dia), situacion: situacionNorma(sim, n), rige: n.eficaz && n.vigente && !n.suspendida })),
    puede: si(manda, [
      ...si(vacantes > 0, [{ nombre: 'Proponer un juez para la Corte', accion: 'justicia.proponer_juez', params: {} }, { nombre: 'Designar en comisión', accion: 'justicia.designar_en_comision', params: {} }]),
      { nombre: 'Cambiar el tamaño de la Corte', accion: 'justicia.ley_corte', params: {} },
    ]),
  };
}

// ---------------------------------------------------------------- the world

export interface PaisVista {
  id: string;
  nombre: string;
  esPais: boolean;
  gobierna: string;
  relacion: number;
  trato: string;
  embajada: string | null;
  novedades: string[];
  puede: Accion[];
}
export interface MundoVista {
  clima: string;
  tasa: string;
  /** 100 = at the beginning of the game. */
  mercados: { nombre: string; valor: number }[];
  crisis: string[];
  paises: PaisVista[];
  tratados: { id: string; nombre: string; situacion: string; avance: number | null; puede: Accion[] }[];
  permiso: string;
  puede: Accion[];
}

const relacion = (r: number) => (r > 50 ? 'Muy buena' : r > 15 ? 'Buena' : r >= -15 ? 'Fría' : r >= -50 ? 'Mala' : 'Rota');
const ETAPA_TRATADO: Record<string, string> = { ninguno: 'Sin negociar', acordado: 'Hay texto acordado: falta la firma', firmado: 'Firmado: falta el Congreso', enviado: 'En el Congreso', declarado: 'En el Congreso: falta la segunda votación', vigente: 'En vigor', denunciado: 'Nos fuimos' };

export function mundo(sim: Simulation): MundoVista {
  const e = sim.state.exterior as EstadoExterior;
  const d = sim.state.diplomacia as EstadoDiplomacia;
  const datos = sim.contenido['exterior.mundo'] as DatosMundo;
  const motivos = (sim.contenido['diplomacia.datos'] as DatosDiplomacia).conflictos.motivos;
  const { entidades } = sim.contenido['exterior.catalogo'] as CatalogoExterior;
  const m = e.mundo;
  const manda = gobierna(sim);
  return {
    clima: !m ? 'Todavía no abrieron los mercados' : m.aversion > 0.2 ? 'Pánico: nadie le presta a nadie' : m.aversion > 0.07 ? 'Nervioso: el crédito se encarece' : 'Tranquilo',
    tasa: m ? `${pct(m.tasa)} anual` : 'Sin datos',
    mercados: m ? MERCADOS.map((k) => ({ nombre: datos.mercados[k].nombre, valor: Math.round(100 * m.mercados[k]) })) : [],
    crisis: (m?.crisis ?? []).map((c) => `${datos.crisis.find((x) => x.id === c.id)?.nombre ?? c.id}, desde el ${fechaAR(sim, c.inicio)}`),
    paises: entidades.map(({ id, nombre, tipo }): PaisVista => {
      const x = e.entidades[id]!;
      const g = e.gobiernos?.[id];
      const regla = datos.gobiernos[id];
      const vota = regla ? proximaEleccionExterior(regla, sim.today) : null;
      const emb = d.embajadas[id];
      const c = d.conflictos[id];
      const v = d.visitas.find((y) => y.entidad === id);
      const propia = d.medidas[id];
      return {
        id, nombre, esPais: tipo === 'pais', gobierna: `${x.conduccion.nombre} (${x.conduccion.cargo})`, relacion: Math.round(x.relacion), trato: relacion(x.relacion),
        embajada: !emb ? null : emb.tipo === 'vacante' ? 'Sin embajador' : `${emb.personaje ? nombreDe(sim, emb.personaje) : 'Diplomático de carrera'}${emb.enConsulta ? ', llamado en consulta' : ''}`,
        novedades: [
          ...(c ? [`Conflicto: ${motivos.find((y) => y.id === c.motivo)?.texto ?? c.motivo}`] : []),
          ...(v ? [`${v.aca ? 'Viene de visita' : 'Viajás'} el ${fechaAR(sim, v.fecha)}`] : []),
          ...(d.sanciones[id] !== undefined ? ['Nos sanciona'] : []),
          ...(propia ? [propia.medida === 'embargo' ? 'Le embargamos el comercio' : 'Le pusimos un arancel'] : []),
          ...(g?.electo ? [`Ganó las elecciones ${g.electo.conduccion.nombre}`] : vota && parseISO(vota) - sim.today < 365 ? [`Vota el ${fechaAR(sim, parseISO(vota))}`] : []),
        ],
        puede: si(manda, [
          ...(c ? [{ nombre: 'Responder al conflicto', accion: 'diplomacia.responder', params: { pais: id } }] : []),
          ...(v ? [] : [{ nombre: 'Viajar', accion: 'diplomacia.visitar', params: { destino: id } }, { nombre: 'Invitar', accion: 'diplomacia.invitar', params: { destino: id } }]),
          ...(emb ? [{ nombre: 'Cambiar embajador', accion: 'diplomacia.proponer_embajador', params: { destino: id } }] : []),
          ...(propia ? [{ nombre: 'Levantar la sanción', accion: 'diplomacia.levantar_sancion', params: { pais: id } }] : []),
        ]),
      };
    }),
    tratados: (sim.contenido['diplomacia.tratados'] as DatosTratados).tratados.flatMap((t) => {
      const x = d.tratados[t.id];
      if (!x) return [];
      const accion: Record<string, Accion> = {
        ninguno: { nombre: 'Negociar', accion: 'diplomacia.negociar_tratado', params: { tratado: t.id } }, acordado: { nombre: 'Firmar', accion: 'diplomacia.firmar_tratado', params: { tratado: t.id } },
        firmado: { nombre: 'Mandar al Congreso', accion: 'diplomacia.enviar_tratado', params: { tratado: t.id } }, vigente: { nombre: 'Denunciar', accion: 'diplomacia.denunciar_tratado', params: { tratado: t.id } },
      };
      return [{
        id: t.id, nombre: t.nombre, avance: x.etapa === 'negociando' ? Math.round(x.avance) : null,
        situacion: x.etapa === 'negociando' ? `En negociación, ${Math.round(x.avance)} %` : (ETAPA_TRATADO[x.etapa] ?? x.etapa), puede: si(manda && x.etapa in accion, [accion[x.etapa]!]),
      }];
    }),
    permiso: d.permiso === null || d.permiso < toYMD(sim.today).y ? 'No tenés permiso del Congreso para salir del país' : `Tenés permiso para salir del país en ${d.permiso}`,
    puede: si(manda, [{ nombre: 'Pedir permiso para viajar', accion: 'diplomacia.permiso_de_salida', params: {} }, { nombre: 'Pedir un crédito', accion: 'diplomacia.pedir_credito', params: {} }]),
  };
}
