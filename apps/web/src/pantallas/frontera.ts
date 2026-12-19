/**
 * How far each government really ruled, drawn over the map (D-112). These are not today's borders with old names:
 * every area is what lay beyond the line of forts of its time, approximate, after the atlas of the IGN
 * (fascículo de formación territorial). It is cut by the outline of the country, so it can overflow.
 */
import { CONTORNOS_EN_GRADOS, plano, VISTA, type Punto } from './mapa';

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

/** The territory of Los Andes (1900–1943), in the Puna: approximate, and cut by the outline of the country (D-124). */
export const LOS_ANDES: Punto[] = [[-67.3, -22.8], [-66.5, -23.1], [-66.2, -24.1], [-66.35, -25.0], [-66.8, -25.6], [-67.2, -26.2], [-67.7, -26.9], [-68.8, -27.0], [-69.2, -24.6], [-67.8, -22.6]];
export const trazoLibre = (p: Punto[]): string => `M${p.map((q) => plano(q).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;

export const trazoDe = (id: string): string => (AREAS[id]?.poligonos ?? []).map((p) => `M${p.map((q) => plano(q).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`).join('');

/**
 * Before Roca's campaigns the State ended at the line of forts (D-117): Patagonia, most of the Pampa and the Chaco
 * were not part of it. The map of those years ends there too, instead of showing today's country painted in grey.
 */
export const ANTES_DE_ROCA = new Set(['f1835', 'f1852', 'f1876', 'f1879']);
/** Southernmost latitude worth showing with each line: enough land beyond it to see where the State ended. */
const HASTA: Record<string, number> = { f1835: -41.2, f1852: -41.2, f1876: -41.6, f1879: -43.2 };
export const recorteDe = (frontera: string | null | undefined): { ancho: number; alto: number; parcial: boolean } =>
  frontera && ANTES_DE_ROCA.has(frontera) ? { ancho: VISTA.ancho, alto: Math.round(plano([0, HASTA[frontera]!])[1]), parcial: true } : { ...VISTA, parcial: false };
/** Who lived beyond the line, where the name fits. */
export const ROTULOS: { donde: Punto; lineas: string[]; en: string[] }[] = [
  { donde: [-66.2, -37.3], lineas: ['Ranqueles', 'y pampas'], en: ['f1835', 'f1852'] },
  { donde: [-66.4, -37.6], lineas: ['Ranqueles'], en: ['f1876'] },
  { donde: [-68.2, -40.3], lineas: ['Patagonia', 'mapuches y tehuelches'], en: ['f1835', 'f1852', 'f1876'] },
  { donde: [-68.0, -41.9], lineas: ['Patagonia', 'mapuches y tehuelches'], en: ['f1879'] },
  { donde: [-61.1, -25.2], lineas: ['Gran Chaco', 'qom, wichís y otros'], en: ['f1835', 'f1852', 'f1876', 'f1879'] },
];
/** Islas Malvinas, for the corner of a map that ends further north. */
export const MALVINAS_APARTE = CONTORNOS_EN_GRADOS.tierra_del_fuego!.slice(1).map((p) => `M${p.map(([lon, lat]) => `${((lon + 61.2) * 15).toFixed(1)} ${((-lat - 51.1) * 20).toFixed(1)}`).join('L')}Z`).join('');
