import { formatoHistoricoDisponible, historicoDe } from '../../core/regimen';
/**
 * Sistema `medios` (Etapa 7C, D-058, D-059): what happened, told by each outlet
 * in its own way, and what that does to public opinion. Journalists are
 * characters who investigate. The President can hand out official advertising
 * (the Supreme Court forbids using it to reward and punish), speak on national
 * broadcast (Ley 26.522 art. 75) or face the press.
 *
 * Signals: medios.noticia, medios.investigacion, medios.cadena.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { EffectError, type Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SimContext, SystemDef } from '../../core/system';
import { incorporarFaltantes, type EstadoActores } from '../actores';
import { esPersonaReal } from '../comun/gobierno';
import { afinidad, ideologiaNeutral } from '../comun/ideologia';
import { medir, type EstadoConflictos } from '../conflictos';
import type { EstadoConstitucion } from '../constitucion/modelo';
import { decretar } from '../ejecutivo';
import { alCambiarVigencia } from '../ejecutivo/vigencia';
import type { EstadoEncuestas } from '../encuestas';
import type { EstadoPoblacion } from '../poblacion';
import type { ServicioProvincias } from '../provincias';
import { opinionEntre, presidenteActual } from '../provincias/dinamica';
import {
  climaDe, completar, enfoqueDe, esquemaMedios, interesPara, metaDeTono, nuevaCredibilidad, partesPorAfinidad, partesPorAlcance, type Criterio, type DatosMedios, type EstadoMedios, type Suceso,
} from './modelo';

const med = (estado: GameState) => estado.medios as EstadoMedios;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const calDe = (ctx: { contenido<T>(t: string): T; estado?: GameState; hoy?: number }) => {
  const c=ctx.contenido<DatosMedios>('medios.medios');
  return ctx.estado&&historicoDe(ctx.estado)?{...c,medios:c.medios.filter(m=>formatoHistoricoDisponible(ctx.estado!,ctx.hoy??ctx.estado!.meta.dia,m.formato))}:c;
};
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
const roles = (estado: GameState, id: string) => estado.nucleo.actores[id]?.roles ?? [];
const nombre = (estado: GameState, id: string | null | undefined) => (id ? per(estado)[id]?.nombre ?? id : 'nadie');
export const ROL_PERIODISTA = 'periodista:';
const CAUSA: Cause = { tipo: 'proceso', id: 'medios.edicion' };

const personasPorEstrato = (estado: GameState): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const j of Object.values((estado.poblacion as EstadoPoblacion).jurisdicciones)) for (const [e, x] of Object.entries(j.estratos)) out[e] = (out[e] ?? 0) + x.personas;
  return out;
};
const justas = (ctx: Pick<SimContext, 'estado' | 'contenido'>) => partesPorAlcance(calDe(ctx).medios, personasPorEstrato(ctx.estado));
const aprobacionVista = (estado: GameState) => (estado.encuestas as EstadoEncuestas | undefined)?.percibida ?? 50;

// ---------------------------------------------------------------- what is news

const MINISTERIAL = /^(jefe_gabinete|ministro:.+)$/;
const esDelGobierno = (estado: GameState, id: string) => roles(estado, id).some((r) => r === 'presidente' || r === 'vicepresidente' || MINISTERIAL.test(r));
const n1 = (x: number) => x.toLocaleString('es-AR', { maximumFractionDigits: 1 });

/** Every signal that can be news, and what it is for the Government. */
const NOTICIABLE: Record<string, (d: any, ctx: SimContext) => Omit<Suceso, 'datos' | 'actores'> & { datos?: Record<string, string>; actores?: string[] } | null> = {
  'justicia.penal': (d, { estado }) => {
    const gob = esDelGobierno(estado, d.imputado);
    const base = { datos: { quien: nombre(estado, d.imputado) }, actores: [d.imputado] };
    if (d.evento === 'indulto') return { tipo: 'indulto', valencia: -0.8, interes: 4, ...base };
    if (d.evento === 'absolucion' || d.evento === 'sobreseimiento') return gob ? { tipo: 'absolucion', valencia: 0.5, interes: 2, ...base } : null;
    const peso = ({ denuncia: 3, procesado: 4, condenado: 4, firme: 5 } as Record<string, number>)[d.evento];
    return peso ? { tipo: d.evento === 'firme' || d.evento === 'condenado' ? 'condena' : 'causa_penal', valencia: gob ? -0.8 : 0, interes: gob ? peso : peso - 1, ...base } : null;
  },
  'justicia.desacato': (d) => ({ tipo: 'desacato', valencia: -0.9, interes: 5, actores: [d.presidente] }),
  'justicia.fallo': (d) => (d.instancia === 'corte' && d.tipo !== 'prorroga' ? (d.contra ? { tipo: 'fallo_en_contra', valencia: -0.6, interes: 4 } : { tipo: 'fallo_a_favor', valencia: 0.4, interes: 3 }) : null),
  'fiscal.default': () => ({ tipo: 'default', valencia: -1, interes: 5 }),
  'economia.corrida': (d) => (d.evento === 'empieza' ? { tipo: 'corrida_cambiaria', valencia: -1, interes: 5 } : null),
  'sectores.corridaBancaria': (d) => (d.accion === 'inicia' ? { tipo: 'corrida', valencia: -1, interes: 5 } : null),
  'sectores.expropiacion': () => ({ tipo: 'expropiacion', valencia: 0, mercado: -1, interes: 5 }),
  'conflictos.medida': (d) => {
    if (d.evento !== 'empieza') return null;
    if (d.tipo === 'paro_general') return { tipo: 'paro_general', valencia: -0.6, interes: 5, datos: { n: String(Math.round(100 * d.adhesion)) } };
    return d.tipo === 'movilizacion' ? (d.adhesion > 0.65 ? { tipo: 'marcha', valencia: -0.4, interes: 2 } : null) : { tipo: 'conflicto', valencia: -0.4, interes: 3 };
  },
  'conflictos.acuerdo': () => ({ tipo: 'acuerdo', valencia: 0.4, interes: 3 }),
  'conflictos.desalojo': (d) => (d.violencia ? { tipo: 'represion', valencia: -0.7, interes: 4 } : null),
  'informacion.publicacion': (d, { estado }) => {
    if (d.indicador !== 'ipc' && d.indicador !== 'pobreza') return null;
    const clave = d.indicador === 'ipc' ? 'variacion' : 'pobreza';
    const serie = (estado.informacion as { series: Record<string, { valores: Record<string, number> }[]> }).series[d.indicador] ?? [];
    const [antes, hoy] = [serie.at(-2)?.valores[clave], serie.at(-1)?.valores[clave]];
    if (antes === undefined || hoy === undefined || Math.abs(hoy - antes) < 0.1) return null;
    return { tipo: `${d.indicador}_${hoy < antes ? 'baja' : 'sube'}`, valencia: hoy < antes ? 0.6 : -0.7, interes: d.indicador === 'ipc' ? 3 : 4, datos: { n: n1(hoy) } };
  },
  'congreso.leyPromulgada': (d) => ({ tipo: 'ley', valencia: 0.4, interes: 3, datos: { que: d.titulo } }),
  'congreso.decretoRechazado': () => ({ tipo: 'decreto_derogado', valencia: -0.7, interes: 4 }),
  'congreso.mocion': (d, { estado }) => (d.aprobado && d.clase !== 'desafuero' ? { tipo: 'mocion', valencia: -0.6, interes: d.clase === 'interpelacion' ? 2 : 5, datos: { quien: nombre(estado, d.objetivo) }, actores: [d.objetivo] } : null),
  'elecciones.legislativas': () => ({ tipo: 'elecciones', valencia: 0, interes: 5 }),
  'elecciones.presidencial': (d, { estado }) => (d.ganador ? { tipo: 'presidente_electo', valencia: 0, interes: 5, datos: { quien: nombre(estado, d.formulas.find((f: { id: string }) => f.id === d.ganador)?.presidente) } } : null),
  'provinciales.resultado': (d, ctx) => {
    if (!d.ganador) return null;
    const lugar = ctx.servicio<ServicioProvincias>('provincias').get(d.provincia);
    const gana = d.delPresidente === d.eraDelPresidente ? 0 : d.delPresidente ? 0.6 : -0.6;
    return { tipo: 'eleccion_provincial', valencia: gana, interes: lugar.poblacion > 3_000_000 ? 5 : d.cambia ? 4 : 2, datos: { quien: d.nombre, que: lugar.nombre } };
  },
  'exterior.crisis': (d) => (d.accion === 'inicia' ? { tipo: 'crisis_internacional', valencia: 0, interes: 4, datos: { que: d.nombre } } : null),
  'diplomacia.embajador': (d, { estado }) => (d.personaje ? { tipo: 'embajador', valencia: 0, interes: 2, datos: { quien: nombre(estado, d.personaje), que: d.lugar } } : null),
  'diplomacia.visita': (d) => ({ tipo: d.hecha ? 'visita_oficial' : 'visita_cancelada', valencia: d.hecha ? 0.4 : -0.5, interes: d.hecha ? 2 : 3, datos: { quien: d.nombre, que: d.lugar } }),
  'diplomacia.conflicto': (d) => (d.evento === 'empieza' ? { tipo: 'conflicto_diplomatico', valencia: -0.2, interes: 4, datos: { que: d.texto, donde: d.lugar } } : null),
  'diplomacia.tratado': (d) => (['firmado', 'vigente', 'denunciado'].includes(d.evento) ? { tipo: `tratado_${d.evento}`, valencia: d.evento === 'denunciado' ? -0.2 : 0.3, interes: d.evento === 'firmado' ? 3 : 4, datos: { que: d.nombre } } : null),
  'diplomacia.sancion': (d) => ({ tipo: `sancion_${d.evento}`, valencia: d.evento === 'recibida' ? -0.6 : d.evento === 'levantada' ? 0.4 : 0, interes: d.evento === 'levantada' ? 3 : 5, datos: { que: d.lugar } }),
  'diplomacia.credito': (d) => ({ tipo: 'credito_de_organismo', valencia: 0.3, interes: 2, datos: { que: d.lugar, n: d.monto.toLocaleString('es-AR') } }),
  'diplomacia.cumbre': (d) => ({ tipo: 'cumbre', valencia: 0, interes: 2, datos: { que: d.nombre } }),
  'diplomacia.posicion': (d) => ({ tipo: 'posicion_internacional', valencia: 0, interes: 3, datos: { que: String(d.texto).toLowerCase() } }),
  'exterior.eleccion': (d) => ({ tipo: 'eleccion_extranjera', valencia: 0, interes: d.cambia ? 3 : 2, datos: { quien: d.nombre, que: d.lugar } }),
  'palabra.discurso': (d, { estado }) => ({ tipo: d.promesa ? 'discurso_con_promesa' : 'discurso', valencia: d.tono === 'triunfalista' ? (aprobacionVista(estado) - 47) / 40 : 0.2, interes: 3, datos: { quien: nombre(estado, d.quien), que: d.promesa ?? '' } }),
  'palabra.promesa': (d, { estado }) => ({ tipo: d.cumplida ? 'promesa_cumplida' : 'promesa_incumplida', valencia: d.cumplida ? 0.8 : -0.8, interes: 4, datos: { quien: nombre(estado, d.quien), que: d.promesa } }),
  'doctrina.contradiccion': (d, { estado }) => ({ tipo: 'contradiccion', valencia: -0.5, interes: d.ofendidos > 10 ? 4 : 3, actores: [d.quien], datos: { quien: nombre(estado, d.quien), que: `dijo «${d.dijo}» y hace «${d.hizo}»${d.medidas.length ? ` (${d.medidas.join(', ').toLowerCase()})` : ''}` } }),
  'control.expediente': (d) =>
    ['denuncia', 'ruptura', 'sancion', 'inhabilitacion', 'absolucion'].includes(d.etapa)
      ? { tipo: d.etapa === 'absolucion' ? 'expediente_absuelto' : 'expediente', valencia: d.etapa === 'absolucion' ? 0.3 : -0.6, interes: d.etapa === 'ruptura' ? 4 : 3, datos: { quien: d.quien, que: d.texto.replace(/\.$/, '') } }
      : null,
  'control.conspiracion': (d) => ({ tipo: 'conspiracion', valencia: d.etapa === 'fracasa' ? 0.2 : -0.7, interes: d.etapa === 'rumores' ? 3 : 5, datos: { que: d.texto } }),
  // Etapa 14 (D-101): the living country.
  'compromisos.incumplido': (d, { estado }) => ({ tipo: 'compromiso_incumplido', valencia: -0.4, interes: 3, actores: [d.autor], datos: { quien: nombre(estado, d.autor), que: d.objetivo } }),
  'compromisos.cumplido': (d, { estado }) => ({ tipo: 'compromiso_cumplido', valencia: 0.3, interes: 2, actores: [d.autor], datos: { quien: nombre(estado, d.autor), que: d.objetivo } }),
  'audiencias.respuesta': (d, { estado }) => (d.respuesta === 'rechazar' ? { tipo: d.motivo === 'entrevista' ? 'entrevista_negada' : 'audiencia_negada', valencia: -0.3, interes: 2, actores: [d.quien], datos: { quien: nombre(estado, d.quien), que: '' } } : d.respuesta === 'aceptar' ? { tipo: 'entrevista', valencia: 0.1, interes: 2, datos: { quien: nombre(estado, presidenteActual(estado) ?? ''), que: '' } } : null),
  'gabinete.renuncia': (d, { estado }) => ({ tipo: 'renuncia_ministro', valencia: -0.6, interes: 4, actores: [d.quien], datos: { quien: nombre(estado, d.quien), que: d.texto } }),
  'gabinete.amenaza': (d, { estado }) => ({ tipo: 'amenaza_renuncia', valencia: -0.3, interes: 3, actores: [d.quien], datos: { quien: nombre(estado, d.quien), que: d.porque } }),
  'gabinete.interna': (d, { estado }) => ({ tipo: 'interna_gabinete', valencia: -0.4, interes: 3, actores: [d.a, d.b], datos: { quien: `${nombre(estado, d.a)} y ${nombre(estado, d.b)}`, que: '' } }),
  'gabinete.desacuerdo': (d, { estado }) => ({ tipo: 'desacuerdo_gabinete', valencia: -0.3, interes: 3, actores: [d.quien], datos: { quien: nombre(estado, d.quien), que: d.texto } }),
  'gabinete.filtracion': (d) => ({ tipo: 'filtracion', valencia: -0.3, interes: 3, datos: { quien: '', que: d.texto } }),
  'criticas.critica': (d, { estado }) => ({ tipo: d.prueba === 'opinion' ? 'critica' : ['rumor', 'acusacion', 'sospecha'].includes(d.prueba) ? 'acusacion' : 'critica_fundada', valencia: d.prueba === 'opinion' || d.prueba === 'rumor' ? -0.2 : -0.5, interes: d.prueba === 'opinion' ? 2 : 3, actores: [d.quien, d.hacia], datos: { quien: nombre(estado, d.quien), que: d.decision } }),
  'criticas.respuesta': (d, { estado }) => (d.respuesta === 'desmentir' && d.verdadera === false ? { tipo: 'desmentida', valencia: 0.4, interes: 3, actores: [d.quien], datos: { quien: nombre(estado, d.quien), que: d.decision } } : d.respuesta === 'desmentir' ? { tipo: 'desmentida_fallida', valencia: -0.5, interes: 4, actores: [d.quien], datos: { quien: nombre(estado, d.quien), que: d.decision } } : d.respuesta === 'rectificar' ? { tipo: 'rectificacion', valencia: 0.1, interes: 2, actores: [d.quien], datos: { quien: nombre(estado, d.quien), que: d.decision } } : null),
  'gestion.sin_reglamentar': (d) => ({ tipo: 'ley_sin_reglamentar', valencia: -0.3, interes: 2, datos: { quien: d.ley, que: d.titulo } }),
  'gestion.implementada': (d) => ({ tipo: 'ley_implementada', valencia: 0.3, interes: 2, datos: { quien: d.ley, que: d.titulo } }),
  'palabra.frase': (d, { estado }) => ({ tipo: 'frase', valencia: 0, interes: 1, datos: { quien: nombre(estado, d.quien), que: d.texto } }),
  'eventos.ocurre': (d) => (d.noticia ? { tipo: 'acontecimiento', valencia: d.noticia.valencia, interes: d.noticia.interes, titulares: d.noticia.titulares } : null),
  'ejecutivo.acefalia': (d, { estado }) => ({ tipo: 'acefalia', valencia: -0.5, interes: 5, datos: { quien: nombre(estado, d.sucesor) } }),
  'constitucion.estadoDeSitio': (d) => (d.accion === 'declarado' ? { tipo: 'estado_de_sitio', valencia: -0.6, interes: 5 } : null),
  'encuestas.publicada': (d) => ({ tipo: d.aprobacion >= 45 ? 'encuesta_buena' : 'encuesta_mala', valencia: clamp((d.aprobacion - 45) / 25, -1, 1), interes: 1, datos: { n: n1(d.aprobacion) } }),
  'medios.investigacion': (d, { estado }) => (d.evento === 'destapa' ? { tipo: 'escandalo', valencia: esDelGobierno(estado, d.objetivo) ? -1 : -0.2, interes: 5, datos: { quien: nombre(estado, d.objetivo) }, actores: [d.objetivo] } : null),
};
const alPasarAlgo = (senal: string): SignalHandler => (s, ctx) => {
  const x = NOTICIABLE[senal]!(s.datos, ctx);
  if (x) med(ctx.estado).sucesos.push({ ...x, datos: x.datos ?? {}, actores: (x.actores ?? []).filter((a) => per(ctx.estado)[a]) });
};

// ---------------------------------------------------------------- actions

/** CN art. 99 and Ley 26.522 art. 75: serious or exceptional situations, or institutional importance. */
function hayMotivoParaCadena(ctx: SimContext): boolean {
  const { m, d } = toYMD(ctx.hoy);
  if ((m === 3 && d === 1) || (m === 5 && d === 25) || (m === 7 && d === 9)) return true;
  if ((ctx.estado.constitucion as EstadoConstitucion).estadoDeSitioVigente) return true;
  return ctx.historial.query({ desde: ctx.hoy - calDe(ctx).cadena.dias_excepcional }).some((h) => h.importancia >= 5);
}
const recientes = (ctx: SimContext) => med(ctx.estado).cadenas.filter((x) => ctx.hoy - x < calDe(ctx).cadena.dias_recientes).length;

/** Officials a journalist could look into. */
const investigable = (estado: GameState, id: string) => !!per(estado)[id]?.activo && !esPersonaReal(estado, id) && roles(estado, id).some((r) => r === 'presidente' || MINISTERIAL.test(r) || r.startsWith('gobernador:'));
const investigables = (estado: GameState) => Object.keys(estado.nucleo.actores).filter((id) => investigable(estado, id));
const medioDe = (rs: string[]) => rs.find((r) => r.startsWith(ROL_PERIODISTA))?.slice(ROL_PERIODISTA.length) ?? null;

interface ParamsPauta { total: number; criterio: Criterio }

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'medios.distribuir_pauta',
    sistema: 'medios',
    nombre: 'Repartir la publicidad oficial',
    descripcion:
      'Cuánta plata por mes (MARS) y con qué criterio: según el alcance de cada medio, o solo para los afines. Nadie tiene derecho a recibirla, pero la Corte prohíbe usarla para premiar y castigar ("Río Negro", 2007; "Perfil", 2011). Los medios que dependen de ella cambian el tono; los que se notan comprados pierden credibilidad.',
    roles: ['presidente'],
    etiquetas: ['medios'],
    parametros: z.object({ total: z.number().min(0).max(200_000), criterio: z.enum(['alcance', 'afines']).default('alcance') }).strict(),
    encuadre: (_c, _a, p: ParamsPauta) => ({ instrumento: 'decreto', materias: ['publicidad_oficial'], facultad: 'pauta', datos: { discrimina: p.criterio === 'afines' && p.total > 0 } }),
    ejecutar(ctx, actor, p: ParamsPauta) {
      const antes = med(ctx.estado).pauta;
      const justa = justas(ctx);
      const partes = p.criterio === 'afines' ? partesPorAfinidad(justa, Object.fromEntries(Object.entries(med(ctx.estado).medios).map(([k, m]) => [k, m.tono]))) : justa;
      return decretar(ctx, actor, 'medios.distribuir_pauta', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        resumen: p.total === 0 ? 'Se suspende la publicidad oficial' : `Publicidad oficial: ${Math.round(p.total).toLocaleString('es-AR')} MARS por mes, ${p.criterio === 'afines' ? 'a criterio del Gobierno' : 'según el alcance de cada medio'}`,
        // A court does not give money back: it orders to share it out fairly.
        reversion: { deshacer: [{ op: 'fijar_pauta', total: p.total, partes: justa }], rehacer: [{ op: 'fijar_pauta', total: p.total, partes }] },
        politica: () => [{ op: 'fijar_pauta', total: p.total, partes }, { op: 'hecho', tipo: 'pauta_oficial', etiquetas: [p.criterio], actores: [actor.id], datos: { total: p.total, antes: antes.total }, importancia: 2 }],
      });
    },
  },
  {
    id: 'medios.cadena_nacional',
    sistema: 'medios',
    nombre: 'Hablar por cadena nacional',
    descripcion:
      'Todas las radios y canales, sin que nadie te edite. La ley la reserva para situaciones graves, excepcionales o de trascendencia institucional (Ley 26.522 art. 75). Rinde según tu carisma, y cansa: cada una en pocas semanas vale menos que la anterior.',
    roles: ['presidente'],
    etiquetas: ['medios'],
    parametros: z.object({}).strict(),
    disponible: (ctx) => (med(ctx.estado).cadenas.at(-1) === ctx.hoy ? ['Ya hablaste hoy'] : []),
    encuadre: (ctx) => ({ instrumento: 'acto_politico', materias: ['comunicacion'], facultad: 'cadena', datos: { motivo: hayMotivoParaCadena(ctx) } }),
    ejecutar(ctx, actor) {
      const p = per(ctx.estado)[actor.id]!;
      const factor = (0.4 + p.rasgos.carisma / 100) * (hayMotivoParaCadena(ctx) ? 1.5 : 1) - calDe(ctx).cadena.cansancio * recientes(ctx);
      return [
        { op: 'registrar_cadena' }, { op: 'impacto_opinion', evento: 'cadena_nacional', factor },
        { op: 'hecho', tipo: 'cadena_nacional', actores: [actor.id], importancia: 3 }, { op: 'senal', nombre: 'medios.cadena', datos: { presidente: actor.id, bien: factor > 0.3 } },
      ];
    },
    ia: {
      candidatos: (ctx, actor) =>
        roles(ctx.estado, actor.id).includes('presidente') && hayMotivoParaCadena(ctx) && recientes(ctx) === 0 ? [{ params: {}, aportes: { imagen: 0.4, estabilidad: 0.1 } }] : [],
    },
  },
  {
    id: 'medios.conferencia_de_prensa',
    sistema: 'medios',
    nombre: 'Dar una conferencia de prensa',
    descripcion: 'Preguntas sin filtro. Si sabés de qué hablás, rinde; si no, también es noticia. Los medios críticos aflojan un poco cuando los atienden.',
    roles: ['presidente'],
    etiquetas: ['medios'],
    parametros: z.object({}).strict(),
    disponible: (ctx) => {
      const u = med(ctx.estado).ultimaConferencia;
      return u !== null && ctx.hoy - u < calDe(ctx).conferencia.descanso ? ['Diste una hace poco: no hay nada nuevo que contar'] : [];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['comunicacion'] }),
    ejecutar(ctx, actor) {
      const r = per(ctx.estado)[actor.id]!.rasgos;
      const factor = (r.competencia + r.carisma - 100) / 60 + 0.5 * ctx.rng('medios').normal();
      return [
        { op: 'registrar_conferencia', acercamiento: calDe(ctx).conferencia.acercamiento }, { op: 'impacto_opinion', evento: 'conferencia', factor: clamp(factor, -2, 2) },
        { op: 'hecho', tipo: 'conferencia_de_prensa', etiquetas: [factor > 0 ? 'bien' : 'mal'], actores: [actor.id], importancia: 2 },
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        const r = per(ctx.estado)[actor.id]?.rasgos;
        return r && roles(ctx.estado, actor.id).includes('presidente') && r.competencia + r.carisma > 110 ? [{ params: {}, aportes: { imagen: 0.35 } }] : [];
      },
    },
  },
  {
    id: 'medios.investigar',
    sistema: 'medios',
    nombre: 'Investigar a un funcionario',
    descripcion: 'Un periodista sigue la plata durante semanas. Si hay algo, sale a la luz y llega a la Justicia. Si no hay nada, el medio pierde credibilidad.',
    roles: ['periodista:*'],
    etiquetas: ['medios'],
    parametros: z.object({ personaje: z.string() }).strict(),
    disponible(ctx, actor, p: { personaje: string }) {
      const s = med(ctx.estado);
      if (esPersonaReal(ctx.estado, p.personaje)) return ['Existió de verdad: el juego no le inventa delitos'];
      if (!investigable(ctx.estado, p.personaje)) return ['No maneja fondos públicos: no hay nada que investigar'];
      if (s.investigaciones.some((i) => i.periodista === actor.id)) return ['Ya está investigando a alguien'];
      const u = s.descansos[actor.id];
      return u !== undefined && ctx.hoy - u < calDe(ctx).investigacion.descanso ? ['Todavía está recuperando fuentes'] : [];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['prensa'] }),
    ejecutar: (ctx, actor, p: { personaje: string }) => [{ op: 'abrir_investigacion', periodista: actor.id, medio: medioDe(actor.roles)!, objetivo: p.personaje, lista: ctx.hoy + calDe(ctx).investigacion.dias }],
    ia: {
      candidatos(ctx, actor) {
        const medio = calDe(ctx).medios.find((m) => m.id === medioDe(actor.roles));
        if (!medio || med(ctx.estado).investigaciones.some((i) => i.periodista === actor.id)) return [];
        // A journalist does not know who did it: they follow whom they distrust, and whoever sells.
        return investigables(ctx.estado).map((id) => {
          const p = per(ctx.estado)[id]!;
          const sospecha = clamp(-opinionEntre(ctx.estado, actor.id, id, ctx.hoy) / 100, -0.5, 1) + 0.6 * (1 - afinidad(medio.linea, p.ideologia)) + (60 - p.rasgos.honestidad) / 200;
          return { params: { personaje: id }, aportes: { imagen: 0.2 + (0.4 * p.notoriedad) / 100, ideologia: sospecha } };
        });
      },
    },
  },
];

// ---------------------------------------------------------------- course

function edicion(ctx: ProcessContext<EstadoMedios>): void {
  const s = ctx.propio;
  const cal = calDe(ctx);
  const visibles = new Set<string>();
  const usados = new Set<string>();
  /** Two outlets do not run the same headline on the same day, if there is another one. */
  const elegir = (opciones: string[]): string => {
    const libres = opciones.filter((o) => !usados.has(o));
    const t = ctx.rngPropio.pick(libres.length > 0 ? libres : opciones);
    usados.add(t);
    return t;
  };
  for (const m of cal.medios) {
    const { tono } = s.medios[m.id]!;
    const orden = [...s.sucesos].map((x, i) => ({ x, i, v: interesPara(x, m, tono) })).sort((a, b) => b.v - a.v || a.i - b.i);
    let quedan = m.notas;
    for (const { x } of orden) {
      if (quedan === 0) break;
      const enfoque = enfoqueDe(x, m, tono);
      const opciones = enfoque && (x.titulares ?? cal.titulares[x.tipo])?.[enfoque];
      if (!opciones) continue;
      quedan--;
      s.noticias.push({ dia: ctx.hoy, medio: m.id, tipo: x.tipo, titular: completar(elegir(opciones), x.datos), enfoque });
      if (x.interes >= 4) for (const a of x.actores) visibles.add(a);
    }
    if (!historicoDe(ctx.estado) && quedan === m.notas && ctx.rngPropio.chance(0.04)) s.noticias.push({ dia: ctx.hoy, medio: m.id, tipo: 'color', titular: ctx.rngPropio.pick(cal.color), enfoque: 'neutra' });
  }
  if (s.sucesos.some((x) => x.interes >= 4)) ctx.emitir('medios.noticia', { noticias: s.noticias.filter((x) => x.dia === ctx.hoy) }, CAUSA);
  s.sucesos = [];
  if (s.noticias.length > 160) s.noticias = s.noticias.slice(-160);
  // Being in the news makes anyone better known, for good or ill.
  if (visibles.size > 0) ctx.aplicar([...visibles].sort().map((a) => ({ op: 'sumar', ruta: `actores.personajes.${a}.notoriedad`, valor: 2 })), CAUSA);
}

function semana(ctx: ProcessContext<EstadoMedios>): void {
  const s = ctx.propio;
  const cal = calDe(ctx);
  const pres = titular(ctx.estado, 'presidente');
  const justa = justas(ctx);
  const c = { presidente: pres ? per(ctx.estado)[pres]?.ideologia ?? ideologiaNeutral() : ideologiaNeutral(), aprobacion: aprobacionVista(ctx.estado), antes: (ctx.estado.conflictos as EstadoConflictos).referencia, hoy: medir(ctx.estado) };
  for (const m of cal.medios) {
    const e = s.medios[m.id]!;
    const pauta = s.pauta.total > 0 ? (s.pauta.partes[m.id] ?? 0) / justa[m.id]! : null;
    e.tono += cal.tono.velocidad_semanal * (metaDeTono(cal.tono, m, { ...c, pauta }) - e.tono);
    e.credibilidad = nuevaCredibilidad(cal.credibilidad, m.credibilidad, e.credibilidad, e.tono, c.aprobacion);
  }
  for (const e of (ctx.estado.poblacion as EstadoPoblacion).estratos) s.clima[e.id] = climaDe(e.id, cal.medios, s.medios, cal.descreimiento);
}

function investigaciones(ctx: ProcessContext<EstadoMedios>): void {
  const s = ctx.propio;
  const cal = calDe(ctx).investigacion;
  // An investigation opened in a save from before D-108 is dropped.
  s.investigaciones = s.investigaciones.filter((x) => !esPersonaReal(ctx.estado, x.objetivo));
  for (const i of s.investigaciones.filter((x) => ctx.hoy >= x.lista)) {
    s.investigaciones = s.investigaciones.filter((x) => x !== i);
    s.descansos[i.periodista] = ctx.hoy;
    const ilicitos = (ctx.estado.justicia as { ilicitos: { personaje: string; descubierto: boolean }[] }).ilicitos;
    const hay = ilicitos.some((x) => x.personaje === i.objetivo && !x.descubierto);
    const pericia = 0.5 + (per(ctx.estado)[i.periodista]?.rasgos.competencia ?? 50) / 200;
    const destapa = hay && ctx.rngPropio.chance(cal.exito * pericia);
    const e = s.medios[i.medio]!;
    e.credibilidad = clamp(e.credibilidad + (destapa ? 2 : -1) * cal.costo_credibilidad, 5, 100);
    const efectos: Effect[] = [{ op: 'hecho', tipo: 'investigacion_periodistica', etiquetas: [i.medio, destapa ? 'destapa' : 'nada'], actores: [i.periodista, i.objetivo], importancia: destapa ? 4 : 1 }];
    if (destapa) {
      efectos.push({ op: 'exponer_ilicito', personaje: i.objetivo }, { op: 'relacion', de: i.objetivo, hacia: i.periodista, valor: -60, texto: 'Lo destapó en tapa', dias: 3650 });
      if (esDelGobierno(ctx.estado, i.objetivo)) efectos.push({ op: 'impacto_opinion', evento: 'escandalo', factor: roles(ctx.estado, i.objetivo).includes('presidente') ? 2 : 1 });
    }
    ctx.aplicar(efectos, CAUSA);
    ctx.emitir('medios.investigacion', { evento: destapa ? 'destapa' : 'nada', periodista: i.periodista, medio: i.medio, objetivo: i.objetivo }, CAUSA);
  }
}

export const sistemaMedios: SystemDef<EstadoMedios> = {
  id: 'medios',
  version: 1,
  dependeDe: ['conflictos', 'encuestas', 'sociedad', 'justicia', 'poblacion', 'actores', 'ejecutivo', 'constitucion', 'fiscal', 'informacion'],
  contenido: [{ tipo: 'medios.medios', archivo: 'medios/medios.yaml', esquema: esquemaMedios }],
  variables: [
    { ruta: 'medios.medios.*.tono', tipo: 'numero', escribible: false, min: -1, max: 1, descripcion: 'Tono de cada medio con el Gobierno' },
    { ruta: 'medios.clima.*', tipo: 'numero', escribible: false, min: -1, max: 1, descripcion: 'Lo que cada estrato escucha sobre el Gobierno' },
  ],
  acciones: ACCIONES,
  suscripciones: { ...Object.fromEntries(Object.keys(NOTICIABLE).map((k) => [k, alPasarAlgo(k)])), 'ejecutivo.vigencia': alCambiarVigencia('medios') },
  tiposEfecto: [
    {
      op: 'fijar_pauta',
      esquema: () => z.object({ op: z.literal('fijar_pauta'), total: z.number().min(0), partes: z.record(z.string(), z.number().min(0)) }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        med(rt.state).pauta = { total: e.total as number, partes: { ...(e.partes as Record<string, number>) } };
      },
    },
    {
      op: 'registrar_cadena',
      esquema: () => z.object({ op: z.literal('registrar_cadena') }).strict(),
      verificar() {},
      aplicar(_e, _causa, rt) {
        med(rt.state).cadenas = [...med(rt.state).cadenas, rt.today].slice(-12);
      },
    },
    {
      op: 'registrar_conferencia',
      esquema: () => z.object({ op: z.literal('registrar_conferencia'), acercamiento: z.number().min(0).max(1) }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const s = med(rt.state);
        s.ultimaConferencia = rt.today;
        for (const m of Object.values(s.medios)) if (m.tono < 0) m.tono *= 1 - (e.acercamiento as number);
      },
    },
    {
      op: 'abrir_investigacion',
      esquema: () => z.object({ op: z.literal('abrir_investigacion'), periodista: z.string(), medio: z.string(), objetivo: z.string(), lista: z.number().int() }).strict(),
      verificar(e, rt) {
        if (!med(rt.state).medios[e.medio as string]) throw new EffectError(`abrir_investigacion: medio inexistente "${String(e.medio)}"`);
      },
      aplicar(e, _causa, rt) {
        med(rt.state).investigaciones.push({ periodista: e.periodista as string, medio: e.medio as string, objetivo: e.objetivo as string, lista: e.lista as Day });
      },
    },
  ],
  estadoInicial: ({ contenido }) => {
    const cal = contenido['medios.medios'] as DatosMedios;
    return {
      medios: Object.fromEntries(cal.medios.map((m) => [m.id, { tono: 0, credibilidad: m.credibilidad }])), pauta: { total: cal.pauta_inicial, partes: {} }, sucesos: [], noticias: [], clima: {}, cadenas: [],
      ultimaConferencia: null, investigaciones: [], descansos: {},
    };
  },
  procesos: [
    {
      id: 'medios.edicion',
      fase: 'medios',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const s = ctx.propio;
        if (Object.keys(s.pauta.partes).length === 0) {
          s.pauta.partes = justas(ctx);
          incorporarFaltantes(ctx, CAUSA, (cargos) => cargos.some((c) => c.startsWith(ROL_PERIODISTA)));
          // The line of each outlet shows from the first day.
          for (let i = 0; i < 20; i++) semana(ctx);
        }
        investigaciones(ctx);
        edicion(ctx);
        if (ctx.hoy % 7 === 0) semana(ctx);
        // What is spent above (or below) what the budget already had.
        const extra = s.pauta.total - calDe(ctx).pauta_inicial;
        if (toYMD(ctx.hoy).d === 1 && extra !== 0) ctx.aplicar([{ op: 'gasto_fuera_de_partida', monto: extra }], CAUSA);
      },
    },
  ],
};

export * from './modelo';
