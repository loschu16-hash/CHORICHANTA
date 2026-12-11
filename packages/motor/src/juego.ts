/**
 * Assembly of the game: the list of systems that make up CHORICHANTA.
 * Each stage adds its systems here (see 03-HOJA-DE-RUTA.md).
 */
import type { SystemDef } from './core/system';
import { sistemaCalendario } from './sistemas/calendario';

export function sistemasDelJuego(): SystemDef<any>[] {
  return [sistemaCalendario];
}
