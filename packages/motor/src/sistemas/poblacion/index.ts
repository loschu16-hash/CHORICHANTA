/**
 * Sistema `poblacion` (Etapa 2: estructura). Population of each jurisdiction
 * (real, Censo 2022) split into socioeconomic strata. The split is scenario
 * data: plausible, not official (D-012). Since Etapa 7A people move between
 * strata as poverty does.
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
  /** Poverty and shares by stratum on the first day: what changes is measured against them. Null until then. */
  base: { pobreza: number; indigencia: number; partes: Record<string, Record<string, number>> } | null;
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

/**
 * Shares by stratum when poverty changes: each province's poor grow as the
 * country's, and the rest shrinks in proportion. ⚠ Assumes the two lowest
 * strata are `indigencia` and `pobreza` (the ones the INDEC measures).
 */
export function redistribuir(partes: Record<string, number>, antes: { pobreza: number; indigencia: number }, hoy: { pobreza: number; indigencia: number }): Record<string, number> {
  const i0 = partes.indigencia ?? 0;
  const p0 = partes.pobreza ?? 0;
  const indigencia = (i0 * hoy.indigencia) / antes.indigencia;
  const pobreza = (p0 * (hoy.pobreza - hoy.indigencia)) / (antes.pobreza - antes.indigencia);
  const tope = Math.min(1, 0.95 / (indigencia + pobreza));
  const pobres = (indigencia + pobreza) * tope;
  return Object.fromEntries(Object.entries(partes).map(([k, v]) => [k, k === 'indigencia' ? indigencia * tope : k === 'pobreza' ? pobreza * tope : (v * (1 - pobres)) / (1 - i0 - p0)]));
}

export const sistemaPoblacion: SystemDef<EstadoPoblacion> = {
  id: 'poblacion',
  version: 2,
  migraciones: { 1: (viejo) => ({ ...(viejo as object), base: null }) },
  dependeDe: ['provincias'],
  esquemaEscenario: (h) => esquemaDatosEscenario(h),
  variables: [
    { ruta: 'poblacion.jurisdicciones.*.estratos.*.personas', tipo: 'numero', escribible: false, min: 0, descripcion: 'Personas en el estrato' },
  ],

  estadoInicial({ escenario, contenido }) {
    const datos = escenario.datos.poblacion as DatosPoblacion | undefined;
    const estado: EstadoPoblacion = { base: null, estratos: [], jurisdicciones: {} };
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

  procesos: [
    {
      // Poverty is the economy's; here, how many people it is in each province. Once a month.
      id: 'poblacion.movilidad',
      fase: 'sociedad',
      frecuencia: { tipo: 'mensual', dia: 1 },
      ejecutar(ctx) {
        const social = (ctx.estado.economia as { social?: { pobreza: number; indigencia: number } } | undefined)?.social;
        const p = ctx.propio;
        if (!social || Object.keys(p.jurisdicciones).length === 0) return;
        const total = (j: EstadoPoblacion['jurisdicciones'][string]) => Object.values(j.estratos).reduce((s, x) => s + x.personas, 0);
        p.base ??= {
          pobreza: social.pobreza, indigencia: social.indigencia,
          partes: Object.fromEntries(Object.entries(p.jurisdicciones).map(([id, j]) => [id, Object.fromEntries(Object.entries(j.estratos).map(([k, x]) => [k, x.personas / total(j)]))])),
        };
        for (const [id, j] of Object.entries(p.jurisdicciones)) {
          for (const [k, n] of Object.entries(repartirEnteros(total(j), redistribuir(p.base.partes[id]!, p.base, social)))) j.estratos[k]!.personas = n;
        }
      },
    },
  ],
};
