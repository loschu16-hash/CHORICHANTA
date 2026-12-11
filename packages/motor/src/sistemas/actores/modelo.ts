/**
 * Characters: traits, goals, relations with memory (02-ARQUITECTURA §7).
 */
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import { clamp } from '../../core/dmath';
import { afinidad, esquemaIdeologiaParcial, type Ideologia } from '../comun/ideologia';

export const RASGOS = ['lealtad', 'ambicion', 'pragmatismo', 'honestidad', 'ego', 'competencia', 'carisma'] as const;
export type Rasgo = (typeof RASGOS)[number];
export type Rasgos = Record<Rasgo, number>;

/** What a character wants. Weights 0..1. Actions and decision options declare their contribution to these. */
export const OBJETIVOS = {
  reeleccion: 'Conservar el cargo',
  ascenso: 'Llegar a un cargo más alto',
  fondos_provincia: 'Conseguir recursos para su provincia',
  imagen: 'Cuidar y mejorar su imagen pública',
  enriquecimiento: 'Beneficio personal',
  liderazgo_partido: 'Ganar poder dentro de su partido',
  ideologia: 'Impulsar sus ideas',
  estabilidad: 'Evitar crisis y conflictos',
} as const;
export type Objetivo = keyof typeof OBJETIVOS;
export const IDS_OBJETIVOS = Object.keys(OBJETIVOS) as Objetivo[];

const rasgo = z.number().min(0).max(100);
export const esquemaRasgos = z.object(Object.fromEntries(RASGOS.map((r) => [r, rasgo])) as Record<Rasgo, typeof rasgo>).strict();
const peso = z.number().min(0).max(1);
export const esquemaObjetivos = z
  .object(Object.fromEntries(IDS_OBJETIVOS.map((o) => [o, peso.optional()])) as Record<Objetivo, z.ZodOptional<typeof peso>>)
  .strict();

export function esquemaArquetipos(h: { id: z.ZodType<string> }) {
  return z
    .object({
      arquetipos: z
        .array(
          z
            .object({
              id: h.id,
              nombre: z.string().min(1),
              descripcion: z.string().min(1),
              rasgos: esquemaRasgos,
              objetivos: esquemaObjetivos,
            })
            .strict(),
        )
        .min(1),
    })
    .strict();
}
export type DatosArquetipos = z.infer<ReturnType<typeof esquemaArquetipos>>;

export function esquemaDatosEscenario(h: { id: z.ZodType<string> }) {
  const personaje = z
    .object({
      id: h.id,
      nombre: z.string().min(1),
      nacimiento: z.number().int().min(1920).max(2010),
      /** Jurisdiction of origin. */
      provincia: z.string(),
      partido: z.string().nullable().default(null),
      faccion: z.string().optional(),
      arquetipo: z.string(),
      /** Roles: presidente, vicepresidente, gobernador:<prov>, diputado:<prov>, senador:<prov>... */
      cargos: z.array(z.string()).default([]),
      rasgos: esquemaRasgos.partial().default({}),
      objetivos: esquemaObjetivos.default({}),
      /** Absolute values for some axes; the rest come from party/faction line plus individual variation. */
      ideologia: esquemaIdeologiaParcial.default({}),
      notoriedad: z.number().min(0).max(100).optional(),
      descripcion: z.string().optional(),
    })
    .strict();

  const relacion = z
    .object({
      de: z.string(),
      hacia: z.string(),
      valor: z.number().min(-100).max(100),
      texto: z.string().min(1),
      /** Days until it fades out; without it, the motive is permanent. */
      dias: z.number().int().min(1).optional(),
      reciproca: z.boolean().default(false),
    })
    .strict();

  return z
    .object({ personajes: z.array(personaje).min(1), relaciones: z.array(relacion).default([]) })
    .strict()
    .superRefine((d, ctx) => {
      const ids = new Set<string>();
      for (const p of d.personajes) {
        if (ids.has(p.id)) ctx.addIssue({ code: 'custom', message: `personaje repetido: "${p.id}"` });
        ids.add(p.id);
      }
      for (const r of d.relaciones) {
        if (!ids.has(r.de) || !ids.has(r.hacia)) ctx.addIssue({ code: 'custom', message: `relación con personaje inexistente: ${r.de} → ${r.hacia}` });
        if (r.de === r.hacia) ctx.addIssue({ code: 'custom', message: `relación de un personaje consigo mismo: ${r.de}` });
      }
    });
}
export type DatosActores = z.infer<ReturnType<typeof esquemaDatosEscenario>>;

/** A reason to like or dislike someone. It fades linearly until `vence` (null = permanent). */
export interface Motivo {
  id: string;
  texto: string;
  valor: number;
  desde: Day;
  vence: Day | null;
}

export interface Personaje {
  id: string;
  nombre: string;
  nacimiento: number;
  provincia: string;
  partido: string | null;
  faccion: string | null;
  arquetipo: string;
  cargos: string[];
  rasgos: Rasgos;
  objetivos: Record<Objetivo, number>;
  ideologia: Ideologia;
  notoriedad: number;
  activo: boolean;
  /** Day of the week (0–6) on which the AI thinks. */
  diaPensar: number;
  /** Motives towards other characters, by character id. */
  relaciones: Record<string, Motivo[]>;
}

export interface EstadoActores {
  personajes: Record<string, Personaje>;
}

export function valorMotivo(m: Motivo, hoy: Day): number {
  if (m.vence === null) return m.valor;
  if (hoy >= m.vence) return 0;
  if (hoy <= m.desde) return m.valor;
  return (m.valor * (m.vence - hoy)) / (m.vence - m.desde);
}

/**
 * Coefficients of the opinion model. ⚠ To be moved to content calibration
 * (D-011) when balancing starts (Etapa 11).
 * Real parties sit at ideological distances of about 0.05–0.45 on the 0–1
 * scale, so the neutral point is placed at 0.25.
 */
export const OPINION = {
  distanciaNeutral: 0.25,
  escalaIdeologica: 150,
  mismoPartido: 15,
  mismaFaccion: 10,
  mismaCoalicion: 5,
  partidoRival: -10,
} as const;

/**
 * What `de` thinks of `hacia` today (−100..100): ideological distance,
 * shared party/faction/coalition or partisan rivalry, plus remembered motives
 * (fading over time).
 */
export function opinion(
  estado: EstadoActores,
  de: string,
  hacia: string,
  hoy: Day,
  /** Required: without it, coalition partners would be scored as rivals. */
  coalicionDe: (partido: string) => string | null,
): number {
  const a = estado.personajes[de];
  const b = estado.personajes[hacia];
  if (!a || !b) throw new Error(`Personaje inexistente: ${!a ? de : hacia}`);
  let v = (OPINION.distanciaNeutral - (1 - afinidad(a.ideologia, b.ideologia))) * OPINION.escalaIdeologica;
  if (a.partido && a.partido === b.partido) {
    v += OPINION.mismoPartido;
    if (a.faccion && a.faccion === b.faccion) v += OPINION.mismaFaccion;
  } else if (a.partido && b.partido) {
    const ca = coalicionDe(a.partido);
    v += ca && ca === coalicionDe(b.partido) ? OPINION.mismaCoalicion : OPINION.partidoRival;
  }
  for (const m of a.relaciones[hacia] ?? []) v += valorMotivo(m, hoy);
  return clamp(v, -100, 100);
}

/** Stable weekday for a character's thinking, derived from its id. */
export function diaDePensar(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 7;
}
