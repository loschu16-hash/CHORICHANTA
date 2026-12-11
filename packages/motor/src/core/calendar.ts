/**
 * Calendar arithmetic over integer days (D-009).
 *
 * A `Day` is the number of days since 1970-01-01 in the proleptic Gregorian
 * calendar. JavaScript `Date` is never used: it depends on the host time zone
 * and would break determinism. Argentine holidays and institutional dates are
 * NOT here: they are data interpreted by the `calendario` system.
 */

export type Day = number;

export interface YMD {
  y: number;
  /** 1..12 */
  m: number;
  /** 1..31 */
  d: number;
}

/** 0 = domingo, 1 = lunes, ... 6 = sábado. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const DOMINGO: Weekday = 0;
export const LUNES: Weekday = 1;
export const SABADO: Weekday = 6;

/** Days from civil date (Howard Hinnant's algorithm). */
export function fromYMD(y: number, m: number, d: number): Day {
  assertValidDate(y, m, d);
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = m + (m > 2 ? -3 : 9);
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Civil date from days (Howard Hinnant's algorithm). */
export function toYMD(day: Day): YMD {
  if (!Number.isInteger(day)) throw new Error(`Día no entero: ${day}`);
  const z = day + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return { y, m, d };
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  if (m < 1 || m > 12) throw new Error(`Mes inválido: ${m}`);
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  return [4, 6, 9, 11].includes(m) ? 30 : 31;
}

function assertValidDate(y: number, m: number, d: number): void {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    throw new Error(`Fecha inválida: ${y}-${m}-${d}`);
  }
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) {
    throw new Error(`Fecha inválida: ${y}-${m}-${d}`);
  }
}

/** 1970-01-01 was a Thursday (4). */
export function weekday(day: Day): Weekday {
  return ((((day + 4) % 7) + 7) % 7) as Weekday;
}

export function addMonths(day: Day, months: number): Day {
  const { y, m, d } = toYMD(day);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fromYMD(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function firstDayOfMonth(y: number, m: number): Day {
  return fromYMD(y, m, 1);
}

export function lastDayOfMonth(y: number, m: number): Day {
  return fromYMD(y, m, daysInMonth(y, m));
}

/**
 * The n-th given weekday of a month (n >= 1), or the last one if n === -1.
 * Returns null if the month has no n-th such weekday.
 */
export function nthWeekdayOfMonth(y: number, m: number, wd: Weekday, n: number): Day | null {
  if (n === -1) {
    const last = lastDayOfMonth(y, m);
    return last - ((weekday(last) - wd + 7) % 7);
  }
  if (!Number.isInteger(n) || n < 1) throw new Error(`n inválido: ${n}`);
  const first = firstDayOfMonth(y, m);
  const day = first + ((wd - weekday(first) + 7) % 7) + (n - 1) * 7;
  return toYMD(day).m === m ? day : null;
}

/** Gregorian Easter Sunday (anonymous Gregorian / Meeus–Jones–Butcher). */
export function easterSunday(y: number): Day {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const mm = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * mm + 114) / 31);
  const dayOfMonth = ((h + l - 7 * mm + 114) % 31) + 1;
  return fromYMD(y, month, dayOfMonth);
}

/** Quarter 1..4 of a month 1..12. */
export function quarterOf(m: number): number {
  return Math.floor((m - 1) / 3) + 1;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses 'YYYY-MM-DD'. */
export function parseISO(text: string): Day {
  const match = ISO_RE.exec(text.trim());
  if (!match) throw new Error(`Fecha con formato inválido (se espera AAAA-MM-DD): "${text}"`);
  return fromYMD(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function formatISO(day: Day): string {
  const { y, m, d } = toYMD(day);
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 'dd/mm/aaaa', the Argentine format. */
export function formatAR(day: Day): string {
  const { y, m, d } = toYMD(day);
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

export const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const;
export const NOMBRES_MES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
] as const;

/** 'viernes 10 de diciembre de 2027'. */
export function formatLong(day: Day): string {
  const { y, m, d } = toYMD(day);
  return `${NOMBRES_DIA[weekday(day)]} ${d} de ${NOMBRES_MES[m - 1]} de ${y}`;
}
