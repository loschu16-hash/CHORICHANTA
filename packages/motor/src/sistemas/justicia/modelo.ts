/**
 * Lawsuits against the Government's decrees (Etapa 6A, D-050): types,
 * calibration and how a judge decides. ⚠ Weights and court times to calibrate.
 */
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import type { Rng } from '../../core/rng';

export type Nivel = 'gris' | 'ilegal' | 'inconstitucional';
export type Instancia = 'primera' | 'camara' | 'corte';
export type VotoJuez = 'anular' | 'confirmar';

export function esquemaCalibracionJusticia() {
  const porNivel = (x: z.ZodNumber) => z.object({ gris: x, ilegal: x, inconstitucional: x }).strict();
  const dias = z.number().int().min(1);
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      litigiosidad: porNivel(z.number().min(0).max(1)),
      plazos: z
        .object({
          demanda_max: dias, informe_habiles: dias, despacho_habiles: dias, cautelar_meses: z.number().int().min(1).max(6),
          sentencia: z.object({ primera: dias, camara: dias, corte: dias }).strict(), originaria: dias, responder: dias,
        })
        .strict(),
      juez: z.object({ merito: porNivel(z.number()), exigencia_cautelar: z.number(), sesgo: z.number().min(0), institucional: z.number(), opinion: z.number(), ruido: z.number().min(0) }).strict(),
      interes_provincial: z.array(z.string()),
      /** Chance that the Supreme Court does not take the appeal (CPCCN art. 280), leaving the previous ruling firm. */
      rechazo_280: porNivel(z.number().min(0).max(1)),
      desacato: z.object({ confianza: z.number().min(0), dias: dias }).strict(),
    })
    .strict();
}
export type CalibracionJusticia = z.infer<ReturnType<typeof esquemaCalibracionJusticia>>;

export interface Fallo {
  dia: Day;
  instancia: Instancia;
  tipo: 'cautelar' | 'prorroga' | 'sentencia' | 'rechazo_280';
  /** Whether it went against the Government. */
  contra: boolean;
  /** Supreme Court: who voted what. */
  votos: Record<string, VotoJuez>;
}

export interface Causa {
  id: string;
  caratula: string;
  norma: string;
  medida: string;
  nivel: Nivel;
  reglas: string[];
  /** Who sues: those affected, or a governor for their province (then the Supreme Court hears it alone, CN art. 117). */
  actora: { tipo: 'afectados' | 'provincia'; personaje: string | null; provincia: string | null };
  /** Governors who joined the province's lawsuit. */
  adherentes: string[];
  /** Who signed the decree. */
  demandado: string;
  instancia: Instancia;
  /** What comes next on `proxima`: the injunction, the ruling of the instance, or nothing. */
  etapa: 'presentada' | 'cautelar' | 'sentencia' | 'cerrada';
  proxima: Day;
  cautelar: { desde: Day; vence: Day; prorrogada: boolean } | null;
  fallos: Fallo[];
  votosAnunciados: Record<string, VotoJuez>;
  resultado: 'nula' | 'valida' | 'abstracta' | null;
}

export interface EstadoJusticia {
  causas: Record<string, Causa>;
}

/** Above 0, the judge sides against the decree: its faults, how much the judge values institutions, and what they think of who signed it. */
export function inclinacion(cal: CalibracionJusticia['juez'], nivel: Nivel, institucional: number, opinion: number, ruido: number): number {
  return cal.merito[nivel] + (cal.institucional * institucional) / 100 - (cal.opinion * opinion) / 100 + cal.ruido * ruido;
}

/** A court below the Supreme Court is not a character: its leaning is drawn for each decision. */
export const fallaEnContra = (cal: CalibracionJusticia['juez'], nivel: Nivel, rng: Rng, exigencia = 0): boolean =>
  inclinacion(cal, nivel, 0, 0, 0) + cal.sesgo * rng.normal() > exigencia;
