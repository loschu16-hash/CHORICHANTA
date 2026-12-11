import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dexp, dlog, dpow, dpowi, dsqrt, hashToState, logistic, rngStream, Rng } from '../src';

const rel = (a: number, b: number) => (b === 0 ? Math.abs(a) : Math.abs(a - b) / Math.abs(b));

describe('matemática determinista (D-019)', () => {
  it('exp, log y sqrt coinciden con la referencia en todo el rango útil', () => {
    const r = new Rng(hashToState('dmath'));
    for (let i = 0; i < 20_000; i++) {
      const x = r.range(-700, 700);
      expect(rel(dexp(x), Math.exp(x))).toBeLessThan(1e-14);
      const y = Math.exp(r.range(-700, 700));
      expect(Math.abs(dlog(y) - Math.log(y))).toBeLessThan(1e-13 * Math.max(1, Math.abs(Math.log(y))));
      expect(rel(dsqrt(y), Math.sqrt(y))).toBeLessThan(1e-15);
    }
  });

  it('valores especiales y bordes', () => {
    expect(dexp(0)).toBe(1);
    expect(dexp(1000)).toBe(Infinity);
    expect(dexp(-1000)).toBe(0);
    expect(dlog(1)).toBe(0);
    expect(dlog(0)).toBe(-Infinity);
    expect(dlog(-1)).toBeNaN();
    expect(rel(dlog(5e-324), Math.log(5e-324))).toBeLessThan(1e-14); // subnormal
    expect(rel(dsqrt(5e-324), Math.sqrt(5e-324))).toBeLessThan(1e-12);
    expect(dsqrt(4)).toBe(2);
    expect(dsqrt(0)).toBe(0);
    expect(dsqrt(-4)).toBeNaN();
    expect(dpowi(2, 10)).toBe(1024);
    expect(dpowi(2, -2)).toBe(0.25);
    expect(dpow(1.05, 12)).toBe(dpowi(1.05, 12));
    expect(rel(dpow(1.035, 1 / 3), Math.pow(1.035, 1 / 3))).toBeLessThan(1e-14);
    expect(logistic(0)).toBe(0.5);
  });

  it('huella fija: cualquier cambio de implementación o de plataforma se detecta', () => {
    // If this fails on another platform, determinism across platforms is broken.
    const r = new Rng(hashToState('huella'));
    let acc = 0;
    for (let i = 0; i < 5000; i++) {
      const x = r.range(-50, 50);
      acc += dexp(x / 10) + dlog(Math.abs(x) + 1) + dsqrt(Math.abs(x)) + dpow(Math.abs(x) + 1, 0.37);
    }
    const n = rngStream({ semilla: 'huella', flujos: {} }, 'normal');
    for (let i = 0; i < 1000; i++) acc += n.normal();
    expect(acc).toMatchSnapshot();
  });
});

describe('guardián del determinismo', () => {
  const RAIZ = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'src');
  const PROHIBIDO = [
    { re: /Math\.(exp|expm1|log|log1p|log2|log10|pow|sqrt|cbrt|hypot|sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|random)\b/, que: 'función Math no determinista' },
    { re: /[\w)\]]\s*\*\*\s*[\w(\-]/, que: 'operador ** (equivale a Math.pow)' },
    { re: /\bnew Date\b|\bDate\.now\b|\bperformance\.now\b/, que: 'reloj del sistema' },
  ];

  const archivos = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? archivos(p) : p.endsWith('.ts') ? [p] : [];
    });

  it('el motor no usa matemática ni relojes no deterministas (solo core/dmath.ts implementa la matemática)', () => {
    const problemas: string[] = [];
    for (const archivo of archivos(RAIZ)) {
      const nombre = relative(RAIZ, archivo).split('\\').join('/');
      if (nombre === 'core/dmath.ts') continue;
      readFileSync(archivo, 'utf8')
        .split('\n')
        .forEach((linea, i) => {
          const codigo = linea.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
          for (const p of PROHIBIDO) if (p.re.test(codigo)) problemas.push(`${nombre}:${i + 1} ${p.que}`);
        });
    }
    expect(problemas).toEqual([]);
  });
});
