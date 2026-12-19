import { describe, expect, it } from 'vitest';
import { cancion, LARGO, SEGUNDOS } from '../src/musica';
import { DE_FABRICA, leerVolumenes, sonidoDe } from '../src/sonido';

describe('música', () => {
  it('cada compás suma, y nada se sale de la canción ni de lo que se oye', () => {
    const notas = cancion();
    for (const n of notas) {
      expect(n.en + n.dura).toBeLessThanOrEqual(LARGO);
      expect(n.midi).toBeGreaterThanOrEqual(36);
      expect(n.midi).toBeLessThanOrEqual(88);
    }
    expect(SEGUNDOS).toBeGreaterThan(60);
    expect(new Set(notas.map((n) => n.voz)).size).toBe(4);
  });
  it('la melodía cae en notas del acorde al empezar cada compás, o a lo sumo en una de paso', () => {
    const notas = cancion();
    const compases = LARGO / 8;
    let bien = 0, total = 0;
    for (let c = 0; c < compases; c++) {
      const acorde = new Set(notas.filter((n) => n.en >= c * 8 && n.en < c * 8 + 8 && (n.voz === 'acorde' || n.voz === 'bajo')).map((n) => n.midi % 12));
      const m = notas.find((n) => n.en === c * 8 && (n.voz === 'bandoneon' || n.voz === 'guitarra'));
      if (m) { total++; if (acorde.has(m.midi % 12)) bien++; }
    }
    expect(bien / total).toBeGreaterThan(0.85);
  });
});

describe('volumen y clicks', () => {
  it('recuerda lo elegido y no se rompe con lo que no entiende', () => {
    expect(leerVolumenes('{"musica":0,"efectos":25}')).toEqual({ musica: 0, efectos: 25 });
    expect(leerVolumenes('{"musica":900,"efectos":"fuerte"}')).toEqual({ musica: 100, efectos: DE_FABRICA.efectos });
    for (const roto of [null, '', 'null', '{', '[]']) expect(leerVolumenes(roto)).toEqual(DE_FABRICA);
  });
  it('suena lo que se puede tocar; firmar suena distinto; el fondo no suena', () => {
    const en = (...valen: string[]) => ({ closest: (s: string) => (valen.some((v) => s.split(', ').includes(v)) ? {} : null) });
    expect(sonidoDe(en('button'))).toBe('tecla');
    expect(sonidoDe(en('button', '.expediente button'))).toBe('sello');
    expect(sonidoDe(en())).toBeNull();
  });
});

import { PISTAS } from '../src/musica';
import { leerSeleccionMusical } from '../src/sonido';
describe('banda sonora ampliada',()=>{
  it('tiene cuatro composiciones válidas y distintas',()=>{
    expect(PISTAS).toHaveLength(4);
    const canciones=PISTAS.map(p=>cancion(p.id));
    expect(new Set(canciones.map(n=>JSON.stringify(n))).size).toBe(4);
    for(const notas of canciones) for(const n of notas){
      expect(n.midi).toBeGreaterThanOrEqual(36);
      expect(n.midi).toBeLessThanOrEqual(88);
      expect(n.en+n.dura).toBeLessThanOrEqual(LARGO);
    }
  });
  it('acepta pistas guardadas y vuelve a rotación si son inválidas',()=>{
    expect(leerSeleccionMusical('puerto')).toBe('puerto');
    expect(leerSeleccionMusical('desconocida')).toBe('rotacion');
    expect(leerSeleccionMusical(null)).toBe('rotacion');
  });
});
