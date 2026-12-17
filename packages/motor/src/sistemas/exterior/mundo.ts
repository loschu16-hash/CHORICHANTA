/**
 * The world outside (Etapa 8A, D-062, D-063): global markets, international
 * crises and foreign governments. Pure model; the system in index.ts feeds it.
 */
import { z } from 'zod';
import { formatISO, fromYMD, toYMD, type Day } from '../../core/calendar';
import { clamp, dexp, dlog } from '../../core/dmath';
import type { Rng } from '../../core/rng';
import { esquemaIdeologia, type Ideologia } from '../comun/ideologia';

export const MERCADOS = ['granos', 'energia', 'minerales'] as const;
export type Mercancia = (typeof MERCADOS)[number];

const fraccion = z.number().gt(0).max(1);
const peso = z.number().min(0).max(1);

export function esquemaMundo(h: { id: z.ZodType<string> }) {
  const mercado = z.object({ nombre: z.string().min(1), reversion: fraccion, ruido: z.number().min(0), peso: z.number() }).strict();
  const eleccion = z
    .object({
      anio: z.number().int(), mes: z.number().int().min(1).max(12), dia: z.number().int().min(1).max(30), cada: z.number().int().min(1),
      asume_dias: z.number().int().min(0).max(364), mandatos: z.number().int().min(1).nullable(), verificar: z.string().optional(),
    })
    .strict()
    .refine((e) => e.mes !== 2 || e.dia <= 28, 'fecha que no existe todos los años');
  const gobierno = z
    .object({
      intereses: z.object({ internacional: peso, economia: peso, institucional: peso, negocios: peso }).strict(),
      eleccion: eleccion.optional(),
      /** Ideology of an organization, if it has one, and of the opposition of a country. */
      ideologia: esquemaIdeologia.optional(),
      alternativa: esquemaIdeologia.optional(),
      relevo_anual: peso.default(0),
      cargo: z.tuple([z.string().min(1), z.string().min(1)]),
      nombres: z.object({ m: z.array(z.string()), f: z.array(z.string()), apellidos: z.array(z.string()), primero_apellido: z.boolean().default(false) }).strict(),
    })
    .strict();
  const crisis = z
    .object({
      id: h.id, nombre: z.string().min(1), anual: peso, dias: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
      aversion: z.number(), tasa: z.number(),
      mercados: z.object({ granos: z.number(), energia: z.number(), minerales: z.number() }).partial().strict(),
      economias: z.record(z.string(), z.number()),
    })
    .strict();
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      fuentes: z.record(z.string(), z.string()),
      mercados: z.object({ granos: mercado, energia: mercado, minerales: mercado }).strict(),
      tasa: z.object({ base: z.number().min(0), reversion: fraccion, ruido: z.number().min(0), piso: z.number().min(0) }).strict(),
      aversion: z.object({ reversion: fraccion, ruido: z.number().min(0) }).strict(),
      economias: z.object({ reversion: fraccion, ruido: z.number().min(0), piso: z.number().gt(0), techo: z.number() }).strict(),
      relacion: z.object({ afinidad: z.number().min(0), velocidad: fraccion, memoria: peso, cepo: z.number(), sin_cepo: z.number(), en_default: z.number() }).strict(),
      elecciones: z.object({ oficialismo: z.number(), economia: z.number().min(0), renovacion_organismo: peso }).strict(),
      gobiernos: z.record(z.string(), gobierno),
      crisis: z.array(crisis).min(1),
      crisis_reglas: z.object({ a_la_vez: z.number().int().min(1), enfriamiento_dias: z.number().int().min(0), intensidad: z.tuple([z.number(), z.number()]), llegada: fraccion }).strict(),
    })
    .strict();
}
export type DatosMundo = z.infer<ReturnType<typeof esquemaMundo>>;
export type Crisis = DatosMundo['crisis'][number];
export type ReglaGobierno = DatosMundo['gobiernos'][string];

export interface CrisisActiva { id: string; inicio: Day; fin: Day; intensidad: number }
export interface EstadoMundo {
  /** Prices against the start. */
  mercados: Record<Mercancia, number>;
  /** Reference rate in dollars (% a year). */
  tasa: number;
  /** 0 = calm; ~0.35 = panic. */
  aversion: number;
  /** Activity of each partner against its own trend. */
  economias: Record<string, number>;
  crisis: CrisisActiva[];
  /** Last day of each crisis that already passed. */
  pasadas: Record<string, Day>;
  /** What our economy reads, against the start: world prices (logarithm) and rate (points). */
  terminos: number;
  tasaDif: number;
}

export function mundoInicial(d: DatosMundo, socios: string[]): EstadoMundo {
  return {
    mercados: { granos: 1, energia: 1, minerales: 1 }, tasa: d.tasa.base, aversion: 0,
    economias: Object.fromEntries(socios.map((k) => [k, 1])), crisis: [], pasadas: {}, terminos: 0, tasaDif: 0,
  };
}

export interface EventoMundo { tipo: 'inicia' | 'termina'; crisis: Crisis }

/** One day of the world: what ended, what began, and where the markets went. */
export function pasoMundo(m: EstadoMundo, d: DatosMundo, hoy: Day, rng: Pick<Rng, 'normal' | 'chance' | 'int' | 'range'>): EventoMundo[] {
  const eventos: EventoMundo[] = [];
  const k = d.crisis_reglas;
  for (const c of m.crisis.filter((x) => x.fin <= hoy)) {
    m.pasadas[c.id] = hoy;
    const crisis = d.crisis.find((x) => x.id === c.id);
    if (crisis) eventos.push({ tipo: 'termina', crisis });
  }
  m.crisis = m.crisis.filter((x) => x.fin > hoy);
  for (const c of d.crisis) {
    if (!rng.chance(c.anual / 365) || m.crisis.length >= k.a_la_vez || m.crisis.some((x) => x.id === c.id)) continue;
    if (m.pasadas[c.id] !== undefined && hoy - m.pasadas[c.id]! < k.enfriamiento_dias) continue;
    m.crisis.push({ id: c.id, inicio: hoy, fin: hoy + rng.int(c.dias[0], c.dias[1]), intensidad: rng.range(k.intensidad[0], k.intensidad[1]) });
    eventos.push({ tipo: 'inicia', crisis: c });
  }

  const suma = (f: (c: Crisis) => number | undefined) =>
    m.crisis.reduce((t, a) => {
      const c = d.crisis.find((x) => x.id === a.id);
      return t + a.intensidad * ((c && f(c)) ?? 0);
    }, 0);
  // A blow arrives faster than things go back to normal.
  const hacia = (actual: number, objetivo: number, reversion: number) => actual + (objetivo - actual) * (objetivo !== 0 ? Math.max(reversion, k.llegada) : reversion);
  for (const x of MERCADOS) {
    const c = d.mercados[x];
    m.mercados[x] = dexp(hacia(dlog(m.mercados[x]), suma((y) => y.mercados[x]), c.reversion) + c.ruido * rng.normal());
  }
  m.tasa = Math.max(d.tasa.piso, d.tasa.base + hacia(m.tasa - d.tasa.base, suma((y) => y.tasa), d.tasa.reversion) + d.tasa.ruido * rng.normal());
  m.aversion = clamp(hacia(m.aversion, suma((y) => y.aversion), d.aversion.reversion) + d.aversion.ruido * rng.normal(), -0.3, 1);
  for (const x of Object.keys(m.economias)) {
    const golpe = suma((y) => y.economias[x] ?? y.economias.todas);
    m.economias[x] = clamp(dexp(hacia(dlog(m.economias[x]!), golpe, d.economias.reversion) + d.economias.ruido * rng.normal()), d.economias.piso, d.economias.techo);
  }
  m.terminos = MERCADOS.reduce((t, x) => t + d.mercados[x].peso * dlog(m.mercados[x]), 0);
  m.tasaDif = m.tasa - d.tasa.base;
  return eventos;
}

// ---------------------------------------------------------------- foreign governments

/** Whether a government or an organization renews its leadership on that day. */
export function eligeHoy(r: ReglaGobierno, hoy: Day): boolean {
  const e = r.eleccion;
  if (!e) return false;
  const { y, m, d } = toYMD(hoy);
  return m === e.mes && d === e.dia && y >= e.anio && (y - e.anio) % e.cada === 0;
}
export function proximaEleccionExterior(r: ReglaGobierno, hoy: Day): string | null {
  const e = r.eleccion;
  if (!e) return null;
  let y = e.anio;
  while (fromYMD(y, e.mes, e.dia) < hoy) y += e.cada;
  return formatISO(fromYMD(y, e.mes, e.dia));
}

/** The chance that the side in power stays: people vote with their wallets there too. */
export const chanceOficialismo = (d: DatosMundo, economia: number): number => 1 / (1 + dexp(-(d.elecciones.oficialismo + d.elecciones.economia * dlog(economia))));

/**
 * −1..1: what a government thinks of ours, by its own interests (EXT-03): where
 * we stand in the world, how we run the economy and the institutions, and how we
 * treat investors and creditors.
 */
export function afinidadExterior(intereses: ReglaGobierno['intereses'], suya: Ideologia | null, nuestra: Ideologia | null, negocios: number): number {
  let total = intereses.negocios * negocios;
  let pesos = intereses.negocios;
  if (suya && nuestra) {
    for (const eje of ['internacional', 'economia', 'institucional'] as const) {
      total += intereses[eje] * (1 - Math.abs(suya[eje] - nuestra[eje]) / 100);
      pesos += intereses[eje];
    }
  }
  return pesos > 0 ? clamp(total / pesos, -1, 1) : 0;
}
