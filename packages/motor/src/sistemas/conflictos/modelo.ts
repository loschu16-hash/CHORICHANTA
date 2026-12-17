/**
 * Interest groups and how they feel (Etapa 7B, SOC-01 to SOC-03, D-056). Each
 * group looks at what it lives on and compares it with the day the Government
 * took office. Pure functions. ⚠ Weights in content/conflictos/grupos.yaml.
 */
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import { clamp } from '../../core/dmath';

/** What a group can look at. How each one is read from the state: `medir` in index.ts. */
export const MIRADAS = ['salario', 'salario_publico', 'jubilaciones', 'programas', 'transferencias', 'educacion', 'desempleo', 'pobreza', 'inflacion', 'actividad', 'retenciones', 'tasa_real', 'brecha'] as const;
export type Mirada = (typeof MIRADAS)[number];
export type Termometro = Record<Mirada, number>;

/** +1: more is better for whoever looks at it. −1: worse. */
const SENTIDO: Record<Mirada, 1 | -1> = {
  salario: 1, salario_publico: 1, jubilaciones: 1, programas: 1, transferencias: 1, educacion: 1, actividad: 1, desempleo: -1, pobreza: -1, inflacion: -1, retenciones: -1, tasa_real: -1, brecha: -1,
};
/** What counts as a full change of each one: a fraction of where it was (real incomes), or points. */
const ESCALA: Record<Mirada, { relativa: boolean; valor: number }> = {
  salario: { relativa: true, valor: 0.12 }, salario_publico: { relativa: true, valor: 0.15 }, jubilaciones: { relativa: true, valor: 0.12 }, programas: { relativa: true, valor: 0.15 },
  transferencias: { relativa: true, valor: 0.3 }, actividad: { relativa: true, valor: 0.08 }, educacion: { relativa: false, valor: 10 }, desempleo: { relativa: false, valor: 4 }, pobreza: { relativa: false, valor: 8 },
  inflacion: { relativa: false, valor: 3 }, retenciones: { relativa: false, valor: 10 }, tasa_real: { relativa: false, valor: 20 }, brecha: { relativa: false, valor: 40 },
};

export const TIPOS_MEDIDA = ['paro_general', 'paro_estatal', 'cese_comercializacion', 'freno_inversiones', 'piquete', 'movilizacion'] as const;
export type TipoMedida = (typeof TIPOS_MEDIDA)[number];

export function esquemaGrupos(h: { id: z.ZodType<string> }) {
  const n = z.number();
  const dias = z.number().int().min(1);
  const fraccion = z.number().min(0).max(1);
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      grupos: z
        .array(
          z
            .object({
              id: h.id, nombre: z.string().min(1), descripcion: z.string().optional(),
              /** Weight in social peace. */
              peso: z.number().positive(),
              /** Points of unrest each thing adds at most (for a full change for the worse). */
              mira: z.partialRecord(z.enum(MIRADAS), z.number().positive()),
              medidas: z.array(z.enum(TIPOS_MEDIDA)).min(1),
              /** What the Government can put on the table for them, or null if what they ask for is a policy of its own. */
              concesion: z.discriminatedUnion('tipo', [
                z.object({ tipo: z.literal('salarios') }).strict(),
                z.object({ tipo: z.literal('partida'), partida: z.string() }).strict(),
                z.object({ tipo: z.literal('politica'), pide: z.string().min(1) }).strict(),
              ]),
            })
            .strict()
            .refine((g) => Object.keys(g.mira).length > 0, 'el grupo tiene que mirar algo'),
        )
        .min(1),
      medidas: z.record(
        z.enum(TIPOS_MEDIDA),
        z
          .object({
            nombre: z.string().min(1), dias, aviso: dias,
            /** A labour conflict: subject to compulsory conciliation (Ley 14.786). */
            laboral: z.boolean(),
            /** It takes the street: the Government can order it cleared. */
            callejera: z.boolean(),
            /** Share of the service that must be kept (Ley 25.877 art. 24), or 0. */
            servicio_minimo: fraccion,
            /** Unrest from which a leader considers it. */
            desde: n,
            /** What it takes from the economy while it lasts, with full adhesion (%). */
            efectos: z.object({ produccion: n.max(0).default(0), exportaciones: n.max(0).default(0), inversion: n.max(0).default(0) }).strict(),
            evento: z.string(),
          })
          .strict(),
      ),
      malestar: z.object({ base: n, opinion: z.number().min(0), calle: z.number().min(0), velocidad_semanal: fraccion }).strict(),
      adhesion: z.object({ base: n, malestar: n, ruido: z.number().min(0) }).strict(),
      /** Days a group waits after a measure, and after an agreement. ⚠ Not rules. */
      descanso: dias,
      tregua: dias,
      /** How long a leader remembers that the last measure did not work. */
      escalada: dias,
      /** Ley 14.786 art. 11. */
      conciliacion_dias: dias,
      /** `paga`: item whose credit is moved to pay an agreement (Ley 24.156 art. 37). */
      negociacion: z.object({ maximo: n.positive(), expectativa_por_punto: z.number().min(0), dias: dias, paga: z.string(), costo: z.number().min(0) }).strict(),
      desalojo: z.object({ probabilidad_violencia: fraccion, agravio: z.number().min(0), dias: dias }).strict(),
      paz: z.object({ medida: z.number().min(0) }).strict(),
    })
    .strict()
    .superRefine((d, ctx) => {
      for (const g of d.grupos) for (const m of g.medidas) if (!d.medidas[m]) ctx.addIssue({ code: 'custom', message: `${g.id}: falta la medida "${m}"` });
    });
}
export type DatosGrupos = z.infer<ReturnType<typeof esquemaGrupos>>;
export type Grupo = DatosGrupos['grupos'][number];

// ---------------------------------------------------------------- state

export interface EstadoGrupo {
  /** 0..100. */
  malestar: number;
  /** Until that day they keep the agreement they signed. */
  tregua: Day | null;
  /** End of their last measure. */
  ultima: Day | null;
  /** Grievances that fade: being beaten in the street, above all. */
  agravios: { puntos: number; desde: Day; dias: number }[];
}
export interface Medida {
  id: string;
  grupo: string;
  tipo: TipoMedida;
  convoca: string;
  /** Whether they keep the minimum service the law asks for (Ley 25.877 art. 24). */
  minimos: boolean;
  desde: Day;
  hasta: Day;
  etapa: 'anunciada' | 'conciliacion' | 'en_curso' | 'terminada';
  /** 0..1, known when it starts. */
  adhesion: number | null;
  /** The compulsory conciliation can be ordered once per conflict (Ley 14.786 art. 11). */
  conciliada: boolean;
  fin: 'cumplida' | 'acuerdo' | 'levantada' | 'desalojo' | null;
}
export interface EstadoConflictos {
  grupos: Record<string, EstadoGrupo>;
  medidas: Record<string, Medida>;
  /** What everything was like the day the Government took office. */
  referencia: Termometro | null;
  /** 0..100: a component of governability. */
  pazSocial: number;
}

// ---------------------------------------------------------------- unrest

/** −1..1: how much worse (+) or better (−) something is for whoever looks at it. */
export function empeora(k: Mirada, antes: number, hoy: number): number {
  const e = ESCALA[k];
  const cambio = e.relativa ? (antes > 0 ? hoy / antes - 1 : 0) : hoy - antes;
  return clamp((-SENTIDO[k] * cambio) / e.valor, -1, 1);
}

/** Unrest a group tends to (0..100): its base, what got worse, the grievances, what its leader thinks of the President (−100..100), and the mood of the country (approval, 0..100). */
export function metaDeMalestar(cal: DatosGrupos['malestar'], mira: Partial<Record<Mirada, number>>, antes: Termometro, hoy: Termometro, opinion: number, agravios: number, aprobacion: number): number {
  let v = cal.base + agravios - (cal.opinion * opinion) / 100 + cal.calle * clamp((50 - aprobacion) / 50, -1, 1);
  for (const [k, peso] of Object.entries(mira) as [Mirada, number][]) v += peso * empeora(k, antes[k], hoy[k]);
  return clamp(v, 0, 100);
}

/** How much a group asks for (%): what its income lost against the day the Government took office. */
export function reclamo(g: Grupo, antes: Termometro, hoy: Termometro): number {
  const k: Mirada | null = g.concesion.tipo === 'salarios' ? 'salario' : g.concesion.tipo === 'partida' ? ((Object.keys(g.mira) as Mirada[]).find((m) => ESCALA[m].relativa) ?? null) : null;
  if (!k || hoy[k] <= 0) return 0;
  return Math.max(0, (antes[k] / hoy[k] - 1) * 100);
}

/** Share of the group that stops (0..1): those who join, less the minimum service the law asks for. */
export function adhesion(cal: DatosGrupos['adhesion'], malestar: number, ruido: number, servicioMinimo: number): number {
  return clamp(cal.base + (cal.malestar * malestar) / 100 + cal.ruido * ruido, 0.05, 1) * (1 - servicioMinimo);
}
