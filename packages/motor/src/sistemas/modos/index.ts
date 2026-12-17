/**
 * Game modes (Etapa 12A, D-086): who the player is, how the country starts and
 * what there is to achieve. A mode is data (content/modos/modos.yaml): a change
 * over the scenario, which then goes through the same validation as any other.
 *
 * Signals: modos.objetivo.
 */
import { z } from 'zod';
import { roleMatches } from '../../core/actors';
import { parseISO } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import type { Condition } from '../../core/conditions';
import { Simulation, type SimulationConfig } from '../../core/simulation';
import type { GameState, Scenario } from '../../core/state';
import type { ContentBundle, SystemDef } from '../../core/system';
import type { EstadoActores } from '../actores';
import type { EstadoElecciones } from '../elecciones';
import type { EstadoFiscal } from '../fiscal/modelo';
import type { EstadoProvincias } from '../provincias';

/** What no office nor single variable tells: the player's province is governed by their party, or has its accounts in order; or they head a formula. */
const LOGROS = ['provincia_propia', 'provincia_en_orden', 'candidato_a_presidente'] as const;
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export function esquemaModos(h: { id: z.ZodType<string>; condicion: z.ZodType<Condition> }) {
  const roles = z.array(z.string().min(1)).min(1);
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      modos: z
        .array(
          z
            .object({
              id: h.id,
              nombre: z.string().min(1),
              descripcion: z.string().min(1),
              dificultad: z.enum(['baja', 'media', 'alta', 'muy alta']),
              personaje: h.id.optional(),
              elige: z.object({ roles, sin_cargo: z.boolean().default(false), partidos: z.array(h.id).min(1).optional() }).strict().optional(),
              /** System id → data that replaces the scenario's, key by key. */
              cambios: z.record(h.id, z.record(z.string(), z.unknown())).default({}),
              personajes: z.record(h.id, z.record(z.string(), z.unknown())).default({}),
              adelantar: fecha.optional(),
              /** It works, but there is still little to do in it: not offered to the player yet. */
              en_obra: z.boolean().default(false),
              objetivos: z
                .array(
                  z
                    .object({ texto: z.string().min(1), al: fecha, rol: z.union([z.string(), roles]).optional(), condicion: h.condicion.optional(), logro: z.enum(LOGROS).optional() })
                    .strict()
                    .refine((o) => [o.rol, o.condicion, o.logro].filter((x) => x !== undefined).length === 1, 'un objetivo se mide por `rol`, por `condicion` o por `logro`: uno de los tres'),
                )
                .min(1),
            })
            .strict()
            .refine((m) => (m.personaje === undefined) !== (m.elige === undefined), 'un modo tiene `personaje` o `elige`: uno de los dos'),
        )
        .min(1),
    })
    .strict();
}
export type CatalogoModos = z.infer<ReturnType<typeof esquemaModos>>;
export type Modo = CatalogoModos['modos'][number];

export interface EstadoModos {
  modo: string;
  /** Objective (its position in the mode) → whether it was met, once its day has passed. */
  resultados: Record<string, boolean>;
}

export const MODO_POR_DEFECTO = 'presidente';
const CAUSA: Cause = { tipo: 'proceso', id: 'modos.objetivos' };

type DatosPersonaje = { id: string; nombre: string; cargos?: string[]; partido?: string | null };
const escenarioBase = (contenido: ContentBundle): Scenario => (contenido['nucleo.escenarios'] as Scenario[])[0]!;
const personajesDe = (e: Scenario) => (e.datos.actores as { personajes: DatosPersonaje[] }).personajes;

export const buscarModo = (contenido: ContentBundle, id: string): Modo => {
  const m = (contenido['modos.catalogo'] as CatalogoModos).modos.find((x) => x.id === id);
  if (!m) throw new Error(`Modo inexistente: "${id}"`);
  return m;
};

/** Who can be played in a mode, from the scenario as that mode leaves it. */
export function elegibles(contenido: ContentBundle, modo: Modo): DatosPersonaje[] {
  const personajes = personajesDe(escenarioBase(contenido)).map((p) => ({ ...p, ...modo.personajes?.[p.id] }) as DatosPersonaje);
  if (modo.personaje) return personajes.filter((p) => p.id === modo.personaje);
  const e = modo.elige!;
  return personajes.filter((p) => {
    if (e.partidos && !e.partidos.includes(p.partido ?? '')) return false;
    const cargos = (p.cargos ?? []).filter((c) => !c.startsWith('lider:'));
    return cargos.length === 0 ? (e.sin_cargo ?? false) : e.roles.some((r) => cargos.some((c) => roleMatches(r, c)));
  });
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** The change wins; objects are merged key by key, and lists are replaced whole. */
function mezclar(base: unknown, cambio: unknown): unknown {
  if (!esObjeto(base) || !esObjeto(cambio)) return cambio;
  return { ...base, ...Object.fromEntries(Object.entries(cambio).map(([k, v]) => [k, k in base ? mezclar(base[k], v) : v])) };
}

/** The scenario as the mode starts it, played by `personaje` (or the mode's own). */
export function escenarioDe(contenido: ContentBundle, idModo: string, personaje?: string): Scenario {
  const modo = buscarModo(contenido, idModo);
  const base = escenarioBase(contenido);
  const quien = personaje ?? modo.personaje;
  if (!quien || !elegibles(contenido, modo).some((p) => p.id === quien)) throw new Error(`"${quien ?? ''}" no se puede jugar en el modo "${modo.nombre}"`);
  const datos: Record<string, unknown> = { ...base.datos };
  for (const [sistema, cambio] of Object.entries(modo.cambios ?? {})) datos[sistema] = mezclar(datos[sistema], cambio);
  const actores = datos.actores as { personajes: DatosPersonaje[] };
  datos.actores = { ...actores, personajes: actores.personajes.map((p) => ({ ...p, ...modo.personajes?.[p.id] })) };
  return { ...base, datos, parametros: { ...base.parametros, jugador: quien, modo: idModo } };
}

/** Starts a game in a mode. If the mode begins later, the country plays itself until that day. */
export function crearPartida(config: SimulationConfig, o: { modo?: string; personaje?: string | undefined; semilla?: string | undefined }): Simulation {
  const idModo = o.modo ?? MODO_POR_DEFECTO;
  const sim = Simulation.create(config, { escenario: escenarioDe(config.contenido, idModo, o.personaje), ...(o.semilla ? { semilla: o.semilla } : {}) });
  const { adelantar } = buscarModo(config.contenido, idModo);
  if (adelantar) {
    const yo = sim.playerActors()[0]!;
    yo.controlador = 'ia';
    sim.advance(parseISO(adelantar) - sim.today, { detenerEnDecision: false });
    yo.controlador = 'jugador';
  }
  return sim;
}

/** Whether an objective would be met if it were measured today. */
export function cumpleHoy(estado: GameState, evaluar: (c: Condition) => boolean, o: Modo['objetivos'][number]): boolean {
  if (o.condicion) return evaluar(o.condicion);
  const yo = Object.values(estado.nucleo.actores).find((a) => a.controlador === 'jugador');
  if (yo && o.logro) {
    if (o.logro === 'candidato_a_presidente') return (estado.elecciones as EstadoElecciones).formulas.some((f) => f.presidente === yo.id);
    const p = (estado.actores as EstadoActores).personajes[yo.id]!;
    return o.logro === 'provincia_propia' ? (estado.provincias as EstadoProvincias).jurisdicciones[p.provincia]?.partido === p.partido : !(estado.fiscal as EstadoFiscal).provincias[p.provincia]?.desequilibrio;
  }
  return !!yo && [o.rol!].flat().some((r) => yo.roles.some((c) => roleMatches(r, c)));
}

export const sistemaModos: SystemDef<EstadoModos> = {
  id: 'modos',
  version: 1,
  dependeDe: ['actores', 'economia', 'elecciones', 'provinciales'],
  contenido: [{ tipo: 'modos.catalogo', archivo: 'modos/modos.yaml', esquema: (h) => esquemaModos(h as never) }],
  // A game saved before this stage was the presidency.
  estadoInicial: ({ escenario }) => ({ modo: (escenario.parametros.modo as string | undefined) ?? MODO_POR_DEFECTO, resultados: {} }),
  procesos: [
    {
      id: 'modos.objetivos',
      fase: 'cierre',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const { modo, resultados } = ctx.propio;
        for (const [i, o] of buscarModo({ 'modos.catalogo': ctx.contenido('modos.catalogo') }, modo).objetivos.entries()) {
          if (resultados[i] !== undefined || ctx.hoy < parseISO(o.al)) continue;
          const cumplido = cumpleHoy(ctx.estado, ctx.evaluar, o);
          resultados[i] = cumplido;
          ctx.emitir('modos.objetivo', { texto: o.texto, cumplido }, CAUSA);
        }
      },
    },
  ],
};
