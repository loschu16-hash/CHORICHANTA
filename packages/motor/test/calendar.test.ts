import { describe, expect, it } from 'vitest';
import {
  addMonths, easterSunday, formatISO, formatLong, fromYMD, nthWeekdayOfMonth, parseISO, toYMD, weekday,
  DOMINGO,
} from '../src';

describe('calendar: aritmética de fechas enteras', () => {
  it('ancla en 1970-01-01 = día 0, jueves', () => {
    expect(fromYMD(1970, 1, 1)).toBe(0);
    expect(weekday(0)).toBe(4);
  });

  it('días de la semana conocidos', () => {
    expect(weekday(fromYMD(2000, 1, 1))).toBe(6); // sábado
    expect(weekday(fromYMD(2023, 10, 22))).toBe(0); // generales 2023, domingo
    expect(weekday(fromYMD(2027, 12, 10))).toBe(5); // viernes
    expect(weekday(fromYMD(1969, 12, 31))).toBe(3); // negativo: miércoles
  });

  it('ida y vuelta en un rango amplio (incluye bisiestos y siglos)', () => {
    for (let d = fromYMD(1899, 1, 1); d <= fromYMD(2101, 12, 31); d += 17) {
      const { y, m, d: dd } = toYMD(d);
      expect(fromYMD(y, m, dd)).toBe(d);
    }
    expect(toYMD(fromYMD(2000, 2, 29))).toEqual({ y: 2000, m: 2, d: 29 });
    expect(() => fromYMD(1900, 2, 29)).toThrow();
    expect(() => fromYMD(2027, 13, 1)).toThrow();
  });

  it('Pascua (gregoriana)', () => {
    const casos: [number, string][] = [
      [2024, '2024-03-31'], [2025, '2025-04-20'], [2026, '2026-04-05'], [2027, '2027-03-28'],
      [2028, '2028-04-16'], [2029, '2029-04-01'], [2030, '2030-04-21'], [2031, '2031-04-13'],
    ];
    for (const [anio, iso] of casos) expect(formatISO(easterSunday(anio))).toBe(iso);
  });

  it('n-ésimo día de la semana del mes', () => {
    expect(formatISO(nthWeekdayOfMonth(2023, 10, DOMINGO, 4)!)).toBe('2023-10-22');
    expect(formatISO(nthWeekdayOfMonth(2025, 10, DOMINGO, 4)!)).toBe('2025-10-26');
    expect(formatISO(nthWeekdayOfMonth(2019, 10, DOMINGO, 4)!)).toBe('2019-10-27');
    expect(formatISO(nthWeekdayOfMonth(2023, 8, DOMINGO, 2)!)).toBe('2023-08-13');
    expect(formatISO(nthWeekdayOfMonth(2029, 10, DOMINGO, 4)!)).toBe('2029-10-28');
    expect(formatISO(nthWeekdayOfMonth(2031, 10, DOMINGO, 4)!)).toBe('2031-10-26');
    expect(formatISO(nthWeekdayOfMonth(2027, 12, DOMINGO, -1)!)).toBe('2027-12-26');
    expect(nthWeekdayOfMonth(2027, 2, DOMINGO, 5)).toBeNull();
  });

  it('sumar meses recorta al último día del mes', () => {
    expect(formatISO(addMonths(parseISO('2028-01-31'), 1))).toBe('2028-02-29');
    expect(formatISO(addMonths(parseISO('2027-01-31'), 1))).toBe('2027-02-28');
    expect(formatISO(addMonths(parseISO('2027-12-10'), -12))).toBe('2026-12-10');
  });

  it('formatos', () => {
    expect(formatLong(parseISO('2027-12-10'))).toBe('viernes 10 de diciembre de 2027');
    expect(() => parseISO('10/12/2027')).toThrow();
  });
});
