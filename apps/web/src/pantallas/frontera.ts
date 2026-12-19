/**
 * How far each government really ruled, drawn over the map (D-112). These are not today's borders with old names:
 * every area is what lay beyond the line of forts of its time, approximate, after the atlas of the IGN
 * (fascículo de formación territorial). It is cut by the outline of the country, so it can overflow.
 */
import { plano, type Punto } from './mapa';

/** Everything south of a line that goes from the Atlantic to the Andes. */
const sur = (linea: Punto[]): Punto[] => [...linea, [-76, -34.8], [-76, -57], [-50, -57], [-50, linea[0]![1]]];

export const AREAS: Record<string, { nombre: string; poligonos: Punto[][] }> = {
  f1835: {
    nombre: 'Hacia 1835, después de la campaña de Rosas',
    poligonos: [
      sur([[-57.4, -38.1], [-59.3, -37.5], [-60.1, -36.9], [-60.5, -35.6], [-61.1, -34.7], [-62.0, -33.9], [-64.3, -33.3], [-66.0, -33.6], [-68.4, -34.7], [-70.0, -34.9]]),
      [[-59.6, -30.0], [-60.6, -30.7], [-61.6, -30.6], [-62.4, -29.6], [-63.2, -28.4], [-63.9, -26.9], [-64.0, -25.2], [-64.1, -23.6], [-63.9, -21.5], [-57.0, -21.5], [-57.0, -27.2], [-58.6, -27.4], [-58.95, -28.6]],
    ],
  },
  f1852: {
    nombre: 'Entre Caseros y la década de 1870',
    poligonos: [
      sur([[-57.6, -38.2], [-59.5, -37.8], [-60.3, -37.0], [-60.9, -35.7], [-61.4, -34.6], [-62.3, -33.9], [-64.3, -33.4], [-65.6, -33.8], [-68.4, -34.8], [-70.0, -35.0]]),
      [[-59.6, -29.9], [-60.6, -30.5], [-61.6, -30.3], [-62.5, -29.3], [-63.2, -28.2], [-63.8, -26.8], [-63.9, -25.2], [-64.0, -23.4], [-63.9, -21.5], [-57.0, -21.5], [-57.0, -27.2], [-58.6, -27.4], [-58.95, -28.6]],
    ],
  },
  f1876: {
    nombre: 'La línea de Alsina, hacia 1876',
    poligonos: [
      sur([[-61.9, -38.95], [-62.5, -38.3], [-62.8, -37.2], [-62.5, -36.6], [-62.9, -35.8], [-63.5, -34.9], [-65.0, -34.0], [-66.2, -34.2], [-68.5, -35.0], [-70.1, -35.3]]),
      [[-59.2, -28.9], [-60.4, -29.3], [-61.8, -29.1], [-62.9, -28.2], [-63.5, -26.8], [-63.7, -25.2], [-63.8, -23.2], [-63.6, -21.5], [-57.0, -21.5], [-57.0, -27.2], [-58.6, -27.4]],
    ],
  },
  f1879: {
    nombre: 'Después de 1879, hasta los ríos Negro y Neuquén',
    poligonos: [
      sur([[-62.6, -41.0], [-64.5, -40.2], [-66.0, -39.2], [-68.0, -39.0], [-69.2, -38.3], [-71.0, -37.4]]),
      [[-59.2, -28.6], [-60.6, -28.6], [-61.8, -28.2], [-62.9, -27.2], [-63.3, -25.8], [-63.4, -23.6], [-63.2, -21.5], [-57.0, -21.5], [-57.0, -27.2], [-58.6, -27.4]],
    ],
  },
  f1884: {
    nombre: 'El Chaco interior, hasta las primeras décadas del siglo XX',
    poligonos: [[[-59.3, -26.6], [-60.6, -27.0], [-61.8, -26.6], [-62.6, -25.2], [-62.8, -23.4], [-62.6, -21.5], [-58.4, -22.6], [-58.9, -24.6]]],
  },
};

export const trazoDe = (id: string): string => (AREAS[id]?.poligonos ?? []).map((p) => `M${p.map((q) => plano(q).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`).join('');
