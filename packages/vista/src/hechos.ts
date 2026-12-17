/**
 * Facts for the interface: the same lines the CLI prints, with the icon turned
 * into an area (the interface is sober and uses no emoji, HUM-04).
 */
import type { Signal, Simulation } from '@chorichanta/motor';
import type { Area } from './areas';
import { crearNarrador } from './narrar';

const ICONOS: Record<string, Area> = {
  '📅': 'calendario', '🎉': 'calendario', '📜': 'gobierno', '✋': 'gobierno', '🎭': 'gobierno', '📨': 'gobierno', '🤝': 'gobierno',
  '🏛': 'congreso', '✏': 'congreso', '⚖': 'justicia', '⚠': 'justicia', '🗳': 'elecciones', '🧩': 'elecciones', '📈': 'elecciones',
  '📊': 'economia', '📒': 'economia', '💵': 'economia', '✊': 'calle', '🗺': 'provincias', '🌐': 'mundo', '🌍': 'mundo',
  '📰': 'medios', '📺': 'medios', '🔎': 'medios', '🎙': 'palabra', '💬': 'palabra', '🚨': 'alarma', '💥': 'alarma', '🗣': 'personajes',
};

export interface Hecho {
  dia: number;
  area: Area;
  texto: string;
}

/** Splits a narrated line into its area and its text. */
export function separarIcono(linea: string): { area: Area; texto: string } {
  const r = /^(\p{Extended_Pictographic})️?\s+/u.exec(linea);
  const area = r ? ICONOS[r[1]!] : undefined;
  if (!r || !area) throw new Error(`La narración no empieza con un icono conocido: "${linea}"`);
  const texto = linea.slice(r[0].length);
  return { area, texto: texto.charAt(0).toUpperCase() + texto.slice(1) };
}

/** Signals that the interface shows in their own place instead of in the list of facts. */
const APARTE = new Set(['nucleo.decisionPendiente']);

export function crearRelator(sim: Simulation): (s: Signal) => Hecho | null {
  const narrar = crearNarrador(sim);
  return (s) => {
    if (APARTE.has(s.nombre)) return null;
    const linea = narrar(s);
    return linea ? { dia: s.dia, ...separarIcono(linea) } : null;
  };
}
