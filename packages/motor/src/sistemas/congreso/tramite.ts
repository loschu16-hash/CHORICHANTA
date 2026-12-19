import {plazoVeto,mayoriaInsistencia} from '../../core/constitucion-vigente';
import {declararReforma} from './reformas';
import { dictaduraVigente, fechaTexto } from '../../core/regimen';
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
import { fromYMD, parseISO, toYMD, weekday, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { EffectError, type EffectRuntime, type EffectTypeDef } from '../../core/effects';
import type { Rng } from '../../core/rng';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, ProcessDef, SimContext } from '../../core/system';
import { utilidad } from '../actores/ia';
import type { EstadoActores } from '../actores/modelo';
import type { CalendarioAR } from '../calendario';
import { aliados, type EstadoPartidos } from '../partidos';
import { opinionEntre } from '../provincias/dinamica';
import { conduccion, conAcuerdo, enSuCampo } from './bloques';
import { accionesDeControl, archivarMocion, despuesDeMocion, motivosDeVoto, opinionSobreElCuestionado, sigueEnElCargo } from './control';
import type { EstadoProvincias } from '../provincias';
import { clamp } from '../../core/dmath';
import type { Ideologia } from '../comun/ideologia';
import type { EstadoCongreso } from './index';
import {
  afinidadTexto, camaraDeLegislador, camaraObligatoria, comisionDeGiro, composicionComision, mayoriaRequerida, orientacionControl, otraCamara, posicionDe, resultado,
  utilidadBloque, votoDeUtilidad, type CalibracionCongreso, type Camara, type LeyPromulgada, type Mayoria, type Parte, type Proyecto, type Votacion, type Voto,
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
  if (dictaduraVigente(estado, hoy)) return false;
  const cal = estado.calendario as { periodos?: Record<string, boolean> } | undefined;
  if (cal?.periodos?.sesiones_ordinarias) return true;
  const ex = cong(estado).extraordinarias;
  return !!ex && hoy <= ex.hasta && ex.temario.includes(proyecto);
}

const PREFIJO_CONSENTIMIENTO = 'consentimiento:';
/** What the legislator's chamber said about letting them take office in the Executive (CN art. 72): the last request, if any. */
export function consentimientoDe(estado: GameState, personaje: string): 'pendiente' | 'otorgado' | 'negado' | null {
  const p = Object.values(cong(estado)?.proyectos ?? {}).filter((x) => x.tipo === 'consentimiento' && x.clave === PREFIJO_CONSENTIMIENTO + personaje).at(-1);
  if (!p) return null;
  return p.etapa !== 'resuelto' ? 'pendiente' : p.votaciones.at(-1)!.aprobado ? 'otorgado' : 'negado';
}

/** A legislator who takes office in the Executive leaves the seat to the next on their party's list (CN arts. 72 and 105). */
export const alDejarLaBanca: SignalHandler = (s, ctx) => {
  const { personaje } = s.datos as { personaje: string };
  for (const b of Object.values(cong(ctx.estado).bancas)) if (b.titular === personaje) b.titular = null;
};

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

/** Whether the chamber of origin is choosing between its text and the revising chamber's (CN art. 81). */
const eligeRedaccion = (c: Contexto) => c.p.redaccion !== null;
const preferenciaPorOriginal = (ideologia: Ideologia, p: Proyecto) => afinidadTexto(ideologia, p.original ?? p.partes) - afinidadTexto(ideologia, p.partes);

/** What the vote is for: approving the bill (+1), or rejecting the decree under review (−1). */
const sentido = (p: Proyecto) => (p.tipo === 'control' || p.tipo === 'mocion' ? -1 : 1);
const partidoDe = (estado: GameState, id: string | null) => (id ? (estado.actores as EstadoActores).personajes[id]?.partido ?? null : null);

/** −1..1: how popular the polls say the President is (7A). What nobody has measured does not count. Read from the state: `encuestas` depends on this system. */
function popularidadPercibida(estado: GameState): number {
  const p = (estado.encuestas as { percibida?: number | null } | undefined)?.percibida;
  return p == null ? 0 : clamp((p - 45) / 25, -1, 1);
}

/**
 * Utility of each bloc in the chamber for the motion (D-039). For a decree under
 * review it is minus the utility of supporting its signer's act. When insisting
 * over a veto (CN art. 83), the President's camp pays the price of defying them.
 */
function utilidadesBloques(c: Contexto): Record<string, number> {
  const { ctx, cal, p } = c;
  const est = cong(ctx.estado);
  const presidente = p.insistencia ? titular(ctx.estado, 'presidente') : null;
  const calle = p.autor === titular(ctx.estado, 'presidente') ? cal.voto.popularidad * popularidadPercibida(ctx.estado) : 0;
  const out: Record<string, number> = {};
  for (const b of Object.values(est.bloques)) {
    const cond = conduccion(ctx.estado, b);
    if (!cond) continue;
    const delAutor = enSuCampo(ctx.estado, b, p.autor);
    if (eligeRedaccion(c)) {
      // CN art. 81: yes = the original text, no = the changes. What differs is ideology; the author's camp defends its text.
      out[b.id] = cal.voto.ideologia * preferenciaPorOriginal(cond.ideologia, p) + (delAutor ? cal.voto.oficialismo : 0);
      continue;
    }
    const afin = afinidadTexto(cond.ideologia, p.partes);
    const opinion = p.mocion ? opinionSobreElCuestionado(ctx.estado, cond.lider, p, ctx.hoy) : cond.lider === p.autor ? 100 : opinionEntre(ctx.estado, cond.lider, p.autor, ctx.hoy);
    const desafio = enSuCampo(ctx.estado, b, presidente) ? cal.voto.oficialismo : 0;
    out[b.id] = sentido(p) * (utilidadBloque(cal.voto, afin, opinion, delAutor) + calle) - desafio + sentido(p) * (!delAutor && conAcuerdo(ctx.estado, b, p.autor) ? cal.voto.interbloque : 0) + (p.tipo === 'consentimiento' ? cal.consentimiento.cortesia : p.tipo === 'acuerdo' ? cal.acuerdo[p.materias.includes('exterior') ? 'embajadas' : p.mayoria === 'dos_tercios' ? 'corte' : 'tribunales'] : 0) +
      (p.mocion ? motivosDeVoto(ctx.estado, cal, p.mocion, cond.ideologia, ctx.hoy) : 0);
  }
  return out;
}

/**
 * Provincial line (5C1): the seats of the governor's party in each province
 * follow their governor too: their opinion of the author, or the full
 * commitment if they agreed to support the bill (`ejecutivo.pedir_apoyo`).
 * Result: district → party → utility to add.
 */
function lineaProvincial(c: Contexto): Record<string, Record<string, number>> {
  const { ctx, cal, p } = c;
  const out: Record<string, Record<string, number>> = {};
  // Choosing between two texts of the same bill is not about its author.
  if (eligeRedaccion(c)) return out;
  const jurisdicciones = (ctx.estado.provincias as EstadoProvincias | undefined)?.jurisdicciones ?? {};
  for (const [id, j] of Object.entries(jurisdicciones)) {
    if (!j.gobernador || !j.partido || j.intervencion) continue;
    const comprometido = p.compromisos[j.gobernador] !== undefined;
    const valor = comprometido
      ? cal.voto.compromiso
      : p.oposiciones[j.gobernador] !== undefined
      ? -cal.voto.compromiso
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
  const redaccion = eligeRedaccion(c);
  const afin = p.mocion ? motivosDeVoto(ctx.estado, c.cal, p.mocion, pers.ideologia, ctx.hoy) : redaccion ? preferenciaPorOriginal(pers.ideologia, p) : sentido(p) * afinidadTexto(pers.ideologia, p.partes);
  const op = p.mocion ? -opinionSobreElCuestionado(ctx.estado, id, p, ctx.hoy) / 100 : id === p.autor ? sentido(p) : redaccion ? 0 : (sentido(p) * opinionEntre(ctx.estado, id, p.autor, ctx.hoy)) / 100;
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

/** Share of a chamber's seats whose bloc (and governor) leans to vote yes: what an AI legislator expects of a motion. */
function estimarApoyo(ctx: SimContext, p: Proyecto, camara: Camara): number {
  const c: Contexto = { ctx, cal: calDe(ctx), rng: undefined as never, p };
  const ub = utilidadesBloques(c);
  const linea = lineaProvincial(c);
  const bancas = Object.values(cong(ctx.estado).bancas).filter((b) => b.camara === camara);
  return bancas.filter((b) => (ub[b.bloque] ?? 0) + (linea[b.distrito]?.[b.partido] ?? 0) > 0).length / bancas.length;
}

/** A seat as the whips count it before the vote. `preside`: votes only to break a tie. */
export type Cuenta = 'si' | 'no' | 'duda' | 'preside';
/**
 * The whip count (10C): how each seat of a chamber leans today, from what its
 * bloc, its governor and the key legislators already said. It is not the result:
 * on the day, individual votes vary and some do not come. Reads only.
 */
export function poroteo(ctx: Pick<SimContext, 'estado' | 'contenido' | 'hoy'>, p: Proyecto, camara: Camara): Record<string, Cuenta> {
  const c: Contexto = { ctx: ctx as SimContext, cal: calDe(ctx), rng: undefined as never, p };
  const ub = utilidadesBloques(c);
  const linea = lineaProvincial(c);
  const presidente = titular(ctx.estado, PRESIDE[camara]);
  const out: Record<string, Cuenta> = {};
  for (const b of Object.values(cong(ctx.estado).bancas)) {
    if (b.camara !== camara) continue;
    const anunciado = b.titular ? p.votosAnunciados[b.titular] : undefined;
    const pos = posicionDe(c.cal.voto, (ub[b.bloque] ?? 0) + (linea[b.distrito]?.[b.partido] ?? 0));
    out[b.id] = b.titular && b.titular === presidente ? 'preside' : anunciado ? (anunciado === 'abstencion' ? 'duda' : anunciado) : pos === 'a_favor' ? 'si' : pos === 'en_contra' ? 'no' : 'duda';
  }
  return out;
}

interface PedidoDeAcuerdo {
  titulo: string;
  clave: string;
  mayoria: Mayoria;
  /** Ideas of who is proposed. */
  orientacion: Partial<Ideologia>;
  autor: string;
  /** By default, a judge's. */
  accion?: string | undefined;
  materias?: string[] | undefined;
}
/** The Senate's agreement to appoint judges (CN art. 99 inc. 4, 6B) and ambassadors (inc. 7, 8B). */
function proyectoDeAcuerdo(d: PedidoDeAcuerdo, id: string, hoy: Day, enDias: number): Proyecto {
  const { accion = 'justicia.proponer_juez', materias = ['justicia'] } = d;
  return {
    id, titulo: d.titulo, clave: d.clave, accion,
    partes: [{ titulo: d.titulo, clave: d.clave, accion, params: null, materias, orientacion: { ...d.orientacion }, intensidad: 1, moderada: null }],
    original: null, redaccion: null, autor: d.autor, materias: [...materias], mayoria: d.mayoria, origen: 'senado', camara: 'senado', etapa: 'orden_del_dia',
    comision: '', presentado: hoy, revisar: hoy + enDias, plazoPromulgacion: null, desechadoEn: null, ley: null, votaciones: [], votosAnunciados: {},
    tipo: 'acuerdo', vetado: false, insistencia: false, sobreTablas: null, control: null, compromisos: {}, oposiciones: {}, mocion: null,
  };
}
/** Share of the Senate that leans to agree, as far as anyone can tell beforehand. */
export const apoyoAlAcuerdo = (ctx: SimContext, d: PedidoDeAcuerdo): number => estimarApoyo(ctx, proyectoDeAcuerdo(d, '', ctx.hoy, 0), 'senado');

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

/**
 * Changes a committee proposes when the text as it is has no majority (5C3, D-045). An omnibus bill loses
 * the measures that most of the chamber's seats reject; otherwise, the measures that have a milder version
 * are moderated. Null if there is nothing to change.
 */
export function enmendar(c: Contexto): Parte[] | null {
  const { ctx, cal, p } = c;
  if (p.partes.length > 1) {
    const bancas = Object.values(cong(ctx.estado).bancas).filter((b) => b.camara === p.camara);
    const apoyadas = p.partes.filter((parte) => {
      const u = utilidadesBloques({ ...c, p: { ...p, partes: [parte] } });
      return bancas.reduce((s, b) => s + Math.sign(u[b.bloque] ?? 0), 0) > 0;
    });
    if (apoyadas.length > 0 && apoyadas.length < p.partes.length) return apoyadas;
  }
  if (!p.partes.some((x) => x.moderada)) return null;
  return p.partes.map((x) => (x.moderada ? { ...x, ...x.moderada, intensidad: x.intensidad * cal.enmiendas.intensidad_moderada, moderada: null } : x));
}

/** The committee votes the text and, if it has no majority, a version with changes (5C3). */
function dictaminar(ctx: ProcessContext<EstadoCongreso>, p: Proyecto): void {
  const c: Contexto = { ctx, cal: calDe(ctx), rng: ctx.rngPropio, p };
  const v = votarEnComision(c);
  const partes = v.aprobado ? null : enmendar(c);
  if (partes) {
    const conCambios = votarEnComision({ ...c, p: { ...p, partes } });
    if (conCambios.aprobado) {
      conCambios.enmendado = true;
      p.votaciones.push(v);
      // The chamber of origin amends its own text freely; the revising chamber's changes go back to origin (CN art. 81).
      if (p.camara !== p.origen) p.original = p.partes;
      cambiarTexto(p, partes);
      ctx.aplicar(
        [{ op: 'hecho', tipo: 'dictamen_con_modificaciones', etiquetas: [p.id, p.camara], actores: [p.autor], datos: { proyecto: p.id, texto: partes.map((x) => x.titulo) }, importancia: 3 }],
        CAUSA_COMISION,
      );
      ctx.emitir('congreso.enmienda', { proyecto: p.id, camara: p.camara, texto: partes.map((x) => x.titulo) }, CAUSA_COMISION);
      despuesDeVotar(ctx, p, conCambios);
      return;
    }
  }
  despuesDeVotar(ctx, p, v);
}

/** Replaces the text of a bill and what depends on it. */
function cambiarTexto(p: Proyecto, partes: Parte[]): void {
  p.partes = partes;
  p.materias = [...new Set(partes.flatMap((x) => x.materias))];
  if (p.tipo === 'ley') p.mayoria = mayoriaRequerida(p.materias);
  p.titulo = tituloDe(partes);
  p.clave = claveDe(partes);
}

const claveDe = (partes: Pick<Parte, 'clave'>[]) => (partes.length === 1 ? partes[0]!.clave : `omnibus:${partes.map((x) => x.clave).sort().join('+')}`);
const tituloDe = (partes: Pick<Parte, 'titulo'>[]) => (partes.length === 1 ? partes[0]!.titulo : `Ley ómnibus: ${partes.map((x) => x.titulo).join('; ')}`);

/** Votes "por sí o por no" (CN art. 83): no abstentions when insisting over a veto. */
const nominalPorSiONo = (c: Contexto) => c.p.insistencia;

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
  // Every seat votes until the elections renew it, on 10 December (recambio.ts).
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
  // CN art. 81 counts the members present, abstentions included.
  const cuentan = cal.tramite.abstenciones_cuentan || instancia === 'redaccion' || p.mocion?.clase === 'juicio_politico';
  let r = resultado(mayoria, miembros, v.si, v.no, v.abstenciones, cuentan);
  if (r.empate && presidente) {
    const voto = votoDePersonaje(c, presidente, undefined);
    if (voto === 'si' || voto === 'no') {
      v.desempate = presidente;
      v.nominales[presidente] = voto;
      if (voto === 'si') v.si++;
      else v.no++;
      r = resultado(mayoria, miembros, v.si, v.no, v.abstenciones, cuentan);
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
  if (p.tipo === 'mocion') {
    despuesDeMocion(ctx, p, v, datos);
    return;
  }
  if (p.tipo === 'consentimiento') {
    p.etapa = 'resuelto';
    const tipo = v.aprobado ? 'consentimiento_otorgado' : 'consentimiento_negado';
    ctx.aplicar([{ op: 'hecho', tipo, etiquetas: [p.id, v.camara], actores: [p.clave.slice(PREFIJO_CONSENTIMIENTO.length)], datos, importancia: 3 }], CAUSA_SESION);
    ctx.emitir('congreso.votacion', { proyecto: p.id, camara: v.camara, aprobado: v.aprobado }, CAUSA_SESION);
    return;
  }
  if (p.tipo === 'acuerdo') {
    p.etapa = v.aprobado ? 'resuelto' : 'desechado';
    if (!v.aprobado) p.desechadoEn = ctx.hoy; // a day, as in motions
    ctx.aplicar([{ op: 'hecho', tipo: v.aprobado ? 'acuerdo_otorgado' : 'acuerdo_negado', etiquetas: [p.id, p.clave], actores: [p.autor], datos, importancia: 4 }], CAUSA_SESION);
    ctx.emitir('congreso.votacion', { proyecto: p.id, camara: v.camara, aprobado: v.aprobado }, CAUSA_SESION);
    ctx.emitir('congreso.acuerdo', { proyecto: p.id, clave: p.clave, aprobado: v.aprobado, autor: p.autor }, CAUSA_SESION);
    return;
  }
  if (p.tipo === 'control') {
    pronunciarse(ctx, p, v, datos);
    return;
  }
  if (v.instancia === 'redaccion') {
    elegirRedaccion(ctx, p, v, datos);
    return;
  }
  const insistencia = p.insistencia;
  if (!v.aprobado) {
    // CN arts. 81 and 83: a bill rejected, or whose insistence fails, is not repeated that year.
    p.etapa = 'desechado';
    p.desechadoEn = anio;
    p.insistencia = false;
    p.original = null;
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
  } else if (p.original) {
    // CN art. 81: approved with changes, it goes back to origin. The size of the vote decides what origin needs to insist.
    p.redaccion = resultado('dos_tercios', 0, v.si, v.no, v.abstenciones, true).aprobado ? 'dos_tercios' : 'absoluta_presentes';
    p.camara = p.origen;
    p.etapa = 'orden_del_dia';
    p.revisar = ctx.hoy + cal.tramite.dias_estudio;
    ctx.aplicar([{ op: 'hecho', tipo: 'vuelve_a_origen', etiquetas: [p.id, p.redaccion], actores: [p.autor], datos, importancia: 3 }], CAUSA_SESION);
  } else if(p.accion==='congreso.proponer_reforma'){
    declararReforma(ctx,p);
  } else {
    p.etapa = 'sancionado';
    p.insistencia = false;
    // CN art. 80: the Executive has ten working days. After an insistence it can no longer veto (art. 83).
    p.plazoPromulgacion = servCal.sumarDiasHabiles(ctx.hoy, plazoVeto(ctx.estado));
    ctx.aplicar([{ op: 'hecho', tipo: insistencia ? 'ley_insistida' : 'ley_sancionada', etiquetas: [p.id], actores: [p.autor], datos, importancia: 4 }], CAUSA_SESION);
  }
  ctx.emitir('congreso.votacion', { proyecto: p.id, camara: v.camara, aprobado: true }, CAUSA_SESION);
}

/**
 * The chamber of origin chooses the text (CN art. 81): it cannot reject the bill nor change it again. If the
 * changes had two thirds, they stand unless origin insists by two thirds; otherwise either text needs an
 * absolute majority of those present. Either way, the bill is sanctioned.
 */
function elegirRedaccion(ctx: ProcessContext<EstadoCongreso>, p: Proyecto, v: Votacion, datos: Record<string, unknown>): void {
  const insiste = v.aprobado;
  if (!insiste && p.redaccion === 'absoluta_presentes' && v.no < v.requerido) {
    p.revisar = ctx.hoy + calDe(ctx).tramite.dias_reconsiderar;
    ctx.aplicar([{ op: 'hecho', tipo: 'redaccion_sin_mayoria', etiquetas: [p.id], datos, importancia: 2 }], CAUSA_SESION);
    return;
  }
  if (insiste) cambiarTexto(p, p.original!);
  p.original = null;
  p.redaccion = null;
  p.etapa = 'sancionado';
  p.plazoPromulgacion = ctx.servicio<CalendarioAR>('calendario').sumarDiasHabiles(ctx.hoy, plazoVeto(ctx.estado));
  ctx.aplicar(
    [{ op: 'hecho', tipo: 'ley_sancionada', etiquetas: [p.id, insiste ? 'texto_original' : 'texto_enmendado'], actores: [p.autor], datos, importancia: 4 }],
    CAUSA_SESION,
  );
  ctx.emitir('congreso.votacion', { proyecto: p.id, camara: v.camara, aprobado: insiste, redaccion: true }, CAUSA_SESION);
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
      if (dictaduraVigente(ctx.estado, ctx.hoy)) return;
      const cal = calDe(ctx);
      for (const p of Object.values(ctx.propio.proyectos)) {
        if (p.etapa !== 'comision' || p.revisar > ctx.hoy) continue;
        if (p.mocion && !sigueEnElCargo(ctx.estado, p.mocion)) {
          archivarMocion(ctx, p);
          continue;
        }
        // The Bicameral works even during the recess (Ley 26.122 art. 6).
        if (p.tipo === 'control') despuesDeBicameral(ctx, p, votarEnBicameral({ ctx, cal, rng: ctx.rngPropio, p }));
        else if (habilitado(ctx.estado, ctx.hoy, p.id)) dictaminar(ctx, p);
      }
    },
  },
  {
    // Each chamber meets once a week, on its day, and treats the bills of the Orden del Día in order.
    id: 'congreso.sesiones',
    fase: 'instituciones',
    frecuencia: { tipo: 'diaria' },
    ejecutar(ctx) {
      if (dictaduraVigente(ctx.estado, ctx.hoy)) return;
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
        // CN art. 99 inc. 4: agreements for judges, which only the Senate gives.
        // CN art. 72: consent for a member to take office in the Executive; a motion of the chamber, without committee (⚠ reglamentos).
        const consentimientos = Object.values(est.proyectos).filter((p) => (p.tipo === 'consentimiento' || p.tipo === 'acuerdo') && p.camara === camara && p.etapa === 'orden_del_dia' && enAgenda(p));
        for (const p of consentimientos.sort(orden)) despuesDeVotar(ctx, p, votarEnRecinto({ ctx, cal, rng: ctx.rngPropio, p }));
        // Motions against officials (CN arts. 53, 59, 71 and 101).
        const mociones = Object.values(est.proyectos).filter((p) => p.tipo === 'mocion' && p.camara === camara && p.etapa === 'orden_del_dia' && enAgenda(p));
        for (const p of mociones.sort(orden)) {
          if (!sigueEnElCargo(ctx.estado, p.mocion!)) archivarMocion(ctx, p);
          else despuesDeVotar(ctx, p, votarEnRecinto({ ctx, cal, rng: ctx.rngPropio, p }));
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
          if (p.redaccion) despuesDeVotar(ctx, p, votarEnRecinto({ ctx, cal, rng: ctx.rngPropio, p, mayoria: p.redaccion }, 'redaccion'));
          else if (p.insistencia) despuesDeVotar(ctx, p, votarEnRecinto({ ctx, cal, rng: ctx.rngPropio, p, mayoria: mayoriaInsistencia(ctx.estado) }, 'insistencia'));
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
      if (dictaduraVigente(ctx.estado, ctx.hoy)) return;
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

interface ParamsOmnibus {
  titulo?: string;
  fundamentacion?: string;
  partes: { accion: string; params: unknown }[];
}

/** Turns each measure into a part of the bill, using the action that would present it on its own (same checks). */
function armarOmnibus(ctx: SimContext, actor: Actor, p: ParamsOmnibus): { partes: Parte[]; origen: Camara; motivos: string[] } {
  const motivos: string[] = [];
  const partes: Parte[] = [];
  for (const { accion, params } of p.partes) {
    const def = accion === 'congreso.presentar_omnibus' ? undefined : ctx.acciones().find((a) => a.id === accion);
    const leidos = def?.parametros ? def.parametros.safeParse(params ?? {}) : undefined;
    if (!def || !leidos) {
      motivos.push(`No se puede incluir "${accion}" en una ley ómnibus`);
      continue;
    }
    if (!leidos.success) {
      motivos.push(`${accion}: parámetros inválidos`);
      continue;
    }
    if (def.encuadre?.(ctx, actor, leidos.data).materias.includes('coparticipacion')) {
      motivos.push('La ley-convenio de coparticipación va sola: nace en el Senado y nadie puede modificarla (CN-075-2)');
      continue;
    }
    const pv = ctx.previsualizar(actor.id, accion, params);
    if (pv.estado !== 'disponible') {
      motivos.push(...pv.motivos.map((m) => `${accion}: ${m}`));
      continue;
    }
    const efectos = def.encuadre?.(ctx, actor, leidos.data).instrumento === 'ley' ? def.ejecutar(ctx, actor, leidos.data) : [];
    const e = efectos[0] as Record<string, unknown> | undefined;
    if (efectos.length !== 1 || e?.op !== 'presentar_proyecto') {
      motivos.push(`${accion}: en una ley ómnibus solo entran medidas que se envían por ley`);
      continue;
    }
    partes.push({
      titulo: e.titulo as string, clave: e.clave as string, accion, params: e.params, materias: e.materias as string[],
      orientacion: e.orientacion as Parte['orientacion'], intensidad: 1, moderada: (e.moderada as Parte['moderada'] | undefined) ?? null,
    });
  }
  if (new Set(partes.map((x) => x.clave)).size !== partes.length) motivos.push('Hay medidas repetidas');
  const obligatorias = [...new Set(partes.map((x) => camaraObligatoria(x.materias)?.camara).filter((c) => c !== undefined))];
  const repetida = Object.values(cong(ctx.estado).proyectos).find((x) => partes.length > 1 && x.clave === claveDe(partes) && x.desechadoEn === toYMD(ctx.hoy).y);
  if (repetida) motivos.push(`Esta misma ley ómnibus fue desechada este año (${repetida.id}): no puede repetirse en las sesiones (CN-081)`);
  if (obligatorias.length > 1) motivos.push('Las medidas deben empezar en Cámaras distintas: no caben en un mismo proyecto');
  return { partes, origen: obligatorias[0] ?? 'diputados', motivos };
}

/** Authorities elected by the chamber itself. */
export const presideCamara = (a: Pick<Actor, 'roles'>) => a.roles.some((r) => r === 'presidente_diputados' || r === 'presidente_provisional_senado');

const pProyecto = z.object({ proyecto: z.string() }).strict();

export const ACCIONES_TRAMITE: ActionDef<any>[] = [
  ...accionesDeControl(estimarApoyo),
  {
    id: 'congreso.votar',
    sistema: 'congreso',
    nombre: 'Anunciar el voto en un proyecto',
    descripcion:
      'El voto se emite en la próxima votación de la Cámara sobre ese proyecto. Quien no vota, figura ausente. En un decreto se vota su rechazo; si el proyecto volvió con cambios de la otra Cámara, "si" es insistir en el texto original y "no", aceptar los cambios.',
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
      'Dentro de los diez días útiles, el Ejecutivo devuelve el proyecto con sus objeciones a la Cámara de origen. Para insistir, el Congreso necesita dos tercios de los votos en cada Cámara; si no los reúne, no puede repetirse en el año (CN arts. 80 y 83). Para vetar solo una parte de una ley ómnibus: ejecutivo.vetar_parcial.',
    roles: ['presidente'],
    etiquetas: ['veto'],
    parametros: pProyecto.extend({ motivo: z.string().trim().max(800).optional() }),
    disponible(ctx, _a, p: { proyecto: string }) {
      const proy = cong(ctx.estado).proyectos[p.proyecto];
      if (!proy) return [`Proyecto inexistente: "${p.proyecto}"`];
      if (proy.etapa !== 'sancionado') return ['El proyecto no está sancionado'];
      if (proy.vetado) return ['El Congreso ya insistió sobre el veto: el Ejecutivo debe promulgarla (CN-083)'];
      if (proy.plazoPromulgacion !== null && ctx.hoy > proy.plazoPromulgacion) return ['Venció el plazo del veto presidencial'];
      return [];
    },
    encuadre: () => ({ instrumento: 'decreto', materias: ['congreso'] }),
    ejecutar: (ctx, actor, p: { proyecto: string; motivo?: string }) => [
      { op: 'vetar_ley', proyecto: p.proyecto, presidente: actor.id, revisar_en_dias: calDe(ctx).tramite.dias_estudio, ...(p.motivo ? { motivo: p.motivo } : {}) },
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
              aportes: { ideologia: -afinidadTexto(pers.ideologia, p.partes), liderazgo_partido: delCampo ? -0.3 : 0.2, estabilidad: -0.2 },
              // After ten working days without an answer, it is law (CN art. 80).
              urgente: true,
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
    id: 'congreso.pedir_consentimiento',
    sistema: 'congreso',
    nombre: 'Pedir a una Cámara que autorice a un legislador a asumir en el Gobierno',
    descripcion: 'Un legislador no puede recibir un empleo del Ejecutivo sin el consentimiento de su Cámara (CN art. 72). Con el permiso, se le puede ofrecer el cargo; si acepta, deja la banca.',
    roles: ['presidente'],
    etiquetas: ['congreso', 'gabinete'],
    parametros: z.object({ personaje: z.string() }).strict(),
    disponible(ctx, _a, p: { personaje: string }) {
      const a = ctx.estado.nucleo.actores[p.personaje];
      if (!a || !camaraDeLegislador(a)) return [`"${p.personaje}" no es un legislador`];
      if (presideCamara(a)) return ['Preside su Cámara: no puede dejarla para ir al Gobierno'];
      const c = consentimientoDe(ctx.estado, p.personaje);
      if (c === 'pendiente') return ['La Cámara ya tiene ese pedido'];
      if (c === 'otorgado') return ['La Cámara ya dio su consentimiento'];
      const ultimo = Object.values(cong(ctx.estado).proyectos).filter((x) => x.clave === PREFIJO_CONSENTIMIENTO + p.personaje).at(-1);
      // ⚠ Not a rule: keeps the same request from being voted every week.
      return ultimo && ctx.hoy < ultimo.votaciones.at(-1)!.dia + calDe(ctx).tramite.dias_reconsiderar ? ['La Cámara lo negó hace poco'] : [];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['congreso', 'gabinete'] }),
    ejecutar: (ctx, actor, p: { personaje: string }) => [
      { op: 'abrir_consentimiento', personaje: p.personaje, camara: camaraDeLegislador(ctx.estado.nucleo.actores[p.personaje]!)!, autor: actor.id },
    ],
  },
  {
    id: 'congreso.presentar_omnibus',
    sistema: 'congreso',
    nombre: 'Redactar un proyecto de ley',
    descripcion:
      'Escribí tu proyecto: título, texto y una o varias medidas (impuestos, gasto, retenciones, FMI, expropiaciones, Corte). El texto queda en el expediente; solo las medidas cambian la simulación. Con varias es una ley ómnibus y se vota entera: lo popular arrastra a lo impopular. Las comisiones pueden sacarle medidas, y el presidente puede vetarle una parte.',
    roles: ['presidente'],
    etiquetas: ['congreso'],
    parametros: z.object({ titulo: z.string().trim().min(3).max(60).optional(), fundamentacion: z.string().trim().max(2000).optional(), partes: z.array(z.object({ accion: z.string(), params: z.unknown() }).strict()).min(1).max(6) }).strict(),
    disponible: (ctx, actor, p: ParamsOmnibus) => armarOmnibus(ctx, actor, p).motivos,
    encuadre: (ctx, actor, p: ParamsOmnibus) => ({ instrumento: 'ley', materias: [...new Set(armarOmnibus(ctx, actor, p).partes.flatMap((x) => x.materias))] }),
    ejecutar(ctx, actor, p: ParamsOmnibus) {
      const cal = calDe(ctx);
      const { partes, origen } = armarOmnibus(ctx, actor, p);
      const materias = [...new Set(partes.flatMap((x) => x.materias))];
      return [
        {
          op: 'presentar_proyecto', titulo: p.titulo ?? tituloDe(partes), clave: claveDe(partes),
          accion: 'congreso.presentar_omnibus', params: null, ...(p.fundamentacion ? { fundamentacion: p.fundamentacion } : {}), autor: actor.id, materias, orientacion: {}, origen, comision: comisionDeGiro(cal, origen, materias),
          revisar_en_dias: cal.tramite.dias_estudio, partes,
        },
      ];
    },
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
      if (hasta <= ctx.hoy || hasta > limite) motivos.push(`La convocatoria debe terminar entre mañana y el ${fechaTexto(ctx.estado, limite)}`);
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

const esquemaModerada = z.object({ titulo: z.string().min(1), params: z.unknown() }).strict();
const esquemaParte = z
  .object({
    titulo: z.string().min(1), clave: z.string().min(1), accion: z.string().min(1), params: z.unknown(), materias: z.array(z.string()),
    orientacion: z.record(z.string(), z.number()), intensidad: z.number().min(0).max(1), moderada: esquemaModerada.nullable(),
  })
  .strict();

/** The bill becomes law with the next number, and the owner of each measure applies it (CN arts. 78 and 80). */
function promulgar(rt: EffectRuntime, p: Proyecto, forma: string, causa: Cause): void {
  const est = cong(rt.state);
  const ley = `Ley ${(est.proximaLey++).toLocaleString('es-AR')}`;
  p.etapa = 'promulgado';
  p.ley = ley;
  rt.history.add({
    id: rt.nextId('hecho'), dia: rt.today, tipo: 'ley_promulgada', etiquetas: [p.id, p.accion, forma], actores: [p.autor],
    datos: { proyecto: p.id, ley, titulo: p.titulo, forma }, importancia: 4, causa,
  });
  for (const x of p.partes) {
    const datos: LeyPromulgada = { proyecto: p.id, titulo: x.titulo, accion: x.accion, params: x.params, ley, autor: p.autor };
    rt.bus.emit({ nombre: 'congreso.leyPromulgada', datos, dia: rt.today, causa });
  }
}

/**
 * Why a partial veto is not possible (CN art. 80). What is promulgated needs normative autonomy: each
 * measure of an omnibus bill has it, so a bill with a single measure can only be vetoed as a whole.
 */
export function motivosVetoParcial(p: Proyecto | undefined, observadas: string[]): string[] {
  if (!p || p.tipo !== 'ley') return ['Proyecto inexistente'];
  if (p.etapa !== 'sancionado') return ['El proyecto no está sancionado'];
  if (p.vetado) return ['El Congreso ya insistió sobre el veto: el Ejecutivo debe promulgarla (CN-083)'];
  if (p.partes.length < 2) return ['La ley tiene una sola medida: no hay partes con autonomía normativa para promulgar (CN-080)'];
  const ajenas = observadas.filter((k) => !p.partes.some((x) => x.clave === k));
  if (ajenas.length > 0) return [`La ley no tiene estas partes: ${ajenas.join(', ')} (tiene: ${p.partes.map((x) => x.clave).join(', ')})`];
  if (new Set(observadas).size >= p.partes.length) return ['Observar todas las partes es un veto total (congreso.vetar)'];
  return [];
}

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };
const ideologiaParcial = z.record(z.string(), z.number());

export const TIPOS_EFECTO_TRAMITE: TipoEfecto[] = [
  {
    op: 'abrir_acuerdo',
    esquema: () =>
      z.object({ op: z.literal('abrir_acuerdo'), titulo: z.string(), clave: z.string(), mayoria: z.enum(['simple', 'dos_tercios']), orientacion: ideologiaParcial, autor: z.string(), en_dias: z.number().int().min(1), accion: z.string().optional(), materias: z.array(z.string()).optional() }).strict(),
    verificar(e, rt) {
      if (Object.values(cong(rt.state).proyectos).some((p) => p.tipo === 'acuerdo' && p.clave === e.clave && enTramite(p))) throw new EffectError('abrir_acuerdo: el Senado ya tiene ese pliego');
    },
    aplicar(e, causa, rt) {
      const id = rt.nextId('AC');
      cong(rt.state).proyectos[id] = proyectoDeAcuerdo(e as unknown as PedidoDeAcuerdo, id, rt.today, e.en_dias as number);
      rt.bus.emit({ nombre: 'congreso.proyectoPresentado', datos: { proyecto: id, accion: cong(rt.state).proyectos[id]!.accion }, dia: rt.today, causa });
    },
  },
  {
    op: 'retirar_acuerdo',
    esquema: () => z.object({ op: z.literal('retirar_acuerdo'), proyecto: z.string() }).strict(),
    verificar(e, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string];
      if (p?.tipo !== 'acuerdo' || !enTramite(p)) throw new EffectError('retirar_acuerdo: el Senado no tiene ese pliego');
    },
    aplicar(e, causa, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string]!;
      p.etapa = 'desechado'; // without `desechadoEn`: nobody rejected it
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'pliego_retirado', etiquetas: [p.id, p.clave], actores: [p.autor], importancia: 2, causa });
      rt.bus.emit({ nombre: 'congreso.acuerdo', datos: { proyecto: p.id, clave: p.clave, aprobado: false, autor: p.autor, retirado: true }, dia: rt.today, causa });
    },
  },
  {
    op: 'abrir_consentimiento',
    esquema: () => z.object({ op: z.literal('abrir_consentimiento'), personaje: z.string(), camara: z.enum(['diputados', 'senado']), autor: z.string() }).strict(),
    verificar(e, rt) {
      if (consentimientoDe(rt.state, e.personaje as string) === 'pendiente') throw new EffectError('abrir_consentimiento: ya hay un pedido pendiente');
    },
    aplicar(e, causa, rt) {
      const id = rt.nextId('CL');
      const personaje = e.personaje as string;
      const nombre = (rt.state.actores as EstadoActores).personajes[personaje]?.nombre ?? personaje;
      const camara = e.camara as Camara;
      cong(rt.state).proyectos[id] = {
        id, titulo: `Consentimiento para que ${nombre} asuma un cargo en el Poder Ejecutivo`, clave: PREFIJO_CONSENTIMIENTO + personaje, accion: 'congreso.pedir_consentimiento',
        partes: [], original: null, redaccion: null, autor: e.autor as string, materias: [], mayoria: 'simple', origen: camara, camara, etapa: 'orden_del_dia',
        comision: '', presentado: rt.today, revisar: rt.today + 1, plazoPromulgacion: null, desechadoEn: null, ley: null, votaciones: [], votosAnunciados: {},
        tipo: 'consentimiento', vetado: false, insistencia: false, sobreTablas: null, control: null, compromisos: {}, oposiciones: {}, mocion: null,
      };
      rt.bus.emit({ nombre: 'congreso.proyectoPresentado', datos: { proyecto: id, accion: 'congreso.pedir_consentimiento' }, dia: rt.today, causa });
    },
  },
  {
    // CN arts. 80 and 83: the measures not observed are promulgated; the observed ones go back to Congress as a vetoed bill.
    op: 'vetar_parcial',
    esquema: () =>
      z.object({ op: z.literal('vetar_parcial'), proyecto: z.string(), observadas: z.array(z.string()).min(1), presidente: z.string(), revisar_en_dias: z.number().int().min(1) }).strict(),
    verificar(e, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string];
      const motivos = motivosVetoParcial(p, e.observadas as string[]);
      if (motivos.length > 0) throw new EffectError(`vetar_parcial: ${motivos.join('; ')}`);
    },
    aplicar(e, causa, rt) {
      const est = cong(rt.state);
      const p = est.proyectos[e.proyecto as string]!;
      const observadas = e.observadas as string[];
      const vetado: Proyecto = {
        ...p, id: `${p.id}-V`, votaciones: [], votosAnunciados: {}, compromisos: {}, oposiciones: {}, mocion: null,
        vetado: true, insistencia: true, etapa: 'orden_del_dia', camara: p.origen, plazoPromulgacion: null, presentado: rt.today,
        revisar: rt.today + (e.revisar_en_dias as number),
      };
      cambiarTexto(vetado, p.partes.filter((x) => observadas.includes(x.clave)));
      cambiarTexto(p, p.partes.filter((x) => !observadas.includes(x.clave)));
      est.proyectos[vetado.id] = vetado;
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'veto_parcial', etiquetas: [p.id, vetado.id], actores: [e.presidente as string, p.autor],
        datos: { proyecto: p.id, observadas: vetado.partes.map((x) => x.titulo) }, importancia: 4, causa,
      });
      rt.bus.emit({ nombre: 'congreso.veto', datos: { proyecto: vetado.id, presidente: e.presidente, parcial: true }, dia: rt.today, causa });
      promulgar(rt, p, 'parcial', causa);
    },
  },
  {
    op: 'presentar_proyecto',
    esquema: () =>
      z
        .object({
          op: z.literal('presentar_proyecto'), titulo: z.string().min(1), clave: z.string().min(1), accion: z.string().min(1), params: z.unknown(),
          autor: z.string(), materias: z.array(z.string()), orientacion: ideologiaParcial, origen: z.enum(['diputados', 'senado']),
          comision: z.string(), revisar_en_dias: z.number().int().min(1),
          moderada: esquemaModerada.nullable().optional(),
          fundamentacion: z.string().max(2000).optional(),
          /** Measures of an omnibus bill; without them, the bill has the single measure described above. */
          partes: z.array(esquemaParte).min(2).optional(),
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
        id, titulo: e.titulo as string, clave: e.clave as string, accion: e.accion as string, autor: e.autor as string, ...(typeof e.fundamentacion === 'string' ? { fundamentacion: e.fundamentacion } : {}),
        partes: structuredClone(
          (e.partes as Parte[] | undefined) ?? [
            {
              titulo: e.titulo as string, clave: e.clave as string, accion: e.accion as string, params: e.params ?? null, materias,
              orientacion: e.orientacion as Parte['orientacion'], intensidad: 1, moderada: (e.moderada as Parte['moderada'] | undefined) ?? null,
            },
          ],
        ),
        original: null, redaccion: null, materias: [...materias], mayoria: mayoriaRequerida(materias),
        origen, camara: origen, etapa: 'comision', comision: e.comision as string, presentado: rt.today,
        revisar: rt.today + (e.revisar_en_dias as number), plazoPromulgacion: null, desechadoEn: null, ley: null, votaciones: [], votosAnunciados: {},
        tipo: 'ley', vetado: false, insistencia: false, sobreTablas: null, control: null, compromisos: {}, oposiciones: {}, mocion: null,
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
    esquema: () => z.object({ op: z.literal('vetar_ley'), proyecto: z.string(), presidente: z.string(), revisar_en_dias: z.number().int().min(1), motivo: z.string().optional() }).strict(),
    verificar(e, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string];
      if (!p || p.etapa !== 'sancionado') throw new EffectError(`vetar_ley: el proyecto "${String(e.proyecto)}" no está sancionado`);
      if(p.plazoPromulgacion!==null&&rt.today>p.plazoPromulgacion)throw new EffectError('Venció el plazo del veto presidencial');
      if (p.vetado) throw new EffectError(`vetar_ley: el Congreso ya insistió sobre el veto de "${p.id}"`);
    },
    aplicar(e, causa, rt) {
      const p = cong(rt.state).proyectos[e.proyecto as string]!;
      p.vetado = true;
      if(typeof e.motivo==='string') p.objecionesVeto=e.motivo;
      p.insistencia = true;
      p.etapa = 'orden_del_dia';
      p.camara = p.origen;
      p.plazoPromulgacion = null;
      // ⚠ The objections go straight to the floor after the study period, without a new committee report.
      p.revisar = rt.today + (e.revisar_en_dias as number);
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'veto', etiquetas: [p.id, p.accion], actores: [e.presidente as string, p.autor],
        datos: { proyecto: p.id, titulo: p.titulo, ...(e.motivo ? { motivo: e.motivo } : {}) }, importancia: 4, causa,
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
      delete p.oposiciones[e.personaje as string];
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'apoyo_comprometido', etiquetas: [p.id, ...(e.provincia ? [e.provincia as string] : [])],
        actores: [e.personaje as string], datos: { proyecto: p.id, titulo: p.titulo }, importancia: 3, causa,
      });
      rt.bus.emit({ nombre: 'congreso.apoyo', datos: { proyecto: p.id, personaje: e.personaje, provincia: e.provincia }, dia: rt.today, causa });
    },
  },
  {
    // 5C4: a governor who refused an agreement turns their legislators against the law that enacts it.
    op: 'oponerse_proyecto',
    esquema: () => z.object({ op: z.literal('oponerse_proyecto'), proyecto: z.string(), personaje: z.string(), provincia: z.string() }).strict(),
    verificar(e, rt) {
      if (!cong(rt.state).proyectos[e.proyecto as string]) throw new EffectError(`oponerse_proyecto: proyecto inexistente "${String(e.proyecto)}"`);
    },
    aplicar(e, _c, rt) {
      cong(rt.state).proyectos[e.proyecto as string]!.oposiciones[e.personaje as string] = e.provincia as string;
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
        id, titulo: e.titulo as string, clave: `control:${e.norma as string}`, accion: e.medida as string, autor: e.autor as string,
        partes: [
          {
            titulo: e.titulo as string, clave: `control:${e.norma as string}`, accion: e.medida as string, params: null, materias: [...materias],
            orientacion: { ...(e.orientacion as Record<string, number>) }, intensidad: 1, moderada: null,
          },
        ],
        original: null, redaccion: null, materias: [...materias], mayoria: 'absoluta_presentes',
        origen: 'diputados', camara: 'diputados', etapa: 'comision', comision: 'bicameral', presentado: rt.today, revisar: rt.today + 1,
        plazoPromulgacion: null, desechadoEn: null, ley: null, votaciones: [], votosAnunciados: {},
        tipo: 'control', vetado: false, insistencia: false, sobreTablas: null, compromisos: {}, oposiciones: {}, mocion: null,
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
      promulgar(rt, cong(rt.state).proyectos[e.proyecto as string]!, e.forma as string, causa);
    },
  },
];

// ---------------------------------------------------------------- decrees under review

/** Whether Congress is in session: ordinary period, or extraordinary sessions in force (as `congresoSesionando` in constitucion). */
export function sesionando(estado: GameState, hoy: Day): boolean {
  if (dictaduraVigente(estado, hoy)) return false;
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
  // The decree that promulgates part of a law follows the DNU procedure (CN art. 80, Ley 26.122 art. 14).
  if (norma.tipo !== 'dnu' && !delReceso && norma.medida !== 'ejecutivo.vetar_parcial') return;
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
