/** Reading public opinion from the state (Etapa 7A), for systems that `sociedad` depends on. */
import type { GameState } from '../../core/state';
import type { EstadoPoblacion } from '../poblacion';
import type { EstadoSociedad } from './modelo';

/** Mean approval, weighed by the people of each segment: national, of a province, or of a stratum. */
export function aprobacion(estado: GameState, filtro: { provincia?: string; estrato?: string } = {}): number | null {
  const s = estado.sociedad as EstadoSociedad | undefined;
  if (!s) return null;
  let suma = 0;
  let personas = 0;
  for (const [prov, porEstrato] of Object.entries(s.aprobacion)) {
    if (filtro.provincia && prov !== filtro.provincia) continue;
    for (const [e, v] of Object.entries(porEstrato)) {
      if (filtro.estrato && e !== filtro.estrato) continue;
      const n = (estado.poblacion as EstadoPoblacion).jurisdicciones[prov]?.estratos[e]?.personas ?? 0;
      suma += v * n;
      personas += n;
    }
  }
  return personas > 0 ? suma / personas : null;
}
