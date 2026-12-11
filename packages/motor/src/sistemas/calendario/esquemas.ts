/**
 * Content schemas of the `calendario` system (see 05-CALENDARIO.md).
 */
import { z } from 'zod';
import type { SchemaHelpers } from '../../core/schemas';

export const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'] as const;
export type NombreDiaSemana = (typeof DIAS_SEMANA)[number];

const mesDia = z
  .object({ mes: z.number().int().min(1).max(12), dia: z.number().int().min(1).max(31) })
  .strict();

export function esquemaFeriados(h: SchemaHelpers) {
  const feriado = z
    .object({
      id: h.id,
      nombre: z.string().min(1),
      /** inamovible / trasladable: feriado; no_laborable: optional for employers, not a business day for the State. */
      tipo: z.enum(['inamovible', 'trasladable', 'no_laborable']),
      fecha: mesDia.optional(),
      /** Days relative to Easter Sunday. */
      pascua: z.number().int().optional(),
      desde_anio: z.number().int().optional(),
      hasta_anio: z.number().int().optional(),
      fuente: z.string().optional(),
      /** Marks data pending verification against the norm in force (TRB-08). */
      verificar: z.string().optional(),
    })
    .strict()
    .refine((f) => (f.fecha ? 1 : 0) + (f.pascua !== undefined ? 1 : 0) === 1, 'cada feriado necesita "fecha" o "pascua" (uno solo)')
    .refine((f) => f.tipo !== 'trasladable' || f.fecha !== undefined, 'un feriado trasladable necesita fecha fija');

  return z
    .object({
      fuente: z.string(),
      /** Weekday → days to add to move a trasladable holiday (Ley 27.399 art. 6). */
      traslado: z.partialRecord(z.enum(DIAS_SEMANA), z.number().int().min(-6).max(6)),
      feriados: z.array(feriado).min(1),
    })
    .strict()
    .superRefine((data, ctx) => {
      const seen = new Set<string>();
      for (const f of data.feriados) {
        if (seen.has(f.id)) ctx.addIssue({ code: 'custom', message: `feriado repetido: "${f.id}"` });
        seen.add(f.id);
      }
    });
}

export type DatosFeriados = z.infer<ReturnType<typeof esquemaFeriados>>;

const reglaFecha = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('anual'), mes: z.number().int().min(1).max(12), dia: z.number().int().min(1).max(31) }).strict(),
  z
    .object({
      tipo: z.literal('n_esimo'),
      mes: z.number().int().min(1).max(12),
      dia_semana: z.enum(DIAS_SEMANA),
      /** 1..5, or -1 for the last one. */
      n: z.number().int().min(-1).max(5).refine((n) => n !== 0, 'n no puede ser 0'),
    })
    .strict(),
  z.object({ tipo: z.literal('mensual'), dia: z.union([z.number().int().min(1).max(31), z.literal('ultimo')]) }).strict(),
]);

export function esquemaInstitucional(h: SchemaHelpers) {
  const fecha = z
    .object({
      id: h.id,
      nombre: z.string().min(1),
      fuente: z.string().min(1),
      regla: reglaFecha,
      /** Only in years that satisfy (anio - desde) % cada === 0 and anio >= desde. */
      anios: z.object({ cada: z.number().int().min(1), desde: z.number().int() }).strict().optional(),
      /** Only if this scenario parameter is true. */
      requiere_parametro: z.string().optional(),
      etiquetas: z.array(z.string()).default([]),
      verificar: z.string().optional(),
    })
    .strict();

  const periodo = z
    .object({
      id: h.id,
      nombre: z.string().min(1),
      desde: mesDia,
      hasta: mesDia,
      fuente: z.string().optional(),
      etiquetas: z.array(z.string()).default([]),
    })
    .strict();

  return z
    .object({ fechas: z.array(fecha), periodos: z.array(periodo) })
    .strict()
    .superRefine((data, ctx) => {
      const seen = new Set<string>();
      for (const item of [...data.fechas, ...data.periodos]) {
        if (seen.has(item.id)) ctx.addIssue({ code: 'custom', message: `id repetido: "${item.id}"` });
        seen.add(item.id);
      }
    });
}

export type DatosInstitucional = z.infer<ReturnType<typeof esquemaInstitucional>>;
export type FechaInstitucional = DatosInstitucional['fechas'][number];
export type Periodo = DatosInstitucional['periodos'][number];
