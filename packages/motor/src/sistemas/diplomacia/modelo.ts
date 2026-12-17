/** Data, state and formulas of diplomacy (Etapa 8B, D-064, D-065). */
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import { clamp } from '../../core/dmath';
import type { Rasgos } from '../actores';
import type { MedidaPropia } from './multilateral';
import type { ComercioPorTratados, EstadoTratado } from './tratados';

const peso = z.number().min(0).max(1);
const relacion = z.object({ relacion: z.number() }).strict();

export function esquemaDiplomacia(h: { id: z.ZodType<string> }) {
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      fuentes: z.record(z.string(), z.string()),
      embajadas: z
        .object({
          destinos: z.array(h.id).min(1), vacantes: z.array(h.id), dias_publicacion: z.number().int().min(1), dias_para_insistir: z.number().int().min(0),
          aportes: z
            .object({ vacante: z.number(), carrera: z.number(), politico: z.number(), afinidad: z.number(), carisma: z.number(), competencia: z.number(), en_consulta: z.number(), conflicto: z.number() })
            .strict(),
        })
        .strict(),
      visitas: z
        .object({
          anticipacion: z.tuple([z.number().int().min(1), z.number().int()]), relacion_minima: z.number(), espera: z.number().int().min(0), base: z.number(), afinidad: z.number(),
          recibir: peso, descuento_conflicto: z.number().int().min(0), iniciativa_mensual: peso, no_proponen: z.array(h.id), prestigio: z.record(z.string(), peso),
        })
        .strict(),
      conflictos: z
        .object({
          factor_relacion: z.tuple([z.number().min(0), z.number().min(0)]), escalar: peso, apagarse: peso,
          negociar: z.object({ base: peso, competencia: peso, relacion: peso, sin_canciller: peso }).strict(),
          ceder: relacion, protestar: relacion, retirar: relacion, ignorar: relacion, retiro_ajeno: relacion,
          respuesta_dias: z.number().int().min(1),
          motivos: z.array(z.object({ id: h.id, paises: z.array(h.id), anual: peso, texto: z.string().min(1), soberania: z.boolean().default(false) }).strict()).min(1),
        })
        .strict(),
      posiciones: z.record(
        z.string(),
        z
          .object({
            titulo: z.string().min(1),
            opciones: z.array(z.object({ id: h.id, texto: z.string().min(1), rumbo: z.number().min(-1).max(1), relaciones: z.record(z.string(), z.number()) }).strict()).min(2),
          })
          .strict(),
      ),
    })
    .strict();
}
export type DatosDiplomacia = z.infer<ReturnType<typeof esquemaDiplomacia>>;
export type MotivoConflicto = DatosDiplomacia['conflictos']['motivos'][number];

export const POSTURAS = ['ceder', 'negociar', 'protestar', 'retirar', 'ignorar'] as const;
export type Postura = (typeof POSTURAS)[number];

export interface Embajada {
  /** `carrera`: a professional diplomat, without a name of their own in the game. */
  tipo: 'vacante' | 'carrera' | 'politico';
  personaje: string | null;
  /** President who appointed them (Ley 20.957 art. 5). */
  autor: string | null;
  desde: Day;
  enConsulta: boolean;
}
export interface ConflictoDiplomatico { motivo: string; desde: Day; nivel: 1 | 2 | 3; postura: Postura | null }
export interface Visita { entidad: string; /** They come here. */ aca: boolean; fecha: Day; autor: string }

export interface EstadoDiplomacia {
  embajadas: Record<string, Embajada>;
  /** One at a time with each country. */
  conflictos: Record<string, ConflictoDiplomatico>;
  visitas: Visita[];
  ultimaVisita: Record<string, Day>;
  /** Year for which Congress (or a DNU) let the President leave the country. */
  permiso: number | null;
  /** What all of this adds to each relation in the long run; the system `exterior` reads it. */
  aportes: Record<string, number>;
  tratados: Record<string, EstadoTratado>;
  /** What treaties and sanctions do to trade; the systems `sectores` and `economia` read it. */
  comercio: ComercioPorTratados;
  /** Who sanctions us, and since when (8D). */
  sanciones: Record<string, Day>;
  /** What we do to others. `contestada`: they already decided whether to retaliate. */
  medidas: Record<string, { medida: MedidaPropia; desde: Day; contestada: boolean }>;
  /** Loans on their way. */
  creditos: { organismo: string; monto: number; fecha: Day }[];
  ultimoCredito: Record<string, Day>;
}

/** Points an embassy adds: an envoy who gets along with the host is worth more than a career diplomat, and one who does not, less. */
export function aporteDeEmbajada(d: DatosDiplomacia, e: Embajada, rasgos: Rasgos | null, afinidadConElPais: number): number {
  const k = d.embajadas.aportes;
  const propio =
    e.tipo === 'politico' && rasgos
      ? k.politico + k.afinidad * afinidadConElPais + (k.carisma * (rasgos.carisma - 50)) / 50 + (k.competencia * (rasgos.competencia - 50)) / 50
      : e.tipo === 'carrera' ? k.carrera : k.vacante;
  return e.enConsulta ? Math.min(propio, k.en_consulta) : propio;
}

/** Chance that a talk closes a dispute this month. */
export function chanceDeAcuerdo(d: DatosDiplomacia, competencia: number | null, relacionActual: number): number {
  const k = d.conflictos.negociar;
  return competencia === null ? k.sin_canciller : clamp(k.base + (k.competencia * competencia) / 100 + (k.relacion * relacionActual) / 100, 0.05, 0.9);
}

/** How much likelier a dispute is with a country that does not like us. */
export function factorDeConflicto(d: DatosDiplomacia, relacionActual: number): number {
  const [amigo, enemigo] = d.conflictos.factor_relacion;
  return enemigo + ((amigo - enemigo) * (clamp(relacionActual, -100, 100) + 100)) / 200;
}
