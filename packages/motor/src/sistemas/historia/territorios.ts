/**
 * The governors of the national territories (D-124). Nobody voted for them: the President appointed them, for three years
 * (Ley 1532, art. 6, ⚠ to be checked). They have no seats in Congress and no share of taxes, so what the player gets is
 * what was got then: an office to give away, and the anger of whoever loses it.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { addMonths, formatISO, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import type { Effect } from '../../core/effects';
import { EffectError } from '../../core/effects';
import { territoriosEl } from '../../core/jurisdicciones';
import { diaHistorico, hayTerritorios, historicoDe } from '../../core/regimen';
import type { GameState } from '../../core/state';
import type { ProcessContext, SystemDef } from '../../core/system';
import { nombreConPartido, personajes } from '../comun/gobierno';

export interface GobernadorDeTerritorio { persona: string; desde: Day; hasta: Day }
/** Optional: the games saved before this have none. */
export interface EstadoHistoria { territorios?: Record<string, GobernadorDeTerritorio> }

const ROL = 'gobernador_territorial:';
const CAUSA: Cause = { tipo: 'proceso', id: 'historia.territorios' };
export const gobernadoresDeTerritorio = (estado: GameState): Record<string, GobernadorDeTerritorio> => (estado.historia as EstadoHistoria | undefined)?.territorios ?? {};
const territorios = (estado: GameState, hoy: Day) => (historicoDe(estado) ? territoriosEl(formatISO(diaHistorico(estado, hoy))) : []);

const soltar = (id: string, g: GobernadorDeTerritorio): Effect[] => [{ op: 'roles', actor: g.persona, quitar: [ROL + id] }, { op: 'gobernador_territorial', territorio: id, persona: null, meses: 0 }];

export const ACCIONES_TERRITORIOS: ActionDef<any>[] = [{
  id: 'historia.designar_gobernador',
  sistema: 'historia',
  nombre: 'Nombrar al gobernador de un territorio nacional',
  descripcion: 'Los territorios no votan: su gobernador lo elegís vos, por tres años. La ley pedía el acuerdo del Senado; el juego lo da por obtenido. Quien recibe el cargo te lo agradece, y quien lo pierde no.',
  roles: ['presidente'],
  parametros: z.object({ territorio: z.string(), personaje: z.string() }).strict(),
  disponible(ctx, _a, p: { territorio: string; personaje: string }) {
    if (!hayTerritorios(ctx.estado, ctx.hoy)) return ['No hay territorios nacionales en esta época'];
    if (!territorios(ctx.estado, ctx.hoy).some((t) => t.id === p.territorio)) return ['Ese lugar no es un territorio nacional'];
    const quien = ctx.estado.nucleo.actores[p.personaje];
    if (!quien || !personajes(ctx.estado)[p.personaje]?.activo) return ['Esa persona no está disponible'];
    return quien.roles.some((r) => /^(presidente|vicepresidente|jefe_gabinete|ministro:|gobernador:|gobernador_territorial:|interventor:|diputado:|senador:|juez_corte|periodista)/.test(r)) ? [`${quien.nombre} ya tiene otro cargo`] : [];
  },
  ejecutar(ctx, actor, p: { territorio: string; personaje: string }) {
    const antes = gobernadoresDeTerritorio(ctx.estado)[p.territorio];
    const lugar = territorios(ctx.estado, ctx.hoy).find((t) => t.id === p.territorio)!.nombre;
    return [
      ...(antes ? [...soltar(p.territorio, antes), { op: 'relacion', de: antes.persona, hacia: actor.id, valor: -15, texto: `Le sacó la gobernación de ${lugar}`, dias: 540 } as Effect] : []),
      { op: 'roles', actor: p.personaje, agregar: [ROL + p.territorio] },
      { op: 'gobernador_territorial', territorio: p.territorio, persona: p.personaje, meses: 36 },
      { op: 'relacion', de: p.personaje, hacia: actor.id, valor: 18, texto: `Le dio la gobernación de ${lugar}`, dias: 900 },
      { op: 'hecho', tipo: 'gobernador_territorial', etiquetas: [p.territorio], actores: [p.personaje], datos: { titulo: `${nombreConPartido(ctx.estado, p.personaje)} gobierna el territorio de ${lugar}` }, importancia: 2 },
    ];
  },
}];

export const TIPOS_EFECTO_TERRITORIOS: NonNullable<SystemDef<any>['tiposEfecto']> = [{
  op: 'gobernador_territorial',
  esquema: () => z.object({ op: z.literal('gobernador_territorial'), territorio: z.string(), persona: z.string().nullable(), meses: z.number().int().min(0) }).strict(),
  verificar(e, rt) {
    if (e.persona !== null && !rt.state.nucleo.actores[e.persona as string]) throw new EffectError(`gobernador_territorial: no existe "${String(e.persona)}"`);
  },
  aplicar(e, _causa, rt) {
    const s = rt.state.historia as EstadoHistoria;
    s.territorios ??= {};
    if (e.persona === null) delete s.territorios[e.territorio as string];
    else s.territorios[e.territorio as string] = { persona: e.persona as string, desde: rt.today, hasta: addMonths(rt.today, e.meses as number) };
  },
}];

/** The term ends, the person leaves, or the territory becomes a province (or, like Los Andes, stops existing). */
export function vencerGobernadores(ctx: ProcessContext<EstadoHistoria>): void {
  const vigentes = new Set(territorios(ctx.estado, ctx.hoy).map((t) => t.id));
  for (const [id, g] of Object.entries(gobernadoresDeTerritorio(ctx.estado))) {
    if (vigentes.has(id) && ctx.hoy < g.hasta && personajes(ctx.estado)[g.persona]?.activo) continue;
    ctx.aplicar(soltar(id, g), CAUSA);
  }
}
