/**
 * What a government says and what it does (Etapa 13B, D-100). Every measure a
 * President or a governor takes leaves its mark on the five axes of ideas
 * (D-021): laws bring their own orientation; what is done without a law is
 * read in content/doctrina. The mean of the recent marks is the effective
 * ideology. When it goes far from the declared one, those who shared the
 * betrayed idea say so, and remember it.
 *
 * Signals: doctrina.contradiccion.
 */
import { fechaTexto } from '../../core/regimen';
import { z } from 'zod';
import { roleMatches } from '../../core/actors';
import { type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { SignalHandler, SimContext, SystemDef } from '../../core/system';
import type { EstadoActores } from '../actores';
import { EJES, esquemaIdeologiaParcial, POLOS, type Eje, type Ideologia } from '../comun/ideologia';
import type { EstadoCongreso } from '../congreso';
import { factorDificultad } from '../dificultad';

const ROLES = ['presidente', 'gobernador:*'];
const MAX_MEDIDAS = 12;

export interface MedidaRegistrada { dia: Day; accion: string; titulo: string; orientacion: Partial<Ideologia> }
export interface Huella {
  /** Weighted sum of the orientations, and their weights, per axis: what fades with time is both. */
  suma: Partial<Record<Eje, number>>;
  peso: Partial<Record<Eje, number>>;
  /** Newest last. */
  medidas: MedidaRegistrada[];
  /** Axis → last day it was reproached. */
  reproches: Partial<Record<Eje, Day>>;
}
export interface EstadoDoctrina { huellas: Record<string, Huella> }

const condicion = z.object({ param: z.string(), igual: z.union([z.boolean(), z.number(), z.string()]).optional(), mayor: z.number().optional(), menor: z.number().optional() }).strict();
export const esquemaDoctrina = () =>
  z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      olvido_mensual: z.number().min(0).max(1),
      minimo_de_medidas: z.number().positive(),
      contradiccion: z.number().min(0).max(200),
      espera: z.number().int().positive(),
      enojo: z.number().min(0),
      medidas: z.array(
        z
          .object({
            accion: z.string(),
            si: condicion.optional(),
            orientacion: esquemaIdeologiaParcial,
            propuesta: z.object({ texto: z.string().min(1), params: z.record(z.string(), z.unknown()) }).strict().optional(),
          })
          .strict(),
      ),
    })
    .strict();
export type DatosDoctrina = z.infer<ReturnType<typeof esquemaDoctrina>>;
type Regla = DatosDoctrina['medidas'][number];

const datos = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosDoctrina>('doctrina.medidas');
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const CAUSA: Cause = { tipo: 'proceso', id: 'doctrina.mes' };

/** Whether a rule is about these parameters. */
export function cumple(regla: Regla, params: unknown): boolean {
  if (!regla.si) return true;
  const v = (params as Record<string, unknown> | null)?.[regla.si.param];
  if (regla.si.igual !== undefined) return v === regla.si.igual;
  if (typeof v !== 'number') return false;
  return (regla.si.mayor === undefined || v > regla.si.mayor) && (regla.si.menor === undefined || v < regla.si.menor);
}

/** −100..100 on each axis with enough measures behind it; the rest is unknown. */
export function ideologiaEfectiva(h: Huella | undefined, minimo: number): Partial<Ideologia> {
  const out: Partial<Ideologia> = {};
  for (const e of EJES) if (h && (h.peso[e] ?? 0) >= minimo) out[e] = clamp(h.suma[e]! / h.peso[e]!, -100, 100);
  return out;
}

/** The marks of a measure: the laws it sent (not appointments: those carry the ideas of the person named), or what content says it means. */
function huellasDe(ctx: SimContext, accion: string, actor: string, params: unknown): { titulo: string; orientacion: Partial<Ideologia> }[] {
  const propios = Object.values((ctx.estado.congreso as EstadoCongreso | undefined)?.proyectos ?? {}).filter((p) => p.tipo === 'ley' && p.autor === actor && p.presentado === ctx.hoy && p.partes.some((x) => x.accion === accion));
  if (propios.length > 0) return propios.flatMap((p) => p.partes.filter((x) => Object.keys(x.orientacion).length > 0).map((x) => ({ titulo: x.titulo, orientacion: x.orientacion })));
  const regla = datos(ctx).medidas.find((r) => r.accion === accion && cumple(r, params));
  return regla && Object.keys(regla.orientacion).length > 0 ? [{ titulo: ctx.acciones().find((a) => a.id === accion)?.nombre ?? accion, orientacion: regla.orientacion }] : [];
}

const alActuar: SignalHandler = (s, ctx) => {
  const { accion, actor, parametros } = s.datos as { accion: string; actor: string; parametros?: unknown };
  const a = ctx.estado.nucleo.actores[actor];
  if (!a || !ROLES.some((r) => a.roles.some((x) => roleMatches(r, x)))) return;
  const marcas = huellasDe(ctx, accion, actor, parametros);
  if (marcas.length === 0) return;
  const h = ((ctx.estado.doctrina as EstadoDoctrina).huellas[actor] ??= { suma: {}, peso: {}, medidas: [], reproches: {} });
  for (const m of marcas) {
    for (const [e, v] of Object.entries(m.orientacion) as [Eje, number][]) {
      h.suma[e] = (h.suma[e] ?? 0) + v;
      h.peso[e] = (h.peso[e] ?? 0) + 1;
    }
    h.medidas.push({ dia: ctx.hoy, accion, titulo: m.titulo, orientacion: { ...m.orientacion } });
  }
  if (h.medidas.length > MAX_MEDIDAS) h.medidas.splice(0, h.medidas.length - MAX_MEDIDAS);
};

/** The axes where what is done goes the other way from what is said, and far: going further the same way is not a contradiction. */
export function contradicciones(ctx: Pick<SimContext, 'estado' | 'contenido'>, actor: string): { eje: Eje; declarada: number; efectiva: number }[] {
  const d = datos(ctx);
  const p = per(ctx.estado)[actor];
  if (!p) return [];
  const efectiva = ideologiaEfectiva((ctx.estado.doctrina as EstadoDoctrina).huellas[actor], d.minimo_de_medidas);
  return (Object.entries(efectiva) as [Eje, number][]).filter(([e, v]) => Math.sign(v) !== Math.sign(p.ideologia[e]) && Math.abs(v - p.ideologia[e]) >= d.contradiccion * factorDificultad(ctx.estado, 'tolerancia')).map(([eje, efectiva]) => ({ eje, declarada: p.ideologia[eje], efectiva }));
}
const polo = (eje: Eje, v: number) => POLOS[eje][v < 0 ? 0 : 1];

function mes(ctx: SimContext & { propio: EstadoDoctrina }): void {
  const d = datos(ctx);
  for (const h of Object.values(ctx.propio.huellas)) {
    for (const e of EJES) {
      if (h.suma[e] !== undefined) h.suma[e]! *= 1 - d.olvido_mensual;
      if (h.peso[e] !== undefined) h.peso[e]! *= 1 - d.olvido_mensual;
    }
  }
  for (const [actor, h] of Object.entries(ctx.propio.huellas)) {
    const yo = per(ctx.estado)[actor];
    if (!yo?.activo) continue;
    for (const c of contradicciones(ctx, actor)) {
      if (ctx.hoy - (h.reproches[c.eje] ?? -Infinity) < d.espera) continue;
      h.reproches[c.eje] = ctx.hoy;
      const lo = h.medidas.filter((m) => m.orientacion[c.eje] !== undefined && Math.sign(m.orientacion[c.eje]!) === Math.sign(c.efectiva)).map((m) => m.titulo);
      const dijo = polo(c.eje, c.declarada);
      const hizo = polo(c.eje, c.efectiva);
      // Who shared the betrayed idea: their own party first, and anybody who holds it firmly.
      const ofendidos = Object.values(per(ctx.estado)).filter((p) => p.activo && p.id !== actor && Math.sign(p.ideologia[c.eje]) === Math.sign(c.declarada) && (p.partido === yo.partido ? Math.abs(p.ideologia[c.eje]) >= 15 : Math.abs(p.ideologia[c.eje]) >= 45));
      const efectos: Effect[] = ofendidos.map((p) => ({
        op: 'relacion', de: p.id, hacia: actor, valor: -Math.round(d.enojo * Math.min(1, Math.abs(p.ideologia[c.eje]) / 60)), texto: `Dijo «${dijo}» e hizo «${hizo}»`, dias: 540,
      }));
      efectos.push({ op: 'hecho', tipo: 'contradiccion_ideologica', etiquetas: [c.eje], actores: [actor], datos: { eje: c.eje, dijo, hizo, medidas: [...new Set(lo)].slice(-3) }, importancia: 3 });
      ctx.aplicar(efectos, CAUSA);
      ctx.emitir('doctrina.contradiccion', { quien: actor, eje: c.eje, dijo, hizo, medidas: [...new Set(lo)].slice(-3), ofendidos: ofendidos.length, desde: fechaTexto(ctx.estado, h.medidas.find((m) => lo.includes(m.titulo))?.dia ?? ctx.hoy) }, CAUSA);
    }
  }
}

export const sistemaDoctrina: SystemDef<EstadoDoctrina> = {
  id: 'doctrina',
  version: 1,
  dependeDe: ['actores', 'congreso'],
  contenido: [{ tipo: 'doctrina.medidas', archivo: 'doctrina/medidas.yaml', esquema: () => esquemaDoctrina() }],
  estadoInicial: () => ({ huellas: {} }),
  suscripciones: { 'nucleo.accionEjecutada': alActuar },
  procesos: [{ id: 'doctrina.mes', fase: 'cierre', frecuencia: { tipo: 'mensual', dia: 1 }, ejecutar: (ctx) => mes(ctx as never) }],
};
