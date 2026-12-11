/**
 * Multi-rate processes (D-001, §2.2): each process declares how often it runs.
 */
import { daysInMonth, toYMD, weekday, type Day, type Weekday } from './calendar';

export type DayOfMonth = number | 'ultimo';

export type Frequency =
  | { tipo: 'diaria' }
  | { tipo: 'semanal'; dia_semana: Weekday }
  /** If `dia` exceeds the month length, runs on the last day. */
  | { tipo: 'mensual'; dia: DayOfMonth }
  /** Runs in month 1, 2 or 3 of each quarter (default 1: Jan/Apr/Jul/Oct). */
  | { tipo: 'trimestral'; dia: DayOfMonth; mes_del_trimestre?: 1 | 2 | 3 }
  | { tipo: 'anual'; mes: number; dia: DayOfMonth }
  /** Arbitrary predicate over the date (code only, not content). */
  | { tipo: 'condicion'; cuando: (day: Day) => boolean };

function matchesDayOfMonth(spec: DayOfMonth, y: number, m: number, d: number): boolean {
  const last = daysInMonth(y, m);
  if (spec === 'ultimo') return d === last;
  return d === Math.min(spec, last);
}

export function runsOn(freq: Frequency, day: Day): boolean {
  switch (freq.tipo) {
    case 'diaria':
      return true;
    case 'semanal':
      return weekday(day) === freq.dia_semana;
    case 'mensual': {
      const { y, m, d } = toYMD(day);
      return matchesDayOfMonth(freq.dia, y, m, d);
    }
    case 'trimestral': {
      const { y, m, d } = toYMD(day);
      const offset = (freq.mes_del_trimestre ?? 1) - 1;
      return (m - 1) % 3 === offset && matchesDayOfMonth(freq.dia, y, m, d);
    }
    case 'anual': {
      const { y, m, d } = toYMD(day);
      return m === freq.mes && matchesDayOfMonth(freq.dia, y, m, d);
    }
    case 'condicion':
      return freq.cuando(day);
  }
}

/** Phase order of a simulated day (§4). Lower runs first. */
export const FASES = {
  calendario: 10,
  mundo: 20,
  economia: 30,
  provincias: 40,
  sociedad: 50,
  opinion: 60,
  actores: 70,
  instituciones: 80,
  elecciones: 90,
  eventos: 100,
  medios: 110,
  cierre: 120,
} as const;

export type FaseNombre = keyof typeof FASES;
