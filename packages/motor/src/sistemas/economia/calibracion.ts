/**
 * Calibration of the macro model as content (D-011): every coefficient lives in
 * content/economia/calibracion.yaml. The schema is built from this key list, so
 * a missing or misspelled coefficient is a content error, not a silent default.
 */
import { z } from 'zod';

export const CLAVES_CALIBRACION = {
  confianza: [
    'referencia', 'legitimidad', 'legitimidad_referencia', 'gobernabilidad', 'gobernabilidad_referencia',
    'inflacion', 'inflacion_referencia', 'brecha', 'brecha_referencia', 'reservas', 'reservas_referencia', 'reservas_tope', 'velocidad', 'ruido',
  ],
  terminos_intercambio: ['reversion', 'ruido'],
  cambio: [
    'brecha_base', 'brecha_atraso', 'brecha_tasa', 'brecha_confianza', 'brecha_reservas', 'sin_cepo', 'velocidad', 'ruido',
    'inflacion_externa_mensual',
  ],
  inflacion: [
    'peso_expectativas', 'peso_devaluacion', 'peso_paralelo', 'traslado_tcr', 'brecha_producto', 'excedente_monetario', 'velocidad', 'ruido',
  ],
  expectativas: ['velocidad', 'anclaje_maximo'],
  dinero: ['semielasticidad', 'absorcion_mensual', 'esterilizacion_base', 'esterilizacion_tasa', 'esterilizacion_maxima'],
  comercio: [
    'elasticidad_x_terminos', 'elasticidad_x_tcr', 'elasticidad_m_ciclo', 'elasticidad_m_tcr', 'retencion_por_brecha', 'retencion_maxima',
    'cosecha_gruesa', 'cosecha_fina', 'invierno_energia', 'cepo_importaciones', 'servicios_elasticidad_tcr', 'elasticidad_x_retenciones', 'velocidad',
  ],
  flujos: ['tasa_real', 'confianza', 'riesgo', 'riesgo_tope', 'reservas_piso', 'cepo_salidas', 'ied_confianza', 'ied_riesgo', 'reprimida_por_brecha', 'reprimida_liberacion', 'reprimida_tope_meses'],
  corrida: ['umbral', 'maxima_mensual', 'desahogo', 'cepo', 'calma'],
  demanda: [
    'participacion_consumo', 'participacion_inversion', 'participacion_gasto', 'participacion_exportaciones', 'participacion_importaciones',
    'consumo_salario', 'consumo_desempleo', 'consumo_confianza', 'consumo_tasa',
    'inversion_confianza', 'inversion_tasa', 'inversion_brecha', 'inversion_producto', 'velocidad', 'aguinaldo_impulso', 'aguinaldo_dias',
  ],
  actividad: ['resistencia_desde', 'resistencia', 'crecimiento_potencial_anual', 'potencial_inversion', 'velocidad', 'industria_elasticidad', 'industria_tcr', 'industria_cepo'],
  salarios: ['indexacion', 'indexacion_plena_desde', 'indexacion_plena_en', 'recuperacion_paritarias', 'recuperacion_resto', 'desempleo'],
  trabajo: ['desempleo_natural', 'okun', 'velocidad'],
  social: ['elasticidad_pobreza', 'elasticidad_indigencia', 'desempleo_ingreso', 'velocidad'],
  mundo: ['riesgo_aversion', 'riesgo_tasa', 'flujo_aversion', 'flujo_tasa'],
  riesgo_pais: ['reservas', 'reservas_fondo', 'confianza', 'inflacion', 'resultado_fiscal', 'resultado_fiscal_referencia', 'deuda', 'deuda_referencia', 'piso', 'techo', 'piso_default', 'velocidad', 'ruido'],
} as const;

type Claves = typeof CLAVES_CALIBRACION;
export type Calibracion = { estado: 'a_calibrar' | 'calibrado' } & { [G in keyof Claves]: { [K in Claves[G][number]]: number } };

/** Fractions of a day's distance to target: must stay in (0, 1] to be stable. */
const VELOCIDADES = ['velocidad', 'reversion'];

export function esquemaCalibracion() {
  const grupos = Object.fromEntries(
    Object.entries(CLAVES_CALIBRACION).map(([g, claves]) => [
      g,
      z.object(Object.fromEntries(claves.map((k) => [k, VELOCIDADES.includes(k) ? z.number().gt(0).max(1) : z.number()]))).strict(),
    ]),
  );
  return z
    .object({ estado: z.enum(['a_calibrar', 'calibrado']), ...grupos })
    .strict()
    .superRefine((c, ctx) => {
      const cal = c as unknown as Calibracion;
      const i = cal.inflacion;
      if (Math.abs(i.peso_expectativas + i.peso_devaluacion - 1) > 1e-9) {
        ctx.addIssue({ code: 'custom', message: 'inflacion: peso_expectativas + peso_devaluacion debe ser 1 (homogeneidad de largo plazo)' });
      }
      const d = cal.demanda;
      const suma = d.participacion_consumo + d.participacion_inversion + d.participacion_gasto + d.participacion_exportaciones - d.participacion_importaciones;
      if (Math.abs(suma - 1) > 1e-9) ctx.addIssue({ code: 'custom', message: `demanda: las participaciones suman ${suma}, no 1 (C + I + G + X − M)` });
    }) as unknown as z.ZodType<Calibracion>;
}
