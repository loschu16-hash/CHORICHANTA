/**
 * The legacy of each government (Etapa 14, D-101), for the archive and the book of the game (ChatGPT):
 * the finished terms and the current one, judged by areas and by sectors.
 */
import { evaluar, mandatosDe, type DatosGrupos, type Evaluacion, type Simulation } from '@chorichanta/motor';

export function legados(sim: Simulation): Evaluacion[] {
  const grupos = (sim.contenido['conflictos.grupos'] as DatosGrupos | undefined) ?? null;
  return mandatosDe(sim.state).map((m) => evaluar(sim.state, sim.history, grupos, m, sim.today));
}
