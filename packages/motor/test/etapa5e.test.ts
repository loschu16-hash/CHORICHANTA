/**
 * Etapa 5E: national elections (ELE-01, ELE-02). Dates (Ley 19.945 arts. 53 and
 * 60), threshold on the roll (art. 160), two rounds (CN arts. 94–98),
 * eligibility (arts. 89 and 90) and the renewal of 10 December (arts. 50, 56
 * and 91). Each rule has its allowed and its forbidden case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  AUTORIDAD, bancasVencidas, desempeno, deserialize, dhondt, diaDeElecciones, parseISO, participacionPorLista, primeraVuelta, puedeSerReelecto, repartoSenado, serialize, Simulation,
  sistemasDelJuego, toYMD, weekday,
  type CalibracionElecciones, type ContentBundle, type EstadoActores, type EstadoCongreso, type EstadoConstitucion, type EstadoEjecutivo, type EstadoElecciones, type EstadoProvincias,
  type Mandato, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';
const VICE = 'claudia_ferran';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const el = (sim: Simulation) => sim.state.elecciones as EstadoElecciones;
const cong = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const roles = (sim: Simulation, id: string) => sim.state.nucleo.actores[id]!.roles;
const con = (sim: Simulation, rol: string) => Object.values(sim.state.nucleo.actores).filter((a) => a.roles.includes(rol)).map((a) => a.id);
const crear = (semilla = 'a1') => Simulation.create(config, { escenario: 'asuncion_2027', semilla });
const motivos = (sim: Simulation, actor: string) => {
  const r = sim.preview(actor, 'elecciones.postularse', {});
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const bancas = (sim: Simulation, camara: string) => Object.values(cong(sim).bancas).filter((b) => b.camara === camara);

describe('reglas electorales (funciones puras)', () => {
  it('se vota el cuarto domingo de octubre (L-19945)', () => {
    expect([2029, 2031, 2033].map((a) => diaDeElecciones(a))).toEqual(['2029-10-28', '2031-10-26', '2033-10-23'].map(parseISO));
    for (let a = 2027; a < 2060; a += 2) {
      const { d, m } = toYMD(diaDeElecciones(a));
      expect([weekday(diaDeElecciones(a)), m, d >= 22 && d <= 28]).toEqual([0, 10, true]);
    }
  });

  it('doble vuelta (CN-094): más de 45 %, o 40 % con más de diez puntos; si no, balotaje entre las dos primeras', () => {
    // Allowed: first-round winners.
    expect(primeraVuelta({ a: 4501, b: 4400, c: 1099 })).toEqual({ ganador: 'a' });
    expect(primeraVuelta({ a: 4000, b: 2999, c: 3001 })).toEqual({ balotaje: ['a', 'c'] });
    expect(primeraVuelta({ a: 4000, b: 2999, c: 2999, d: 2 })).toEqual({ ganador: 'a' });
    // Forbidden: exactly 45 %, exactly ten points, or less than 40 %.
    expect(primeraVuelta({ a: 4500, b: 4000, c: 1500 })).toEqual({ balotaje: ['a', 'b'] });
    expect(primeraVuelta({ a: 4000, b: 3000, c: 3000 })).toEqual({ balotaje: ['a', 'b'] });
    expect(primeraVuelta({ a: 3999, b: 2000, c: 2000, d: 2001 })).toEqual({ balotaje: ['a', 'd'] });
  });

  it('el umbral es el 3 % del padrón, no de los votos (L-19945 art. 160)', () => {
    const votos = { a: 60_000, b: 36_000, c: 3_900 };
    // c has 3.9 % of the votes, but less than 3 % of a roll of 140,000.
    expect(dhondt(votos, 25, 0.03).c).toBe(1);
    expect(dhondt(votos, 25, 0, 0.03 * 140_000).c).toBeUndefined();
    expect(Object.values(dhondt(votos, 25, 0, 0.03 * 140_000)).reduce((s, n) => s + n, 0)).toBe(25);
    expect(repartoSenado(votos)).toEqual({ a: 2, b: 1 });
  });

  it('CN-090 — prohibido: una tercera fórmula seguida en cualquiera de los dos cargos; permitido: una reelección, o volver tras un período', () => {
    const m = (inicio: number, presidente: string, vicepresidente: string): Mandato => ({ inicio, presidente, vicepresidente });
    expect(puedeSerReelecto([m(2027, 'a', 'b')], 'a', 2031)).toBe(true);
    const dos = [m(2027, 'a', 'b'), m(2031, 'b', 'a')];
    expect([puedeSerReelecto(dos, 'a', 2035), puedeSerReelecto(dos, 'b', 2035)]).toEqual([false, false]);
    expect(puedeSerReelecto([...dos, m(2035, 'c', 'd')], 'a', 2039)).toBe(true);
  });

  it('el desempeño va de −1 a 1, sube si la vida mejora y baja con los años', () => {
    const cal = (bundle['elecciones.calibracion'] as CalibracionElecciones).desempeno;
    const base = { inflacion: 3, actividad: 100, salario: 100, desempleo: 8, pobreza: 33 };
    const mejor = { inflacion: 1, actividad: 106, salario: 108, desempleo: 6, pobreza: 27 };
    expect(desempeno(cal, base, base, 60, 0)).toBe(0);
    expect(desempeno(cal, base, mejor, 60, 0)).toBeGreaterThan(0.4);
    expect(desempeno(cal, base, mejor, 60, 4)).toBeLessThan(desempeno(cal, base, mejor, 60, 0));
    expect(desempeno(cal, mejor, { inflacion: 30, actividad: 80, salario: 70, desempleo: 18, pobreza: 55 }, 10, 4)).toBe(-1);
  });

  it('un empuje mueve los votos sin inventarlos: lo que gana una lista lo pierden las demás', () => {
    const base = { a: 0.4, b: 0.35 };
    const quieto = participacionPorLista(base, [{ partido: 'a', empuje: 0 }, { partido: 'b', empuje: 0 }]);
    expect(quieto.a).toBeCloseTo(0.4, 9);
    const sube = participacionPorLista(base, [{ partido: 'a', empuje: 0.2 }, { partido: 'b', empuje: 0 }]);
    expect(sube.a!).toBeGreaterThan(0.4);
    expect(sube.b!).toBeLessThan(0.35);
    expect(sube.a! + sube.b!).toBeLessThan(1);
  });
});

describe('legislativas de 2029', () => {
  it('eligen la mitad de Diputados y ocho distritos del Senado; asumen el 10/12, sin bancas de más, de menos ni vencidas', () => {
    const sim = crear();
    irA(sim, '2029-10-29');
    const r = el(sim).historial.legislativas[0]!;
    const suma = (x: Record<string, Record<string, number>>) => Object.values(x).flatMap((d) => Object.values(d)).reduce((s, n) => s + n, 0);
    expect([suma(r.diputados), suma(r.senado), Object.keys(r.senado).length]).toEqual([127, 24, 8]);
    for (const d of Object.values(r.senado)) expect(Object.values(d).sort()).toEqual([1, 2]);
    // Nothing changes until 10 December.
    irA(sim, '2029-12-09');
    expect(bancas(sim, 'diputados').some((b) => b.eleccion === 2029)).toBe(false);
    irA(sim, '2029-12-11');
    expect([bancas(sim, 'diputados').length, bancas(sim, 'senado').length]).toEqual([257, 72]);
    expect(bancas(sim, 'diputados').filter((b) => b.eleccion === 2029)).toHaveLength(127);
    expect(bancasVencidas(cong(sim), sim.today)).toBe(0);
    for (const b of Object.values(cong(sim).bancas)) expect(cong(sim).bloques[b.bloque], b.id).toBeDefined();
    const res = cong(sim).resumen.diputados;
    expect(Object.keys(cong(sim).bloques).reduce((s, b) => s + (res[b] ?? 0), 0)).toBe(257);
    // The President stays: it was not a presidential election.
    expect(con(sim, 'presidente')).toEqual([PRES]);
    expect(el(sim).historial.presidenciales).toHaveLength(0);
  });

  it('cada legislador clave con banca tiene su rol, y al revés; las Cámaras no se quedan sin autoridades', () => {
    const sim = crear();
    irA(sim, '2029-12-12');
    const conBanca = new Map(Object.values(cong(sim).bancas).filter((b) => b.titular).map((b) => [b.titular!, b]));
    for (const a of Object.values(sim.state.nucleo.actores)) {
      const rol = a.roles.find((r) => /^(diputado|senador):/.test(r));
      const b = conBanca.get(a.id);
      expect(rol, a.id).toBe(b ? `${b.camara === 'diputados' ? 'diputado' : 'senador'}:${b.distrito}` : undefined);
    }
    for (const camara of ['diputados', 'senado'] as const) {
      const [quien, ...otros] = con(sim, AUTORIDAD[camara]);
      expect(otros).toEqual([]);
      expect(conBanca.get(quien!)?.camara).toBe(camara);
    }
  });

  it('si quien preside una Cámara la deja, la Cámara elige a otro de sus miembros', () => {
    const sim = crear();
    irA(sim, '2028-03-02');
    const antes = con(sim, 'presidente_diputados')[0]!;
    sim.inyectar([{ op: 'roles', actor: antes, quitar: ['presidente_diputados'] }], { tipo: 'escenario', id: 't' });
    irA(sim, '2028-03-04');
    const ahora = con(sim, 'presidente_diputados');
    expect(ahora).toHaveLength(1);
    expect(roles(sim, ahora[0]!).some((r) => r.startsWith('diputado:'))).toBe(true);
  });
});

describe('presidencial de 2031', () => {
  it('prohibido: postularse fuera del año, después del cierre de listas, sin partido nacional o tras dos fórmulas seguidas; permitido: a tiempo', () => {
    const sim = crear();
    irA(sim, '2028-03-02');
    expect(motivos(sim, PRES)).toMatch(/la próxima es en 2031/);
    irA(sim, '2031-03-02');
    expect(motivos(sim, PRES)).toBe('');
    expect(motivos(sim, 'ayelen_curruhuinca')).toMatch(/partido nacional/);
    el(sim).mandatos.unshift({ inicio: 2023, presidente: PRES, vicepresidente: 'x' });
    expect(motivos(sim, PRES)).toMatch(/CN-090/);
    expect(motivos(sim, VICE)).toBe('');
    el(sim).mandatos.shift();
    expect(sim.act(PRES, 'elecciones.postularse', {}).estado).toBe('ejecutada');
    expect(motivos(sim, PRES)).toMatch(/Ya se postuló/);
    irA(sim, '2031-08-28');
    // Sixty days before 26 October the lists close.
    expect(motivos(sim, 'tomas_garmendia')).toMatch(/cerró el plazo/);
    const f = el(sim).formulas;
    expect(f.find((x) => x.id === 'frente_republicano')).toMatchObject({ presidente: PRES, vicepresidente: VICE });
    const todos = f.flatMap((x) => [x.presidente, x.vicepresidente]);
    expect(new Set(todos).size).toBe(todos.length);
  });

  it('un jugador que no se postula no es candidato', () => {
    const sim = crear();
    irA(sim, '2031-08-28');
    expect(el(sim).formulas.flatMap((x) => [x.presidente, x.vicepresidente])).not.toContain(PRES);
  });

  /** Advances to after the inauguration of 2031, checking that the process respects the rules at each step. */
  const hasta2032 = (semilla: string) => {
    const sim = crear(semilla);
    irA(sim, '2031-12-09');
    const saliente = con(sim, 'presidente');
    const rondas = el(sim).historial.presidenciales;
    const electa = el(sim).electos.formula!;
    irA(sim, '2031-12-12');
    return { sim, rondas, electa, saliente };
  };

  it('gana en primera vuelta o en un balotaje dentro de los treinta días, y asume el 10/12 con su vice y un Gabinete nuevo', () => {
    for (const semilla of ['a1', 'b2']) {
      const { sim, rondas, electa, saliente } = hasta2032(semilla);
      const [primera, segunda] = rondas;
      const r = primeraVuelta(primera!.votos);
      if ('ganador' in r) expect([primera!.ganador, segunda]).toEqual([r.ganador, undefined]);
      else {
        expect(primera!.ganador).toBeNull();
        expect(Object.keys(segunda!.votos).sort()).toEqual([...r.balotaje].sort());
        const dias = sim.history.query({ tipo: 'elecciones_presidenciales' }).map((h) => h.dia);
        expect(dias[1]! - dias[0]!).toBeLessThanOrEqual(30);
        expect(weekday(dias[1]!)).toBe(0);
      }
      expect(saliente).toEqual([PRES]);
      expect(con(sim, 'presidente')).toEqual([electa.presidente]);
      expect(con(sim, 'vicepresidente')).toEqual([electa.vicepresidente]);
      for (const id of [electa.presidente, electa.vicepresidente]) {
        expect(roles(sim, id).some((x) => /^(diputado|senador|gobernador):/.test(x))).toBe(false);
        expect(Object.values(cong(sim).bancas).some((b) => b.titular === id)).toBe(false);
        expect(Object.values((sim.state.provincias as EstadoProvincias).jurisdicciones).some((j) => j.gobernador === id)).toBe(false);
      }
      // The Government's side in Congress is the new President's.
      const partido = (sim.state.actores as EstadoActores).personajes[electa.presidente]!.partido!;
      expect(cong(sim).oficialismo).toContain(partido);
      expect(cong(sim).oficialismo).not.toContain('arc');
      // Nobody of the old Cabinet stays without being chosen: each office and its role match.
      const ej = sim.state.ejecutivo as EstadoEjecutivo;
      for (const m of Object.values(ej.ministerios)) expect(con(sim, `ministro:${m.id}`)).toEqual(m.titular ? [m.titular] : []);
      expect(con(sim, 'jefe_gabinete')).toEqual(ej.jefatura.titular ? [ej.jefatura.titular] : []);
      expect(el(sim).mandatos.at(-1)).toEqual({ inicio: 2031, presidente: electa.presidente, vicepresidente: electa.vicepresidente });
    }
  }, 60_000);

  it('el Gobierno nuevo no hereda las faltas del anterior; el reelecto, sí', () => {
    const asumir = (presidente: string, vicepresidente: string) => {
      const sim = crear();
      irA(sim, '2028-03-02');
      sim.inyectar([{ op: 'acto_excepcional', tipo: 'prueba', peso: 30 }], { tipo: 'escenario', id: 't' });
      irA(sim, '2028-03-03');
      sim.inyectar([{ op: 'asumir_formula', presidente, vicepresidente, porcentaje: 50 }], { tipo: 'escenario', id: 't' });
      return sim;
    };
    const otro = asumir('adriana_malvido', 'gustavo_ledesma');
    const mismo = asumir(PRES, VICE);
    expect((otro.state.constitucion as EstadoConstitucion).legitimidad).toBe(70);
    expect((mismo.state.constitucion as EstadoConstitucion).legitimidad).toBeLessThan(50);
    // Re-elected, the President keeps the Cabinet.
    expect((mismo.state.ejecutivo as EstadoEjecutivo).jefatura.titular).toBe('ignacio_barreiro');
    expect(con(otro, 'jefe_gabinete')).not.toContain('ignacio_barreiro');
  });

  it('el que pierde puede volver a competir y el ciclo sigue: en 2033 hay legislativas y en 2035, presidencial', () => {
    const sim = crear('b2');
    irA(sim, '2033-12-12');
    expect(el(sim).historial.legislativas.map((r) => r.anio)).toEqual([2029, 2031, 2033]);
    expect([bancas(sim, 'diputados').length, bancas(sim, 'senado').length, bancasVencidas(cong(sim), sim.today)]).toEqual([257, 72, 0]);
    expect(el(sim).mandatos.map((m) => m.inicio)).toEqual([2027, 2031]);
  }, 60_000);
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, entre la primera vuelta y la asunción', () => {
    const a = crear('b2');
    irA(a, '2031-10-27');
    const { sim: b } = deserialize(serialize(a), config);
    irA(a, '2032-01-15');
    irA(b, '2032-01-15');
    expect(serialize(b)).toBe(serialize(a));
  }, 60_000);

  it('una partida de la 5D, sin el sistema de elecciones, carga y vota en 2029', () => {
    const sim = crear();
    irA(sim, '2028-06-01');
    const g = JSON.parse(serialize(sim));
    delete g.estado.elecciones;
    delete g.sistemas.elecciones;
    delete g.estado.constitucion.mandatoDesde;
    g.sistemas.constitucion = 1;
    const { sim: cargada } = deserialize(JSON.stringify(g), config);
    expect((cargada.state.constitucion as EstadoConstitucion).mandatoDesde).toBeNull();
    irA(cargada, '2029-12-12');
    expect(bancas(cargada, 'diputados').filter((b) => b.eleccion === 2029)).toHaveLength(127);
  }, 60_000);
});
