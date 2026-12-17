/** Etapa 10E: axes with round numbers. */
import { describe, expect, it } from 'vitest';
import { marcas, masCercano, meses } from '../src/pantallas/escala';

const dia = (t: string) => Date.parse(t) / 86_400_000;

describe('ejes', () => {
  it.each([[0, 10], [1.8, 2.9], [-0.8, 0.4], [1480, 2622], [28_000, 44_000], [-4.2, -0.3], [5, 5], [0, 0]])('de %d a %d: pocas marcas, redondas, que cubren todo', (a, b) => {
    const m = marcas(a, b);
    expect(m.length).toBeGreaterThanOrEqual(2);
    expect(m.length).toBeLessThanOrEqual(7);
    expect(m[0]!).toBeLessThanOrEqual(a);
    expect(m.at(-1)!).toBeGreaterThanOrEqual(b);
    expect(new Set(m).size).toBe(m.length);
    for (const x of m) expect(String(x).replace(/[-.]/g, '').replace(/^0+|0+$/g, '').length).toBeLessThanOrEqual(3);
    if (a < 0 && b > 0) expect(m).toContain(0);
  });
  it('los meses entran en el ancho, y enero dice el año', () => {
    expect(meses(dia('2027-12-10'), dia('2028-03-20'), 5).map((x) => x.texto)).toEqual(['2028', 'feb', 'mar']);
    const largo = meses(dia('2027-12-10'), dia('2031-12-10'), 5);
    expect(largo.map((x) => x.texto)).toEqual(['2028', '2029', '2030', '2031']);
    expect(meses(dia('2028-01-05'), dia('2028-01-20'), 5)).toEqual([]);
    expect(meses(dia('2027-12-10'), dia('2036-12-10'), 5).length).toBeLessThanOrEqual(5);
  });
  it('encuentra el punto más cercano', () => {
    expect(masCercano([0, 10, 20], 14)).toBe(1);
    expect(masCercano([0, 10, 20], 99)).toBe(2);
  });
});
