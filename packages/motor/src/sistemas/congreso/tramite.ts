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
import type { EstadoProvincias } from '../provincias';
import { clamp } from '../../core/dmath';
import type { EstadoCongreso } from './index';
import {
  afinidadOrientacion, comisionDeGiro, composicionComision, mayoriaRequerida, orientacionControl, otraCamara, posicionDe, resultado,
  utilidadBloque, votoDeUtilidad, type CalibracionCongreso, type Camara, type LeyPromulgada, type Mayoria, type Proyecto, type Votacion, type Voto,
} from './legislativo';
import type { Norma } from '../ejecutivo/modelo';
import type { SignalHandler } from '../../core/system';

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
  /** Chamber that votes (default: the bill's); a decree under review is voted by each chamber in turn. */
  camara?: Camara;
  /** Majority of this vote (default: the bill's); e.g. two thirds for the motion to treat it "sobre tablas". */
  mayoria?: Mayoria;
}

/** What the vote is for: approving the bill (+1), or rejecting the decree under review (−1). */
const sentido = (p: Proyecto) => (p.tipo === 'control' ? -1 : 1);
const partidoDe = (estado: GameState, id: string | null) => (id ? (estado.actores as EstadoActores).personajes[id]?.partido ?? null : null);

/**
 * Utility of each bloc in the chamber for the motion (D-039). For a decree under
 * review it is minus the utility of supporting its signer's act. When insisting
 * over a veto (CN art. 83), the President's camp pays the price of defying them.
 */
function utilidadesBloques({ ctx, cal, p }: Contexto): Record<string, number> {
  const est = cong(ctx.estado);
  const partidos = ctx.estado.partidos as EstadoPartidos;
  const autorPartido = partidoDe(ctx.estado, p.autor);
  const campo = autorPartido ? aliados(partidos, autorPartido) : [];
  const presPartido = p.insistencia ? partidoDe(ctx.estado, titular(ctx.estado, 'presidente')) : null;
  const campoPresidente = presPartido ? aliados(partidos, presPartido) : [];
  const out: Record<string, number> = {};
  for (const b of Object.values(est.bloques)) {
    const partido = partidos.partidos[b.partido];
    if (!partido) continue;
    const afin = afinidadOrientacion(partido.ideologia, p.orientacion);
    const opinion = partido.lider === p.autor ? 100 : opinionEntre(ctx.estado, partido.lider, p.autor, ctx.hoy);
    const desafio = campoPresidente.includes(partido.id) ? cal.voto.oficialismo : 0;
    out[b.id] = sentido(p) * utilidadBloque(cal.voto, afin, opinion, campo.includes(partido.id)) - desafio;
  }
  return out;
}

/**
 * Provincial line (5C1): the seats of the governor's party in each province
 * follow their governor too: their opinion of the author, or the full
 * commitment if they agreed to support the bill (`ejecutivo.pedir_apoyo`).
 * Result: district → party → utility to add.
 */
function lineaProvincial({ ctx, cal, p }: Contexto): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  const jurisdicciones = (ctx.estado.provincias as EstadoProvincias | undefined)?.jurisdicciones ?? {};
  for (const [id, j] of Object.entries(jurisdicciones)) {
    if (!j.gobernador || !j.partido || j.intervencion) continue;
    const comprometido = p.compromisos[j.gobernador] !== undefined;
    const valor = comprometido
      ? cal.voto.compromiso
      : sentido(p) * cal.voto.gobernador * clamp((j.gobernador === p.autor ? 100 : opinionEntre(ctx.estado, j.gobernador, p.autor, ctx.hoy)) / 100, -1, 1);
    out[id] = { [j.partido]: valor };
  }
  return out;
}

/** Committees are anonymous members of each bloc: they carry the bloc's average provincial line in that chamber (5C1). */
function lineaMediaPorBloque(c: Contexto, camara: Camara): Record<string, number> {
  const linea = lineaProvincial(c);
  const suma: Record<string, number> = {};
  const n: Record<string, number> = {};
  for (const b of Object.values(cong(c.ctx.estado).bancas)) {
    if (b.camara !== camara) continue;
    suma[b.bloque] = (suma[b.bloque] ?? 0) + (linea[b.distrito]?.[b.partido] ?? 0);
    n[b.bloque] = (n[b.bloque] ?? 0) + 1;
  }
  return Object.fromEntries(Object.keys(suma).map((k) => [k, suma[k]! / n[k]!]));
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
  const nominal = nominalPorSiONo(c);
  const anunciado = p.votosAnunciados[id];
  if (anunciado && !(nominal && anunciado === 'abstencion')) return anunciado;
  if (ctx.estado.nucleo.actores[id]?.controlador !== 'ia') return null; // a player who did not vote is absent
  const pers = (ctx.estado.actores as EstadoActores).personajes[id];
  if (!pers || !pers.activo) return null;
  const afin = sentido(p) * afinidadOrientacion(pers.ideologia, p.orientacion);
  const op = sentido(p) * (id === p.autor ? 1 : opinionEntre(ctx.estado, id, p.autor, ctx.hoy) / 100);
  const linea = ub === undefined ? 0 : ({ a_favor: 0.5, en_contra: -0.5, libertad: 0 } as const)[posicionDe(c.cal.voto, ub)];
  const si = { ideologia: afin, liderazgo_partido: linea, reeleccion: 0.5 * op };
  const no = { ideologia: -afin, liderazgo_partido: -linea, reeleccion: -0.5 * op };
  const opciones: [Voto, Record<string, number>][] = [['si', si], ['no', no]];
  if (!nominal) opciones.push(['abstencion', {}]);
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
  const lm = lineaMediaPorBloque(c, p.camara);
  const v = votacionVacia(ctx.hoy, p.camara, 'comision');
  const bancasPorBloque: Record<string, number> = {};
  for (const b of Object.values(est.bancas)) if (b.camara === p.camara) bancasPorBloque[b.bloque] = (bancasPorBloque[b.bloque] ?? 0) + 1;
  const miembros = composicionComision(bancasPorBloque, comision.miembros);
  for (const [bloque, n] of Object.entries(miembros).sort((a, b) => a[0].localeCompare(b[0]))) {
    for (let i = 0; i < n; i++) sumar(v, bloque, votoDeUtilidad(utilidadBanca(c, (ub[bloque] ?? 0) + (lm[bloque] ?? 0), est.bloques[bloque]!.partido), cal.voto.banda_abstencion));
  }
  v.presentesQuorum = comision.miembros;
  v.requerido = Math.floor(comision.miembros / 2) + 1;
  v.aprobado = v.si >= v.requerido;
  return v;
}

/**
 * Comisión Bicameral Permanente (Ley 26.122 arts. 3, 7, 8): 8 deputies and 8
 * senators in proportion to the blocs; a dictamen needs the signatures of an
 * absolute majority of its members. What is voted is the rejection of the decree.
 */
export function votarEnBicameral(c: Contexto): Votacion {
  const { ctx, cal, p } = c;
  const est = cong(ctx.estado);
  const ub = utilidadesBloques(c);
  const v = votacionVacia(ctx.hoy, p.camara, 'bicameral');
  for (const camara of ['diputados', 'senado'] as const) {
    const bancasPorBloque: Record<string, number> = {};
    for (const b of Object.values(est.bancas)) if (b.camara === camara) bancasPorBloque[b.bloque] = (bancasPorBloque[b.bloque] ?? 0) + 1;
    const miembros = composicionComision(bancasPorBloque, cal.bicameral.miembros_por_camara);
    const lm = lineaMediaPorBloque(c, camara);
    for (const [bloque, n] of Object.entries(miembros).sort((a, b) => a[0].localeCompare(b[0]))) {
      for (let i = 0; i < n; i++) sumar(v, bloque, votoDeUtilidad(utilidadBanca(c, (ub[bloque] ?? 0) + (lm[bloque] ?? 0), est.bloques[bloque]!.partido), cal.voto.banda_abstencion));
    }
  }
  const total = 2 * cal.bicameral.miembros_por_camara;
  v.presentesQuorum = total;
  v.requerido = Math.floor(total / 2) + 1;
  v.aprobado = v.si >= v.requerido;
  return v;
}

/** Votes "por sí o por no" (CN art. 83): no abstentions when insisting over a veto. */
const nominalPorSiONo = (c: Contexto) => c.p.insistencia && (c.mayoria ?? c.p.mayoria) === 'dos_tercios';

/** Floor vote, seat by seat (CN art. 64 quorum; majorities of arts. 77, 81 and 83, Ley 26.122 art. 23, reglamentos). */
export function votarEnRecinto(c: Contexto, instancia: Votacion['instancia'] = 'recinto'): Votacion {
  const { ctx, cal, p } = c;
  const est = cong(ctx.estado);
  const camara = c.camara ?? p.camara;
  const mayoria = c.mayoria ?? p.mayoria;
  const banda = nominalPorSiONo(c) ? 0 : cal.voto.banda_abstencion;
  const ub = utilidadesBloques(c);
  const linea = lineaProvincial(c);
  const v = votacionVacia(ctx.hoy, camara, instancia);
  const presidente = titular(ctx.estado, PRESIDE[camara]);
  // Every seat votes until the elections of the sub-stage 5E renew it (⚠ until then, mandates do not expire).
  const bancas = Object.values(est.bancas)
    .filter((b) => b.camara === camara)
    .sort((a, b) => a.id.localeCompare(b.id));
  const miembros = bancas.length;

  // 1) Attendance and quorum. A bloc strongly against the bill denies the quorum; a key legislator who votes yes breaks ranks.
  const votos = new Map<string, Voto | 'ausente'>();
  /** In Diputados the chamber's president holds a seat: counts for the quorum, votes only to break a tie (⚠ reglamento). */
  const preside = camara === 'diputados' ? bancas.find((b) => b.titular !== null && b.titular === presidente) : undefined;
  let presentes = 0;
  for (const b of bancas) {
    // The provincial line counts here too: a governor's committed seats give the quorum even if their bloc denies it.
    const u = (ub[b.bloque] ?? 0) + (linea[b.distrito]?.[b.partido] ?? 0);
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
    const voto = fijo ?? votoDeUtilidad(utilidadBanca(c, (ub[b.bloque] ?? 0) + (linea[b.distrito]?.[b.partido] ?? 0), b.partido), banda);
    sumar(v, b.bloque, voto);
    if (b.titular) v.nominales[b.titular] = voto;
  }

  // 3) Majority; a tie is broken by whoever presides (CN art. 57 in the Senate).
  let r = resultado(mayoria, miembros, v.si, v.no, v.abstenciones, cal.tramite.abstenciones_cuentan);
  if (r.empate && presidente) {
    const voto = votoDePersonaje(c, presidente, undefined);
    if (voto === 'si' || voto === 'no') {
      v.desempate = presidente;
      v.nominales[presidente] = voto;
      if (voto === 'si') v.si++;
      else v.no++;
      r = resultado(mayoria, miembros, v.si, v.no, v.abstenciones, cal.tramite.abstenciones_cuentan);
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
  const datos = { proyecto: p.id, titulo: p.titulo, camara: v.camara, instancia: v.instancia, si: v.si, no: v.no, abstenciones: v.abstenciones, ausentes: v.ausentes };
  const anio = toYMD(ctx.hoy).y;
  if (v.instancia === 'comision') {
    if (v.aprobado) {
      p.etapa = 'orden_del_dia';
      p.sobreTablas = null; // a pending "sobre tablas" request is moot once the committee reported
      p.revisar = cal.tramite.dias_observaciones > 0 ? servCal.sumarDiasHabiles(ctx.hoy, cal.tramite.dias_observaciones) + 1 : ctx.hoy + 1;
      ctx.aplicar([{ op: 'hecho', tipo: 'dictamen', etiquetas: [p.id, p.comision], datos, importancia: 2 }], CAUSA_COMISION);
    } else {
      p.revisar = ctx.hoy + cal.tramite.dias_reconsiderar;
      ctx.aplicar([{ op: 'hecho', tipo: 'sin_dictamen', etiquetas: [p.id, p.comision], datos, importancia: 2 }], CAUSA_COMISION);
    }
    return;
  }
  // The announced votes of those who just voted are spent; the other chamber's stay.
  for (const id of Object.keys(v.nominales)) delete p.votosAnunciados[id];
  if (!v.quorum) {
    if (v.instancia === 'sobre_tablas') p.sobreTablas = null;
    else p.revisar = ctx.hoy + 1;
    ctx.aplicar([{ op: 'hecho', tipo: 'sesion_sin_quorum', etiquetas: [p.id, v.camara], datos: { ...datos, presentes: v.presentesQuorum }, importancia: 3 }], CAUSA_SESION);
    ctx.emitir('congreso.sinQuorum', { proyecto: p.id, camara: v.camara }, CAUSA_SESION);
    return;
  }
  if (v.instancia === 'sobre_tablas') {
    p.sobreTablas = null;
    ctx.aplicar([{ op: 'hecho', tipo: v.aprobado ? 'sobre_tablas' : 'sobre_tablas_rechazado', etiquetas: [p.id, v.camara], datos, importancia: 2 }], CAUSA_SESION);
    return;
  }
  if (p.tipo === 'control') {
    pronunciarse(ctx, p, v, datos);
    return;
  }
  const insistencia = p.insistencia;
  if (!v.aprobado) {
    // CN arts. 81 and 83: a bill rejected, or whose insistence fails, is not repeated that year.
    p.etapa = 'desechado';
    p.desechadoEn = anio;
    p.insistencia = false;
    const tipo = insistencia ? 'insistencia_fallida' : 'proyecto_desechado';
    ctx.aplicar([{ op: 'hecho', tipo, etiquetas: [p.id, v.camara], actores: [p.autor], datos, importancia: 4 }], CAUSA_SESION);
    ctx.emitir('congreso.votacion', { proyecto: p.id, camara: v.camara, aprobado: false }, CAUSA_SESION);
    return;
  }
  if (p.camara === p.origen) {
    p.camara = otraCamara(p.camara);
    if (insistencia) {
      // CN art. 83: confirmed by two thirds, it goes back to the revising chamber (⚠ straight to the floor, without a new dictamen).
      p.etapa = 'orden_del_dia';
      p.revisar = ctx.hoy + cal.tramite.dias_estudio;
    } else {
      p.etapa = 'comision';
      p.comision = comisionDeGiro(cal, p.camara, p.materias);
      p.revisar = ctx.hoy + cal.tramite.dias_estudio;
    }
    ctx.aplicar([{ op: 'hecho', tipo: insistencia ? 'insistencia_origen' : 'media_sancion', etiquetas: [p.id, p.origen], actores: [p.autor], datos, importancia: 3 }], CAUSA_SESION);
  } else {
    p.etapa = 'sancionado';
    p.insistencia = false;
    // CN art. 80: the Executive has ten working days. After an insistence it can no longer veto (art. 83).
    p.plazoPromulgacion = servCal.sumarDiasHabiles(ctx.hoy, 10);
    ctx.aplicar([{ op: 'hecho', tipo: insistencia ? 'ley_insistida' : 'ley_sancionada', etiquetas: [p.id], actores: [p.autor], datos, importancia: 4 }], CAUSA_SESION);
  }
  ctx.emitir('congreso.votacion', { proyecto: p.id, camara: v.camara, aprobado: true }, CAUSA_SESION);
}

/**
 * A chamber's resolution on a decree (Ley 26.122 arts. 22–24): rejection or
 * approval by absolute majority of those present, without amendments. One
 * approval ratifies it; only the rejection of both chambers repeals it.
 */
function pronunciarse(ctx: ProcessContext<EstadoCongreso>, p: Proyecto, v: Votacion, datos: Record<string, unknown>): void {
  const control = p.control!;
  const r = v.aprobado ? 'rechazo' : v.no >= v.requerido ? 'aprobacion' : null;
  if (!r) {
    // No majority either way (abstentions count as present): this chamber takes it up again later; the other is not held back.
    control.espera[v.camara] = ctx.hoy + calDe(ctx).tramite.dias_reconsiderar;
    ctx.aplicar([{ op: 'hecho', tipo: 'control_sin_mayoria', etiquetas: [p.id, v.camara, control.norma], datos, importancia: 2 }], CAUSA_SESION);
    ctx.emitir('congreso.votacion', { proyecto: p.id, camara: v.camara, aprobado: false, sinMayoria: true }, CAUSA_SESION);
    return;
  }
  control.pronunciamientos[v.camara] = r;
  const tipo = r === 'rechazo' ? 'decreto_rechazado_camara' : 'decreto_aprobado_camara';
  ctx.aplicar([{ op: 'hecho', tipo, etiquetas: [p.id, v.camara, control.norma], actores: [p.autor], datos, importancia: 3 }], CAUSA_SESION);
  ctx.emitir('congreso.votacion', { proyecto: p.id, camara: v.camara, aprobado: v.aprobado }, CAUSA_SESION);
  const ambas = control.pronunciamientos.diputados === 'rechazo' && control.pronunciamientos.senado === 'rechazo';
  if (r === 'aprobacion' || ambas) {
    p.etapa = 'resuelto';
    control.resultado = ambas ? 'derogado' : 'ratificado';
    const hecho = ambas ? 'decreto_derogado_congreso' : 'decreto_ratificado';
    ctx.aplicar([{ op: 'hecho', tipo: hecho, etiquetas: [p.id, control.norma, control.medida], actores: [p.autor], datos, importancia: ambas ? 5 : 3 }], CAUSA_SESION);
    if (ambas) ctx.emitir('congreso.decretoRechazado', { proyecto: p.id, norma: control.norma, medida: control.medida }, CAUSA_SESION);
  }
}

/** The Bicameral reports (or its term expires: the chambers then treat the decree de oficio, Ley 26.122 art. 20). */
function despuesDeBicameral(ctx: ProcessContext<EstadoCongreso>, p: Proyecto, v: Votacion): void {
  const control = p.control!;
  p.votaciones.push(v);
  const dictamen = v.si >= v.requerido ? 'rechazo' : v.no >= v.requerido ? 'validez' : null;
  if (!dictamen && ctx.hoy < control.plazoDictamen) {
    p.revisar = control.plazoDictamen;
    return;
  }
  control.dictamen = dictamen ?? 'sin_dictamen';
  p.etapa = 'orden_del_dia';
  p.revisar = ctx.hoy + 1;
  const datos = { proyecto: p.id, titulo: p.titulo, norma: control.norma, dictamen: control.dictamen, si: v.si, no: v.no };
  ctx.aplicar([{ op: 'hecho', tipo: 'dictamen_bicameral', etiquetas: [p.id, control.norma, control.dictamen], datos, importancia: 3 }], CAUSA_COMISION);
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
        if (p.etapa !== 'comision' || p.revisar > ctx.hoy) continue;
        // The Bicameral works even during the recess (Ley 26.122 art. 6).
        if (p.tipo === 'control') despuesDeBicameral(ctx, p, votarEnBicameral({ ctx, cal, rng: ctx.rngPropio, p }));
        else if (habilitado(ctx.estado, ctx.hoy, p.id)) despuesDeVotar(ctx, p, votarEnComision({ ctx, cal, rng: ctx.rngPropio, p }));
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
      const orden = (a: Proyecto, b: Proyecto) => a.presentado - b.presentado || a.id.localeCompare(b.id);
      for (const camara of ['diputados', 'senado'] as const) {
        if (cal.tramite.dia_sesion[camara] !== hoy) continue;
        const enAgenda = (p: Proyecto) => p.revisar <= ctx.hoy && habilitado(ctx.estado, ctx.hoy, p.id);
        // 1) Decrees under review: "immediate and express treatment" (Ley 26.122 art. 21), outside the session's quota.
        const controles = Object.values(est.proyectos)
          .filter((p) => p.tipo === 'control' && p.etapa === 'orden_del_dia' && !p.control!.pronunciamientos[camara] && (p.control!.espera[camara] ?? 0) <= ctx.hoy && enAgenda(p))
          .sort(orden);
        for (const p of controles) {
          despuesDeVotar(ctx, p, votarEnRecinto({ ctx, cal, rng: ctx.rngPropio, p, camara, mayoria: 'absoluta_presentes' }));
        }
        // 2) Bills of the Orden del Día, and those a legislator asked to treat "sobre tablas" (two thirds, ⚠ reglamentos).
        const listos = Object.values(est.proyectos)
          .filter(
            (p) =>
              p.tipo === 'ley' &&
              p.camara === camara &&
              ((p.etapa === 'orden_del_dia' && enAgenda(p)) || (p.etapa === 'comision' && p.sobreTablas !== null && habilitado(ctx.estado, ctx.hoy, p.id))),
          )
          .sort(orden)
          .slice(0, cal.tramite.proyectos_por_sesion);
        for (const p of listos) {
          if (p.etapa === 'comision') {
            const mocion = votarEnRecinto({ ctx, cal, rng: ctx.rngPropio, p, mayoria: 'dos_tercios' }, 'sobre_tablas');
            despuesDeVotar(ctx, p, mocion);
            if (!mocion.quorum || !mocion.aprobado) continue;
          }
          // CN art. 83: insisting over a veto takes two thirds of the votes in each chamber.
          if (p.insistencia) despuesDeVotar(ctx, p, votarEnRecinto({ ctx, cal, rng: ctx.rngPropio, p, mayoria: 'dos_tercios' }, 'insistencia'));
          else despuesDeVotar(ctx, p, votarEnRecinto({ ctx, cal, rng: ctx.rngPropio, p }));
        }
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
      if (proy.tipo === 'control') {
        // Each chamber pronounces itself on the decree on its own (Ley 26.122 art. 22).
        const pendientes = (['diputados', 'senado'] as const).filter((c) => !proy.control!.pronunciamientos[c]);
        return pendientes.some((c) => votaEn(actor, c)) ? [] : ['Su Cámara ya se pronunció sobre ese decreto'];
      }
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
    descripcion: 'El Ejecutivo tiene diez días útiles; si no la devuelve, queda promulgada sola (CN art. 80).',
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
    id: 'congreso.vetar',
    sistema: 'congreso',
    nombre: 'Vetar una ley sancionada',
    descripcion:
      'Dentro de los diez días útiles, el Ejecutivo devuelve el proyecto con sus objeciones a la Cámara de origen. Para insistir, el Congreso necesita dos tercios de los votos en cada Cámara; si no los reúne, no puede repetirse en el año (CN arts. 80 y 83). El veto parcial llega en la sub-etapa 5C.',
    roles: ['presidente'],
    etiquetas: ['veto'],
    parametros: pProyecto,
    disponible(ctx, _a, p: { proyecto: string }) {
      const proy = cong(ctx.estado).proyectos[p.proyecto];
      if (!proy) return [`Proyecto inexistente: "${p.proyecto}"`];
      if (proy.etapa !== 'sancionado') return ['El proyecto no está sancionado'];
      if (proy.vetado) return ['El Congreso ya insistió sobre el veto: el Ejecutivo debe promulgarla (CN-083)'];
      return [];
    },
    encuadre: () => ({ instrumento: 'decreto', materias: ['congreso'] }),
    ejecutar: (ctx, actor, p: { proyecto: string }) => [
      { op: 'vetar_ley', proyecto: p.proyecto, presidente: actor.id, revisar_en_dias: calDe(ctx).tramite.dias_estudio },
    ],
    ia: {
      /**
       * A President played by the AI (5C2, D-044) weighs each sanctioned law: its ideology against the law's,
       * whether the author is from its own camp, and the conflict a veto opens with Congress.
       */
      candidatos(ctx, actor) {
        const pers = (ctx.estado.actores as EstadoActores).personajes[actor.id];
        if (!pers) return [];
        const partidos = ctx.estado.partidos as EstadoPartidos;
        const propio = pers.partido ? aliados(partidos, pers.partido) : [];
        return Object.values(cong(ctx.estado).proyectos)
          .filter((p) => p.tipo === 'ley' && p.etapa === 'sancionado' && !p.vetado && p.autor !== actor.id)
          .map((p) => {
            const delCampo = propio.includes(partidoDe(ctx.estado, p.autor) ?? '');
            return {
              params: { proyecto: p.id },
              aportes: { ideologia: -afinidadOrientacion(pers.ideologia, p.orientacion), liderazgo_partido: delCampo ? -0.3 : 0.2, estabilidad: -0.2 },
            };
          });
      },
    },
  },
  {
    id: 'congreso.pedir_sobre_tablas',
    sistema: 'congreso',
    nombre: 'Pedir que un proyecto se trate sobre tablas',
    descripcion:
      'En la próxima sesión, la Cámara vota si trata el proyecto sin dictamen de comisión. Hacen falta dos tercios de los votos (⚠ reglamentos, a verificar); si la moción pasa, el proyecto se vota en el acto.',
    roles: ['diputado:*', 'senador:*'],
    etiquetas: ['congreso'],
    parametros: pProyecto,
    disponible(ctx, actor, p: { proyecto: string }) {
      const proy = cong(ctx.estado).proyectos[p.proyecto];
      if (!proy || proy.tipo !== 'ley') return [`Proyecto de ley inexistente: "${p.proyecto}"`];
      if (proy.etapa !== 'comision') return ['El proyecto no está en comisión'];
      if (!votaEn(actor, proy.camara)) return [`El proyecto está en ${nombreCamara(proy.camara)}`];
      if (proy.sobreTablas) return ['Ya hay un pedido de tratamiento sobre tablas'];
      return [];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['congreso'] }),
    ejecutar: (_ctx, actor, p: { proyecto: string }) => [
      { op: 'pedir_sobre_tablas', proyecto: p.proyecto, personaje: actor.id },
      { op: 'hecho', tipo: 'pedido_sobre_tablas', etiquetas: [p.proyecto], actores: [actor.id], importancia: 2 },
    ],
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
        tipo: 'ley', vetado: false, insistencia: false, sobreTablas: null, control: null, compromisos: {},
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
    // CN art. 83: the vetoed bill returns to its chamber of origin, where it needs two thirds to insist.
    op: 'vetar_ley',
    esquema: () => z.object({ op: z.literal('vetar_ley'), proyecto: z.string(), presidente: z.string(), revisar_en_dias: z.number().int().min(1) }).strict(),
    verificar(e, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string];
      if (!p || p.etapa !== 'sancionado') throw new EffectError(`vetar_ley: el proyecto "${String(e.proyecto)}" no está sancionado`);
      if (p.vetado) throw new EffectError(`vetar_ley: el Congreso ya insistió sobre el veto de "${p.id}"`);
    },
    aplicar(e, causa, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string]!;
      p.vetado = true;
      p.insistencia = true;
      p.etapa = 'orden_del_dia';
      p.camara = p.origen;
      p.plazoPromulgacion = null;
      // ⚠ The objections go straight to the floor after the study period, without a new committee report.
      p.revisar = rt.today + (e.revisar_en_dias as number);
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'veto', etiquetas: [p.id, p.accion], actores: [e.presidente as string, p.autor],
        datos: { proyecto: p.id, titulo: p.titulo }, importancia: 4, causa,
      });
      rt.bus.emit({ nombre: 'congreso.veto', datos: { proyecto: p.id, presidente: e.presidente }, dia: rt.today, causa });
    },
  },
  {
    // 5C1: a governor or a key legislator commits to support a bill (decided in `ejecutivo.pedir_apoyo`).
    op: 'comprometer_apoyo',
    esquema: () => z.object({ op: z.literal('comprometer_apoyo'), proyecto: z.string(), personaje: z.string(), provincia: z.string().nullable() }).strict(),
    verificar(e, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string];
      if (!p || !enTramite(p)) throw new EffectError(`comprometer_apoyo: el proyecto "${String(e.proyecto)}" ya no está en trámite`);
    },
    aplicar(e, causa, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string]!;
      p.compromisos[e.personaje as string] = e.provincia as string | null;
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'apoyo_comprometido', etiquetas: [p.id, ...(e.provincia ? [e.provincia as string] : [])],
        actores: [e.personaje as string], datos: { proyecto: p.id, titulo: p.titulo }, importancia: 3, causa,
      });
      rt.bus.emit({ nombre: 'congreso.apoyo', datos: { proyecto: p.id, personaje: e.personaje, provincia: e.provincia }, dia: rt.today, causa });
    },
  },
  {
    op: 'pedir_sobre_tablas',
    esquema: () => z.object({ op: z.literal('pedir_sobre_tablas'), proyecto: z.string(), personaje: z.string() }).strict(),
    verificar(e, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string];
      if (!p || p.etapa !== 'comision') throw new EffectError(`pedir_sobre_tablas: el proyecto "${String(e.proyecto)}" no está en comisión`);
    },
    aplicar(e, _c, rt) {
      cong(rt.state).proyectos[e.proyecto as string]!.sobreTablas = e.personaje as string;
    },
  },
  {
    // A decree goes to Congress's review (Ley 26.122; CN art. 75 incs. 29 and 31). For a federal
    // intervention decreed in recess, the Executive convenes Congress at the same time (CN art. 99 inc. 20).
    op: 'abrir_control',
    esquema: () =>
      z
        .object({
          op: z.literal('abrir_control'), norma: z.string(), titulo: z.string(), medida: z.string(), autor: z.string(),
          materias: z.array(z.string()), orientacion: ideologiaParcial, plazo_dictamen: z.number().int(), convocar_hasta: z.number().int().nullable(),
        })
        .strict(),
    verificar(e, rt) {
      if (cong(rt.state).proyectos[`CB-${String(e.norma)}`]) throw new EffectError(`abrir_control: el decreto ${String(e.norma)} ya está en el Congreso`);
    },
    aplicar(e, causa, rt) {
      const est = cong(rt.state);
      const id = `CB-${e.norma as string}`;
      const materias = e.materias as string[];
      est.proyectos[id] = {
        id, titulo: e.titulo as string, clave: `control:${e.norma as string}`, accion: e.medida as string, params: null, autor: e.autor as string,
        materias: [...materias], orientacion: { ...(e.orientacion as Record<string, number>) }, mayoria: 'absoluta_presentes',
        origen: 'diputados', camara: 'diputados', etapa: 'comision', comision: 'bicameral', presentado: rt.today, revisar: rt.today + 1,
        plazoPromulgacion: null, desechadoEn: null, ley: null, votaciones: [], votosAnunciados: {},
        tipo: 'control', vetado: false, insistencia: false, sobreTablas: null, compromisos: {},
        control: {
          norma: e.norma as string, medida: e.medida as string, plazoDictamen: e.plazo_dictamen as number,
          dictamen: null, pronunciamientos: {}, espera: {}, resultado: null,
        },
      };
      if (e.convocar_hasta !== null) {
        const hasta = e.convocar_hasta as number;
        const previo = est.extraordinarias && est.extraordinarias.hasta >= rt.today ? est.extraordinarias : null;
        est.extraordinarias = {
          desde: previo?.desde ?? rt.today, hasta: Math.max(previo?.hasta ?? 0, hasta), temario: [...new Set([...(previo?.temario ?? []), id])],
        };
      }
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'decreto_al_congreso', etiquetas: [id, e.norma as string, e.medida as string], actores: [e.autor as string],
        datos: { proyecto: id, norma: e.norma, titulo: e.titulo, convocado: e.convocar_hasta !== null }, importancia: 3, causa,
      });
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

// ---------------------------------------------------------------- decrees under review

/** Whether Congress is in session: ordinary period, or extraordinary sessions in force (as `congresoSesionando` in constitucion). */
function sesionando(estado: GameState, hoy: Day): boolean {
  const cal = estado.calendario as { periodos?: Record<string, boolean> } | undefined;
  const ex = cong(estado).extraordinarias;
  return !!cal?.periodos?.sesiones_ordinarias || (!!ex && hoy <= ex.hasta);
}

/** Measures that Congress approves or revokes when the Executive decreed them during the recess (CN art. 75 incs. 29 and 31). */
const EXCEPCIONALES_DEL_RECESO: Record<string, { materias: string[]; convoca: boolean }> = {
  'ejecutivo.estado_de_sitio': { materias: ['garantias'], convoca: false },
  // CN art. 99 inc. 20: the Executive must convene Congress at the same time.
  'ejecutivo.intervencion_federal': { materias: ['federal'], convoca: true },
};

/**
 * Subscription to `ejecutivo.decreto`: every effective DNU goes to the
 * Comisión Bicameral Permanente (Ley 26.122; ⚠ the Chief of Cabinet's
 * submission is assumed on the same day), and so do the state of siege and the
 * federal intervention decreed in recess.
 */
export const alDecretar: SignalHandler = (s, ctx) => {
  const d = s.datos as { norma: string; eficaz: boolean };
  if (!d.eficaz) return;
  const norma = ((ctx.estado.ejecutivo as { normas?: Norma[] } | undefined)?.normas ?? []).find((n) => n.id === d.norma);
  if (!norma) return;
  const excepcional = EXCEPCIONALES_DEL_RECESO[norma.medida];
  const delReceso = !!excepcional && !sesionando(ctx.estado, ctx.hoy);
  if (norma.tipo !== 'dnu' && !delReceso) return;
  const cal = calDe(ctx);
  const { y, m } = toYMD(ctx.hoy);
  ctx.aplicar(
    [
      {
        op: 'abrir_control', norma: norma.id, titulo: `${norma.titulo}: ${norma.resumen}`, medida: norma.medida, autor: norma.firmante,
        materias: excepcional?.materias ?? [], orientacion: orientacionControl(cal, norma.medida),
        plazo_dictamen: ctx.servicio<CalendarioAR>('calendario').sumarDiasHabiles(ctx.hoy, cal.bicameral.dias_habiles_dictamen),
        convocar_hasta: delReceso && excepcional!.convoca ? fromYMD(m >= 3 ? y + 1 : y, 3, 1) - 1 : null,
      },
    ],
    { tipo: 'senal', id: 'ejecutivo.decreto', ...(s.causa ? { origen: s.causa } : {}) },
  );
};
