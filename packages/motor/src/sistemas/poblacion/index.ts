/**
 * Sistema `poblacion` (Etapa 2: estructura). Population of each jurisdiction
 * (real, Censo 2022) split into socioeconomic strata. The split is scenario
 * data: plausible, not official (D-012). Daily life, incomes and opinion by
 * stratum arrive in Etapa 7.
 */
import { z } from 'zod';
import type { SystemDef } from '../../core/system';
import { REGIONES, ServicioProvincias, type DatosJurisdicciones } from '../provincias';

function esquemaDatosEscenario(h: { id: z.ZodType<string> }) {
  const reparto = z.record(z.string(), z.number());
  return z
    .object({
      estratos: z.array(z.object({ id: h.id, nombre: z.string().min(1), descripcion: z.string().optional() }).strict()).min(2),
      /** National shares by stratum (add up to 1). */
      participacion_nacional: reparto,
      /** Additive adjustments by region (each adds up to 0). */
      ajustes_region: z.record(z.string(), reparto).default({}),
    })
    .strict()
    .superRefine((d, ctx) => {
      const ids = new Set(d.estratos.map((e) => e.id));
      const suma = Object.values(d.participacion_nacional).reduce((s, v) => s + v, 0);
      if (Math.abs(suma - 1) > 0.0001) ctx.addIssue({ code: 'custom', message: `participacion_nacional suma ${suma}, no 1` });
      for (const k of Object.keys(d.participacion_nacional)) if (!ids.has(k)) ctx.addIssue({ code: 'custom', message: `estrato inexistente: "${k}"` });
      for (const [region, aj] of Object.entries(d.ajustes_region)) {
        if (!(REGIONES as readonly string[]).includes(region)) ctx.addIssue({ code: 'custom', message: `"${region}" no es una región del juego (${REGIONES.join(', ')})` });
        const s = Object.values(aj).reduce((a, v) => a + v, 0);
        if (Math.abs(s) > 0.0001) ctx.addIssue({ code: 'custom', message: `los ajustes de "${region}" suman ${s}, no 0` });
        for (const k of Object.keys(aj)) if (!ids.has(k)) ctx.addIssue({ code: 'custom', message: `estrato inexistente en "${region}": "${k}"` });
      }
    });
}
type DatosPoblacion = z.infer<ReturnType<typeof esquemaDatosEscenario>>;

export interface EstadoPoblacion {
  estratos: { id: string; nombre: string }[];
  jurisdicciones: Record<string, { estratos: Record<string, { personas: number }> }>;
}

/**
 * Splits `total` into integer parts proportional to `shares` whose sum is
 * exactly `total` (largest remainder; ties by order).
 */
export function repartirEnteros(total: number, shares: Record<string, number>): Record<string, number> {
  const entries = Object.entries(shares).map(([k, s]) => [k, Math.max(0, s)] as const);
  const suma = entries.reduce((a, [, s]) => a + s, 0);
  if (suma <= 0) throw new Error('No hay participaciones positivas para repartir');
  const base = entries.map(([k, s]) => {
    const exacto = (total * s) / suma;
    return { k, n: Math.floor(exacto), resto: exacto - Math.floor(exacto) };
  });
  let falta = total - base.reduce((a, b) => a + b.n, 0);
  for (const b of [...base].sort((x, y) => y.resto - x.resto)) {
    if (falta <= 0) break;
    b.n += 1;
    falta -= 1;
  }
  return Object.fromEntries(base.map((b) => [b.k, b.n]));
}

export const sistemaPoblacion: SystemDef<EstadoPoblacion> = {
  id: 'poblacion',
  version: 1,
  dependeDe: ['provincias'],
  esquemaEscenario: (h) => esquemaDatosEscenario(h),
  variables: [
    { ruta: 'poblacion.jurisdicciones.*.estratos.*.personas', tipo: 'numero', escribible: false, min: 0, descripcion: 'Personas en el estrato' },
  ],

  estadoInicial({ escenario, contenido }) {
    const datos = escenario.datos.poblacion as DatosPoblacion | undefined;
    const estado: EstadoPoblacion = { estratos: [], jurisdicciones: {} };
    if (!datos) return estado;
    const prov = new ServicioProvincias(contenido['provincias.jurisdicciones'] as DatosJurisdicciones);
    estado.estratos = datos.estratos.map((e) => ({ id: e.id, nombre: e.nombre }));
    for (const j of prov.todas()) {
      const ajuste = datos.ajustes_region[j.region] ?? {};
      const shares = Object.fromEntries(datos.estratos.map((e) => [e.id, (datos.participacion_nacional[e.id] ?? 0) + (ajuste[e.id] ?? 0)]));
      const personas = repartirEnteros(j.poblacion, shares);
      estado.jurisdicciones[j.id] = { estratos: Object.fromEntries(Object.entries(personas).map(([k, n]) => [k, { personas: n }])) };
    }
    return estado;
  },
};
