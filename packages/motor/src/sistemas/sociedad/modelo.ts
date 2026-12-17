/**
 * Daily life and public opinion (Etapa 7A, SOC-04, SOC-05, D-054, D-055).
 *
 * The country is 24 jurisdictions × 5 strata. Each segment has an income that
 * follows what it lives on (wages, pensions, social programmes, activity), and
 * each jurisdiction has services (health, education, housing, security) that
 * follow who pays for them. From that comes the share of each segment that
 * approves of the President, judged against the day they took office. Pure
 * functions. ⚠ Weights to calibrate (content/sociedad/calibracion.yaml).
 */
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import { clamp } from '../../core/dmath';
import { afinidad, esquemaIdeologiaParcial, ideologiaNeutral, type Ideologia } from '../comun/ideologia';
import { REGIONES } from '../provincias';

export const SERVICIOS = ['salud', 'educacion', 'vivienda', 'seguridad'] as const;
export type Servicio = (typeof SERVICIOS)[number];
export const FUENTES_INGRESO = ['salario', 'jubilaciones', 'programas', 'actividad'] as const;
export type FuenteIngreso = (typeof FUENTES_INGRESO)[number];

export function esquemaCalibracionSociedad() {
  const n = z.number();
  const pos = z.number().min(0);
  const fraccion = z.number().min(0).max(1);
  const ponderacion = z.object({ ingreso: pos, inflacion: pos, empleo: pos, servicios: pos, seguridad: pos, legitimidad: pos }).strict();
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      estratos: z.record(
        z.string(),
        z
          .object({
            /** What its income is made of (adds up to 1). */
            ingreso: z.object({ salario: fraccion, jubilaciones: fraccion, programas: fraccion, actividad: fraccion }).strict().refine((r) => Math.abs(r.salario + r.jubilaciones + r.programas + r.actividad - 1) < 1e-6, 'el ingreso debe sumar 1'),
            /** Income lost per point of unemployment above the start (%). */
            desempleo: pos,
            /** Income per person against the average at the start: for inequality. */
            relativo: z.number().positive(),
            /** Points of approval each thing moves at most. */
            pesos: ponderacion,
            ideologia: esquemaIdeologiaParcial,
          })
          .strict(),
      ),
      servicios: z
        .object({
          caja_provincial: pos, transferencias: pos, obra_publica: pos, salario: pos, desempleo_seguridad: pos, pobreza_seguridad: pos,
          /** Share of the distance to the target covered each month. */
          velocidad: z.object({ salud: fraccion, educacion: fraccion, vivienda: fraccion, seguridad: fraccion }).strict(),
        })
        .strict(),
      opinion: z
        .object({
          centro: n, ideologia: pos, voto: pos, desgaste_anual: pos, luna_de_miel: pos, dias_luna_de_miel: z.number().int().min(1), aversion_perdida: z.number().min(1),
          velocidad_semanal: fraccion,
          /** Hard core (11B): approval never goes below `piso`; under `desde`, each point lost costs less. */
          nucleo_duro: z.object({ piso: pos, desde: pos }).strict().refine((x) => x.piso < x.desde, 'el piso debe ser menor que `desde`'),
          /** Media (7C): points of approval a wholly friendly (or hostile) press is worth, and how much it softens or amplifies each event. */
          medios: pos, amplificacion: fraccion,
          /** What counts as a full change: income (fraction), unemployment, services and security (points), legitimacy (points over 60). */
          escala: z.object({ ingreso: pos, empleo: pos, servicios: pos, legitimidad: pos }).strict(),
        })
        .strict(),
      /** What each kind of event does to approval (points), for how long, and how much more or less each stratum feels it. */
      eventos: z.record(z.string(), z.object({ valor: n, dias: z.number().int().min(1), estratos: z.record(z.string(), n).default({}), texto: z.string().min(1) }).strict()),
    })
    .strict();
}
export type CalibracionSociedad = z.infer<ReturnType<typeof esquemaCalibracionSociedad>>;

export function esquemaEscenarioSociedad() {
  const indice = z.number().min(0).max(100);
  return z
    .object({
      /** Quality of services at the start, by region (0..100). Plausible, fictional (D-012). */
      servicios: z.record(z.enum(REGIONES), z.object({ salud: indice, educacion: indice, vivienda: indice, seguridad: indice }).strict()).refine((r) => REGIONES.every((x) => x in r), `faltan regiones (${REGIONES.join(', ')})`),
    })
    .strict();
}
export type DatosSociedad = z.infer<ReturnType<typeof esquemaEscenarioSociedad>>;

// ---------------------------------------------------------------- state

export interface Vida {
  /** Income of each stratum (100 = start of the game). */
  ingreso: Record<string, number>;
  servicios: Record<Servicio, number>;
}
/** What people remember of the day the Government took office. */
export interface Referencia {
  dia: Day;
  inflacion: number;
  desempleo: number;
  vida: Record<string, Vida>;
}
export interface Impacto {
  evento: string;
  texto: string;
  desde: Day;
  dias: number;
  /** Points by stratum on the first day; it fades to zero. */
  puntos: Record<string, number>;
  /** Only there, or the whole country. */
  provincia: string | null;
}
export interface EstadoSociedad {
  vida: Record<string, Vida>;
  /** Services at the start, towards which they tend if nothing changes. */
  base: Record<string, Record<Servicio, number>>;
  referencia: Referencia | null;
  /** Share (0..100) of each segment that approves of the President: province → stratum. The player does not see it (D-010). */
  aprobacion: Record<string, Record<string, number>>;
  impactos: Impacto[];
  /** Inequality between strata (Gini, 0..1). */
  desigualdad: number;
  /** National approval, weighed by people: the real one. */
  popularidad: number;
}

// ---------------------------------------------------------------- daily life

/** What incomes are made of, against the start (1 = the same). */
export type Componentes = Record<FuenteIngreso, number>;

export function ingresoDeEstrato(cal: CalibracionSociedad['estratos'][string], c: Componentes, desempleo: number, regional: number): number {
  const base = FUENTES_INGRESO.reduce((s, f) => s + cal.ingreso[f] * c[f], 0);
  return Math.max(5, 100 * base * regional * (1 - (cal.desempleo * desempleo) / 100));
}

/** What pushes the services of a province away from where they started. */
export interface Presiones {
  /** 0..1: how many months of spending the province owes. */
  cajaProvincial: number;
  /** 0..1: how many months of transfers the Nation owes. */
  transferencias: number;
  /** Real change (1 = the same). */
  obraPublica: number;
  salario: number;
  /** Points against the start. */
  desempleo: number;
  pobreza: number;
}
export function metaDeServicio(cal: CalibracionSociedad['servicios'], s: Servicio, base: number, p: Presiones): number {
  const plata = -cal.caja_provincial * p.cajaProvincial - cal.transferencias * p.transferencias;
  const propio = {
    salud: plata + cal.salario * (p.salario - 1),
    educacion: plata + cal.salario * (p.salario - 1),
    vivienda: cal.obra_publica * (p.obraPublica - 1) + cal.salario * (p.salario - 1),
    seguridad: plata / 2 - cal.desempleo_seguridad * p.desempleo - cal.pobreza_seguridad * p.pobreza,
  }[s];
  return clamp(base + propio, 0, 100);
}

/** Gini between strata: people ordered by income, each stratum as a block. */
export function gini(grupos: { personas: number; ingreso: number }[]): number {
  const orden = [...grupos].filter((g) => g.personas > 0).sort((a, b) => a.ingreso - b.ingreso);
  const personas = orden.reduce((s, g) => s + g.personas, 0);
  const total = orden.reduce((s, g) => s + g.personas * g.ingreso, 0);
  if (total <= 0) return 0;
  let acumulado = 0;
  let area = 0;
  for (const g of orden) {
    const parte = (g.personas * g.ingreso) / total;
    area += (g.personas / personas) * (acumulado + parte / 2);
    acumulado += parte;
  }
  return 1 - 2 * area;
}

// ---------------------------------------------------------------- opinion

export function valorImpacto(i: Impacto, estrato: string, hoy: Day): number {
  const edad = hoy - i.desde;
  return edad < 0 || edad >= i.dias ? 0 : (i.puntos[estrato] ?? 0) * (1 - edad / i.dias);
}

/** Whoever is down keeps those who would vote for them no matter what. */
export const conNucleoDuro = (n: { piso: number; desde: number }, x: number): number => clamp(x < n.desde ? n.piso + (Math.max(0, x) * (n.desde - n.piso)) / n.desde : x, 2, 98);

export interface Juicio {
  ideologiaPresidente: Ideologia;
  /** Vote of the President's space in the province minus its national vote (fraction). */
  voto: number;
  vida: Vida;
  vidaAntes: Vida;
  inflacion: number;
  inflacionAntes: number;
  desempleo: number;
  desempleoAntes: number;
  legitimidad: number;
  /** Days since the Government took office. */
  dias: number;
  /** Points of the events people remember. */
  eventos: number;
  /** −1..1: what the media they follow say about the Government (7C). */
  medios: number;
}

/** Share of a segment (0..100) that would end up approving of the President if nothing else changed. */
export function metaDeAprobacion(cal: CalibracionSociedad, estrato: string, j: Juicio): number {
  const e = cal.estratos[estrato]!;
  const o = cal.opinion;
  // People feel a loss more than a gain of the same size.
  const siente = (x: number) => { const c = clamp(x, -1, 1); return c < 0 ? Math.max(-o.aversion_perdida, c * o.aversion_perdida) : c; };
  const prom = (v: Vida) => (v.servicios.salud + v.servicios.educacion + v.servicios.vivienda) / 3;
  const cercania = afinidad({ ...ideologiaNeutral(), ...e.ideologia }, j.ideologiaPresidente) - 0.75;
  return conNucleoDuro(o.nucleo_duro,
    o.centro +
      o.ideologia * cercania + o.voto * j.voto +
      e.pesos.ingreso * siente((j.vida.ingreso[estrato]! / j.vidaAntes.ingreso[estrato]! - 1) / o.escala.ingreso) +
      e.pesos.inflacion * siente((j.inflacionAntes - j.inflacion) / Math.max(1, j.inflacionAntes)) +
      e.pesos.empleo * siente((j.desempleoAntes - j.desempleo) / o.escala.empleo) +
      e.pesos.servicios * siente((prom(j.vida) - prom(j.vidaAntes)) / o.escala.servicios) +
      e.pesos.seguridad * siente((j.vida.servicios.seguridad - j.vidaAntes.servicios.seguridad) / o.escala.servicios) +
      e.pesos.legitimidad * siente((j.legitimidad - 60) / o.escala.legitimidad) +
      o.luna_de_miel * Math.max(0, 1 - j.dias / o.dias_luna_de_miel) - (o.desgaste_anual * j.dias) / 365 + j.eventos + o.medios * j.medios,
  );
}
