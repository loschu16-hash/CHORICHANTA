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
  const p01 = () => z.number().min(0).max(1);
  const porTamano = () => z.object({ chico: p01(), grande: p01() }).strict();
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
      corte: z.object({ dias_publicacion: dias, dias_para_insistir: dias, gratitud: z.number().min(0).max(100), voto_recordado: z.number().min(0).max(100) }).strict(),
      consejo: z
        .object({
          vacancia_inicial: z.number().min(0).max(1), bajas_por_anio: z.number().min(0).max(1), dias_entre_ternas: dias, lote: z.number().min(0.001).max(1),
          politizacion: z.number().min(0), demora: z.number().min(0),
        })
        .strict(),
      penal: z
        .object({
          retorno: z.object({ nacion: porTamano(), provincia: porTamano() }).strict(),
          deteccion_anual: p01(), deteccion_en_el_poder: z.number().min(0), deteccion_grande: z.number().min(1),
          denuncia: z.object({ desobediencia: p01(), abuso_de_autoridad: p01() }).strict(),
          prueba: z.object({ corrupcion: p01(), desobediencia: p01(), abuso_de_autoridad: p01(), dispersion: z.number().min(0) }).strict(),
          umbral: z.object({ procesar: z.number(), condenar: z.number() }).strict(),
          favor: z.number(), ruido: z.number().min(0), rechazo_280: p01(), inhabilitacion_meses: dias, remocion_provincial: p01(),
          plazos: z.object({ investigacion: dias, juicio: dias, casacion: dias, corte: dias, prescripcion: dias, entre_retornos: dias, repetir_pedido: dias }).strict(),
          peso: z.object({ procesado: z.number().min(0), condenado: z.number().min(0), indulto: z.number().min(0) }).strict(),
        })
        .strict(),
      patrimonial: z
        .object({ plazo_expropiacion: dias, dispersion_tasacion: z.number().min(0), parte_provincial: p01(), reclamo_minimo: z.number().min(0), merito_fondos: z.number(), federal: z.number() })
        .strict(),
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

export type Delito = 'corrupcion' | 'desobediencia' | 'abuso_de_autoridad';
/** A criminal case against an official (6C). */
export interface CausaPenal {
  id: string;
  imputado: string;
  delito: Delito;
  /** Day of the crime. */
  dia: Day;
  /** 0..1: how solid the evidence is. */
  prueba: number;
  /** MARS. */
  monto: number;
  etapa: 'investigacion' | 'juicio' | 'casacion' | 'corte' | 'firme' | 'cerrada';
  proxima: Day;
  procesado: Day | null;
  fallos: { dia: Day; instancia: Instancia; contra: boolean; votos: Record<string, VotoJuez> }[];
  votosAnunciados: Record<string, VotoJuez>;
  resultado: 'condena' | 'absolucion' | 'sobreseimiento' | 'indulto' | null;
  /** Last day the court asked for the convict to be separated from office. */
  pedido: Day | null;
  cumplida: boolean;
  antesDelIndulto: { etapa: CausaPenal['etapa']; resultado: CausaPenal['resultado'] } | null;
}

/** Money claimed from the State (6C). */
export interface CausaPatrimonial {
  id: string;
  tipo: 'expropiacion' | 'fondos';
  caratula: string;
  demandado: string;
  empresa: string | null;
  /** `fondos`: each province's claim (MARS). */
  reclamos: { provincia: string; personaje: string; monto: number }[];
  /** `expropiacion`: the company's value (MUSD). */
  montoUSD: number;
  desde: Day;
  etapa: 'sentencia' | 'cerrada';
  proxima: Day;
  votosAnunciados: Record<string, VotoJuez>;
  resultado: 'acuerdo' | 'condena' | 'rechazada' | 'abstracta' | null;
}

export interface EstadoJusticia {
  causas: Record<string, Causa>;
  /** Number of justices the law sets (Ley 26.183: five). */
  miembros: number;
  /** Only the terms that do not end at 75: new appointments after that age, and in commission (`norma`, the decree). */
  mandatos: Record<string, { hasta: Day; norma: string | null }>;
  /** Whether the last vacancy occurred during Congress's recess (CN art. 99 inc. 19). */
  vacanteEnReceso: boolean;
  /** Federal courts below the Supreme Court. */
  tribunales: {
    /** Share of the posts without a judge. */
    vacancia: number;
    /** By President: share of the posts held by judges close to them. */
    cercanos: Record<string, number>;
    proximaTerna: Day;
    /** Chosen from the last shortlist, awaiting the Senate. */
    propuesta: { cercania: number; presidente: string } | null;
  };
  /** Crimes nobody knows about yet (6C). `expuesto`: a journalist published it (7C), and the Justice opens a case the next day. */
  ilicitos: { personaje: string; dia: Day; monto: number; grande: boolean; descubierto: boolean; expuesto?: boolean }[];
  penales: Record<string, CausaPenal>;
  /** Convicts who cannot hold office, until that day (null = for life). */
  inhabilitados: Record<string, Day | null>;
  patrimoniales: Record<string, CausaPatrimonial>;
  /** Judges of the Supreme Court named by decree, with all the power of the State (D-116). */
  deFacto?: string[];
  /** Whether the characters added after the save was made were already filled in. */
  completo: boolean;
}

/** Above 0, the judge sides against the decree: its faults, how much the judge values institutions, and what they think of who signed it. */
export function inclinacion(cal: CalibracionJusticia['juez'], nivel: Nivel, institucional: number, opinion: number, ruido: number): number {
  return cal.merito[nivel] + (cal.institucional * institucional) / 100 - (cal.opinion * opinion) / 100 + cal.ruido * ruido;
}

/** A court below the Supreme Court is not a character: its leaning is drawn for each decision. `favor`: −100..100, towards who signed it (6B). */
export const fallaEnContra = (cal: CalibracionJusticia['juez'], nivel: Nivel, favor: number, rng: Rng, exigencia = 0): boolean =>
  inclinacion(cal, nivel, 0, favor, 0) + cal.sesgo * rng.normal() > exigencia;
