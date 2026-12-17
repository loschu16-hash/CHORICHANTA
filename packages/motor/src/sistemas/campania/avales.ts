/** What backings are worth inside a space (12C). Apart, because `elecciones` reads it too. */
import type { GameState } from '../../core/state';
import type { EstadoActores } from '../actores';
import type { DatosCampania, EstadoCampania } from './index';

const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;

/** What a backing is worth: how known they are, and whether they have a province or a party behind. */
export const pesoDelAval = (cal: DatosCampania['aval'], estado: GameState, id: string): number =>
  (cal.base + (cal.por_notoriedad * per(estado)[id]!.notoriedad) / 100) * (estado.nucleo.actores[id]!.roles.some((r) => r.startsWith('gobernador:') || r.startsWith('lider:')) ? cal.con_territorio : 1);

export const fuerzaDeLosAvales = (ctx: { estado: GameState; contenido<T>(t: string): T }, candidato: string): number =>
  Object.entries((ctx.estado.campania as EstadoCampania).avales).reduce((s, [quien, a]) => s + (a === candidato && per(ctx.estado)[quien]?.activo ? pesoDelAval(ctx.contenido<DatosCampania>('campania.calibracion').aval, ctx.estado, quien) : 0), 0);
