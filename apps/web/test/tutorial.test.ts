import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cumplida, LECCIONES, type Situacion } from '../src/tutorial';

const s = (x: Partial<Situacion> = {}): Situacion => ({ seccion: 'escritorio', hechas: 0, velocidad: 0, papeles: 0, decididas: 0, ...x });

describe('introducción', () => {
  it('lo que señala existe en las pantallas, y las secciones a las que manda también', () => {
    const fuentes = readdirSync('apps/web/src/pantallas').map((f) => readFileSync(`apps/web/src/pantallas/${f}`, 'utf8')).join('\n');
    for (const l of LECCIONES) {
      for (const [, clase] of (l.mira ?? '').matchAll(/\.([a-z]+)/g)) expect(fuentes, clase).toMatch(new RegExp(`className="[^"]*\\b${clase}\\b|'[^']*\\b${clase}\\b[^']*'`));
      if (typeof l.espera === 'object') expect(fuentes).toContain(`${l.espera.seccion}: '`);
    }
  });
  it('todo paso se puede pasar: o no espera nada, o dice qué hacer', () => {
    for (const l of LECCIONES) expect(!l.espera || !!l.consigna, l.titulo).toBe(true);
    expect(LECCIONES.at(-1)!.espera).toBeUndefined();
  });
  it('avanza cuando se hace de verdad, y no por lo que ya estaba hecho', () => {
    expect(cumplida({ seccion: 'economia' }, s(), s())).toBe(false);
    expect(cumplida({ seccion: 'economia' }, s(), s({ seccion: 'economia' }))).toBe(true);
    expect(cumplida('medida', s({ hechas: 2 }), s({ hechas: 2 }))).toBe(false);
    expect(cumplida('medida', s({ hechas: 2 }), s({ hechas: 3 }))).toBe(true);
    expect(cumplida('decidir', s({ decididas: 1 }), s({ decididas: 1, papeles: 1 }))).toBe(false);
    expect(cumplida('papel', s(), s({ papeles: 1 }))).toBe(true);
    expect(cumplida(undefined, s(), s({ velocidad: 1 }))).toBe(false);
  });
});
