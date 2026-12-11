import { describe, expect, it } from 'vitest';
import { rngStream, type RngStore } from '../src';

const nuevo = (semilla: string): RngStore => ({ semilla, flujos: {} });

describe('rng: aleatoriedad con semilla', () => {
  it('misma semilla y flujo → misma secuencia', () => {
    const a = rngStream(nuevo('x'), 'economia');
    const b = rngStream(nuevo('x'), 'economia');
    for (let i = 0; i < 100; i++) expect(a.nextUint32()).toBe(b.nextUint32());
  });

  it('semillas distintas → secuencias distintas', () => {
    const a = rngStream(nuevo('x'), 'economia');
    const b = rngStream(nuevo('y'), 'economia');
    const sa = Array.from({ length: 10 }, () => a.nextUint32());
    const sb = Array.from({ length: 10 }, () => b.nextUint32());
    expect(sa).not.toEqual(sb);
  });

  it('los flujos son independientes: usar uno no altera otro', () => {
    const s1 = nuevo('x');
    const s2 = nuevo('x');
    const ref = rngStream(s1, 'eventos');
    const esperado = Array.from({ length: 20 }, () => ref.nextUint32());

    const ruido = rngStream(s2, 'economia');
    for (let i = 0; i < 1000; i++) ruido.nextUint32();
    const ev = rngStream(s2, 'eventos');
    expect(Array.from({ length: 20 }, () => ev.nextUint32())).toEqual(esperado);
  });

  it('el estado se guarda: serializar y seguir da la misma secuencia', () => {
    const store = nuevo('x');
    const r = rngStream(store, 'a');
    for (let i = 0; i < 37; i++) r.nextUint32();
    const copia = JSON.parse(JSON.stringify(store)) as RngStore;
    const siguientes = Array.from({ length: 10 }, () => r.nextUint32());
    const r2 = rngStream(copia, 'a');
    expect(Array.from({ length: 10 }, () => r2.nextUint32())).toEqual(siguientes);
  });

  it('rangos y distribuciones razonables', () => {
    const r = rngStream(nuevo('dist'), 'd');
    let suma = 0;
    let sumaNormal = 0;
    const N = 20_000;
    const conteo = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      const v = r.int(1, 6);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
      const f = r.float();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      suma += f;
      sumaNormal += r.normal(10, 2);
      conteo[r.weighted([0, 1, 2], (x) => [1, 2, 7][x]!)]! += 1;
    }
    expect(suma / N).toBeCloseTo(0.5, 1);
    expect(sumaNormal / N).toBeCloseTo(10, 0);
    expect(conteo[2]! / N).toBeCloseTo(0.7, 1);
    expect(() => r.int(3, 1)).toThrow();
    expect(() => r.weighted([1], () => 0)).toThrow();
  });
});
