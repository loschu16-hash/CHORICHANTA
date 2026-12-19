/**
 * Starting conditions of each term (D-109, content/historia/asunciones.yaml): what a government inherited,
 * and, apart from that, what was known on the day it took office. Only periods finished before that day
 * count: nothing that happened later calibrates the start, and nothing forces it to happen again.
 */
import { z } from 'zod';
import { firstDayOfMonth, lastDayOfMonth, parseISO, toYMD, type Day } from '../../core/calendar';
import { clamp, dpow } from '../../core/dmath';
import { historicoDe, type RegimenHistorico } from '../../core/regimen';
import type { GameState } from '../../core/state';
import type { ContentBundle } from '../../core/system';
import type { EstadoInformacion } from '../informacion';

export const INDICADORES_DE_ASUNCION = ['inflacion', 'reservas', 'deuda', 'resultado_fiscal'] as const;
export type IndicadorDeAsuncion = (typeof INDICADORES_DE_ASUNCION)[number];
/** Later additions (D-114): a term without one of them simply has no comparable source. */
export const INDICADORES_SOCIALES = ['desempleo', 'pobreza', 'indigencia', 'salario', 'actividad', 'poblacion', 'dolar'] as const;
export type IndicadorObservado = IndicadorDeAsuncion | (typeof INDICADORES_SOCIALES)[number];
const CALIBRAN = ['desempleo', 'pobreza', 'indigencia'] as const;
const DIAS_MES = 30.4375;

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const observado = z
  .object({
    indicador: z.enum([...INDICADORES_DE_ASUNCION, ...INDICADORES_SOCIALES]),
    /** '1988' (year), '2023-S1' (half-year), '2023-T2' (quarter), '1989-06' (month) or '2023-12-07' (day). */
    periodo: z.string().regex(/^\d{4}(-T[1-4]|-S[12]|-\d{2}(-\d{2})?)?$/),
    valores: z.record(z.enum(['mensual', 'interanual', 'millones_usd', 'pbi', 'primario_pbi', 'financiero_pbi', 'porcentaje', 'nominal', 'personas']), z.number().optional()),
    unidad: z.string().min(1),
    cobertura: z.string().min(1),
    publicado: fecha.nullable(),
    fuente: z.string(),
    tipo: z.literal('observado'),
    uso: z.enum(['motor', 'archivo']),
    cuestionado: z.boolean().optional(),
    /** Rebuilt or revised long after: nobody had this figure that day. */
    retrospectivo: z.boolean().optional(),
  })
  .strict();
const faltante = z.object({ indicador: z.enum(INDICADORES_DE_ASUNCION), tipo: z.literal('no_documentado') }).strict();
export type DatoObservado = z.infer<typeof observado>;
export type DatoDeAsuncion = DatoObservado | z.infer<typeof faltante>;

/** Last day of the period a figure refers to. */
export function finDelPeriodo(p: string): Day {
  const y = Number(p.slice(0, 4));
  if (p.length === 4) return lastDayOfMonth(y, 12);
  if (p[5] === 'S') return lastDayOfMonth(y, Number(p[6]) * 6);
  if (p[5] === 'T') return lastDayOfMonth(y, Number(p[6]) * 3);
  return p.length === 7 ? lastDayOfMonth(y, Number(p.slice(5))) : parseISO(p);
}

export const esquemaAsunciones = () =>
  z
    .object({
      estado: z.literal('a_calibrar'),
      arranque: z
        .object({
          expectativa_plena: z.number().positive(),
          dias_vigente: z.number().int().positive(),
          dias_vigente_social: z.number().int().positive(),
          ritmo_cambiario: z.object({ normal: z.number().min(0).max(1), hiper: z.number().min(0).max(1), desde: z.number().positive(), hasta: z.number().positive() }).strict().refine((r) => r.hasta > r.desde),
        })
        .strict(),
      demoras: z.record(z.enum(INDICADORES_SOCIALES), z.number().int().positive().optional()),
      fuentes: z.record(z.string(), z.object({ nombre: z.string().min(1), url: z.url() }).strict()),
      asunciones: z
        .array(
          z
            .object({
              mandato: z.string(),
              fecha,
              ipc: z.object({ desde: z.string().regex(/^\d{4}-\d{2}$/), valores: z.array(z.number().positive()).min(2).max(13) }).strict().optional(),
              datos: z.array(z.discriminatedUnion('tipo', [observado, faltante])).min(1),
            })
            .strict(),
        )
        .min(1),
    })
    .strict()
    .superRefine((c, ctx) => {
      const mal = (message: string) => ctx.addIssue({ code: 'custom', message });
      if (new Set(c.asunciones.map((a) => a.mandato)).size !== c.asunciones.length) mal('Hay mandatos repetidos');
      for (const a of c.asunciones) {
        const dia = parseISO(a.fecha);
        for (const i of INDICADORES_DE_ASUNCION) {
          const suyos = a.datos.filter((d) => d.indicador === i);
          if (suyos.length === 0) mal(`${a.mandato}: falta "${i}" (si no hay fuente, no_documentado)`);
          if (suyos.length > 1 && suyos.some((d) => d.tipo === 'no_documentado')) mal(`${a.mandato}: "${i}" no puede estar documentado y no documentado`);
        }
        for (const d of a.datos) {
          if (d.tipo !== 'observado') continue;
          if (!c.fuentes[d.fuente]) mal(`${a.mandato}: fuente desconocida "${d.fuente}"`);
          if (finDelPeriodo(d.periodo) >= dia) mal(`${a.mandato}: ${d.indicador} de ${d.periodo} todavía no había terminado al asumir`);
          if (d.publicado && parseISO(d.publicado) <= finDelPeriodo(d.periodo)) mal(`${a.mandato}: ${d.periodo} no pudo publicarse antes de terminar`);
          if (d.uso === 'motor' && d.retrospectivo) mal(`${a.mandato}: un dato reconstruido no calibra el motor`);
          if (d.uso === 'motor' && d.cuestionado) mal(`${a.mandato}: un dato cuestionado no calibra el motor`);
        }
        if (a.ipc) {
          const [y, m] = a.ipc.desde.split('-').map(Number) as [number, number];
          const n = y * 12 + m - 1 + a.ipc.valores.length - 1;
          const ultimo = `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
          if (a.ipc.valores.at(-1) !== 100) mal(`${a.mandato}: el último índice tiene que ser 100`);
          if (!a.datos.some((d) => d.tipo === 'observado' && d.indicador === 'inflacion' && d.uso === 'motor' && d.periodo === ultimo)) mal(`${a.mandato}: el índice no termina en el último mes heredado`);
        }
      }
    });
export type DatosAsunciones = z.infer<ReturnType<typeof esquemaAsunciones>>;

const catalogo = (c: ContentBundle) => c['historia.asunciones'] as DatosAsunciones;
export const asuncionDe = (c: ContentBundle, mandato: string) => catalogo(c).asunciones.find((a) => a.mandato === mandato);

/** Where each starting number of the engine comes from. Kept in the save. */
export interface ArranqueDeAsuncion {
  /** Real pesos per engine peso of the dollar, and real dollars per engine dollar of the reserves (D-119). Absent: shown as an index. */
  escala?: { dolar?: number; reservas?: number };
  motor: Record<IndicadorDeAsuncion, { origen: 'observado' | 'estimado'; valor: number; unidad: string; periodo?: string }> & Partial<Record<(typeof CALIBRAN)[number] | 'dolar', { origen: 'observado' | 'estimado'; valor: number; unidad: string; periodo?: string }>>;
}

/** What the engine starts with. `null`: no source good enough, so the estimate of the era stays. */
export interface CondicionesIniciales {
  inflacion: { mensual: number; expectativa: number; ritmoCambiario: number; periodo: string } | null;
  reservasPBI: { valor: number; periodo: string } | null;
  deudaPBI: { valor: number; periodo: string } | null;
  resultado: { valor: number; clase: 'primario' | 'financiero'; periodo: string } | null;
  social: Partial<Record<(typeof CALIBRAN)[number], { valor: number; periodo: string }>>;
  /** Pesos per dollar and dollars in the reserves, as they were: what turns the engine's units into those of the time (D-119). */
  dolar: { valor: number; periodo: string } | null;
  reservasUSD: number | null;
}

export function condicionesIniciales(c: ContentBundle, mandato: string): CondicionesIniciales {
  const nada: CondicionesIniciales = { inflacion: null, reservasPBI: null, deudaPBI: null, resultado: null, social: {}, dolar: null, reservasUSD: null };
  const a = asuncionDe(c, mandato);
  if (!a) return nada;
  const k = catalogo(c).arranque;
  const dia = parseISO(a.fecha);
  const utiles = (i: IndicadorObservado) =>
    a.datos.filter((d): d is DatoObservado => d.tipo === 'observado' && d.indicador === i && d.uso === 'motor').sort((x, y) => finDelPeriodo(x.periodo) - finDelPeriodo(y.periodo));
  const vigente = (d: DatoObservado | undefined) => (d && dia - finDelPeriodo(d.periodo) <= k.dias_vigente ? d : undefined);

  const ipc = vigente(utiles('inflacion').at(-1));
  const mensual = ipc?.valores.mensual;
  if (ipc && mensual !== undefined && a.ipc) {
    const v = a.ipc.valores;
    const meses = v.slice(1).map((x, i) => (x / v[i]! - 1) * 100).slice(-3);
    const promedio = meses.reduce((s, x) => s + x, 0) / meses.length;
    // Living with high inflation, people expect the last one; with low inflation, a single month says little.
    const peso = clamp(promedio / k.expectativa_plena, 0, 1);
    const r = k.ritmo_cambiario;
    const ritmo = r.normal + (r.hiper - r.normal) * clamp((mensual - r.desde) / (r.hasta - r.desde), 0, 1);
    nada.inflacion = { mensual, expectativa: peso * mensual + (1 - peso) * promedio, ritmoCambiario: Math.max(0, mensual * ritmo), periodo: ipc.periodo };
  }
  const reservas = vigente(utiles('reservas').at(-1));
  if (reservas?.valores.pbi !== undefined) nada.reservasPBI = { valor: reservas.valores.pbi, periodo: reservas.periodo };
  for (const i of CALIBRAN) {
    const d = utiles(i).at(-1);
    if (d?.valores.porcentaje !== undefined && dia - finDelPeriodo(d.periodo) <= k.dias_vigente_social) nada.social[i] = { valor: d.valores.porcentaje, periodo: d.periodo };
  }
  const dolar = vigente(utiles('dolar').at(-1));
  if (dolar?.valores.nominal !== undefined) nada.dolar = { valor: dolar.valores.nominal, periodo: dolar.periodo };
  if (reservas?.valores.millones_usd !== undefined) nada.reservasUSD = reservas.valores.millones_usd;
  const deuda = utiles('deuda').at(-1);
  if (deuda?.valores.pbi !== undefined) nada.deudaPBI = { valor: deuda.valores.pbi, periodo: deuda.periodo };
  const fiscal = utiles('resultado_fiscal').at(-1);
  if (fiscal) {
    const { primario_pbi: p, financiero_pbi: f } = fiscal.valores;
    if (p !== undefined) nada.resultado = { valor: p, clase: 'primario', periodo: fiscal.periodo };
    else if (f !== undefined) nada.resultado = { valor: f, clase: 'financiero', periodo: fiscal.periodo };
  }
  return nada;
}

/** The monthly CPI as the statistics system receives it: the published variations, and the index that links them with the game's. */
export function informesHeredados(c: ContentBundle, h: RegimenHistorico): { indicador: 'ipc'; periodo: string; publicado?: string; valores: Record<string, number> }[] {
  const a = asuncionDe(c, h.id);
  const inicial = condicionesIniciales(c, h.id).inflacion;
  if (!a?.ipc || !inicial) return [];
  const [y0, m0] = a.ipc.desde.split('-').map(Number) as [number, number];
  const dia = parseISO(a.fecha);
  const transcurridos = dia - firstDayOfMonth(toYMD(dia).y, toYMD(dia).m);
  // The game's index is 100 on the day of the inauguration: the days already gone that month ran at the inherited pace.
  const nivel = 100 / dpow(1 + inicial.mensual / 100, transcurridos / DIAS_MES);
  return a.ipc.valores.map((v, i) => {
    const n = y0 * 12 + m0 - 1 + i;
    const periodo = `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
    const dato = a.datos.find((d): d is DatoObservado => d.tipo === 'observado' && d.indicador === 'inflacion' && d.periodo === periodo);
    const previo = a.ipc!.valores[i - 1];
    const variacion = dato?.valores.mensual ?? (previo ? Math.round((v / previo - 1) * 1000) / 10 : undefined);
    return {
      indicador: 'ipc' as const, periodo, ...(dato?.publicado ? { publicado: dato.publicado } : {}),
      valores: { indice: (v / 100) * nivel, ...(variacion !== undefined ? { variacion } : {}), ...(dato?.valores.interanual !== undefined ? { interanual: dato.valores.interanual } : {}) },
    };
  });
}

export interface InformeDeAsuncion {
  indicador: IndicadorObservado;
  dato: DatoDeAsuncion;
  /** Historical day it came out: documented, estimated with the usual lag, or null if unknown. */
  publicado: Day | null;
  publicacionEstimada: boolean;
  retrospectivo: boolean;
  /** Whether it was already public on the day of the inauguration, and whether it is today. */
  conocidoAlAsumir: boolean;
  conocidoHoy: boolean;
  fuente: { nombre: string; url: string } | null;
}

/** Every figure of the inauguration, with what could be known. Only for games started with these conditions. */
export function informesDeAsuncion(c: ContentBundle, estado: GameState, hoyHistorico: Day): InformeDeAsuncion[] {
  const h = historicoDe(estado);
  const a = h?.asuncion ? asuncionDe(c, h.id) : undefined;
  if (!a) return [];
  const info = estado.informacion as EstadoInformacion;
  const asume = parseISO(a.fecha);
  const desfase = info.desfase ?? 0;
  return a.datos.map((dato) => {
    if (dato.tipo === 'no_documentado') return { indicador: dato.indicador, dato, publicado: null, publicacionEstimada: false, retrospectivo: false, conocidoAlAsumir: false, conocidoHoy: false, fuente: null };
    // The statistics system already worked out when each CPI comes out.
    const ipc = dato.indicador === 'inflacion' ? [...(info.series.ipc ?? []), ...info.pendientes].find((p) => p.indicador === 'ipc' && p.periodo === dato.periodo) : undefined;
    const demora = (catalogo(c).demoras as Record<string, number | undefined>)[dato.indicador];
    const publicado = dato.publicado ? parseISO(dato.publicado) : ipc ? ipc.dia + desfase : demora !== undefined ? finDelPeriodo(dato.periodo) + demora : null;
    const retrospectivo = !!dato.retrospectivo;
    return {
      indicador: dato.indicador, dato, publicado, publicacionEstimada: !dato.publicado && publicado !== null, retrospectivo,
      conocidoAlAsumir: !retrospectivo && (publicado === null || publicado < asume), conocidoHoy: publicado === null || publicado <= hoyHistorico, fuente: catalogo(c).fuentes[dato.fuente]!,
    };
  });
}

