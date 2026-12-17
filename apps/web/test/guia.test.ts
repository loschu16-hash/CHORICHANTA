import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { elegirGuia, pasosDe, quiereGuia } from '../src/guia';

const cargos = [
  [{ gobierna: true, cargo: 'Presidencia de la Nación' }, 'presidente'], [{ gobierna: false, cargo: 'Gobernación de Salta' }, 'gobernador'],
  [{ gobierna: false, cargo: 'Diputados por Salta' }, 'legislador'], [{ gobierna: false, cargo: 'Senado por Salta' }, 'libre'], [{ gobierna: false, cargo: 'Sin cargo público' }, 'campania'],
] as const;

describe('guía de la primera partida', () => {
  it('cada cargo tiene sus pasos, sin repetir, y los que mandan a una sección mandan a una que existe', () => {
    const despacho = readFileSync('apps/web/src/pantallas/Despacho.tsx', 'utf8');
    for (const [jugador, modo] of cargos) {
      const pasos = pasosDe(jugador, modo);
      expect(new Set(pasos.map((p) => p.hecho)).size).toBe(pasos.length);
      for (const p of pasos.filter((x) => x.seccion)) expect(despacho).toMatch(new RegExp(`\\b${p.seccion}: '`));
    }
    expect(pasosDe(...cargos[2])[0]!.seccion).toBe('congreso');
    expect(pasosDe(...cargos[1])[0]!.seccion).toBe('provincias');
  });
  it('sin dónde recordar, se muestra y no falla', () => {
    elegirGuia(false);
    expect(typeof quiereGuia()).toBe('boolean');
  });
});
