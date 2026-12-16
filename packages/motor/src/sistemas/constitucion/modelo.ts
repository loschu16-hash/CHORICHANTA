/**
 * Constitutional state and the legitimacy model (D-015, D-025).
 */
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import { clamp } from '../../core/dmath';

export interface Violacion {
  id: string;
  dia: Day;
  nivel: 'gris' | 'ilegal' | 'inconstitucional';
  reglas: string[];
  accion: string;
  actor: string;
  motivo: string;
}

export interface Incumplimiento {
  id: string;
  dia: Day;
  obligacion: string;
  regla: string;
  responsable: string | null;
}

/** Legal but exceptional acts (DNU, state of siege, federal intervention): they erode legitimacy too. */
export interface ActoExcepcional {
  id: string;
  dia: Day;
  tipo: string;
  peso: number;
  norma: string | null;
}

export interface EstadoDeSitio {
  desde: Day;
  hasta: Day;
  /** 'nacional' or a jurisdiction id. */
  alcance: string;
  norma: string;
}

export interface Emergencia {
  materias: string[];
  norma: string;
  hasta: Day | null;
}

export interface EstadoConstitucion {
  /** Legitimacy of origin (electoral mandate). */
  legitimidadOrigen: number;
  /** First day of the Government that took office by elections (5E): it does not carry its predecessor's faults. Null for the initial one. */
  mandatoDesde: Day | null;
  /** 0..100, derived daily (D-025). */
  legitimidad: number;
  violaciones: Violacion[];
  incumplimientos: Incumplimiento[];
  excepcionales: ActoExcepcional[];
  estadoDeSitio: EstadoDeSitio | null;
  estadoDeSitioVigente: boolean;
  emergencias: Emergencia[];
}

/**
 * Legitimacy weights (D-025). ⚠ To be calibrated (Etapa 11).
 * Every item fades linearly to zero over `memoriaDias`.
 */
export const LEGITIMIDAD = {
  memoriaDias: 365,
  violacion: { gris: 3, ilegal: 6, inconstitucional: 12 },
  incumplimiento: 4,
} as const;

function desvanecer(valor: number, desde: Day, hoy: Day): number {
  const edad = hoy - desde;
  if (edad < 0 || edad >= LEGITIMIDAD.memoriaDias) return edad < 0 ? valor : 0;
  return valor * (1 - edad / LEGITIMIDAD.memoriaDias);
}

/** Legitimacy = origin − recent violations − missed obligations − exceptional acts. */
export function calcularLegitimidad(c: EstadoConstitucion, hoy: Day): number {
  let v = c.legitimidadOrigen;
  const propio = (x: { dia: Day }) => c.mandatoDesde === null || x.dia >= c.mandatoDesde;
  for (const x of c.violaciones.filter(propio)) v -= desvanecer(LEGITIMIDAD.violacion[x.nivel], x.dia, hoy);
  for (const x of c.incumplimientos.filter(propio)) v -= desvanecer(LEGITIMIDAD.incumplimiento, x.dia, hoy);
  for (const x of c.excepcionales.filter(propio)) v -= desvanecer(x.peso, x.dia, hoy);
  return Math.round(clamp(v, 0, 100) * 10) / 10;
}

export function esquemaReglas(h: { id: z.ZodType<string> }) {
  void h;
  return z
    .object({
      reglas: z
        .array(
          z
            .object({
              id: z.string().regex(/^[A-Z0-9-]+$/),
              articulos: z.string().min(1),
              resumen: z.string().min(1),
              verificar: z.string().optional(),
            })
            .strict(),
        )
        .min(1),
    })
    .strict();
}
export type DatosReglas = z.infer<ReturnType<typeof esquemaReglas>>;

export function esquemaObligaciones(h: { id: z.ZodType<string> }) {
  return z
    .object({
      obligaciones: z.array(
        z
          .object({
            id: h.id,
            regla: z.string(),
            nombre: z.string().min(1),
            /** Role responsible (exact role, e.g. 'presidente', 'jefe_gabinete'). */
            responsable: z.string(),
            /** Action id whose execution fulfills it. */
            accion: z.string(),
            vence: z.discriminatedUnion('tipo', [
              z.object({ tipo: z.literal('anual'), mes: z.number().int().min(1).max(12), dia: z.number().int().min(1).max(31) }).strict(),
              z.object({ tipo: z.literal('mensual'), dia: z.literal('ultimo') }).strict(),
            ]),
            ventana_dias: z.union([z.number().int().min(1), z.literal('mes')]),
            solo_en_periodo: z.string().optional(),
            verificar: z.string().optional(),
          })
          .strict(),
      ),
    })
    .strict();
}
export type DatosObligaciones = z.infer<ReturnType<typeof esquemaObligaciones>>;

export function esquemaEscenarioConstitucion(h: { fechaISO: z.ZodType<string> }) {
  return z
    .object({
      legitimidad_origen: z.number().min(0).max(100),
      emergencias: z
        .array(z.object({ materias: z.array(z.string()).min(1), norma: z.string().min(1), hasta: h.fechaISO.nullable() }).strict())
        .default([]),
    })
    .strict();
}
export type DatosEscenarioConstitucion = z.infer<ReturnType<typeof esquemaEscenarioConstitucion>>;
