/**
 * Difficulty (Etapa 14, D-101): not bigger or smaller numbers, but how the
 * country behaves. In Normal people forgive sooner, ask less and the
 * opposition takes fewer initiatives; in Realista everything runs as designed;
 * in Histórico, on top of that, only what existed in the period can be done
 * (it needs the historical scenarios: in the present-day game it plays like
 * Realista) and broken promises weigh more.
 *
 * The level is chosen when the game starts (escenario.parametros.dificultad).
 */
import { z } from 'zod';
import type { GameState } from '../../core/state';
import type { SystemDef } from '../../core/system';

export const NIVELES = ['normal', 'realista', 'historico'] as const;
export type NivelDificultad = (typeof NIVELES)[number];
/** What each level changes, as multipliers (1 = as designed). */
export const FACTORES = ['rencor', 'presion', 'iniciativa', 'tolerancia'] as const;
export type Factor = (typeof FACTORES)[number];

export interface EstadoDificultad { nivel: NivelDificultad; /** Copied from content when the game starts, so that a save plays the same. */ factores: Partial<Record<Factor, number>> }

export const esquemaDificultad = () =>
  z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      niveles: z.record(
        z.enum(NIVELES),
        z
          .object({
            nombre: z.string().min(1),
            descripcion: z.string().min(1),
            /** rencor: how much a grievance weighs; presion: how many requests, criticisms and cabinet quarrels; iniciativa: how often others act on their own; tolerancia: how far a government can stray from its ideas before it is reproached. */
            factores: z.record(z.enum(FACTORES), z.number().positive().max(3)),
          })
          .strict(),
      ),
    })
    .strict();
export type DatosDificultad = z.infer<ReturnType<typeof esquemaDificultad>>;

/** Read by the systems that change with the level; a game without the system plays as Realista. */
export function factorDificultad(estado: GameState, f: Factor): number {
  return (estado.dificultad as EstadoDificultad | undefined)?.factores[f] ?? 1;
}
export const nivelDe = (estado: GameState): NivelDificultad => (estado.dificultad as EstadoDificultad | undefined)?.nivel ?? 'realista';

export const sistemaDificultad: SystemDef<EstadoDificultad> = {
  id: 'dificultad',
  version: 1,
  contenido: [{ tipo: 'dificultad.niveles', archivo: 'dificultad/niveles.yaml', esquema: esquemaDificultad }],
  estadoInicial: ({ escenario, contenido }) => {
    const pedido = escenario.parametros.dificultad as string | undefined;
    const nivel: NivelDificultad = (NIVELES as readonly string[]).includes(pedido ?? '') ? (pedido as NivelDificultad) : 'realista';
    return { nivel, factores: { ...(contenido['dificultad.niveles'] as DatosDificultad).niveles[nivel].factores } };
  },
};
