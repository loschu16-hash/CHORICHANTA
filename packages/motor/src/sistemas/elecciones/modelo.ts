/**
 * How the country votes (Etapa 5E, D-049). Pure functions. ⚠ Provisional until
 * the Etapa 7 brings public opinion by stratum: each district starts from its
 * last results and moves with how the Government is doing, the state of each
 * party, its governor, and chance.
 */
import { z } from 'zod';
import { clamp, dexp, dlog } from '../../core/dmath';
import type { Rng } from '../../core/rng';
import { fromYMD, weekday, type Day } from '../../core/calendar';
import { afinidad, type Ideologia } from '../comun/ideologia';
import type { Votos } from '../comun/electoral';

export function esquemaCalibracionElecciones() {
  const peso = z.number().min(0);
  const fraccion = z.number().min(0).max(1);
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      padron: z.object({ sobre_poblacion: fraccion, participacion: fraccion, afirmativos: fraccion }).strict(),
      desempeno: z.object({ inflacion: peso, actividad: peso, salario: peso, empleo: peso, pobreza: peso, legitimidad: peso, desgaste_anual: peso }).strict(),
      voto: z
        .object({
          oficialismo: peso, cohesion: peso, gobernador: peso, ruido_nacional: peso, ruido_distrito: peso,
          /** How much of the last result stays in a district's base after a new election. */
          memoria: fraccion,
        })
        .strict(),
      presidencial: z
        .object({ lealtad: fraccion, cercania: peso, notoriedad: peso, lealtad_balotaje: fraccion, cercania_balotaje: peso, oficialismo_balotaje: peso, blanco_balotaje: fraccion })
        .strict(),
    })
    .strict();
}
export type CalibracionElecciones = z.infer<ReturnType<typeof esquemaCalibracionElecciones>>;

// ---------------------------------------------------------------- dates

/** Fourth Sunday of October (Ley 19.945 art. 53). */
export function diaDeElecciones(anio: number): Day {
  const primero = fromYMD(anio, 10, 1);
  return primero + ((7 - weekday(primero)) % 7) + 21;
}
/** Lists are registered until sixty days before (Ley 19.945 art. 60). */
export const DIAS_CIERRE_LISTAS = 60;
/** The run-off is held within thirty days (CN art. 96): the Sunday four weeks later, as in practice. */
export const DIAS_BALOTAJE = 28;

// ---------------------------------------------------------------- rules

/** CN arts. 97 and 98, in integers: more than 45 %, or at least 40 % and more than ten points ahead. Otherwise, the two most voted. */
export function primeraVuelta(votos: Votos): { ganador: string } | { balotaje: [string, string] } {
  const orden = Object.entries(votos).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const total = orden.reduce((s, [, v]) => s + v, 0);
  const [a, b] = orden;
  if (!a) throw new Error('primeraVuelta: no hay fórmulas');
  if (!b || 100 * a[1] > 45 * total || (100 * a[1] >= 40 * total && 100 * (a[1] - b[1]) > 10 * total)) return { ganador: a[0] };
  return { balotaje: [a[0], b[0]] };
}

// ---------------------------------------------------------------- how the Government is doing

export interface Termometro {
  inflacion: number;
  actividad: number;
  salario: number;
  desempleo: number;
  pobreza: number;
}

/** −1..1: how people live against the day the Government took office, its legitimacy, and the wear of the years in power. */
export function desempeno(cal: CalibracionElecciones['desempeno'], antes: Termometro, hoy: Termometro, legitimidad: number, anios: number): number {
  const c = (x: number) => clamp(x, -1, 1);
  return c(
    cal.inflacion * c((antes.inflacion - hoy.inflacion) / Math.max(1, antes.inflacion)) +
      cal.actividad * c((hoy.actividad / antes.actividad - 1) / 0.08) +
      cal.salario * c((hoy.salario / antes.salario - 1) / 0.1) +
      cal.empleo * c((antes.desempleo - hoy.desempleo) / 3) +
      cal.pobreza * c((antes.pobreza - hoy.pobreza) / 8) +
      cal.legitimidad * c((legitimidad - 60) / 30) -
      cal.desgaste_anual * anios,
  );
}

// ---------------------------------------------------------------- votes

/** A party in a district, with what pushes its vote up or down (in logs: 0.1 ≈ 10 % more votes). */
export interface Lista {
  partido: string;
  empuje: number;
}

/** Share of the valid votes of each party: last results moved by each push. What no party of the game gets stays as `otros`. */
export function participacionPorLista(base: Record<string, number>, listas: Lista[]): Record<string, number> {
  const peso: Record<string, number> = {};
  let total = Math.max(0, 1 - Object.values(base).reduce((s, v) => s + v, 0));
  for (const l of listas) {
    const b = base[l.partido];
    if (!b) continue;
    peso[l.partido] = dexp(dlog(b) + l.empuje);
    total += peso[l.partido]!;
  }
  return Object.fromEntries(Object.entries(peso).map(([k, v]) => [k, v / total]));
}

export interface Padron {
  electores: number;
  /** Valid affirmative votes: what counts for the results (CN art. 97). */
  validos: number;
}
export function padronDe(cal: CalibracionElecciones['padron'], poblacion: number): Padron {
  const electores = Math.round(poblacion * cal.sobre_poblacion);
  return { electores, validos: Math.round(electores * cal.participacion * cal.afirmativos) };
}

export interface Formula {
  id: string;
  nombre: string;
  presidente: string;
  vicepresidente: string;
  partidos: string[];
}
export interface CandidatoPresidencial {
  formula: Formula;
  ideologia: Ideologia;
  notoriedad: number;
  /** 0 if it is not the Government's formula. */
  desempeno: number;
}

const repartir = (pesos: number[]): number[] => {
  const t = pesos.reduce((s, x) => s + x, 0);
  return pesos.map((x) => x / t);
};

/**
 * Presidential vote in a district: each party's voters mostly follow their own
 * formula; the rest, and those whose party has none, go to the closest in ideas
 * and the best known.
 */
export function votoPresidencial(
  cal: CalibracionElecciones['presidencial'], participacion: Record<string, number>, ideologias: Record<string, Ideologia>, candidatos: CandidatoPresidencial[], validos: number,
): Votos {
  const total = Object.values(participacion).reduce((s, v) => s + v, 0);
  const suma = candidatos.map(() => 0);
  for (const [partido, s] of Object.entries(participacion)) {
    const propio = candidatos.findIndex((c) => c.formula.partidos.includes(partido));
    const libres = repartir(candidatos.map((c) => dexp(cal.cercania * afinidad(ideologias[partido]!, c.ideologia) + (cal.notoriedad * c.notoriedad) / 100)));
    candidatos.forEach((_, i) => {
      suma[i]! += (s / total) * (propio < 0 ? libres[i]! : (i === propio ? cal.lealtad : 0) + (1 - cal.lealtad) * libres[i]!);
    });
  }
  return Object.fromEntries(candidatos.map((c, i) => [c.formula.id, Math.round(suma[i]! * validos)]));
}

/** Run-off in a district: those who lost their formula choose the closest finalist, or cast a blank vote. */
export function votoBalotaje(
  cal: CalibracionElecciones['presidencial'], participacion: Record<string, number>, ideologias: Record<string, Ideologia>, finalistas: [CandidatoPresidencial, CandidatoPresidencial], validos: number,
): Votos {
  const total = Object.values(participacion).reduce((s, v) => s + v, 0);
  const suma = [0, 0];
  for (const [partido, s] of Object.entries(participacion)) {
    const propio = finalistas.findIndex((c) => c.formula.partidos.includes(partido));
    if (propio >= 0) {
      suma[propio]! += (s / total) * cal.lealtad_balotaje;
      suma[1 - propio]! += (s / total) * (1 - cal.lealtad_balotaje);
      continue;
    }
    const p = repartir(finalistas.map((c) => dexp(cal.cercania_balotaje * afinidad(ideologias[partido]!, c.ideologia) + cal.oficialismo_balotaje * c.desempeno)));
    for (const i of [0, 1]) suma[i]! += (s / total) * (1 - cal.blanco_balotaje) * p[i]!;
  }
  return { [finalistas[0].formula.id]: Math.round(suma[0]! * validos), [finalistas[1].formula.id]: Math.round(suma[1]! * validos) };
}

/** National swing of each party on election day: the same in every district. */
export const oleadas = (cal: CalibracionElecciones['voto'], partidos: string[], rng: Rng): Record<string, number> =>
  Object.fromEntries(partidos.map((p) => [p, rng.normal(0, cal.ruido_nacional)]));

// ---------------------------------------------------------------- eligibility

/** A President and Vice President elected together, and the year they took office. */
export interface Mandato {
  inicio: number;
  presidente: string;
  vicepresidente: string;
}

/** CN art. 90: whoever was elected to either office in two terms in a row must wait one term. */
export function puedeSerReelecto(mandatos: Mandato[], id: string, inicio: number): boolean {
  const tuvo = (anio: number) => mandatos.some((m) => m.inicio === anio && (m.presidente === id || m.vicepresidente === id));
  return !(tuvo(inicio - 4) && tuvo(inicio - 8));
}
