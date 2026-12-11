import { describe, expect, it } from 'vitest';
import { afinidad, desplazar, dhondt, distancia, dosTercios, ideologiaNeutral, mayorias, repartoSenado } from '../src';

describe('reparto electoral', () => {
  it("D'Hondt: ejemplo de manual", () => {
    // Cocientes: A 100 50 33,3 25 · B 80 40 26,7 · C 30 · D 20 → 8 bancas: A4 B3 C1.
    expect(dhondt({ A: 100, B: 80, C: 30, D: 20 }, 8)).toEqual({ A: 4, B: 3, C: 1, D: 0 });
  });

  it('el umbral excluye listas aunque les alcance el cociente', () => {
    expect(dhondt({ A: 60, B: 38, C: 2 }, 50, 0.03)).not.toHaveProperty('C');
    expect(Object.values(dhondt({ A: 60, B: 38, C: 2 }, 50, 0.03)).reduce((s, n) => s + n, 0)).toBe(50);
  });

  it('los empates se resuelven siempre igual (votos, luego id)', () => {
    expect(dhondt({ b: 10, a: 10 }, 1)).toEqual({ a: 1, b: 0 });
    // 30/2 = 15 empata con el cociente de y: la ley ordena por total de votos de la lista → x.
    expect(dhondt({ x: 30, y: 15 }, 2)).toEqual({ x: 2, y: 0 });
  });

  it('Senado: dos bancas a la primera minoría, una a la segunda (CN art. 54)', () => {
    expect(repartoSenado({ a: 0.4, b: 0.35, c: 0.25 })).toEqual({ a: 2, b: 1 });
  });

  it('mayorías de cada cámara', () => {
    expect(mayorias(257)).toEqual({ miembros: 257, quorum: 129, absolutaMiembros: 129, dosTerciosMiembros: 172 });
    expect(mayorias(72)).toMatchObject({ quorum: 37, dosTerciosMiembros: 48 });
    expect(dosTercios(200)).toBe(134);
  });
});

describe('ideología', () => {
  it('distancia y afinidad en 0..1', () => {
    const a = ideologiaNeutral();
    const extremo = { economia: 100, social: 100, institucional: 100, federal: 100, internacional: 100 };
    const opuesto = { economia: -100, social: -100, institucional: -100, federal: -100, internacional: -100 };
    expect(distancia(a, a)).toBe(0);
    expect(afinidad(extremo, opuesto)).toBe(0);
    expect(distancia(a, extremo)).toBe(0.5);
  });

  it('desplazar acota a −100..100', () => {
    expect(desplazar({ ...ideologiaNeutral(), economia: 90 }, { economia: 30, social: -20 })).toMatchObject({ economia: 100, social: -20 });
  });
});
