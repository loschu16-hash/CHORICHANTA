/**
 * Sistema `exterior`. Real countries and international organizations
 * (content/exterior), with fictional heads of government (D-012). Since Etapa 8A
 * the world moves by itself: markets, crises, elections abroad, and relations
 * that follow each government's interests (D-062, D-063).
 *
 * Signals: exterior.crisis, exterior.eleccion, exterior.asume.
 */
import { z } from 'zod';
import { toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import type { GameState } from '../../core/state';
import type { ContentBundle, ProcessContext, SystemDef } from '../../core/system';
import { EJES, esquemaIdeologia, type Ideologia } from '../comun/ideologia';
import { afinidadExterior, chanceOficialismo, eligeHoy, esquemaMundo, mundoInicial, pasoMundo, type DatosMundo, type EstadoMundo, type ReglaGobierno } from './mundo';

function esquemaCatalogo(h: { id: z.ZodType<string> }) {
  return z
    .object({
      fuentes: z.record(z.string(), z.string()),
      entidades: z
        .array(
          z
            .object({
              id: h.id,
              nombre: z.string().min(1),
              tipo: z.enum(['pais', 'organismo']),
              region: z.string().min(1),
              /** Blocs and forums it belongs to (Mercosur, G20, BRICS, OTAN, OCDE, UE...). */
              bloques: z.array(z.string()).default([]),
              limitrofe: z.boolean().default(false),
              verificar: z.string().optional(),
            })
            .strict(),
        )
        .min(1),
    })
    .strict();
}
export type CatalogoExterior = z.infer<ReturnType<typeof esquemaCatalogo>>;

function esquemaDatosEscenario() {
  return z
    .object({
      entidades: z.record(
        z.string(),
        z
          .object({
            relacion: z.number().min(-100).max(100),
            /** Fictional head of government or of the organization. */
            conduccion: z.object({ nombre: z.string().min(1), cargo: z.string().min(1), ideologia: esquemaIdeologia.optional() }).strict(),
          })
          .strict(),
      ),
    })
    .strict();
}
type DatosEscenarioExterior = z.infer<ReturnType<typeof esquemaDatosEscenario>>;

export interface EntidadExterior {
  /** −100 (hostility) .. 100 (strategic partnership). */
  relacion: number;
  conduccion: { nombre: string; cargo: string; ideologia: Ideologia | null };
}

export interface GobiernoExterior {
  /** Consecutive terms of whoever leads, and whether the opposition of the start is now in power. */
  seguidos: number;
  alternativa: boolean;
  /** Elected, waiting to take office. */
  electo: { fecha: Day; conduccion: EntidadExterior['conduccion']; alternativa: boolean; sigue: boolean } | null;
  /** What the relation has apart from affinity: history, trade, old wounds. */
  historia: number;
  /** Ideas of the side that governed when the game began. */
  origen: Ideologia | null;
}

export interface EstadoExterior {
  entidades: Record<string, EntidadExterior>;
  /** Null until the first day (also in a game saved before Etapa 8A). */
  mundo: EstadoMundo | null;
  gobiernos: Record<string, GobiernoExterior>;
}

const CAUSA: Cause = { tipo: 'proceso', id: 'exterior.dia' };
type Ctx = ProcessContext<EstadoExterior>;

/** Reads our President, the cepo and the debt without importing those systems (they depend on this one). */
function nuestroGobierno(estado: GameState, d: DatosMundo): { ideologia: Ideologia | null; negocios: number } {
  const presidente = Object.values(estado.nucleo.actores).find((a) => a.roles.includes('presidente'))?.id;
  const personajes = (estado.actores as { personajes?: Record<string, { ideologia: Ideologia }> } | undefined)?.personajes;
  const cepo = (estado.economia as { politica?: { cepo: boolean } } | undefined)?.politica?.cepo;
  const enDefault = ((estado.fiscal as { indicadores?: Record<string, number> } | undefined)?.indicadores?.enDefault ?? 0) > 0;
  return { ideologia: (presidente && personajes?.[presidente]?.ideologia) || null, negocios: enDefault ? d.relacion.en_default : cepo ? d.relacion.cepo : d.relacion.sin_cepo };
}

/** What affinity with whoever governs there, and our diplomacy, are worth today, in points of the relation. */
export function puntosDeAfinidad(estado: GameState, d: DatosMundo, id: string): number {
  const regla = d.gobiernos[id]!;
  const { ideologia, negocios } = nuestroGobierno(estado, d);
  const suya = (estado.exterior as EstadoExterior).entidades[id]!.conduccion.ideologia ?? regla.ideologia ?? null;
  // Embassies and open disputes (sistema `diplomacia`, 8B) weigh on it too.
  const diplomacia = (estado.diplomacia as { aportes?: Record<string, number> } | undefined)?.aportes?.[id] ?? 0;
  return d.relacion.afinidad * afinidadExterior(regla.intereses, suya, ideologia, negocios) + diplomacia;
}

/** ⚠ Fictional people (D-012). */
function nuevoLider(ctx: Ctx, r: ReglaGobierno, ideas: Ideologia | null, anterior: string): EntidadExterior['conduccion'] {
  const rng = ctx.rngPropio;
  const { m, f, apellidos, primero_apellido } = r.nombres;
  const mujer = f.length > 0 && rng.chance(0.5);
  const opciones = (mujer ? f : m).flatMap((n) => (apellidos.length === 0 ? [n] : apellidos.map((a) => (primero_apellido ? `${a} ${n}` : `${n} ${a}`))));
  const nombre = rng.pick(opciones.filter((n) => n !== anterior));
  const ideologia = ideas ? (Object.fromEntries(EJES.map((k) => [k, Math.round(clamp(ideas[k] + rng.normal(0, 12), -100, 100))])) as Ideologia) : null;
  return { nombre, cargo: r.cargo[mujer ? 1 : 0], ideologia };
}

function asumir(ctx: Ctx, id: string, lugar: string): void {
  const g = ctx.propio.gobiernos[id]!;
  const { conduccion, alternativa, sigue } = g.electo!;
  const cambia = alternativa !== g.alternativa;
  Object.assign(g, { seguidos: sigue ? g.seguidos + 1 : 1, alternativa, electo: null });
  if (sigue) return;
  ctx.propio.entidades[id]!.conduccion = conduccion;
  ctx.aplicar([{ op: 'hecho', tipo: 'gobierno_extranjero', etiquetas: [id], datos: { nombre: conduccion.nombre, cambia }, importancia: 3 }], CAUSA);
  ctx.emitir('exterior.asume', { entidad: id, lugar, nombre: conduccion.nombre, cargo: conduccion.cargo, cambia }, CAUSA);
}

function gobiernosDelMundo(ctx: Ctx, d: DatosMundo): void {
  const s = ctx.propio;
  const rng = ctx.rngPropio;
  for (const { id, nombre: lugar, tipo } of ctx.contenido<CatalogoExterior>('exterior.catalogo').entidades) {
    const r = d.gobiernos[id]!;
    const g = s.gobiernos[id]!;
    const actual = s.entidades[id]!.conduccion;
    if (g.electo) {
      if (g.electo.fecha <= ctx.hoy) asumir(ctx, id, lugar);
    } else if (eligeHoy(r, ctx.hoy)) {
      const { mandatos, asume_dias } = r.eleccion!;
      const gana = rng.chance(tipo === 'organismo' ? d.elecciones.renovacion_organismo : chanceOficialismo(d, s.mundo!.economias[id] ?? 1));
      const sigue = gana && (mandatos === null || g.seguidos < mandatos);
      // An organization changes its head, not its side.
      const cambia = !gana && !!r.alternativa;
      const alternativa = cambia ? !g.alternativa : g.alternativa;
      const ideas = cambia ? (alternativa ? r.alternativa! : g.origen) : actual.ideologia;
      const conduccion = sigue ? actual : nuevoLider(ctx, r, ideas, actual.nombre);
      g.electo = { fecha: ctx.hoy + asume_dias, conduccion, alternativa, sigue };
      if (tipo === 'pais') {
        ctx.aplicar([{ op: 'hecho', tipo: 'eleccion_extranjera', etiquetas: [id], datos: { nombre: conduccion.nombre, sigue, cambia }, importancia: 3 }], CAUSA);
        ctx.emitir('exterior.eleccion', { entidad: id, lugar, nombre: conduccion.nombre, sigue, cambia }, CAUSA);
      }
      if (asume_dias === 0) asumir(ctx, id, lugar);
    } else if (r.relevo_anual > 0 && rng.chance(r.relevo_anual / 365)) {
      // Out of season: a prime minister falls, a leader dies.
      g.electo = { fecha: ctx.hoy, conduccion: nuevoLider(ctx, r, actual.ideologia, actual.nombre), alternativa: g.alternativa, sigue: false };
      asumir(ctx, id, lugar);
    }
  }
}

/** Once a month, each relation moves towards what history and affinity give; what happened slowly becomes history. */
function relacionesDelMes(ctx: Ctx, d: DatosMundo): void {
  for (const [id, e] of Object.entries(ctx.propio.entidades)) {
    const g = ctx.propio.gobiernos[id]!;
    const puntos = puntosDeAfinidad(ctx.estado, d, id);
    g.historia += d.relacion.memoria * (e.relacion - puntos - g.historia);
    e.relacion = clamp(e.relacion + d.relacion.velocidad * (g.historia + puntos - e.relacion), -100, 100);
  }
}

export const sistemaExterior: SystemDef<EstadoExterior> = {
  id: 'exterior',
  version: 2,
  migraciones: {
    // Etapa 8A: the world is set up on the first day played.
    1: (viejo) => ({ ...(viejo as EstadoExterior), mundo: null, gobiernos: {} }),
  },
  contenido: [
    { tipo: 'exterior.catalogo', archivo: 'exterior/catalogo.yaml', esquema: esquemaCatalogo },
    { tipo: 'exterior.mundo', archivo: 'exterior/mundo.yaml', esquema: esquemaMundo },
  ],
  esquemaEscenario: () => esquemaDatosEscenario(),
  variables: [
    { ruta: 'exterior.entidades.*.relacion', tipo: 'numero', escribible: true, min: -100, max: 100, descripcion: 'Relación con la Argentina' },
  ],
  servicio: (contenido: ContentBundle) => contenido['exterior.catalogo'] as CatalogoExterior,

  estadoInicial({ escenario, contenido }) {
    const catalogo = contenido['exterior.catalogo'] as CatalogoExterior;
    const datos = escenario.datos.exterior as DatosEscenarioExterior | undefined;
    const estado: EstadoExterior = { entidades: {}, mundo: null, gobiernos: {} };
    if (!datos) return estado;
    const ids = new Set(catalogo.entidades.map((e) => e.id));
    for (const [id, e] of Object.entries(datos.entidades)) {
      if (!ids.has(id)) throw new Error(`exterior.yaml: entidad inexistente en el catálogo: "${id}"`);
      estado.entidades[id] = { relacion: e.relacion, conduccion: { ...e.conduccion, ideologia: e.conduccion.ideologia ?? null } };
    }
    const faltan = [...ids].filter((id) => !estado.entidades[id]);
    if (faltan.length > 0) throw new Error(`exterior.yaml: faltan datos de ${faltan.join(', ')}`);
    const { gobiernos, crisis } = contenido['exterior.mundo'] as DatosMundo;
    for (const id of ids) if (!gobiernos[id]) throw new Error(`mundo.yaml: falta el gobierno de "${id}"`);
    for (const id of [...Object.keys(gobiernos), ...crisis.flatMap((c) => Object.keys(c.economias))]) {
      if (id !== 'todas' && !ids.has(id)) throw new Error(`mundo.yaml: entidad inexistente "${id}"`);
    }
    return estado;
  },

  procesos: [
    {
      // Before the economy, which reads today's markets.
      id: 'exterior.dia',
      fase: 'mundo',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const s = ctx.propio;
        const d = ctx.contenido<DatosMundo>('exterior.mundo');
        const catalogo = ctx.contenido<CatalogoExterior>('exterior.catalogo').entidades;
        if (Object.keys(s.entidades).length === 0) return;
        s.mundo ??= mundoInicial(d, catalogo.filter((e) => (e.tipo === 'pais' && e.id !== 'santa_sede') || e.id === 'union_europea').map((e) => e.id));
        for (const [id, e] of Object.entries(s.entidades)) {
          s.gobiernos[id] ??= { seguidos: 1, alternativa: false, electo: null, historia: e.relacion - puntosDeAfinidad(ctx.estado, d, id), origen: e.conduccion.ideologia };
        }
        for (const { tipo, crisis } of pasoMundo(s.mundo, d, ctx.hoy, ctx.rngPropio)) {
          ctx.aplicar([{ op: 'hecho', tipo: 'crisis_internacional', etiquetas: [crisis.id, tipo], importancia: tipo === 'inicia' ? 4 : 2 }], CAUSA);
          ctx.emitir('exterior.crisis', { id: crisis.id, nombre: crisis.nombre, accion: tipo }, CAUSA);
        }
        gobiernosDelMundo(ctx, d);
        if (toYMD(ctx.hoy).d === 1) relacionesDelMes(ctx, d);
      },
    },
  ],
};

export * from './mundo';
