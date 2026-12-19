import {efectoVigente,periodoReformado} from '../../core/constitucion-vigente';
import { calendarioMandato, calendarioSiguiente, marcoHistorico, type CalendarioPresidencialHistorico } from '../historia/instituciones';
import { diaHistorico, provinciaHistoricaDisponible } from '../../core/regimen';
import { dictaduraVigente, historicoDe, anioHistorico } from '../../core/regimen';
/**
 * Sistema `elecciones` (Etapa 5E, D-049; ELE-01, ELE-02): national elections.
 * Every two years half of Diputados and a third of the Senate's districts;
 * every four, President and Vice President in two rounds (CN arts. 94–98).
 * Those elected take office on 10 December. Provincial elections arrive in the
 * Etapa 7.
 *
 * Signals: elecciones.candidaturas, elecciones.legislativas,
 *          elecciones.presidencial, elecciones.recambio.
 */
import { condenadoFirme } from '../comun/condena';
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { fromYMD, toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp, dexp } from '../../core/dmath';
import { EffectError, type Effect } from '../../core/effects';
import type { GameState, Scenario } from '../../core/state';
import type { ContentBundle, ProcessContext, SimContext, SystemDef } from '../../core/system';
import type { EstadoActores, Personaje } from '../actores/modelo';
import { fuerzaDeLosAvales } from '../campania/avales';
import type { DatosCampania, EstadoCampania } from '../campania';
import { dhondt, repartoSenado, type Votos } from '../comun/electoral';
import type { EstadoCongreso } from '../congreso';
import { aliados, type EstadoPartidos } from '../partidos';
import { aprobacion } from '../sociedad/aprobacion';
import { ServicioProvincias, type DatosJurisdicciones, type EstadoProvincias } from '../provincias';
import {
  desempeno, DIAS_BALOTAJE, DIAS_CIERRE_LISTAS, diaDeElecciones, esquemaCalibracionElecciones, oleadas, padronDe, participacionPorLista, primeraVuelta, puedeSerReelecto,
  votoBalotaje, votoPresidencial, type CalibracionElecciones, type CandidatoPresidencial, type Formula, type Mandato,
} from './modelo';

export interface ResultadoLegislativo {
  anio: number;
  /** National votes by party. */
  votos: Votos;
  /** Seats won, by district and party. */
  diputados: Record<string, Record<string, number>>;
  senado: Record<string, Record<string, number>>;
  /** Votes by district (10F); absent in older results. */
  distritos?: Record<string, Votos>;
}
export interface ResultadoPresidencial {
  anio: number;
  dia?: Day;
  vuelta: 1 | 2;
  votos: Votos;
  ganador: string | null;
  /** Votes by district, and who ran (10F); absent in older results. */
  distritos?: Record<string, Votos>;
  formulas?: { id: string; nombre: string; presidente: string; partido: string }[];
}

export interface EstadoElecciones {
  /** Share of the valid votes each party starts from in each district. */
  base: Record<string, Record<string, number>>;
  /** Historical calibrated games: duration of the elected term. Older saves default to four. */
  periodoPresidencial?: 4 | 6;
  calendarioHistorico?: CalendarioPresidencialHistorico;
  mandatos: Mandato[];
  /** Who announced they want to be President this year. */
  postulados: string[];
  formulas: Formula[];
  balotaje: { fecha: Day; finalistas: [string, string]; participacion: Record<string, Record<string, number>> } | null;
  /** Elected, waiting for 10 December. */
  electos: { legislativo: ResultadoLegislativo | null; formula: Formula | null; porcentaje: number };
  historial: { legislativas: ResultadoLegislativo[]; presidenciales: ResultadoPresidencial[] };
}

interface DatosCongreso {
  elecciones: { anio: number; votos: Record<string, Record<string, number>> }[];
}

const el = (estado: GameState) => estado.elecciones as EstadoElecciones;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const part = (estado: GameState) => estado.partidos as EstadoPartidos;
const padronHistorico=(estado:GameState,cal:CalibracionElecciones['padron'],poblacion:number)=>{
  const h=historicoDe(estado);
  if(!h?.contexto)return padronDe(cal,poblacion);
  const y=anioHistorico(estado,estado.meta.dia);
  return padronDe({...cal,sobre_poblacion:cal.sobre_poblacion*(y<1951?.5:1),participacion:cal.participacion*(y<1912?.55:1)},poblacion);
};
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
const CAUSA: Cause = { tipo: 'proceso', id: 'elecciones.dia' };

export const duracionPresidencial = (e:EstadoElecciones):number=>e.periodoPresidencial??4;
const anioPresidencial = (e: EstadoElecciones, anio: number) => {
  if(e.calendarioHistorico) return toYMD(e.calendarioHistorico.eleccion).y===anio;
  const ultimo = e.mandatos.at(-1);
  return !!ultimo && anio === ultimo.inicio + duracionPresidencial(e);
};

export function fechaPresidencial(estado:GameState,hoy:Day):Day {
  return el(estado)?.calendarioHistorico?.eleccion ?? diaDeElecciones(toYMD(hoy).y);
}
export function fechaLegislativa(estado:GameState,hoy:Day):Day|null {
  const y=toYMD(hoy).y;
  return y%2===1?diaDeElecciones(y):null;
}

/** How the Government is doing in the eyes of the country, or of a province, from −1 to 1. */
export function desempenoActual(ctx: { estado: GameState; contenido<T>(t: string): T }, provincia?: string): number {
  const a = aprobacion(ctx.estado, provincia ? { provincia } : {});
  return a === null ? 0 : desempeno(ctx.contenido<CalibracionElecciones>('elecciones.calibracion').opinion, a);
}

// ---------------------------------------------------------------- candidacies

/** CN arts. 89, 55 and 90: thirty years old, and not twice in a row already. (⚠ Born Argentine: assumed.) */
function reeleccionPermitida(estado:GameState,id:string,anio:number):boolean {
  const e=el(estado), h=historicoDe(estado);
  const reeleccion=efectoVigente(estado,'reeleccion');
  if(reeleccion){const n=reeleccion==='sin_reeleccion'?1:2;return !(e.mandatos.length>=n&&e.mandatos.slice(-n).every(m=>m.presidente===id||m.vicepresidente===id));}
  if(h?.contexto){
    const y=anioHistorico(estado,e.calendarioHistorico?.eleccion??fromYMD(anio,10,1));
    if(y<1994){
      if(y>=1949&&y<1956)return true; // Constitución de 1949: reelección sin el límite moderno.
      const previo=e.mandatos.at(-1);
      return !previo||previo.presidente!==id&&previo.vicepresidente!==id;
    }
  }
  if(h?.contexto||periodoReformado(estado)) return !(e.mandatos.length>=2&&e.mandatos.slice(-2).every(m=>m.presidente===id||m.vicepresidente===id));
  return puedeSerReelecto(e.mandatos,id,anio);
}
export function puedeSerPresidente(estado: GameState, id: string, anio: number): boolean {
  const p = per(estado)[id];
  const e=el(estado);
  if(e.calendarioHistorico?.transicion&&historicoDe(estado)?.congreso==='clausurado'&&e.mandatos.length===1&&e.mandatos[0]?.presidente===id)return false;
  return !!p?.activo && !condenadoFirme(estado, id) && anio - p.nacimiento >= (efectoVigente(estado,'edad')==='edad_treinta_cinco'?35:30) && reeleccionPermitida(estado,id,anio);
}

/** Political spaces that can present a formula: each coalition, and each national party outside one. */
function espacios(estado: GameState): { id: string; nombre: string; partidos: string[] }[] {
  const p = part(estado);
  return [
    ...Object.values(p.coaliciones).filter((c) => c.partidos.some((x) => p.partidos[x]?.ambito === 'nacional')).map((c) => ({ id: c.id, nombre: c.nombre, partidos: [...c.partidos] })),
    ...Object.values(p.partidos).filter((x) => !x.coalicion && x.ambito === 'nacional').map((x) => ({ id: x.id, nombre: x.nombre, partidos: [x.id] })),
  ].sort((a, b) => a.id.localeCompare(b.id));
}

/** The space a person would run for, if any. */
export function espacioDe(estado: GameState, id: string): string | null {
  const partido = per(estado)[id]?.partido;
  return (partido && espacios(estado).find((s) => s.partidos.includes(partido))?.id) || null;
}

/** 0..1: what a party contributes to its space's votes (districts weighed alike: it only compares partners). */
function aporte(estado: GameState, partido: string): number {
  const votos = (p: string) => Object.values(el(estado).base).reduce((s, d) => s + (d[p] ?? 0), 0);
  const total = aliados(part(estado), partido).reduce((s, p) => s + votos(p), 0);
  return total > 0 ? votos(partido) / total : 1;
}

/**
 * Support to head their space's formula: how known they are, the weight of their faction and leading the party
 * (as much as the party contributes to the coalition), being President. ⚠ A calibrar.
 */
function fuerzaInterna(estado: GameState, p: Personaje, desempenoGobierno: number): number {
  const partido = p.partido ? part(estado).partidos[p.partido] : undefined;
  const faccion = p.faccion ? partido?.facciones[p.faccion]?.peso ?? 0 : 0;
  const preside = estado.nucleo.actores[p.id]?.roles.includes('presidente');
  const peso = p.partido ? aporte(estado, p.partido) : 0;
  return 0.5 * (p.notoriedad / 100) + peso * (0.4 * faccion + (partido?.lider === p.id ? 0.2 : 0)) + (preside ? 0.3 + 0.3 * desempenoGobierno : 0);
}

const avales = (ctx: Lee, candidato: string): number => (ctx.estado.campania ? fuerzaDeLosAvales(ctx, candidato) : 0);

/** Those of a space who can head its formula, the strongest first; what they have gathered inside counts (12C). */
export function precandidatos(ctx: Lee, espacio: string, anio: number): { id: string; fuerza: number }[] {
  const s = espacios(ctx.estado).find((x) => x.id === espacio);
  const marcha = desempenoActual(ctx);
  return Object.values(per(ctx.estado))
    .filter((p) => p.partido && s?.partidos.includes(p.partido) && puedeSerPresidente(ctx.estado, p.id, anio))
    .map((p) => ({ id: p.id, fuerza: fuerzaInterna(ctx.estado, p, marcha) + avales(ctx, p.id) }))
    .sort((a, b) => b.fuerza - a.fuerza || a.id.localeCompare(b.id));
}

function oficializar(ctx: ProcessContext<EstadoElecciones>, anio: number): void {
  const e = ctx.propio;
  const ps = per(ctx.estado);
  const juega = (id: string) => ctx.estado.nucleo.actores[id]?.controlador === 'jugador';
  const usados = new Set<string>();
  e.formulas = [];
  for (const s of espacios(ctx.estado)) {
    const delEspacio = precandidatos(ctx, s.id, anio).map((x) => ps[x.id]!);
    const postulados = delEspacio.filter((p) => e.postulados.includes(p.id));
    // With nobody running, the space looks for its strongest figure (never a player who did not ask for it).
    const cabeza = (postulados.length > 0 ? postulados : delEspacio.filter((p) => !juega(p.id)))[0];
    if (!cabeza) continue;
    // ⚠ The running mate balances the formula (another party of the coalition, or another faction) and always accepts.
    const compañeros = delEspacio.filter((p) => p.id !== cabeza.id && !juega(p.id) && !usados.has(p.id));
    const vice = compañeros.find((p) => p.partido !== cabeza.partido) ?? compañeros.find((p) => p.faccion !== cabeza.faccion) ?? compañeros[0];
    if (!vice) continue;
    usados.add(cabeza.id).add(vice.id);
    e.formulas.push({ id: s.id, nombre: s.nombre, presidente: cabeza.id, vicepresidente: vice.id, partidos: s.partidos });
  }
  e.postulados = [];
  ctx.aplicar([{ op: 'hecho', tipo: 'candidaturas', etiquetas: [String(anio)], actores: e.formulas.map((f) => f.presidente), datos: { formulas: e.formulas.map((f) => f.id) }, importancia: 4 }], CAUSA);
  ctx.emitir('elecciones.candidaturas', { anio, formulas: e.formulas }, CAUSA);
}

// ---------------------------------------------------------------- election day

/** Key of what a campaign moves in the whole country (12C). */
export const PAIS = 'pais';
type Lee = Pick<SimContext, 'estado' | 'contenido'>;
/** What a candidate's campaign adds to their vote in a district, in logs (12C). It nears a cap: each rally is worth less than the last. */
export function empujeDeCampania(ctx: Lee, candidato: string, distrito: string): number {
  const mio = (ctx.estado.campania as EstadoCampania | undefined)?.empuje[candidato];
  if (!mio) return 0;
  const { tope } = ctx.contenido<DatosCampania>('campania.calibracion');
  const suave = (x: number, max: number) => x / (1 + Math.abs(x) / max);
  return suave(mio[distrito] ?? 0, tope.provincia) + suave(mio[PAIS] ?? 0, tope.pais);
}
/** The same votes, shared out again after the campaign. */
function conCampania(ctx: Lee, votos: Votos, formulas: Formula[], distrito: string): Votos {
  const peso = Object.fromEntries(formulas.map((f) => [f.id, votos[f.id]! * dexp(empujeDeCampania(ctx, f.presidente, distrito))]));
  const [antes, despues] = [votos, peso].map((v) => Object.values(v).reduce((s, x) => s + x, 0)) as [number, number];
  return despues === antes || despues === 0 ? votos : Object.fromEntries(Object.entries(peso).map(([k, v]) => [k, Math.round((v * antes) / despues)]));
}

/** What pushes each party's vote in a district, chance aside. */
function empujes(ctx: Pick<SimContext, 'estado' | 'contenido'>, distrito: string): Record<string, number> {
  const cal = ctx.contenido<CalibracionElecciones>('elecciones.calibracion').voto;
  const partidos = part(ctx.estado).partidos;
  const j = (ctx.estado.provincias as EstadoProvincias).jurisdicciones[distrito];
  const pres = titular(ctx.estado, 'presidente');
  const suPartido = pres ? per(ctx.estado)[pres]?.partido : null;
  const oficialismo = suPartido ? aliados(part(ctx.estado), suPartido) : [];
  const marcha = desempenoActual(ctx, distrito);
  return Object.fromEntries(
    Object.keys(el(ctx.estado).base[distrito]!).sort().map((id) => [
      id, (oficialismo.includes(id) ? cal.oficialismo * marcha : 0) + (cal.cohesion * (partidos[id]!.cohesion - partidos[id]!.cohesionBase)) / 100 + (j?.partido === id && j.gobernador ? cal.gobernador : 0),
    ]),
  );
}

/** Share of the valid votes each party would get in the country if the election were today, without the surprises of the day: what polls try to find out. */
export function intencionDeVoto(ctx: Pick<SimContext, 'estado' | 'contenido' | 'servicio'>): Record<string, number> {
  const cal = ctx.contenido<CalibracionElecciones>('elecciones.calibracion');
  const out: Record<string, number> = {};
  let total = 0;
  for (const j of ctx.servicio<ServicioProvincias>('provincias').todas()) {
    const base = el(ctx.estado).base[j.id];
    if (!base) continue;
    const { validos } = padronHistorico(ctx.estado,cal.padron,j.poblacion);
    total += validos;
    for (const [k, s] of Object.entries(participacionPorLista(base, Object.entries(empujes(ctx, j.id)).map(([partido, empuje]) => ({ partido, empuje }))))) out[k] = (out[k] ?? 0) + s * validos;
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v / total]));
}

/** Each formula's share (0..100) if people voted for President today, without the surprises of the day. */
export function siSeVotaraHoy(ctx: Pick<SimContext, 'estado' | 'contenido' | 'servicio'>): Votos {
  const e = el(ctx.estado);
  const cal = ctx.contenido<CalibracionElecciones>('elecciones.calibracion').presidencial;
  const ideas = ideologias(ctx.estado);
  const votos = e.balotaje
    ? contar(ctx, e.balotaje.participacion, (r, v) => votoBalotaje(cal, r, ideas, finalistasDe(ctx), v), finalistasDe(ctx).map((c) => c.formula)).votos
    : contar(ctx, Object.fromEntries(Object.entries(e.base).map(([id, base]) => [id, participacionPorLista(base, Object.entries(empujes(ctx, id)).map(([partido, empuje]) => ({ partido, empuje })))])),
        (r, v) => votoPresidencial(cal, r, ideas, candidatosDe(ctx, e.formulas), v), e.formulas).votos;
  const total = Object.values(votos).reduce((s, x) => s + x, 0);
  return Object.fromEntries(Object.entries(votos).map(([k, x]) => [k, (100 * x) / total]));
}
const finalistasDe = (ctx: Lee) => candidatosDe(ctx, el(ctx.estado).balotaje!.finalistas.map((id) => el(ctx.estado).formulas.find((f) => f.id === id)!)) as [CandidatoPresidencial, CandidatoPresidencial];

function votar(ctx: ProcessContext<EstadoElecciones>, anio: number, legislativa=true, presidencial=anioPresidencial(ctx.propio,anio)): void {
  const e = ctx.propio;
  const cal = ctx.contenido<CalibracionElecciones>('elecciones.calibracion');
  const prov = ctx.servicio<ServicioProvincias>('provincias');
  const marcha = desempenoActual(ctx);
  const ola = oleadas(cal.voto, Object.keys(part(ctx.estado).partidos).sort(), ctx.rngPropio);

  const participacion: Record<string, Record<string, number>> = {};
  const leg: ResultadoLegislativo = { anio, votos: {}, diputados: {}, senado: {}, distritos: {} };
  for (const j of prov.todas()) {
    const base = e.base[j.id];
    if (!base) continue;
    const listas = Object.entries(empujes(ctx, j.id)).map(([partido, x]) => ({ partido, empuje: x + ola[partido]! + ctx.rngPropio.normal(0, cal.voto.ruido_distrito) }));
    const reparto = participacionPorLista(base, listas);
    if(provinciaHistoricaDisponible(ctx.estado,ctx.hoy,j.id))participacion[j.id] = reparto;
    const padron = padronHistorico(ctx.estado,cal.padron,j.poblacion);
    const votos = Object.fromEntries(Object.entries(reparto).map(([k, s]) => [k, Math.round(s * padron.validos)]));
    leg.distritos![j.id] = votos;
    for (const [k, v] of Object.entries(votos)) leg.votos[k] = (leg.votos[k] ?? 0) + v;
    const vencen=historicoDe(ctx.estado)?Object.values((ctx.estado.congreso as EstadoCongreso).bancas).filter(b=>b.distrito===j.id&&b.fin<=fromYMD(anio,12,10)):null;
    const bancas = vencen?vencen.filter(b=>b.camara==='diputados').length:prov.diputadosQueRenueva(j.id, anio);
    // Ley 19.945 art. 160: 3 % of the electoral roll, not of the votes.
    if (bancas > 0) leg.diputados[j.id] = dhondt(votos, bancas, 0, 0.03 * padron.electores);
    const senadores=vencen?vencen.filter(b=>b.camara==='senado').length:prov.eligeSenadores(j.id,anio)?3:0;
    if (senadores>0) leg.senado[j.id] = senadores===3?repartoSenado(votos):senadores===2?{[Object.entries(repartoSenado(votos))[0]![0]]:2}:dhondt(votos,senadores,0,0);
    if(legislativa) for (const k of Object.keys(base)) base[k] = cal.voto.memoria * base[k]! + (1 - cal.voto.memoria) * (reparto[k] ?? 0);
  }
  if(legislativa){
  e.electos.legislativo = leg;
  e.historial.legislativas.push(leg);
  const total = (camara: Record<string, Record<string, number>>) => {
    const out: Record<string, number> = {};
    for (const d of Object.values(camara)) for (const [k, n] of Object.entries(d)) if (n > 0) out[k] = (out[k] ?? 0) + n;
    return out;
  };
  const datos = { anio, votos: leg.votos, diputados: total(leg.diputados), senado: total(leg.senado), desempeno: Math.round(marcha * 100) / 100 };
  ctx.aplicar([{ op: 'hecho', tipo: 'elecciones_legislativas', etiquetas: [String(anio)], datos, importancia: 5 }], CAUSA);
  ctx.emitir('elecciones.legislativas', datos, CAUSA);

  }
  if (!presidencial || e.formulas.length === 0) return;
  const { votos, distritos } = contar(ctx, participacion, (r, validos) => votoPresidencial(cal.presidencial, r, ideologias(ctx.estado), candidatosDe(ctx, e.formulas), validos), e.formulas);
  const yReal=anioHistorico(ctx.estado,ctx.hoy);
  const indirecta=!!historicoDe(ctx.estado)?.contexto&&yReal<1994&&!(yReal>=1973&&yReal<1976);
  const r = indirecta ? {ganador:Object.entries(votos).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]![0]} : primeraVuelta(votos,efectoVigente(ctx.estado,'balotaje')==='balotaje_mayoria');
  if ('ganador' in r) {
    proclamar(ctx, { anio, vuelta: 1, votos, ganador: r.ganador, distritos });
    return;
  }
  e.balotaje = { fecha: ctx.hoy + DIAS_BALOTAJE, finalistas: r.balotaje, participacion };
  informar(ctx, { anio, vuelta: 1, votos, ganador: null, distritos });
}

const ideologias = (estado: GameState) => Object.fromEntries(Object.values(part(estado).partidos).map((p) => [p.id, p.ideologia]));

function candidatosDe(ctx: Lee, formulas: Formula[]): CandidatoPresidencial[] {
  const pres = titular(ctx.estado, 'presidente');
  const partido = pres ? per(ctx.estado)[pres]?.partido : null;
  const marcha = desempenoActual(ctx);
  return formulas.map((formula) => {
    const p = per(ctx.estado)[formula.presidente]!;
    return { formula, ideologia: p.ideologia, notoriedad: p.notoriedad, desempeno: partido && formula.partidos.includes(partido) ? marcha : 0 };
  });
}

function contar(ctx: Pick<SimContext, 'estado' | 'contenido' | 'servicio'>, participacion: Record<string, Record<string, number>>, f: (r: Record<string, number>, validos: number) => Votos, formulas: Formula[]): { votos: Votos; distritos: Record<string, Votos> } {
  const cal = ctx.contenido<CalibracionElecciones>('elecciones.calibracion');
  const prov = ctx.servicio<ServicioProvincias>('provincias');
  const votos: Votos = {};
  const distritos: Record<string, Votos> = {};
  for (const [id, r] of Object.entries(participacion)) {
    distritos[id] = conCampania(ctx, f(r, padronHistorico(ctx.estado,cal.padron,prov.get(id).poblacion).validos), formulas, id);
    for (const [k, v] of Object.entries(distritos[id]!)) votos[k] = (votos[k] ?? 0) + v;
  }
  return { votos, distritos };
}

function segundaVuelta(ctx: ProcessContext<EstadoElecciones>): void {
  const e = ctx.propio;
  const b = e.balotaje!;
  const cal = ctx.contenido<CalibracionElecciones>('elecciones.calibracion');
  const finalistas = finalistasDe(ctx);
  const { votos, distritos } = contar(ctx, b.participacion, (r, validos) => votoBalotaje(cal.presidencial, r, ideologias(ctx.estado), finalistas, validos), finalistas.map((c) => c.formula));
  e.balotaje = null;
  // Ley 19.945 art. 151: whoever gets more affirmative votes.
  const [x, y] = b.finalistas;
  proclamar(ctx, { anio: toYMD(ctx.hoy).y, vuelta: 2, votos, ganador: votos[x]! >= votos[y]! ? x : y, distritos });
}

function informar(ctx: ProcessContext<EstadoElecciones>, { distritos, ...r }: ResultadoPresidencial): void {
  // The detail stays in the results; the history and the signal carry the totals.
  ctx.propio.historial.presidenciales.push({ ...r, ...(ctx.propio.calendarioHistorico?{dia:ctx.hoy}:{}), distritos: distritos!, formulas: ctx.propio.formulas.map((f) => ({ id: f.id, nombre: f.nombre, presidente: f.presidente, partido: f.partidos[0] ?? f.id })) });
  ctx.aplicar(
    [{ op: 'hecho', tipo: 'elecciones_presidenciales', etiquetas: [String(r.anio), `vuelta:${r.vuelta}`], actores: ctx.propio.formulas.map((f) => f.presidente), datos: { ...r }, importancia: 5 }],
    CAUSA,
  );
  ctx.emitir('elecciones.presidencial', { ...r, formulas: ctx.propio.formulas }, CAUSA);
}

function proclamar(ctx: ProcessContext<EstadoElecciones>, r: ResultadoPresidencial & { ganador: string }): void {
  const e = ctx.propio;
  const { votos, ganador } = r;
  e.electos.formula = e.formulas.find((f) => f.id === ganador)!;
  e.electos.porcentaje = (100 * votos[ganador]!) / Object.values(votos).reduce((s, v) => s + v, 0);
  informar(ctx, r);
}

// ---------------------------------------------------------------- 10 December

function recambio(ctx: ProcessContext<EstadoElecciones>, anio: number, legislativoHoy=true, formulaHoy=true): void {
  const e = ctx.propio;
  const legislativo=legislativoHoy?e.electos.legislativo:null, formula=formulaHoy?e.electos.formula:null, porcentaje=e.electos.porcentaje;
  const anterior = titular(ctx.estado, 'presidente');
  const efectos: Effect[] = [];
  if (legislativo) efectos.push({ op: 'renovar_camaras', anio, diputados: legislativo.diputados, senado: legislativo.senado });
  if (formula) efectos.push({ op: 'asumir_formula', presidente: formula.presidente, vicepresidente: formula.vicepresidente, porcentaje });
  e.electos = { legislativo: legislativoHoy?null:e.electos.legislativo, formula:formulaHoy?null:e.electos.formula, porcentaje:formulaHoy?0:porcentaje };
  ctx.aplicar(efectos, CAUSA);
  if (formula) {
    e.mandatos.push({ inicio: anio, presidente: formula.presidente, vicepresidente: formula.vicepresidente });
    e.formulas = [];
    if(periodoReformado(ctx.estado))e.periodoPresidencial=periodoReformado(ctx.estado)!;
    if(e.calendarioHistorico){
      e.calendarioHistorico=calendarioSiguiente(ctx.estado,ctx.hoy);
      e.periodoPresidencial=periodoReformado(ctx.estado)??marcoHistorico(diaHistorico(ctx.estado,ctx.hoy)).periodo;
    }
  }
  ctx.emitir('elecciones.recambio', { anio, presidente: formula?.presidente ?? null, anterior }, CAUSA);
}

// ---------------------------------------------------------------- system

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'elecciones.postularse',
    sistema: 'elecciones',
    nombre: 'Postularse a presidente',
    descripcion:
      'En el año de la elección, hasta 60 días antes (Ley 19.945 art. 60). Cada coalición o partido nacional lleva una sola fórmula: si hay varios postulados, la encabeza el de más peso interno. Nadie puede ser elegido para una tercera fórmula seguida (CN art. 90).',
    roles: ['*'],
    etiquetas: ['electoral'],
    parametros: z.object({}).strict(),
    disponible(ctx, actor) {
      const e = el(ctx.estado);
      const anio = toYMD(fechaPresidencial(ctx.estado,ctx.hoy)).y;
      const motivos: string[] = [];
      const fecha=fechaPresidencial(ctx.estado,ctx.hoy);
      if(e.calendarioHistorico&&ctx.hoy<fecha-365) motivos.push('La elección presidencial todavía no está dentro del período de candidaturas.');
      else if (!anioPresidencial(e, anio)&&!e.calendarioHistorico) motivos.push(`No hay elección presidencial este año: la próxima es en ${(e.mandatos.at(-1)?.inicio ?? anio) + duracionPresidencial(e)}`);
      else if (ctx.hoy >= fecha - DIAS_CIERRE_LISTAS) motivos.push('Ya cerró el plazo para registrar candidaturas (Ley 19.945 art. 60)');
      if (e.postulados.includes(actor.id)) motivos.push('Ya se postuló');
      const p = per(ctx.estado)[actor.id];
      if (!p?.partido || !espacios(ctx.estado).some((s) => s.partidos.includes(p.partido!))) motivos.push('Necesita un partido nacional, o uno que integre una coalición nacional');
      if (!reeleccionPermitida(ctx.estado,actor.id,anio)) motivos.push(historicoDe(ctx.estado)?.contexto ? 'No puede integrar otra fórmula consecutiva según el régimen electoral del escenario.' : 'Ya fue parte de dos fórmulas seguidas: debe esperar un período (CN-090)');
      else if (!puedeSerPresidente(ctx.estado, actor.id, anio)) motivos.push('No reúne los requisitos para ser presidente (CN-089)');
      return motivos;
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['electoral'] }),
    ejecutar: (_ctx, actor) => [
      { op: 'postular', personaje: actor.id },
      { op: 'hecho', tipo: 'postulacion', actores: [actor.id], importancia: 3 },
    ],
    ia: {
      candidatos(ctx, actor) {
        const anio = toYMD(fechaPresidencial(ctx.estado,ctx.hoy)).y;
        const faltan = fechaPresidencial(ctx.estado,ctx.hoy) - ctx.hoy;
        if ((!el(ctx.estado).calendarioHistorico&&!anioPresidencial(el(ctx.estado), anio)) || faltan > 180 || faltan <= DIAS_CIERRE_LISTAS) return [];
        const p = per(ctx.estado)[actor.id];
        if (!p) return [];
        const f = fuerzaInterna(ctx.estado, p, desempenoActual(ctx));
        // Nobody runs to lose badly inside their own space.
        return f < 0.5 ? [] : [{ params: {}, aportes: { ascenso: 0.8, reeleccion: actor.roles.includes('presidente') ? 0.8 : 0, liderazgo_partido: clamp(f - 0.4, 0, 0.5), imagen: 0.2, estabilidad: -0.1 } }];
      },
    },
  },
];

/** Each district's starting point: the scenario's last two elections, the most recent one weighing more. */
function baseInicial(escenario: Scenario, contenido: ContentBundle): Record<string, Record<string, number>> {
  const datos = escenario.datos.congreso as DatosCongreso | undefined;
  const base: Record<string, Record<string, number>> = {};
  if (!datos) return base;
  const prov = new ServicioProvincias(contenido['provincias.jurisdicciones'] as DatosJurisdicciones);
  const ultimas = [...datos.elecciones].sort((a, b) => b.anio - a.anio).slice(0, 2);
  const pesos = ultimas.length === 2 ? [0.65, 0.35] : [1];
  for (const j of prov.todas()) {
    const b: Record<string, number> = {};
    ultimas.forEach((x, i) => {
      for (const [p, v] of Object.entries(x.votos[j.id] ?? x.votos[j.region] ?? {})) b[p] = (b[p] ?? 0) + pesos[i]! * v;
    });
    base[j.id] = b;
  }
  return base;
}

export const sistemaElecciones: SystemDef<EstadoElecciones> = {
  id: 'elecciones',
  version: 2,
  // Etapa 7A: what people compare the Government with belongs to `sociedad`.
  migraciones: { 1: (viejo) => { const { referencia: _, ...resto } = viejo as EstadoElecciones & { referencia: unknown }; return resto; } },
  dependeDe: ['congreso', 'ejecutivo', 'partidos', 'provincias', 'actores', 'calendario'],
  contenido: [{ tipo: 'elecciones.calibracion', archivo: 'elecciones/calibracion.yaml', esquema: () => esquemaCalibracionElecciones() }],
  acciones: ACCIONES,
  tiposEfecto: [
    {
      op: 'postular',
      esquema: () => z.object({ op: z.literal('postular'), personaje: z.string() }).strict(),
      verificar(e, rt) {
        if (!rt.state.nucleo.actores[e.personaje as string]) throw new EffectError(`postular: actor inexistente "${String(e.personaje)}"`);
      },
      aplicar(e, causa, rt) {
        el(rt.state).postulados.push(e.personaje as string);
        rt.bus.emit({ nombre: 'elecciones.postulacion', datos: { personaje: e.personaje }, dia: rt.today, causa });
      },
    },
  ],

  estadoInicial({ escenario, contenido, fechaInicio }) {
    const personajes = (escenario.datos.actores as { personajes: { id: string; cargos: string[] }[] } | undefined)?.personajes ?? [];
    const con = (cargo: string) => personajes.find((p) => p.cargos.includes(cargo))?.id;
    const [presidente, vicepresidente] = [con('presidente'), con('vicepresidente')];
    const { y, m, d } = toYMD(fechaInicio);
    // Terms start on 10 December every four years, counting from 2027 (CN arts. 90 and 91).
    const ultimo = m === 12 && d >= 10 ? y : y - 1;
    const inicio = ultimo - ((((ultimo - 2027) % 4) + 4) % 4);
    const h=escenario.parametros.historico as import('../../core/regimen').RegimenHistorico|undefined;
    const anioReal=Number(h?.desde.slice(0,4)??2027);
    const periodoPresidencial:4|6=anioReal<1994&&!(anioReal>=1973&&anioReal<1976)?6:4;
    return {
      ...(h?.contexto?{periodoPresidencial,calendarioHistorico:calendarioMandato(h,fechaInicio)}:{}),
      base: baseInicial(escenario, contenido), mandatos: presidente && vicepresidente ? [{ inicio, presidente, vicepresidente }] : [], postulados: [], formulas: [],
      balotaje: null, electos: { legislativo: null, formula: null, porcentaje: 0 }, historial: { legislativas: [], presidenciales: [] },
    };
  },

  procesos: [
    {
      id: 'elecciones.dia',
      fase: 'instituciones',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        if (dictaduraVigente(ctx.estado, ctx.hoy)) return;
        const e = ctx.propio;
        if (Object.keys((ctx.estado.congreso as EstadoCongreso | undefined)?.bancas ?? {}).length === 0) return;
        const { y, m, d } = toYMD(ctx.hoy);
        const h=historicoDe(ctx.estado);
        if(h?.contexto){
          e.calendarioHistorico??=calendarioMandato(h,ctx.estado.meta.fechaInicio);
          const consejo=(ctx.estado.modos as {consejo?:{retorno:Day;completado:boolean}})?.consejo;
          if(h.congreso==='clausurado'&&consejo&&ctx.hoy>=consejo.retorno&&!e.calendarioHistorico.transicion&&e.mandatos.length===1){
            e.calendarioHistorico=calendarioSiguiente(ctx.estado,ctx.hoy,true);
          }
          let c=e.calendarioHistorico;
          // Older saves may have passed the new calendar; a special election restores continuity.
          if(ctx.hoy>c.asuncion&&!e.electos.formula){c=e.calendarioHistorico=calendarioSiguiente(ctx.estado,ctx.hoy,true);}
          if(e.balotaje&&ctx.hoy>=e.balotaje.fecha)segundaVuelta(ctx);
          const legHoy=m===12&&d===10&&!!e.electos.legislativo;
          const presHoy=ctx.hoy>=c.asuncion&&!!e.electos.formula;
          if(legHoy||presHoy)recambio(ctx,y,legHoy,presHoy);
          c=e.calendarioHistorico;
          if(ctx.hoy===c.eleccion-DIAS_CIERRE_LISTAS)oficializar(ctx,toYMD(c.eleccion).y);
          const legVoto=y%2===1&&ctx.hoy===diaDeElecciones(y),presVoto=ctx.hoy===c.eleccion;
          if(legVoto||presVoto)votar(ctx,y,legVoto,presVoto);
          return;
        }
        if (m === 12 && d === 10 && (e.electos.legislativo || e.electos.formula)) recambio(ctx, y);
        if (e.balotaje && ctx.hoy >= e.balotaje.fecha) segundaVuelta(ctx);
        if (y % 2 === 0) return; // national elections are held in odd years
        const eleccion = diaDeElecciones(y);
        if (anioPresidencial(e, y) && ctx.hoy === eleccion - DIAS_CIERRE_LISTAS) oficializar(ctx, y);
        if (ctx.hoy === eleccion) votar(ctx, y);
      },
    },
  ],
};

export * from './modelo';
