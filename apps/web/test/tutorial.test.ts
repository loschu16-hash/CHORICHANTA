import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ubicar } from '../src/pantallas/Tutorial';
import { cumplida, EJERCICIO, LECCIONES, type Situacion } from '../src/tutorial';

const s = (x: Partial<Situacion> = {}): Situacion => ({ seccion: 'escritorio', lado: 'novedades', hechas: 0, velocidad: 0, papeles: 0, decididas: 0, ...x });

describe('introducción', () => {
  it('lo que señala existe en las pantallas, y las secciones a las que manda también', () => {
    const fuentes = readdirSync('apps/web/src/pantallas').map((f) => readFileSync(`apps/web/src/pantallas/${f}`, 'utf8')).join('\n');
    for (const l of LECCIONES) {
      for (const [, clase] of (l.mira ?? '').matchAll(/\.([a-z]+)/g)) expect(fuentes, clase).toMatch(new RegExp(`className="[^"]*\\b${clase}\\b|'[^']*\\b${clase}\\b[^']*'`));
      if (typeof l.espera === 'object' && 'seccion' in l.espera) expect(fuentes).toContain(`${l.espera.seccion}: '`);
    }
  });
  it('la tarjeta nunca se sale de la pantalla ni tapa lo que señala, si hay lugar', () => {
    const v = { ancho: 1366, alto: 800 }, t = { ancho: 390, alto: 260 };
    const cajas = [{ x: 5, y: 5, ancho: 300, alto: 60 }, { x: 1000, y: 150, ancho: 360, alto: 640 }, { x: 4, y: 150, ancho: 190, alto: 640 }, { x: 400, y: 500, ancho: 500, alto: 250 }, null, { x: 2, y: 2, ancho: 1362, alto: 796 }];
    for (const c of cajas) {
      const p = ubicar(c, t, v);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + t.ancho).toBeLessThanOrEqual(v.ancho);
      expect(p.y + t.alto).toBeLessThanOrEqual(v.alto);
      if (c && p.lado !== 'suelta') expect(p.x >= c.x + c.ancho || p.x + t.ancho <= c.x || p.y >= c.y + c.alto || p.y + t.alto <= c.y, JSON.stringify(c)).toBe(true);
    }
  });
  it('todo paso se puede pasar: o no espera nada, o dice qué hacer', () => {
    for (const l of LECCIONES) expect(!l.espera || !!l.consigna, l.titulo).toBe(true);
    expect(LECCIONES.at(-1)!.espera).toBeUndefined();
  });
  it('el ejercicio cierra: 100 menos 110 son 10, y cada salida dice cómo se cubre y qué cuesta', () => {
    expect(EJERCICIO.gasta - EJERCICIO.recauda).toBe(10);
    for (const s of EJERCICIO.salidas) {
      // Debt and new money cover the gap; they do not close it.
      expect(s.gasta - s.recauda, s.id).toBe(['prestado', 'emitir'].includes(s.id) ? 10 : 0);
      expect(s.cubre && s.cuesta, s.id).toBeTruthy();
    }
    expect(LECCIONES.filter((l) => l.ejercicio)).toHaveLength(1);
  });
  it('enseña déficit, deuda, emisión, veto y competencias', () => {
    const todo = LECCIONES.flatMap((l) => [l.titulo, ...l.texto]).join(' ') + JSON.stringify(EJERCICIO);
    for (const x of [/déficit/i, /FMI/, /billetes/, /vetarla/, /dos tercios/, /no dictar sentencias/]) expect(todo).toMatch(x);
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
