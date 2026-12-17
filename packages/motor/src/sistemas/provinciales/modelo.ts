/**
 * Provincial elections (Etapa 7D, ELE-01, D-060): each province elects its own
 * authorities by its own rules and calendar (CN art. 122). Pure functions.
 * ⚠ Weights in content/elecciones/provinciales.yaml.
 */
import { z } from 'zod';
import { fromYMD, weekday, type Day } from '../../core/calendar';
import { clamp } from '../../core/dmath';
import type { Votos } from '../comun/electoral';

export const REGLAS_GANADOR = ['simple', 'nacional', 'absoluta'] as const;
export type ReglaGanador = (typeof REGLAS_GANADOR)[number];

export function esquemaProvinciales() {
  const peso = z.number().min(0);
  const dias = z.number().int().min(1);
  const mes = z.number().int().min(1).max(12);
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      jurisdicciones: z
        .record(
          z.string(),
          z
            .object({
              /** A year in which it elected governor (repeats every 4 years). */
              eligio: z.number().int(),
              /** Terms in a row a person can be governor; null = no limit. */
              mandatos: z.number().int().min(1).nullable(),
              /** `simple`: the most voted. `nacional`: 45 %, or 40 % and ten points. `absoluta`: more than half. */
              gana: z.enum(REGLAS_GANADOR),
              /** When it usually votes: with the Nation, or the n-th Sunday of a month. */
              fecha: z.union([z.literal('nacional'), z.object({ mes, domingo: z.number().int().min(1).max(4) }).strict()]),
              verificar: z.string().optional(),
            })
            .strict(),
        )
        .refine((r) => Object.keys(r).length === 24, 'tienen que estar las 24 jurisdicciones'),
      calendario: z.object({ convocatoria_min: dias, candidaturas: dias, balotaje: dias }).strict(),
      voto: z
        .object({
          /** The governor's record, and the governor being the candidate. */
          gestion: peso, titular: peso, notoriedad: peso,
          /** The President's popularity for their side: voting with the Nation, and on another day. */
          arrastre_junto: peso, arrastre_separado: peso, respaldo: peso,
          ruido: peso, memoria: z.number().min(0).max(1),
          /** Lead the governor's party starts with over the next one. */
          ventaja_inicial: peso, piso_candidato: z.number().min(0).max(1),
        })
        .strict(),
      gestion: z.object({ servicios: z.number().positive(), caja: peso, desgaste_anual: peso }).strict(),
      /** To name governors who were nobody until they won. */
      nombres: z.array(z.string().min(1)).min(10),
      apellidos: z.array(z.string().min(1)).min(10),
    })
    .strict();
}
export type DatosProvinciales = z.infer<ReturnType<typeof esquemaProvinciales>>;
export type ReglaProvincial = DatosProvinciales['jurisdicciones'][string];

export interface CandidatoProvincial {
  partido: string;
  /** Character, or null if it is somebody nobody knows yet. */
  personaje: string | null;
  nombre: string;
}
export interface ResultadoProvincial {
  provincia: string;
  anio: number;
  vuelta: 1 | 2;
  votos: Votos;
  ganador: string | null;
}
export interface MandatoProvincial {
  personaje: string;
  inicio: number;
  /** Terms in a row, this one included. */
  seguidos: number;
}
export interface EstadoProvinciales {
  /** Share of the valid votes each party starts from in each province, for its own elections. */
  base: Record<string, Record<string, number>>;
  mandatos: Record<string, MandatoProvincial>;
  /** Mean quality of services the day the governor took office. */
  referencia: Record<string, number>;
  /** Day each province votes this time, once it has been set. */
  fechas: Record<string, Day>;
  candidatos: Record<string, CandidatoProvincial[]>;
  postulados: string[];
  /** Whom the President backs: province → party. */
  respaldos: Record<string, string>;
  balotajes: Record<string, { fecha: Day; finalistas: [string, string]; votos: Votos }>;
  electos: Record<string, CandidatoProvincial>;
  historial: ResultadoProvincial[];
}

// ---------------------------------------------------------------- calendar

export const eligeGobernador = (r: Pick<ReglaProvincial, 'eligio'>, anio: number): boolean => (((anio - r.eligio) % 4) + 4) % 4 === 0;
export function domingoDelMes(anio: number, mes: number, n: number): Day {
  const primero = fromYMD(anio, mes, 1);
  return primero + ((7 - weekday(primero)) % 7) + 7 * (n - 1);
}

// ---------------------------------------------------------------- who wins

/** The winner, or the two who go to a run-off, by each province's rule. In integers. */
export function escrutar(regla: ReglaGanador, votos: Votos): { ganador: string } | { balotaje: [string, string] } {
  const orden = Object.entries(votos).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const total = orden.reduce((s, [, v]) => s + v, 0);
  const [a, b] = orden;
  if (!a) throw new Error('escrutar: no hay candidatos');
  const basta =
    !b || regla === 'simple' || (regla === 'absoluta' ? 2 * a[1] > total : 100 * a[1] > 45 * total || (100 * a[1] >= 40 * total && 100 * (a[1] - b[1]) > 10 * total));
  return basta ? { ganador: a[0] } : { balotaje: [a[0], b[0]] };
}

/** Whether someone can be governor again: how many terms in a row the province allows. */
export const puedeSeguir = (r: Pick<ReglaProvincial, 'mandatos'>, seguidos: number): boolean => r.mandatos === null || seguidos < r.mandatos;

/** −1..1: how the province is doing under its governor. */
export function gestion(cal: DatosProvinciales['gestion'], antes: number, hoy: number, caja: number, anios: number): number {
  return clamp((hoy - antes) / cal.servicios - cal.caja * caja - cal.desgaste_anual * anios, -1, 1);
}

/** Shares with the governor's party ahead, as whoever won the last election had to be. */
export function conVentaja(base: Record<string, number>, partido: string | null, ventaja: number): Record<string, number> {
  if (!partido) return { ...base };
  const otro = Math.max(0, ...Object.entries(base).filter(([k]) => k !== partido).map(([, v]) => v));
  const suyo = Math.max(base[partido] ?? 0, otro + ventaja);
  const resto = 1 - (base[partido] ?? 0);
  return Object.fromEntries([...new Set([...Object.keys(base), partido])].sort().map((k) => [k, k === partido ? suyo / (1 - (base[partido] ?? 0) + suyo) : (base[k] ?? 0) / (resto + suyo)]));
}
