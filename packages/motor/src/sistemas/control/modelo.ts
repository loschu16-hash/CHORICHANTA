/** Data and state of the files on public money and of conspiracies (D-113). */
import { z } from 'zod';
import type { Day } from '../../core/calendar';

export const ETAPAS_EXPEDIENTE = ['obra_frenada', 'auditoria', 'denuncia', 'investigacion', 'archivo', 'absolucion', 'sancion', 'inhabilitacion'] as const;
export type EtapaExpediente = (typeof ETAPAS_EXPEDIENTE)[number];
export const CERRADAS: readonly EtapaExpediente[] = ['archivo', 'absolucion', 'sancion', 'inhabilitacion'];
export type TipoExpediente = 'desvio' | 'sobreprecio' | 'coima';

export interface Expediente {
  id: string;
  tipo: TipoExpediente;
  obra: string;
  provincia: string;
  /** The ministry in charge, and who held it then. */
  cargo: string | null;
  ministro: string | null;
  /** An invented second-line official: not a character of the game. */
  funcionario: string;
  /** Who is accused: a fictional minister, or null for the second-line official. */
  acusado: string | null;
  /** Nobody in the game knows it until it is proven. */
  verdadero: boolean;
  monto: number;
  etapa: EtapaExpediente;
  proxima: Day | null;
  /** Case in the criminal courts, when the accused is a character. */
  penal: string | null;
  frenado: boolean;
  /** Who governed, and whether there was a Congress, when it happened. */
  presidente: string;
  sinCongreso: boolean;
  reabierto: boolean;
  pasos: { dia: Day; etapa: EtapaExpediente; texto: string }[];
}
export type EtapaConspiracion = 'calma' | 'rumores' | 'conspiracion';
export interface EstadoControl {
  expedientes: Expediente[];
  contador: number;
  ultimo: Day | null;
  /** Share of public works in spending when this President arrived. */
  referencia: { presidente: string; parte: number } | null;
  /** Last big crisis of any kind. */
  crisis: Day | null;
  conspiracion: { tension: number; etapa: EtapaConspiracion; desde: Day; ultimoIntento: Day | null };
}

const rango = z.tuple([z.number().min(0), z.number().min(0)]);
const parte = z.number().min(0).max(1);
const anios = { desde: z.number().int().optional(), hasta: z.number().int().optional() };
export const esquemaControl = () =>
  z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      pausa_entre_crisis: z.number().int().min(0),
      expedientes: z
        .object({
          por_anio: z.number().min(0), separacion: z.number().int().min(0), simultaneos: z.number().int().positive(),
          obra_frenada: parte, por_obra_frenada: z.number().min(1), por_deshonestidad: z.number().min(0),
          verdadero: parte, verdadero_por_punto: z.number().min(0).max(0.02), monto: rango,
          tipos: z.record(z.enum(['desvio', 'sobreprecio', 'coima']), z.object({ nombre: z.string(), caja: parte, texto: z.string() }).strict()),
          obras: z.array(z.object({ ...anios, nombres: z.array(z.string()).min(1) }).strict()).min(1), areas: z.array(z.string()).min(1),
          plazos: z.object({ auditoria: rango, denuncia: rango, investigacion: rango, resolucion: rango }).strict(),
          archivo_si_falso: parte, archivo_si_encubierto: parte, condena_si_verdadero: parte, inhabilitacion: parte, sancion_al_ministro: parte, inhabilitacion_meses: rango,
          ruptura: z.number().min(-100).max(100), ruptura_golpe: z.number().min(0), reaparece: parte, archivo_dias: z.number().int().positive(),
        })
        .strict(),
      organismos: z.array(z.object({ ...anios, nombre: z.string() }).strict()).min(1),
      funcionarios: z.object({ nombres: z.array(z.string()).min(1), apellidos: z.array(z.string()).min(1), cargo: z.string() }).strict(),
      conspiracion: z
        .object({
          epocas: z.array(z.object({ ...anios, factor: z.number().min(0).max(1.5), nombre: z.string(), quienes: z.string() }).strict()).min(1),
          sin_congreso: z.number().min(0),
          pisos: z.object({ gobernabilidad: z.number(), legitimidad: z.number(), paz_social: z.number() }).strict(),
          pesos: z.object({ gobernabilidad: z.number(), legitimidad: z.number(), paz_social: z.number() }).strict(),
          velocidad: parte,
          umbrales: z.object({ rumores: z.number(), conspiracion: z.number(), intento: z.number(), triunfo: z.number() }).strict(),
          dias: z.object({ rumores: z.number().int().positive(), conspiracion: z.number().int().positive() }).strict(),
          intento_mensual: parte, ruido: z.number().min(0), calma_dias: z.number().int().positive(),
          alivio: z.object({ investigar: z.number(), relevar: z.number(), convocar: z.number(), desmentir: z.number() }).strict(),
          peso_intento: z.number().min(0).max(50),
        })
        .strict(),
    })
    .strict();
export type DatosControl = z.infer<ReturnType<typeof esquemaControl>>;

/** The entry for a year, in a list of periods. */
export const delAnio = <T extends { desde?: number | undefined; hasta?: number | undefined }>(lista: readonly T[], anio: number): T =>
  lista.find((x) => anio >= (x.desde ?? -Infinity) && anio <= (x.hasta ?? Infinity)) ?? lista[lista.length - 1]!;
