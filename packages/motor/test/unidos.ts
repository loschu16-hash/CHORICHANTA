/**
 * The scenario with every party in one piece, as before D-093: for the tests of
 * rules (how a bloc splits, what a commitment buys) that need to start from there.
 */
import type { ContentBundle, Scenario } from '../src';

type Faccion = { id: string; peso: number };
type Relacion = { de: string; hacia: string; valor: number };
const PESOS: Record<string, number> = { arc_palomas: 0.45, arc_halcones: 0.35, arc_boinas: 0.2 };

export function conPartidosUnidos(contenido: ContentBundle): ContentBundle {
  const escenarios = structuredClone(contenido['nucleo.escenarios']) as Scenario[];
  for (const { datos } of escenarios) {
    const congreso = datos.congreso as { bloques_aparte: string[]; interbloques: { id: string; bloques: string[] }[] };
    congreso.bloques_aparte = [];
    congreso.interbloques.find((i) => i.id === 'interbloque_republicano')!.bloques = ['arc', 'cre'];
    const { partidos } = datos.partidos as { partidos: { id: string; lider: string; facciones: Faccion[] }[] };
    partidos.find((p) => p.id === 'mnp')!.lider = 'adriana_malvido';
    for (const f of partidos.find((p) => p.id === 'arc')!.facciones) f.peso = PESOS[f.id]!;
    const actores = datos.actores as { relaciones: Relacion[]; personajes: { id: string; faccion?: string }[] };
    actores.personajes.find((p) => p.id === 'patricio_echague')!.faccion = 'arc_boinas';
    actores.relaciones = actores.relaciones.filter((r) => r.hacia !== 'martin_echeverry' || !['agustina_rocca', 'bruno_ortiz_lavalle', 'federico_larranaga'].includes(r.de));
    actores.relaciones.find((r) => r.de === 'adriana_malvido')!.valor = -30;
  }
  return { ...contenido, 'nucleo.escenarios': escenarios };
}
