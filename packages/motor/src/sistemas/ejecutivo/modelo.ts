import { dictaduraVigente, historicoDe } from '../../core/regimen';
/**
 * Executive model: cabinet, decrees, countersignature (refrendo) and
 * governability (D-015, D-026, D-027).
 */
import { z } from 'zod';
import type { LegalityLevel } from '../../core/actions';
import type { Day } from '../../core/calendar';
import { clamp } from '../../core/dmath';
import type { GameState } from '../../core/state';
import { opinion, type EstadoActores, type Personaje } from '../actores/modelo';
import type { EstadoCongreso } from '../congreso';
import type { EstadoPartidos } from '../partidos';
import type { EstadoProvincias } from '../provincias';
import type { Reversion } from './vigencia';

export interface Ministerio {
  id: string;
  nombre: string;
  titular: string | null;
}

/** A decree in the official registry ("Boletín Oficial"). */
import type { MedidaDictada } from './facto';

export interface Norma {
  id: string;
  /** "Decreto 12/2027", "DNU 3/2028". */
  titulo: string;
  /** `decreto_ley`: a norm with the force of law signed while there was no Congress (D-111). */
  tipo: 'decreto' | 'dnu' | 'decreto_ley';
  numero: number;
  anio: number;
  dia: Day;
  /** Action that issued it. */
  medida: string;
  resumen: string;
  firmante: string;
  refrendos: string[];
  /** Ministers who refused to countersign: without countersignature the act has no efficacy (CN art. 100). */
  negativas: string[];
  /** Required offices that were vacant (no countersignature possible). */
  vacantes: string[];
  eficaz: boolean;
  vigente: boolean;
  /** Stopped by a court's injunction (6A): not in force, but it can come back. */
  suspendida: boolean;
  /** How to undo the measure if a court or Congress takes the decree down, or null if it cannot be undone. */
  reversion: Reversion | null;
  legalidad: LegalityLevel | 'sin_evaluar';
  // Only norms with the force of law:
  /** What was written, as it was written. Only `medidas` change the country. */
  texto?: string;
  medidas?: MedidaDictada[];
  /** What it was signed under (content/ejecutivo/gobierno_de_facto.yaml). */
  marco?: string;
  /** Whether the measures were carried out, and what stops them if not. */
  aplicada?: boolean;
  traba?: string | null;
  reemplaza?: string;
  fin?: { dia: Day; por: string | null };
}

export interface Gobernabilidad {
  /** 0..100. */
  total: number;
  /** 0..100 each. */
  legislativo: number;
  territorial: number;
  gabinete: number;
  /** Fiscal capacity (sistema `fiscal`, Etapa 4B). Since version 2. */
  fiscal: number;
  /** Social peace (sistema `conflictos`, Etapa 7B). Since version 4. */
  social: number;
}

export interface EstadoEjecutivo {
  jefatura: Ministerio;
  ministerios: Record<string, Ministerio>;
  agenda: { semanal: number; disponibles: number };
  normas: Norma[];
  /** Decree numbering per year. */
  contador: Record<string, number>;
  /** Set when an interim president holds office until the Legislative Assembly decides (Ley 20.972). */
  presidenciaInterina: boolean;
  gobernabilidad: Gobernabilidad;
}

export const CARGO_JGM = 'jefe_gabinete';
export const cargoMinistro = (id: string) => `ministro:${id}`;

export function esquemaEscenarioEjecutivo(h: { id: z.ZodType<string> }) {
  return z
    .object({
      /** Presidential agenda: meetings and appointments per week. */
      agenda_semanal: z.number().int().min(1).max(20),
      jefatura_de_gabinete: z.object({ nombre: z.string().min(1), titular: z.string().nullable() }).strict(),
      ministerios: z.array(z.object({ id: h.id, nombre: z.string().min(1), titular: z.string().nullable() }).strict()).min(1),
    })
    .strict();
}
export type DatosEjecutivo = z.infer<ReturnType<typeof esquemaEscenarioEjecutivo>>;

/** Actor id holding an exact role, if any. */
export function titularDeRol(estado: GameState, rol: string): string | null {
  for (const a of Object.values(estado.nucleo.actores)) if (a.roles.includes(rol)) return a.id;
  return null;
}

export function coalicionDe(estado: GameState): (partido: string) => string | null {
  const p = estado.partidos as EstadoPartidos | undefined;
  return (partido) => p?.partidos[partido]?.coalicion ?? null;
}

const RIESGO: Record<LegalityLevel | 'sin_evaluar', number> = { sin_evaluar: 0, legal: 0, gris: 0.4, ilegal: 0.8, inconstitucional: 1 };

/** Coefficients of the countersignature decision (D-027). ⚠ To be calibrated (Etapa 11). */
export const REFRENDO = { lealtad: 0.8, opinion: 0.6, base: 0.2, riesgo: 1.5 } as const;

/**
 * Whether a minister countersigns a decree (CN art. 100). Loyalty and a good
 * opinion of the president push to sign; legal risk weighted by honesty
 * pushes to refuse. Deterministic: a refusal must be explainable.
 */
export function refrendaria(ministro: Personaje, opinionDelPresidente: number, legalidad: LegalityLevel | 'sin_evaluar'): boolean {
  const u =
    (ministro.rasgos.lealtad / 100) * REFRENDO.lealtad +
    (opinionDelPresidente / 100) * REFRENDO.opinion +
    REFRENDO.base -
    RIESGO[legalidad] * (ministro.rasgos.honestidad / 100) * REFRENDO.riesgo;
  return u > 0;
}

/** Weights of governability (D-026, revised by D-031 with the fiscal component and by D-057 with social peace). */
export const GOBERNABILIDAD = { legislativo: 0.35, territorial: 0.25, gabinete: 0.15, fiscal: 0.1, social: 0.15, umbralAfinidad: 15 } as const;

/**
 * Real capacity to govern (D-015, D-026):
 * - legislative: own seats plus half of the seats of parties whose leader likes the president;
 * - territorial: governors' alignment weighted by population;
 * - cabinet: ministers' opinion of the president;
 * - fiscal: the Treasury's capacity (result, money printing, ATN fund to negotiate with), if the system exists.
 */
export function calcularGobernabilidad(estado: GameState, hoy: Day, poblacion: (provincia: string) => number): Gobernabilidad {
  const presidente = titularDeRol(estado, 'presidente');
  const actores = estado.actores as EstadoActores;
  const congreso = estado.congreso as EstadoCongreso | undefined;
  const provincias = estado.provincias as EstadoProvincias | undefined;
  const ejecutivo = estado.ejecutivo as EstadoEjecutivo;
  const partidos = estado.partidos as EstadoPartidos | undefined;
  const coal = coalicionDe(estado);
  const op = (de: string) => (presidente && actores.personajes[de] && actores.personajes[presidente] ? opinion(actores, de, presidente, hoy, coal) : 0);

  // Legislative support.
  let legislativo = 0;
  if (congreso && Object.keys(congreso.bancas).length > 0 && !(historicoDe(estado)&&dictaduraVigente(estado,hoy))) {
    // Blocs outside the President's camp whose leader thinks well of them count half (a bloc that split, through its own leader).
    const afines = new Set(
      Object.values(congreso.bloques)
        .filter((b) => {
          const partido = partidos?.partidos[b.partido];
          const lider = (b.faccion ? partido?.facciones[b.faccion]?.lider : null) ?? partido?.lider;
          return !!lider && op(lider) > GOBERNABILIDAD.umbralAfinidad;
        })
        .map((b) => b.id),
    );
    const porCamara = (['diputados', 'senado'] as const).map((c) => {
      const bancas = Object.values(congreso.bancas).filter((b) => b.camara === c);
      const apoyo = bancas.reduce((s, b) => s + (congreso.oficialismo.includes(b.partido) && !congreso.bloques[b.bloque]?.faccion ? 1 : afines.has(b.bloque) ? 0.5 : 0), 0);
      return apoyo / bancas.length;
    });
    legislativo = (((porCamara[0] ?? 0) + (porCamara[1] ?? 0)) / 2) * 100;
  }

  // Territorial support.
  let territorial = 0;
  if (provincias) {
    let suma = 0;
    let pob = 0;
    for (const [id, g] of Object.entries(provincias.jurisdicciones)) {
      const p = poblacion(id);
      suma += p * ((g.alineamiento + 100) / 200);
      pob += p;
    }
    territorial = pob > 0 ? (suma / pob) * 100 : 0;
  }

  // Cabinet cohesion.
  const miembros = [ejecutivo.jefatura.titular, ...Object.values(ejecutivo.ministerios).map((m) => m.titular)].filter((x): x is string => !!x);
  const gabinete = miembros.length > 0 ? (miembros.reduce((s, id) => s + (op(id) + 100) / 200, 0) / miembros.length) * 100 : 0;

  // Fiscal capacity and social peace, read without importing their systems. Without them, the other weights are rescaled.
  const fiscal = (estado.fiscal as { indicadores?: { capacidadFiscal?: number } } | undefined)?.indicadores?.capacidadFiscal;
  const social = (estado.conflictos as { pazSocial?: number } | undefined)?.pazSocial;
  const g = GOBERNABILIDAD;
  const partes: [number, number | undefined][] = [[g.legislativo, legislativo], [g.territorial, territorial], [g.gabinete, gabinete], [g.fiscal, fiscal], [g.social, social]];
  const hay = partes.filter((x): x is [number, number] => x[1] !== undefined);
  const total = hay.reduce((s, [peso, v]) => s + peso * v, 0) / hay.reduce((s, [peso]) => s + peso, 0);
  const r = (x: number) => Math.round(clamp(x, 0, 100) * 10) / 10;
  return { total: r(total), legislativo: r(legislativo), territorial: r(territorial), gabinete: r(gabinete), fiscal: r(fiscal ?? 0), social: r(social ?? 0) };
}
