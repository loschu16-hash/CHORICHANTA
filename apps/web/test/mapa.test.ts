/** Etapa 10D: the map is drawn by hand; this checks it against real data (D-079). */
import { beforeAll, describe, expect, it } from 'vitest';
import { sistemasDelJuego } from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { AREAS, recorteDe } from '../src/pantallas/frontera';
import { CABA, CONTORNOS_EN_GRADOS, plano, TRAZOS, VISTA } from '../src/pantallas/mapa';

let reales: { id: string; superficie_km2: number }[];
beforeAll(async () => {
  const { bundle } = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  reales = (bundle['provincias.jurisdicciones'] as { jurisdicciones: typeof reales }).jurisdicciones;
});

/** km², on a sphere, for a polygon in degrees. */
function superficie(p: [number, number][]): number {
  const rad = Math.PI / 180;
  let s = 0;
  for (const [i, a] of p.entries()) {
    const b = p[(i + 1) % p.length]!;
    s += (b[0] - a[0]) * rad * (Math.sin(a[1] * rad) + Math.sin(b[1] * rad));
  }
  return Math.abs((s * 6371 ** 2) / 2);
}

describe('mapa', () => {
  it('están las 24 jurisdicciones', () => {
    expect([...Object.keys(TRAZOS), 'caba'].sort()).toEqual(reales.map((j) => j.id).sort());
  });

  it('cada provincia tiene más o menos su superficie real', () => {
    const lejos: string[] = [];
    for (const { id, superficie_km2 } of reales) {
      if (id === 'caba') continue;
      // Tierra del Fuego: the surface in the data does not include the South Atlantic islands.
      const poligonos = id === 'tierra_del_fuego' ? CONTORNOS_EN_GRADOS[id]!.slice(0, 1) : CONTORNOS_EN_GRADOS[id]!;
      const razon = poligonos.reduce((s, p) => s + superficie(p), 0) / superficie_km2;
      if (razon < 0.85 || razon > 1.15) lejos.push(`${id} ${razon.toFixed(2)}`);
    }
    expect(lejos).toEqual([]);
  });

  it('ningún contorno se cruza a sí mismo', () => {
    const lado = (a: [number, number], b: [number, number], c: [number, number]) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    for (const [id, poligonos] of Object.entries(CONTORNOS_EN_GRADOS)) {
      for (const p of poligonos) {
        for (let i = 0; i < p.length; i++) {
          for (let j = i + 2; j < p.length; j++) {
            if (i === 0 && j === p.length - 1) continue;
            const [a, b, c, d] = [p[i]!, p[(i + 1) % p.length]!, p[j]!, p[(j + 1) % p.length]!];
            expect(lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0, `${id}: ${a} con ${c}`).toBe(false);
          }
        }
      }
    }
  });

  it('la Ciudad está dentro de la provincia de Buenos Aires, entera y cerca de su lugar', () => {
    const costa = [...TRAZOS.buenos_aires!.matchAll(/([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    const adentro = (x: number, y: number) => costa.filter(([ax, ay], i) => { const [bx, by] = costa[(i + 1) % costa.length]!; return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax; }).length % 2 === 1;
    for (let g = 0; g < 360; g += 10) expect(adentro(CABA.x + CABA.radio * Math.cos((g * Math.PI) / 180), CABA.y + CABA.radio * Math.sin((g * Math.PI) / 180)), `${g}°`).toBe(true);
    const real = [(-58.45 + 74.2) * 20 * 0.777, (34.6 - 21.2) * 20] as const;
    expect(Math.hypot(CABA.x - real[0], CABA.y - real[1])).toBeLessThan(12);
  });

  it('entra en el dibujo, con las Malvinas', () => {
    for (const t of Object.values(TRAZOS)) {
      for (const [, x, y] of t.matchAll(/([\d.-]+) ([\d.-]+)/g)) {
        expect(Number(x)).toBeGreaterThanOrEqual(0);
        expect(Number(x)).toBeLessThanOrEqual(VISTA.ancho);
        expect(Number(y)).toBeGreaterThanOrEqual(0);
        expect(Number(y)).toBeLessThanOrEqual(VISTA.alto);
      }
    }
    expect(CONTORNOS_EN_GRADOS['tierra_del_fuego']).toHaveLength(3);
    expect(CABA.x + CABA.radio).toBeLessThan(VISTA.ancho);
  });
});

describe('el mapa antes de Roca (D-117)', () => {
  const centro = (id: string): [number, number] => {
    const p = CONTORNOS_EN_GRADOS[id]![0]!;
    return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
  };
  const adentro = ([x, y]: [number, number], poligonos: [number, number][][]) =>
    poligonos.some((p) => p.filter(([ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length]!; return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax; }).length % 2 === 1);

  it('la Patagonia y el Chaco quedan fuera del Estado y del cuadro; las provincias de entonces, adentro', () => {
    for (const f of ['f1835', 'f1852', 'f1876']) {
      for (const id of ['rio_negro', 'neuquen', 'chubut', 'santa_cruz', 'formosa', 'chaco']) expect(adentro(centro(id), AREAS[f]!.poligonos), `${f} ${id}`).toBe(true);
      for (const id of ['cordoba', 'mendoza', 'corrientes', 'entre_rios', 'tucuman', 'san_luis', 'salta']) expect(adentro(centro(id), AREAS[f]!.poligonos), `${f} ${id}`).toBe(false);
      expect(recorteDe(f).parcial).toBe(true);
      expect(plano(centro('chubut'))[1]).toBeGreaterThan(recorteDe(f).alto);
      expect(plano([-58.4, -34.6])[1]).toBeLessThan(recorteDe(f).alto);
    }
  });

  it('en 1879 la frontera baja al río Negro; desde la ley de territorios se ve el país entero', () => {
    expect(adentro(centro('la_pampa'), AREAS.f1879!.poligonos)).toBe(false);
    expect(adentro(centro('chubut'), AREAS.f1879!.poligonos)).toBe(true);
    for (const f of ['f1884', null]) expect(recorteDe(f)).toEqual({ ...VISTA, parcial: false });
  });
});
