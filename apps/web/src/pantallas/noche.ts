/** The count of an election night: what is known once the first `n` districts are in. */
import type { EleccionVista } from '@chorichanta/vista';

export interface Parcial {
  /** Share of the votes already counted, 0..100. */
  escrutado: number;
  filas: { id: string; porcentaje: number; diputados: number; senadores: number }[];
  /** District → option ahead, only for the ones counted. */
  ganadores: Record<string, string>;
}

const suma = (v: Record<string, number>) => Object.values(v).reduce((s, x) => s + x, 0);

export function parcial(e: EleccionVista, n: number): Parcial {
  const total = e.opciones.reduce((s, o) => s + o.votos, 0);
  const contados = e.distritos.slice(0, n);
  const llegaron = contados.reduce((s, d) => s + suma(d.votos), 0);
  const filas = e.opciones.map((o) => {
    const votos = contados.reduce((s, d) => s + (d.votos[o.id] ?? 0), 0);
    return {
      id: o.id, porcentaje: llegaron > 0 ? (100 * votos) / llegaron : 0,
      diputados: contados.reduce((s, d) => s + (d.diputados[o.id] ?? 0), 0), senadores: contados.reduce((s, d) => s + (d.senadores[o.id] ?? 0), 0),
    };
  });
  return { escrutado: total > 0 ? (100 * llegaron) / total : 0, filas: filas.sort((a, b) => b.porcentaje - a.porcentaje), ganadores: Object.fromEntries(contados.map((d) => [d.id, d.ganador])) };
}
