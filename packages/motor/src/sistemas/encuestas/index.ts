/**
 * Sistema `encuestas` (Etapa 7A, D-010, D-055): what anyone can know about
 * public opinion. Fictional pollsters ask a sample, so each figure has a margin
 * of error, and each house leans a little. Near an election nothing can be
 * published (Ley 26.215 art. 44 quáter). The President can commission one.
 *
 * Signals: encuestas.publicada, encuestas.privada.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp, dsqrt } from '../../core/dmath';
import { EffectError } from '../../core/effects';
import type { Rng } from '../../core/rng';
import type { GameState } from '../../core/state';
import type { ProcessContext, SystemDef } from '../../core/system';
import type { EstadoActores } from '../actores/modelo';
import { fechaPresidencial, diaDeElecciones, intencionDeVoto, type EstadoElecciones } from '../elecciones';
import type { EstadoPoblacion } from '../poblacion';
import { aprobacion } from '../sociedad';

export function esquemaEncuestadoras(h: { id: z.ZodType<string> }) {
  return z
    .object({
      encuestadoras: z
        .array(
          z
            .object({
              id: h.id, nombre: z.string().min(1), descripcion: z.string().optional(),
              muestra: z.number().int().min(100),
              /** Points it adds to a President of the market, and takes from one of the State (economic axis at ±100). ⚠ */
              sesgo_mercado: z.number().min(-10).max(10),
              /** Day of the month it publishes. */
              dia: z.number().int().min(1).max(28),
              cada_meses: z.number().int().min(1).max(6),
            })
            .strict(),
        )
        .min(1),
      privada: z.object({ muestra_por_provincia: z.number().int().min(50), dias: z.number().int().min(1) }).strict(),
      /** Days before an election in which nothing can be published (Ley 26.215 art. 44 quáter). */
      veda_dias: z.number().int().min(0),
    })
    .strict();
}
export type DatosEncuestadoras = z.infer<ReturnType<typeof esquemaEncuestadoras>>;

export interface Encuesta {
  encuestadora: string;
  dia: Day;
  muestra: number;
  /** Approval of the President (%), with its margin of error at 95 % of confidence. */
  aprobacion: number;
  margen: number;
  porEstrato: Record<string, number>;
  /** In election years: vote by party (%). */
  intencion: Record<string, number> | null;
}
export interface EncuestaPrivada {
  dia: Day;
  aprobacion: Record<string, number>;
  margen: number;
}
export interface EstadoEncuestas {
  publicadas: Encuesta[];
  /** Being carried out for the President; null if none. */
  encargada: { lista: Day } | null;
  privadas: EncuestaPrivada[];
  /** What everybody believes: the mean of each pollster's last figure. */
  percibida: number | null;
}

const CAUSA: Cause = { tipo: 'proceso', id: 'encuestas.publicar' };
const datos = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosEncuestadoras>('encuestas.encuestadoras');
const uno = (x: number) => Math.round(x * 10) / 10;

/** A share (0..100) as a sample of `n` people sees it. */
export const sondear = (real: number, n: number, rng: Rng, sesgo = 0): number => uno(clamp(real + sesgo + 100 * dsqrt(((real / 100) * (1 - real / 100)) / n) * rng.normal(), 0, 100));
/** Margin of error (points) of a sample at 95 % of confidence, in the worst case. */
export const margenDeError = (n: number): number => uno(98 / dsqrt(n));

/** Whether an election is too close to publish polls. */
export function enVeda(estado: GameState, hoy: Day, dias: number): boolean {
  const { y } = toYMD(hoy);
  const fechas = [...(y % 2 === 1 ? [diaDeElecciones(y)] : []), ...((estado.elecciones as EstadoElecciones|undefined)?.calendarioHistorico?[fechaPresidencial(estado,hoy)]:[]), (estado.elecciones as EstadoElecciones | undefined)?.balotaje?.fecha];
  return fechas.some((f) => f !== undefined && hoy <= f && hoy >= f - dias);
}

function encuestar(ctx: ProcessContext<EstadoEncuestas>, casa: DatosEncuestadoras['encuestadoras'][number]): void {
  const { estado } = ctx;
  const pres = Object.values(estado.nucleo.actores).find((a) => a.roles.includes('presidente'))?.id;
  const economia = pres ? (estado.actores as EstadoActores).personajes[pres]?.ideologia.economia ?? 0 : 0;
  const sesgo = (casa.sesgo_mercado * economia) / 100;
  const real = aprobacion(estado);
  if (real === null) return;
  const gente = estado.poblacion as EstadoPoblacion;
  const personas = (e?: string) => Object.values(gente.jurisdicciones).reduce((s, j) => s + (e ? j.estratos[e]?.personas ?? 0 : Object.values(j.estratos).reduce((a, x) => a + x.personas, 0)), 0);
  const total = personas();
  const calendario=(estado.elecciones as EstadoElecciones|undefined)?.calendarioHistorico;
  const intencion = (calendario?ctx.hoy>=calendario.eleccion-365&&ctx.hoy<calendario.eleccion:toYMD(ctx.hoy).y % 2 === 1 && ctx.hoy < diaDeElecciones(toYMD(ctx.hoy).y)) ? intencionDeVoto(ctx) : null;
  const e: Encuesta = {
    encuestadora: casa.id, dia: ctx.hoy, muestra: casa.muestra, aprobacion: sondear(real, casa.muestra, ctx.rngPropio, sesgo), margen: margenDeError(casa.muestra),
    porEstrato: Object.fromEntries(gente.estratos.map((x) => [x.id, sondear(aprobacion(estado, { estrato: x.id })!, Math.max(30, (casa.muestra * personas(x.id)) / total), ctx.rngPropio, sesgo)])),
    intencion: intencion && Object.fromEntries(Object.entries(intencion).map(([k, v]) => [k, sondear(100 * v, casa.muestra, ctx.rngPropio)])),
  };
  ctx.propio.publicadas.push(e);
  if (ctx.propio.publicadas.length > 120) ctx.propio.publicadas.shift();
  const ultimas = datos(ctx).encuestadoras.flatMap((c) => ctx.propio.publicadas.filter((x) => x.encuestadora === c.id).at(-1) ?? []);
  ctx.propio.percibida = uno(ultimas.reduce((s, x) => s + x.aprobacion, 0) / ultimas.length);
  ctx.aplicar([{ op: 'hecho', tipo: 'encuesta', etiquetas: [casa.id], datos: { aprobacion: e.aprobacion, margen: e.margen }, importancia: 1 }], CAUSA);
  ctx.emitir('encuestas.publicada', { encuestadora: casa.nombre, aprobacion: e.aprobacion, margen: e.margen, intencion: e.intencion }, CAUSA);
}

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'encuestas.encargar',
    sistema: 'encuestas',
    nombre: 'Encargar una encuesta propia',
    descripcion: 'Una muestra grande en cada provincia, para uso interno: más precisa que las que se publican y con el detalle por distrito. Tarda unas semanas, y cuando llega ya es una foto vieja.',
    roles: ['presidente'],
    etiquetas: ['opinion'],
    parametros: z.object({}).strict(),
    disponible: (ctx) => ((ctx.estado.encuestas as EstadoEncuestas).encargada ? ['Ya hay una encuesta en marcha'] : []),
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['opinion'] }),
    ejecutar: (ctx) => [{ op: 'encargar_encuesta', lista: ctx.hoy + datos(ctx).privada.dias }],
  },
];

export const sistemaEncuestas: SystemDef<EstadoEncuestas> = {
  id: 'encuestas',
  version: 1,
  dependeDe: ['sociedad', 'elecciones', 'poblacion', 'actores'],
  contenido: [{ tipo: 'encuestas.encuestadoras', archivo: 'encuestas/encuestadoras.yaml', esquema: esquemaEncuestadoras }],
  variables: [{ ruta: 'encuestas.percibida', tipo: 'numero', escribible: false, min: 0, max: 100, descripcion: 'Aprobación según el promedio de las últimas encuestas' }],
  acciones: ACCIONES,
  tiposEfecto: [
    {
      op: 'encargar_encuesta',
      esquema: () => z.object({ op: z.literal('encargar_encuesta'), lista: z.number().int() }).strict(),
      verificar(_e, rt) {
        if ((rt.state.encuestas as EstadoEncuestas).encargada) throw new EffectError('encargar_encuesta: ya hay una en marcha');
      },
      aplicar(e, _causa, rt) {
        (rt.state.encuestas as EstadoEncuestas).encargada = { lista: e.lista as number };
      },
    },
  ],
  estadoInicial: () => ({ publicadas: [], encargada: null, privadas: [], percibida: null }),
  procesos: [
    {
      id: 'encuestas.publicar',
      fase: 'medios',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const d = datos(ctx);
        const { m, d: dia } = toYMD(ctx.hoy);
        const s = ctx.propio;
        if (s.encargada && ctx.hoy >= s.encargada.lista) {
          s.encargada = null;
          const n = d.privada.muestra_por_provincia;
          const provincias = Object.keys((ctx.estado.poblacion as EstadoPoblacion).jurisdicciones);
          s.privadas.push({ dia: ctx.hoy, margen: margenDeError(n), aprobacion: Object.fromEntries(provincias.map((p) => [p, sondear(aprobacion(ctx.estado, { provincia: p }) ?? 50, n, ctx.rngPropio)])) });
          if (s.privadas.length > 12) s.privadas.shift();
          ctx.emitir('encuestas.privada', { dia: ctx.hoy }, CAUSA);
        }
        if (enVeda(ctx.estado, ctx.hoy, d.veda_dias)) return;
        for (const casa of d.encuestadoras) if (casa.dia === dia && m % casa.cada_meses === 0) encuestar(ctx, casa);
      },
    },
  ],
};
