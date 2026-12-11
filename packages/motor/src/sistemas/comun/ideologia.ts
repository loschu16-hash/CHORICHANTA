/**
 * Ideology model shared by characters, parties, media and foreign governments
 * (02-ARQUITECTURA §7, D-021). Five axes, each in −100..100.
 */
import { z } from 'zod';
import { clamp } from '../../core/dmath';

export const EJES = ['economia', 'social', 'institucional', 'federal', 'internacional'] as const;
export type Eje = (typeof EJES)[number];
export type Ideologia = Record<Eje, number>;

/** What −100 and +100 mean on each axis. */
export const POLOS: Record<Eje, [string, string]> = {
  economia: ['Estado', 'mercado'],
  social: ['progresista', 'conservador'],
  institucional: ['decisionista', 'republicano'],
  federal: ['centralista', 'federalista'],
  internacional: ['multipolar / Sur global', 'alineamiento occidental'],
};

const valorEje = z.number().min(-100).max(100);
export const esquemaIdeologia = z.object({
  economia: valorEje,
  social: valorEje,
  institucional: valorEje,
  federal: valorEje,
  internacional: valorEje,
}).strict();
export const esquemaIdeologiaParcial = esquemaIdeologia.partial();

export function ideologiaNeutral(): Ideologia {
  return { economia: 0, social: 0, institucional: 0, federal: 0, internacional: 0 };
}

/** base + desvío, acotado a −100..100. */
export function desplazar(base: Ideologia, desvio: Partial<Ideologia> = {}): Ideologia {
  const out = { ...base };
  for (const e of EJES) out[e] = clamp(base[e] + (desvio[e] ?? 0), -100, 100);
  return out;
}

/** 0 (idénticas) .. 1 (opuestas en todos los ejes). */
export function distancia(a: Ideologia, b: Ideologia): number {
  let s = 0;
  for (const e of EJES) s += Math.abs(a[e] - b[e]);
  return s / (200 * EJES.length);
}

/** 1 (idénticas) .. 0 (opuestas). */
export function afinidad(a: Ideologia, b: Ideologia): number {
  return 1 - distancia(a, b);
}
