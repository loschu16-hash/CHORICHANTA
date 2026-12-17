/**
 * Media (Etapa 7C, MED-01, MED-02, D-058). Each outlet has a line, interests,
 * an audience in each stratum and a credibility. From that comes its tone about
 * the Government, which decides what it publishes and how. Pure functions.
 * ⚠ Weights in content/medios/medios.yaml.
 */
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import { clamp } from '../../core/dmath';
import { afinidad, esquemaIdeologia, type Ideologia } from '../comun/ideologia';
import { empeora, MIRADAS, type Mirada, type Termometro } from '../conflictos';

export const FORMATOS = ['television', 'diario', 'portal', 'radio', 'streaming'] as const;

export function esquemaMedios(h: { id: z.ZodType<string> }) {
  const p01 = z.number().min(0).max(1);
  const dias = z.number().int().min(1);
  const titulares = z.array(z.string().min(1)).min(1);
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      medios: z
        .array(
          z
            .object({
              id: h.id, nombre: z.string().min(1), formato: z.enum(FORMATOS), descripcion: z.string().optional(),
              linea: esquemaIdeologia,
              credibilidad: z.number().min(0).max(100),
              /** Share of each stratum that follows it. */
              alcance: z.record(z.string(), p01),
              /** How much of its income is official advertising. */
              dependencia: p01,
              /** What its owners care about: it turns against the Government if it gets worse. */
              intereses: z.partialRecord(z.enum(MIRADAS), p01).default({}),
              /** Stories a day at most. */
              notas: z.number().int().min(1).max(5),
            })
            .strict(),
        )
        .min(1),
      /** Official advertising at the start (MARS per month). */
      pauta_inicial: z.number().min(0),
      tono: z.object({ linea: z.number().min(0), centro: p01, pauta: z.number().min(0), sin_pauta: z.number().min(0), clima: z.number().min(0), velocidad_semanal: p01 }).strict(),
      credibilidad: z.object({ exageracion: z.number().min(0), recuperacion: p01, tolerancia: z.number().min(0) }).strict(),
      /** Weight of those who believe nobody: the higher, the less media matter. */
      descreimiento: z.number().positive(),
      cadena: z.object({ dias_recientes: dias, cansancio: z.number().min(0), dias_excepcional: dias }).strict(),
      conferencia: z.object({ descanso: dias, acercamiento: p01 }).strict(),
      investigacion: z.object({ dias: dias, descanso: dias, exito: p01, costo_credibilidad: z.number().min(0) }).strict(),
      /** Headlines by kind of news and by how the outlet tells it. {claves} are filled in by the engine. */
      titulares: z.record(z.string(), z.object({ a_favor: titulares, neutra: titulares, en_contra: titulares }).strict()),
      color: titulares,
    })
    .strict();
}
export type DatosMedios = z.infer<ReturnType<typeof esquemaMedios>>;
export type Medio = DatosMedios['medios'][number];

export type Criterio = 'alcance' | 'afines';

/** Something that happened and could be news. */
export interface Suceso {
  tipo: string;
  /** −1 (bad for the Government) .. 1 (good). */
  valencia: number;
  /** If set, each outlet judges it by its own economic line: +1 pleases the market, −1 the State. */
  mercado?: number;
  /** 1..5. */
  interes: number;
  datos: Record<string, string>;
  actores: string[];
  /** Headlines of its own (events, 9A); otherwise, those of its type. */
  titulares?: Record<Noticia['enfoque'], string[]>;
}
export interface Noticia {
  dia: Day;
  medio: string;
  tipo: string;
  titular: string;
  enfoque: 'a_favor' | 'neutra' | 'en_contra';
}
export interface EstadoMedio {
  /** −1 (against the Government) .. 1 (for it). */
  tono: number;
  credibilidad: number;
}
export interface Investigacion {
  periodista: string;
  medio: string;
  objetivo: string;
  lista: Day;
}
export interface EstadoMedios {
  medios: Record<string, EstadoMedio>;
  pauta: { total: number; partes: Record<string, number> };
  /** What happened since the last edition. */
  sucesos: Suceso[];
  noticias: Noticia[];
  /** −1..1 by stratum: what those who follow some outlet read about the Government, weighed by who they believe. */
  clima: Record<string, number>;
  cadenas: Day[];
  ultimaConferencia: Day | null;
  investigaciones: Investigacion[];
  /** Last day each journalist finished one. */
  descansos: Record<string, Day>;
}

// ---------------------------------------------------------------- official advertising

/** Share of the official advertising each outlet would get by its audience: what the Supreme Court calls a reasonable balance. */
export function partesPorAlcance(medios: Medio[], personas: Record<string, number>): Record<string, number> {
  const publico = medios.map((m) => Object.entries(personas).reduce((s, [e, n]) => s + n * (m.alcance[e] ?? 0), 0));
  const total = publico.reduce((a, b) => a + b, 0);
  return Object.fromEntries(medios.map((m, i) => [m.id, publico[i]! / total]));
}
/** ... and if it is used to reward and punish. */
export function partesPorAfinidad(justas: Record<string, number>, tonos: Record<string, number>): Record<string, number> {
  const pesos = Object.fromEntries(Object.entries(justas).map(([id, s]) => [id, s * ((tonos[id] ?? 0) > 0 ? 3 : 0.1)]));
  const total = Object.values(pesos).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(pesos).map(([id, v]) => [id, v / total]));
}

// ---------------------------------------------------------------- tone

export interface Contexto {
  presidente: Ideologia;
  /** Approval, as polls say (0..100). */
  aprobacion: number;
  /** What it gets over what would be fair (1 = fair); null if there is no official advertising for anybody. */
  pauta: number | null;
  antes: Termometro | null;
  hoy: Termometro;
}
export function metaDeTono(cal: DatosMedios['tono'], m: Pick<Medio, 'linea' | 'dependencia' | 'intereses'>, c: Contexto): number {
  let v = cal.linea * clamp((afinidad(m.linea, c.presidente) - cal.centro) * 6, -1, 1) + cal.clima * clamp((c.aprobacion - 50) / 50, -1, 1);
  v += c.pauta === null ? -cal.sin_pauta * m.dependencia : cal.pauta * m.dependencia * clamp(c.pauta - 1, -1, 1);
  if (c.antes) for (const [k, peso] of Object.entries(m.intereses) as [Mirada, number][]) v -= peso * empeora(k, c.antes[k], c.hoy[k]);
  return clamp(v, -1, 1);
}

/** Who tells a very different country from the one people see stops being believed, and recovers slowly. */
export function nuevaCredibilidad(cal: DatosMedios['credibilidad'], base: number, hoy: number, tono: number, aprobacion: number): number {
  const exagera = Math.max(0, Math.abs(tono - clamp((aprobacion - 50) / 50, -1, 1)) - cal.tolerancia);
  return clamp(hoy + cal.recuperacion * (base - hoy) - cal.exageracion * exagera, 5, 100);
}

/** −1..1: the tone that reaches a stratum, weighed by audience and credibility, and watered down by those who believe nobody. */
export function climaDe(estrato: string, medios: Medio[], estado: Record<string, EstadoMedio>, descreimiento: number): number {
  let suma = 0;
  let peso = descreimiento;
  for (const m of medios) {
    const w = ((m.alcance[estrato] ?? 0) * estado[m.id]!.credibilidad) / 100;
    suma += w * estado[m.id]!.tono;
    peso += w;
  }
  return suma / peso;
}

// ---------------------------------------------------------------- news

/** How good or bad for the Government an outlet thinks something is. */
export const valenciaPara = (s: Suceso, linea: Ideologia): number => (s.mercado === undefined ? s.valencia : clamp((s.mercado * linea.economia) / 60, -1, 1));

/** Whether an outlet publishes it and how, or null if it looks the other way: friends do not print what hurts, unless it cannot be ignored. */
export function enfoqueDe(s: Suceso, m: Medio, tono: number): Noticia['enfoque'] | null {
  const v = valenciaPara(s, m.linea);
  if (tono * v < -0.15 && s.interes < 4) return null;
  // A friend excuses the bad; an enemy finds the catch in the good.
  const x = 0.5 * v + 0.8 * tono;
  return x > 0.25 ? 'a_favor' : x < -0.25 ? 'en_contra' : 'neutra';
}
export const interesPara = (s: Suceso, m: Medio, tono: number): number => s.interes + 1.5 * tono * valenciaPara(s, m.linea);

export const completar = (texto: string, datos: Record<string, string>): string => texto.replace(/\{(\w+)\}/g, (_, k: string) => datos[k] ?? '—');
