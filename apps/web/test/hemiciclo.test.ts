/** Etapa 10C: every seat has its place, without overlaps. */
import { describe, expect, it } from 'vitest';
import { repartirBancas } from '../src/pantallas/hemiciclo';

describe('hemiciclo', () => {
  it.each([1, 2, 24, 72, 257, 350])('reparte %i bancas sin que se pisen ni se salgan', (n) => {
    const { lugares, radio, ancho, alto } = repartirBancas(n);
    expect(lugares).toHaveLength(n);
    for (const [i, a] of lugares.entries()) {
      expect(a.x - radio).toBeGreaterThanOrEqual(0);
      expect(a.x + radio).toBeLessThanOrEqual(ancho);
      expect(a.y + radio).toBeLessThanOrEqual(alto);
      for (const b of lugares.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(radio * 2);
    }
    if (n > 1) expect(lugares[0]!.x).toBeLessThan(lugares.at(-1)!.x);
  });
});
