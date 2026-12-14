/**
 * The life of a bill in Congress (Etapa 5A): committee, Orden del Día, floor
 * session with quorum, seat-by-seat vote, origin and revising chamber,
 * rejection, sanction and promulgation (express or tacit), and extraordinary
 * sessions. Key legislators cast their votes with the action `congreso.votar`,
 * decided by their AI through the same pipeline as the player (D-007, D-023).
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Actor } from '../../core/actors';
import { formatAR, fromYMD, parseISO, toYMD, weekday, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { EffectError, type EffectTypeDef } from '../../core/effects';
import type { Rng } from '../../core/rng';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, ProcessDef, SimContext } from '../../core/system';
import { utilidad } from '../actores/ia';
import type { EstadoActores } from '../actores/modelo';
import type { CalendarioAR } from '../calendario';
import { aliados, type EstadoPartidos } from '../partidos';
import { opinionEntre } from '../provincias/dinamica';
import type { EstadoCongreso } from './index';
import {
  afinidadOrientacion, comisionDeGiro, composicionComision, mayoriaRequerida, otraCamara, posicionDe, resultado,
  utilidadBloque, votoDeUtilidad, type CalibracionCongreso, type Camara, type LeyPromulgada, type Proyecto, type Votacion, type Voto,
} from './legislativo';

const cong = (estado: GameState) => estado.congreso as EstadoCongreso;
const calDe = (ctx: Pick<SimContext, 'contenido'>) => ctx.contenido<CalibracionCongreso>('congreso.calibracion');
const titular = (estado: GameState, rol: string): string | null =>
  Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;

/** Who presides each chamber and breaks ties: the vice president in the Senate (CN art. 57); in Diputados, its president (⚠ reglamento). */
export const PRESIDE: Record<Camara, string> = { senado: 'vicepresidente', diputados: 'presidente_diputados' };

/** Whether Congress can work on this bill today: ordinary sessions, or extraordinary ones that include it (CN arts. 63, 99 inc. 9). */
export function habilitado(estado: GameState, hoy: Day, proyecto: string): boolean {
  const cal = estado.calendario as { periodos?: Record<string, boolean> } | undefined;
  if (cal?.periodos?.sesiones_ordinarias) return true;
  const ex = cong(estado).extraordinarias;
  return !!ex && hoy <= ex.hasta && ex.temario.includes(proyecto);
}

/** Bills still being processed (presented, not yet promulgated or rejected). */
export const enTramite = (p: Proyecto) => p.etapa === 'comision' || p.etapa === 'orden_del_dia';

// ---------------------------------------------------------------- votes

interface Contexto {
  ctx: SimContext;
  cal: CalibracionCongreso;
  rng: Rng;
  p: Proyecto;
}

/** Utility of each bloc in the chamber for the bill (D-039). */
function utilidadesBloques({ ctx, cal, p }: Contexto): Record<string, number> {
  const est = cong(ctx.estado);
  const partidos = ctx.estado.partidos as EstadoPartidos;
  const autorPartido = (ctx.estado.actores as EstadoActores).personajes[p.autor]?.partido ?? null;
  const campo = autorPartido ? aliados(partidos, autorPartido) : [];
  const out: Record<string, number> = {};
  for (const b of Object.values(est.bloques)) {
    const partido = partidos.partidos[b.partido];
    if (!partido) continue;
    const afin = afinidadOrientacion(partido.ideologia, p.orientacion);
    const opinion = partido.lider === p.autor ? 100 : opinionEntre(ctx.estado, partido.lider, p.autor, ctx.hoy);
    out[b.id] = utilidadBloque(cal.voto, afin, opinion, campo.includes(partido.id));
  }
  return out;
}

/** Individual variation of a seat around its bloc's utility: the less cohesive the party, the wider. */
function utilidadBanca(c: Contexto, ub: number, partido: string): number {
  const cohesion = (c.ctx.estado.partidos as EstadoPartidos).partidos[partido]?.cohesion ?? 50;
  return ub + c.rng.normal() * c.cal.voto.dispersion * (1 - cohesion / 100);
}

/**
 * A key legislator's vote (D-023): goals weighed against the bill's ideology,
 * the bloc's line and their opinion of the author. Cast through the action
 * `congreso.votar`, like a player would.
 */
function votoDePersonaje(c: Contexto, id: string, ub: number | undefined): Voto | null {
  const { ctx, p } = c;
  const anunciado = p.votosAnunciados[id];
  if (anunciado) return anunciado;
  if (ctx.estado.nucleo.actores[id]?.controlador !== 'ia') return null; // a player who did not vote is absent
  const pers = (ctx.estado.actores as EstadoActores).personajes[id];
  if (!pers || !pers.activo) return null;
  const afin = afinidadOrientacion(pers.ideologia, p.orientacion);
  const op = id === p.autor ? 1 : opinionEntre(ctx.estado, id, p.autor, ctx.hoy) / 100;
  const linea = ub === undefined ? 0 : ({ a_favor: 0.5, en_contra: -0.5, libertad: 0 } as const)[posicionDe(c.cal.voto, ub)];
  const si = { ideologia: afin, liderazgo_partido: linea, reeleccion: 0.5 * op };
  const no = { ideologia: -afin, liderazgo_partido: -linea, reeleccion: -0.5 * op };
  const opciones: [Voto, Record<string, number>][] = [['si', si], ['no', no], ['abstencion', {}]];
  let mejor: Voto = 'abstencion';
  let mejorU = -Infinity;
  for (const [v, aportes] of opciones) {
    const u = utilidad(pers, aportes, 0, c.rng.normal());
    if (u > mejorU) {
      mejorU = u;
      mejor = v;
    }
  }
  const r = ctx.actuar(id, 'congreso.votar', { proyecto: p.id, voto: mejor });
  return r.estado === 'ejecutada' ? mejor : null;
}

function votacionVacia(hoy: Day, camara: Camara, instancia: Votacion['instancia']): Votacion {
  return {
    dia: hoy, camara, instancia, presentesQuorum: 0, quorum: true, si: 0, no: 0, abstenciones: 0, ausentes: 0, requerido: 0, aprobado: false,
    porBloque: {}, nominales: {}, desempate: null,
  };
}

function sumar(v: Votacion, bloque: string, voto: Voto | 'ausente'): void {
  const fila = (v.porBloque[bloque] ??= [0, 0, 0, 0]);
  const i = { si: 0, no: 1, abstencion: 2, ausente: 3 }[voto];
  fila[i]! += 1;
  if (voto === 'si') v.si++;
  else if (voto === 'no') v.no++;
  else if (voto === 'abstencion') v.abstenciones++;
  else v.ausentes++;
}

/** Committee: members by bloc in proportion to the chamber; the dictamen needs the signatures of a majority of its members (⚠). */
export function votarEnComision(c: Contexto): Votacion {
  const { ctx, cal, p } = c;
  const est = cong(ctx.estado);
  const comision = cal.comisiones.find((x) => x.id === p.comision)!;
  const ub = utilidadesBloques(c);
  const v = votacionVacia(ctx.hoy, p.camara, 'comision');
  const bancasPorBloque: Record<string, number> = {};
  for (const b of Object.values(est.bancas)) if (b.camara === p.camara) bancasPorBloque[b.bloque] = (bancasPorBloque[b.bloque] ?? 0) + 1;
  const miembros = composicionComision(bancasPorBloque, comision.miembros);
  for (const [bloque, n] of Object.entries(miembros).sort((a, b) => a[0].localeCompare(b[0]))) {
    for (let i = 0; i < n; i++) sumar(v, bloque, votoDeUtilidad(utilidadBanca(c, ub[bloque] ?? 0, est.bloques[bloque]!.partido), cal.voto.banda_abstencion));
  }
  v.presentesQuorum = comision.miembros;
  v.requerido = Math.floor(comision.miembros / 2) + 1;
  v.aprobado = v.si >= v.requerido;
  return v;
}

/** Floor vote, seat by seat (CN art. 64 quorum; majorities of arts. 77 and 81, reglamentos). */
export function votarEnRecinto(c: Contexto): Votacion {
  const { ctx, cal, p } = c;
  const est = cong(ctx.estado);
  const ub = utilidadesBloques(c);
  const v = votacionVacia(ctx.hoy, p.camara, 'recinto');
  const presidente = titular(ctx.estado, PRESIDE[p.camara]);
  // Every seat votes until the elections of the sub-stage 5E renew it (⚠ until then, mandates do not expire).
  const bancas = Object.values(est.bancas)
    .filter((b) => b.camara === p.camara)
    .sort((a, b) => a.id.localeCompare(b.id));
  const miembros = bancas.length;

  // 1) Attendance and quorum. A bloc strongly against the bill denies the quorum; a key legislator who votes yes breaks ranks.
  const votos = new Map<string, Voto | 'ausente'>();
  /** In Diputados the chamber's president holds a seat: counts for the quorum, votes only to break a tie (⚠ reglamento). */
  const preside = p.camara === 'diputados' ? bancas.find((b) => b.titular !== null && b.titular === presidente) : undefined;
  let presentes = 0;
  for (const b of bancas) {
    const u = ub[b.bloque] ?? 0;
    if (b === preside) {
      presentes++;
      continue;
    }
    if (b.titular) {
      const voto = votoDePersonaje(c, b.titular, u);
      votos.set(b.id, voto ?? 'ausente');
      if (voto && (u >= cal.voto.umbral_quorum || voto === 'si')) presentes++;
      continue;
    }
    if (c.rng.chance(cal.voto.ausentismo)) {
      votos.set(b.id, 'ausente');
      continue;
    }
    if (u >= cal.voto.umbral_quorum) presentes++;
  }
  v.presentesQuorum = presentes;
  const quorum = Math.floor(miembros / 2) + 1;
  if (presentes < quorum) {
    v.quorum = false;
    v.requerido = quorum;
    return v;
  }

  // 2) With the session open, everyone present votes (the blocs that denied the quorum come in to vote against).
  for (const b of bancas) {
    if (b === preside) continue;
    const fijo = votos.get(b.id);
    const voto = fijo ?? votoDeUtilidad(utilidadBanca(c, ub[b.bloque] ?? 0, b.partido), cal.voto.banda_abstencion);
    sumar(v, b.bloque, voto);
    if (b.titular) v.nominales[b.titular] = voto;
  }

  // 3) Majority; a tie is broken by whoever presides (CN art. 57 in the Senate).
  let r = resultado(p.mayoria, miembros, v.si, v.no, v.abstenciones, cal.tramite.abstenciones_cuentan);
  if (r.empate && presidente) {
    const voto = votoDePersonaje(c, presidente, undefined);
    if (voto === 'si' || voto === 'no') {
      v.desempate = presidente;
      v.nominales[presidente] = voto;
      if (voto === 'si') v.si++;
      else v.no++;
      r = resultado(p.mayoria, miembros, v.si, v.no, v.abstenciones, cal.tramite.abstenciones_cuentan);
    }
  }
  v.requerido = r.requerido;
  v.aprobado = r.aprobado;
  return v;
}

// ---------------------------------------------------------------- processes

const CAUSA_COMISION: Cause = { tipo: 'proceso', id: 'congreso.comisiones' };
const CAUSA_SESION: Cause = { tipo: 'proceso', id: 'congreso.sesiones' };
const CAUSA_PROMULGACION: Cause = { tipo: 'proceso', id: 'congreso.promulgacion' };
const nombreCamara = (c: Camara) => (c === 'diputados' ? 'Diputados' : 'el Senado');

function despuesDeVotar(ctx: ProcessContext<EstadoCongreso>, p: Proyecto, v: Votacion): void {
  const cal = calDe(ctx);
  const servCal = ctx.servicio<CalendarioAR>('calendario');
  p.votaciones.push(v);
  const datos = { proyecto: p.id, titulo: p.titulo, camara: p.camara, si: v.si, no: v.no, abstenciones: v.abstenciones, ausentes: v.ausentes };
  const anio = toYMD(ctx.hoy).y;
  if (v.instancia === 'comision') {
    if (v.aprobado) {
      p.etapa = 'orden_del_dia';
      p.revisar = cal.tramite.dias_observaciones > 0 ? servCal.sumarDiasHabiles(ctx.hoy, cal.tramite.dias_observaciones) + 1 : ctx.hoy + 1;
      ctx.aplicar([{ op: 'hecho', tipo: 'dictamen', etiquetas: [p.id, p.comision], datos, importancia: 2 }], CAUSA_COMISION);
    } else {
      p.revisar = ctx.hoy + cal.tramite.dias_reconsiderar;
      ctx.aplicar([{ op: 'hecho', tipo: 'sin_dictamen', etiquetas: [p.id, p.comision], datos, importancia: 2 }], CAUSA_COMISION);
    }
    return;
  }
  p.votosAnunciados = {};
  if (!v.quorum) {
    p.revisar = ctx.hoy + 1;
    ctx.aplicar([{ op: 'hecho', tipo: 'sesion_sin_quorum', etiquetas: [p.id, p.camara], datos: { ...datos, presentes: v.presentesQuorum }, importancia: 3 }], CAUSA_SESION);
    ctx.emitir('congreso.sinQuorum', { proyecto: p.id, camara: p.camara }, CAUSA_SESION);
    return;
  }
  if (!v.aprobado) {
    p.etapa = 'desechado';
    p.desechadoEn = anio;
    ctx.aplicar([{ op: 'hecho', tipo: 'proyecto_desechado', etiquetas: [p.id, p.camara], actores: [p.autor], datos, importancia: 4 }], CAUSA_SESION);
    ctx.emitir('congreso.votacion', { proyecto: p.id, camara: p.camara, aprobado: false }, CAUSA_SESION);
    return;
  }
  if (p.camara === p.origen) {
    p.camara = otraCamara(p.camara);
    p.etapa = 'comision';
    p.comision = comisionDeGiro(cal, p.camara, p.materias);
    p.revisar = ctx.hoy + cal.tramite.dias_estudio;
    ctx.aplicar([{ op: 'hecho', tipo: 'media_sancion', etiquetas: [p.id, p.origen], actores: [p.autor], datos, importancia: 3 }], CAUSA_SESION);
  } else {
    p.etapa = 'sancionado';
    // CN art. 80: the Executive has ten working days.
    p.plazoPromulgacion = servCal.sumarDiasHabiles(ctx.hoy, 10);
    ctx.aplicar([{ op: 'hecho', tipo: 'ley_sancionada', etiquetas: [p.id], actores: [p.autor], datos, importancia: 4 }], CAUSA_SESION);
  }
  ctx.emitir('congreso.votacion', { proyecto: p.id, camara: v.camara, aprobado: true }, CAUSA_SESION);
}

export const PROCESOS_TRAMITE: ProcessDef<EstadoCongreso>[] = [
  {
    // Committees study the bills they received and sign a dictamen when a majority supports them.
    id: 'congreso.comisiones',
    fase: 'instituciones',
    frecuencia: { tipo: 'diaria' },
    ejecutar(ctx) {
      const cal = calDe(ctx);
      for (const p of Object.values(ctx.propio.proyectos)) {
        if (p.etapa !== 'comision' || p.revisar > ctx.hoy || !habilitado(ctx.estado, ctx.hoy, p.id)) continue;
        despuesDeVotar(ctx, p, votarEnComision({ ctx, cal, rng: ctx.rngPropio, p }));
      }
    },
  },
  {
    // Each chamber meets once a week, on its day, and treats the bills of the Orden del Día in order.
    id: 'congreso.sesiones',
    fase: 'instituciones',
    frecuencia: { tipo: 'diaria' },
    ejecutar(ctx) {
      const est = ctx.propio;
      if (est.extraordinarias && ctx.hoy > est.extraordinarias.hasta) est.extraordinarias = null;
      const cal = calDe(ctx);
      const hoy = weekday(ctx.hoy);
      for (const camara of ['diputados', 'senado'] as const) {
        if (cal.tramite.dia_sesion[camara] !== hoy) continue;
        const listos = Object.values(est.proyectos)
          .filter((p) => p.camara === camara && p.etapa === 'orden_del_dia' && p.revisar <= ctx.hoy && habilitado(ctx.estado, ctx.hoy, p.id))
          .sort((a, b) => a.presentado - b.presentado || a.id.localeCompare(b.id))
          .slice(0, cal.tramite.proyectos_por_sesion);
        for (const p of listos) despuesDeVotar(ctx, p, votarEnRecinto({ ctx, cal, rng: ctx.rngPropio, p }));
      }
    },
  },
  {
    // CN art. 80: a sanctioned bill not returned within ten working days is promulgated.
    id: 'congreso.promulgacion',
    fase: 'instituciones',
    frecuencia: { tipo: 'diaria' },
    ejecutar(ctx) {
      for (const p of Object.values(ctx.propio.proyectos)) {
        if (p.etapa === 'sancionado' && p.plazoPromulgacion !== null && ctx.hoy > p.plazoPromulgacion) {
          ctx.aplicar([{ op: 'promulgar_ley', proyecto: p.id, forma: 'tacita' }], CAUSA_PROMULGACION);
        }
      }
    },
  },
];

// ---------------------------------------------------------------- actions

const ROLES_VOTO = ['diputado:*', 'senador:*', ...Object.values(PRESIDE)];

/** Whether the actor sits (or presides) in the chamber where the bill is. */
function votaEn(actor: Actor, camara: Camara): boolean {
  return actor.roles.some((r) => (camara === 'diputados' ? r.startsWith('diputado:') : r.startsWith('senador:')) || r === PRESIDE[camara]);
}

const pProyecto = z.object({ proyecto: z.string() }).strict();

export const ACCIONES_TRAMITE: ActionDef<any>[] = [
  {
    id: 'congreso.votar',
    sistema: 'congreso',
    nombre: 'Anunciar el voto en un proyecto',
    descripcion: 'El voto se emite en la próxima votación de la Cámara sobre ese proyecto. Quien no vota, figura ausente.',
    roles: ROLES_VOTO,
    etiquetas: ['voto'],
    parametros: z.object({ proyecto: z.string(), voto: z.enum(['si', 'no', 'abstencion']) }).strict(),
    disponible(ctx, actor, p: { proyecto: string }) {
      const proy = cong(ctx.estado).proyectos[p.proyecto];
      if (!proy) return [`Proyecto inexistente: "${p.proyecto}"`];
      if (proy.etapa !== 'comision' && proy.etapa !== 'orden_del_dia') return ['El proyecto no está en tratamiento'];
      if (!votaEn(actor, proy.camara)) return [`El proyecto está en ${nombreCamara(proy.camara)}`];
      return [];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['congreso'] }),
    ejecutar: (_ctx, actor, p: { proyecto: string; voto: Voto }) => [{ op: 'anunciar_voto', proyecto: p.proyecto, personaje: actor.id, voto: p.voto }],
  },
  {
    id: 'congreso.promulgar',
    sistema: 'congreso',
    nombre: 'Promulgar una ley sancionada',
    descripcion: 'El Ejecutivo tiene diez días útiles; si no la devuelve, queda promulgada sola (CN art. 80). El veto llega en la sub-etapa 5B.',
    roles: ['presidente'],
    etiquetas: ['promulgacion'],
    parametros: pProyecto,
    disponible(ctx, _a, p: { proyecto: string }) {
      const proy = cong(ctx.estado).proyectos[p.proyecto];
      if (!proy) return [`Proyecto inexistente: "${p.proyecto}"`];
      return proy.etapa === 'sancionado' ? [] : ['El proyecto no está sancionado'];
    },
    encuadre: () => ({ instrumento: 'decreto', materias: ['congreso'] }),
    ejecutar: (_ctx, _a, p: { proyecto: string }) => [{ op: 'promulgar_ley', proyecto: p.proyecto, forma: 'expresa' }],
  },
  {
    id: 'congreso.convocar_extraordinarias',
    sistema: 'congreso',
    nombre: 'Convocar a sesiones extraordinarias',
    descripcion: 'Durante el receso, el Ejecutivo convoca al Congreso para tratar los proyectos que indica (CN art. 99 inc. 9). Convocar de nuevo suma proyectos al temario.',
    roles: ['presidente'],
    etiquetas: ['congreso'],
    parametros: z.object({ hasta: z.string(), proyectos: z.array(z.string()).min(1) }).strict(),
    disponible(ctx, _a, p: { hasta: string; proyectos: string[] }) {
      const motivos: string[] = [];
      const cal = ctx.estado.calendario as { periodos?: Record<string, boolean> } | undefined;
      if (cal?.periodos?.sesiones_ordinarias) motivos.push('El Congreso está en sesiones ordinarias');
      let hasta: Day;
      try {
        hasta = parseISO(p.hasta);
      } catch {
        return [`Fecha inválida: "${p.hasta}"`];
      }
      // The extraordinary period ends, at the latest, when the ordinary one starts (1 March).
      const { y, m } = toYMD(ctx.hoy);
      const limite = fromYMD(m >= 3 ? y + 1 : y, 3, 1) - 1;
      if (hasta <= ctx.hoy || hasta > limite) motivos.push(`La convocatoria debe terminar entre mañana y el ${formatAR(limite)}`);
      for (const id of p.proyectos) {
        const proy = cong(ctx.estado).proyectos[id];
        if (!proy) motivos.push(`Proyecto inexistente: "${id}"`);
        else if (!enTramite(proy)) motivos.push(`El proyecto ${id} no está en trámite`);
      }
      return motivos;
    },
    encuadre: () => ({ instrumento: 'decreto', materias: ['congreso'], facultad: 'sesiones_extraordinarias' }),
    ejecutar: (_ctx, actor, p: { hasta: string; proyectos: string[] }) => [
      { op: 'convocar_extraordinarias', hasta: parseISO(p.hasta), proyectos: p.proyectos },
      { op: 'hecho', tipo: 'sesiones_extraordinarias', etiquetas: p.proyectos, actores: [actor.id], datos: { hasta: p.hasta }, importancia: 3 },
    ],
  },
];

// ---------------------------------------------------------------- effect types

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };
const ideologiaParcial = z.record(z.string(), z.number());

export const TIPOS_EFECTO_TRAMITE: TipoEfecto[] = [
  {
    op: 'presentar_proyecto',
    esquema: () =>
      z
        .object({
          op: z.literal('presentar_proyecto'), titulo: z.string().min(1), clave: z.string().min(1), accion: z.string().min(1), params: z.unknown(),
          autor: z.string(), materias: z.array(z.string()), orientacion: ideologiaParcial, origen: z.enum(['diputados', 'senado']),
          comision: z.string(), revisar_en_dias: z.number().int().min(1),
        })
        .strict(),
    verificar(e, rt) {
      if (!rt.state.nucleo.actores[e.autor as string]) throw new EffectError(`presentar_proyecto: autor inexistente "${String(e.autor)}"`);
    },
    aplicar(e, causa, rt) {
      const est = cong(rt.state);
      const anio = toYMD(rt.today).y;
      const n = (est.contador[String(anio)] ?? 0) + 1;
      est.contador[String(anio)] = n;
      const id = `PE-${n}-${anio}`;
      const origen = e.origen as Camara;
      const materias = e.materias as string[];
      const p: Proyecto = {
        id, titulo: e.titulo as string, clave: e.clave as string, accion: e.accion as string, params: e.params, autor: e.autor as string,
        materias: [...materias], orientacion: { ...(e.orientacion as Record<string, number>) }, mayoria: mayoriaRequerida(materias),
        origen, camara: origen, etapa: 'comision', comision: e.comision as string, presentado: rt.today,
        revisar: rt.today + (e.revisar_en_dias as number), plazoPromulgacion: null, desechadoEn: null, ley: null, votaciones: [], votosAnunciados: {},
      };
      est.proyectos[id] = p;
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'proyecto_presentado', etiquetas: [id, p.accion, origen], actores: [p.autor],
        datos: { proyecto: id, titulo: p.titulo, camara: origen }, importancia: 2, causa,
      });
      rt.bus.emit({ nombre: 'congreso.proyectoPresentado', datos: { proyecto: id, accion: p.accion }, dia: rt.today, causa });
    },
  },
  {
    op: 'anunciar_voto',
    esquema: () => z.object({ op: z.literal('anunciar_voto'), proyecto: z.string(), personaje: z.string(), voto: z.enum(['si', 'no', 'abstencion']) }).strict(),
    verificar(e, rt) {
      if (!cong(rt.state).proyectos[e.proyecto as string]) throw new EffectError(`anunciar_voto: proyecto inexistente "${String(e.proyecto)}"`);
    },
    aplicar(e, _c, rt) {
      cong(rt.state).proyectos[e.proyecto as string]!.votosAnunciados[e.personaje as string] = e.voto as Voto;
    },
  },
  {
    op: 'convocar_extraordinarias',
    esquema: () => z.object({ op: z.literal('convocar_extraordinarias'), hasta: z.number().int(), proyectos: z.array(z.string()).min(1) }).strict(),
    verificar() {},
    aplicar(e, _c, rt) {
      const est = cong(rt.state);
      const previo = est.extraordinarias && est.extraordinarias.hasta >= rt.today ? est.extraordinarias.temario : [];
      est.extraordinarias = { desde: rt.today, hasta: e.hasta as number, temario: [...new Set([...previo, ...(e.proyectos as string[])])] };
    },
  },
  {
    // Promulgation (CN arts. 78, 80): the bill becomes law with the next number and the owner of the measure applies it.
    op: 'promulgar_ley',
    esquema: () => z.object({ op: z.literal('promulgar_ley'), proyecto: z.string(), forma: z.enum(['expresa', 'tacita']) }).strict(),
    verificar(e, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string];
      if (!p || p.etapa !== 'sancionado') throw new EffectError(`promulgar_ley: el proyecto "${String(e.proyecto)}" no está sancionado`);
    },
    aplicar(e, causa, rt) {
      const est = cong(rt.state);
      const p = est.proyectos[e.proyecto as string]!;
      const numero = est.proximaLey++;
      p.etapa = 'promulgado';
      p.ley = `Ley ${numero.toLocaleString('es-AR')}`;
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'ley_promulgada', etiquetas: [p.id, p.accion, e.forma as string], actores: [p.autor],
        datos: { proyecto: p.id, ley: p.ley, titulo: p.titulo, forma: e.forma }, importancia: 4, causa,
      });
      const datos: LeyPromulgada = { proyecto: p.id, accion: p.accion, params: p.params, ley: p.ley, autor: p.autor };
      rt.bus.emit({ nombre: 'congreso.leyPromulgada', datos, dia: rt.today, causa });
    },
  },
];
