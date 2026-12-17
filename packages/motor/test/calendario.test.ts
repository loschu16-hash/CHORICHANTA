/**
 * Integration: the `calendario` system with the real content from content/.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  formatISO, parseISO, Simulation, sistemasDelJuego, type CalendarioAR, type Scenario, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

let config: SimulationConfig;
let cal: CalendarioAR;

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: carga.bundle, hashContenido: carga.hash };
  cal = Simulation.create(config, { escenario: 'asuncion_2027' }).service<CalendarioAR>('calendario');
});

const feriadosDe = (iso: string) => cal.feriados(parseISO(iso)).map((f) => f.id);

describe('calendario argentino (contenido real)', () => {
  it('feriados inamovibles y relativos a Pascua', () => {
    expect(feriadosDe('2028-02-28')).toEqual(['carnaval_lunes']); // Pascua 2028: 16/04 → año bisiesto
    expect(feriadosDe('2028-02-29')).toEqual(['carnaval_martes']);
    expect(feriadosDe('2028-04-14')).toEqual(['viernes_santo']);
    expect(feriadosDe('2028-04-13')).toEqual(['jueves_santo']);
    expect(feriadosDe('2028-03-24')).toEqual(['memoria']);
    expect(cal.esFeriado(parseISO('2028-04-13'))).toBe(false); // no laborable ≠ feriado
    expect(cal.esDiaHabil(parseISO('2028-04-13'))).toBe(false);
  });

  it('trasladables según el art. 6 de la Ley 27.399', () => {
    // 17/08/2028 es jueves → lunes siguiente (21/08).
    expect(feriadosDe('2028-08-21')).toEqual(['san_martin']);
    expect(feriadosDe('2028-08-17')).toEqual([]);
    // 12/10/2027 es martes → lunes anterior (11/10).
    expect(feriadosDe('2027-10-11')).toEqual(['diversidad_cultural']);
    // 20/11/2029 es martes → lunes 19/11.
    expect(feriadosDe('2029-11-19')).toEqual(['soberania']);
    // 17/06/2028 es sábado → no se mueve.
    expect(feriadosDe('2028-06-17')).toEqual(['guemes']);
    const sanMartin = cal.feriados(parseISO('2028-08-21'))[0]!;
    expect(formatISO(sanMartin.fechaOriginal!)).toBe('2028-08-17');
  });

  it('días hábiles para plazos constitucionales', () => {
    // Desde el jueves 12/04/2028: viernes santo (13 es no laborable, 14 feriado), fin de semana.
    expect(formatISO(cal.sumarDiasHabiles(parseISO('2028-04-12'), 1))).toBe('2028-04-17');
    expect(formatISO(cal.sumarDiasHabiles(parseISO('2027-12-10'), 10))).toBe('2027-12-24');
  });

  it('fechas electorales calculadas, no escritas a mano', () => {
    const desde = parseISO('2027-12-10');
    expect(formatISO(cal.proximaFecha('elecciones_generales', desde)!)).toBe('2029-10-28');
    expect(formatISO(cal.proximaFecha('elecciones_generales', parseISO('2029-10-28'))!)).toBe('2031-10-26');
    expect(formatISO(cal.proximaFecha('asuncion_presidencial', desde)!)).toBe('2031-12-10');
    expect(cal.proximaFecha('paso', desde)).toBeNull(); // paso_vigentes: false en el escenario
  });

  it('las PASO dependen de un parámetro del escenario', () => {
    const base = (config.contenido['nucleo.escenarios'] as Scenario[])[0]!;
    const conPaso: Scenario = { ...base, id: 'con_paso', parametros: { ...base.parametros, paso_vigentes: true } };
    const sim = Simulation.create(config, { escenario: conPaso });
    const c = sim.service<CalendarioAR>('calendario');
    expect(formatISO(c.proximaFecha('paso', parseISO('2027-12-10'))!)).toBe('2029-08-12');
  });

  it('el sistema publica estado y señales día por día', () => {
    const sim = Simulation.create(config, { escenario: 'asuncion_2027' });
    const señales: string[] = [];
    sim.observe('calendario.*', (s) => {
      const d = s.datos as { id?: string };
      señales.push(`${formatISO(s.dia)} ${s.nombre}${d.id ? `:${d.id}` : ''}`);
    });
    sim.advance(1);
    expect(señales).toEqual([
      '2027-12-10 calendario.fechaInstitucional:recambio_legislativo',
      '2027-12-10 calendario.fechaInstitucional:asuncion_presidencial',
    ]);
    sim.advance(82, { detenerEnDecision: false }); // 21 días de diciembre + 31 de enero + 29 de febrero (bisiesto) + 1 → 01/03/2028
    expect(formatISO(sim.today)).toBe('2028-03-01');
    expect(señales).toContain('2028-03-01 calendario.periodoInicia:sesiones_ordinarias');
    expect(señales).toContain('2028-03-01 calendario.fechaInstitucional:apertura_sesiones_ordinarias');
    expect(sim.evaluate({ var: 'calendario.periodos.sesiones_ordinarias', igual: true })).toBe(true);
    expect(sim.evaluate({ var: 'calendario.esDiaHabil', igual: true })).toBe(true);
  });
});
