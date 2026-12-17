/**
 * Etapa 5C1: negotiation of support. Governors weigh on the legislators of
 * their party and province; the President asks a governor (with or without
 * ATN) or a key legislator for support, and they decide with their own AI or as
 * players. Each rule has its allowed and its forbidden case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  deserialize, parseISO, serialize, Simulation, sistemasDelJuego,
  type CalibracionCongreso, type ContentBundle, type EstadoCongreso, type EstadoFiscal, type Proyecto, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { conPartidosUnidos } from './unidos';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { aFormato5C2 } from './formato-5c2';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';
/** Opposition (MNP) governor of Buenos Aires, and a key deputy. */
const GOB = 'gustavo_ledesma';
const DIPUTADO = 'franco_dellepiane';
const GOB_CABA = 'lucia_bertolini'; // governor of CABA, of the President's party

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = conPartidosUnidos(sinIniciativa(carga.bundle));
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const cong = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const ultimo = (sim: Simulation): Proyecto => Object.values(cong(sim).proyectos).at(-1)!;
const motivos = (sim: Simulation, p: unknown) => {
  const r = sim.preview(PRES, 'ejecutivo.pedir_apoyo', p);
  return r.estado === 'disponible' ? [] : r.motivos;
};
const conCalibracion = (cambio: (c: CalibracionCongreso) => void): SimulationConfig => {
  const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
  cambio(cal);
  return { sistemas: sistemasDelJuego(), contenido: { ...bundle, 'congreso.calibracion': cal } };
};
/** A game where the given character is the player (so the test decides for them). */
const comoJugador = (jugador: string, cfg = config, semilla = 'a1') => {
  const esc = structuredClone((bundle['nucleo.escenarios'] as { id: string; parametros: Record<string, unknown> }[]).find((e) => e.id === 'asuncion_2027')!);
  esc.parametros.jugador = jugador;
  return Simulation.create(cfg, { escenario: esc as never, semilla });
};
/** Seats of a party in a district that no key legislator holds (they vote only through bloc and province). */
const bancasSinTitular = (sim: Simulation, camara: string, distrito: string, partido: string) =>
  Object.values(cong(sim).bancas).filter((b) => b.camara === camara && b.distrito === distrito && b.partido === partido && !b.titular).length;

describe('pedir apoyo (restricciones)', () => {
  it('prohibido: pedírselo a quien no es gobernador ni legislador, ATN a un legislador o por encima del Fondo, y por un proyecto que no está en trámite', () => {
    const sim = comoJugador(PRES);
    irA(sim, '2028-03-02');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const p = ultimo(sim);
    const ministro = Object.values(sim.state.nucleo.actores).find((a) => a.roles.includes('ministro:interior'))!.id;
    expect(motivos(sim, { proyecto: p.id, a: ministro }).join(' ')).toMatch(/gobernador o a un legislador/);
    expect(motivos(sim, { proyecto: p.id, a: DIPUTADO, atn: 1000 }).join(' ')).toMatch(/solo se le ofrecen a un gobernador/);
    const fondo = (sim.state.fiscal as EstadoFiscal).fondoAtn;
    expect(motivos(sim, { proyecto: p.id, a: GOB, atn: fondo + 1 }).join(' ')).toMatch(/Fondo ATN/);
    expect(motivos(sim, { proyecto: 'PE-99-2028', a: GOB }).join(' ')).toMatch(/inexistente/);
    // Permitted: a governor and a key legislator, once each per bill.
    expect(motivos(sim, { proyecto: p.id, a: GOB })).toEqual([]);
    expect(motivos(sim, { proyecto: p.id, a: GOB_CABA })).toEqual([]);
    expect(sim.act(PRES, 'ejecutivo.pedir_apoyo', { proyecto: p.id, a: DIPUTADO }).estado).toBe('ejecutada');
    expect(motivos(sim, { proyecto: p.id, a: DIPUTADO }).join(' ')).toMatch(/pendiente/);
  });

  it('los ATN ofrecidos pasan por el mismo control de legalidad que cualquier ATN (L-23548-5)', () => {
    const sim = comoJugador(PRES);
    irA(sim, '2028-03-02');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const r = sim.preview(PRES, 'ejecutivo.pedir_apoyo', { proyecto: ultimo(sim).id, a: GOB, atn: 1000 });
    expect(r.estado).toBe('disponible');
    if (r.estado === 'disponible') expect(r.veredicto.hallazgos.flatMap((h) => h.fuentes)).toContain('L-23548-5');
  });
});

describe('el gobernador que acepta compromete a sus legisladores', () => {
  /** Deterministic votes: no individual noise, no absences, and a strong commitment. */
  const sinRuido = () => conCalibracion((c) => {
    c.voto.dispersion = 0;
    c.voto.ausentismo = 0;
    c.voto.compromiso = 5;
  });

  const votacionFmi = (aceptar: boolean) => {
    const sim = comoJugador(GOB, sinRuido());
    irA(sim, '2028-03-02');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const p = ultimo(sim);
    p.etapa = 'orden_del_dia'; // test shortcut: the committee already reported (5A tests it)
    p.revisar = sim.today;
    const fondo = (sim.state.fiscal as EstadoFiscal).fondoAtn;
    expect(sim.act(PRES, 'ejecutivo.pedir_apoyo', { proyecto: p.id, a: GOB, atn: 1000 }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    const d = sim.decisions.forActor(GOB).find((x) => x.tipo.startsWith('apoyo:'))!;
    expect(sim.decide(d.id, aceptar ? 'aceptar' : 'rechazar', GOB).ok).toBe(true);
    if (aceptar) {
      expect(p.compromisos[GOB]).toBe('buenos_aires');
      expect((sim.state.fiscal as EstadoFiscal).fondoAtn).toBeLessThan(fondo);
    } else {
      expect(p.compromisos[GOB]).toBeUndefined();
      expect((sim.state.fiscal as EstadoFiscal).fondoAtn).toBeCloseTo(fondo, 6);
    }
    irA(sim, '2028-03-10');
    return { sim, v: p.votaciones.find((x) => x.instancia === 'recinto' && x.camara === 'diputados')! };
  };

  it('permitido: acepta, cobra los ATN y sus diputados votan a favor; si rechaza, no hay pago ni compromiso', () => {
    const con = votacionFmi(true);
    const sin = votacionFmi(false);
    expect(con.v.quorum && sin.v.quorum).toBe(true);
    // Every seat of the governor's party in Buenos Aires that no key legislator holds now votes yes.
    const n = bancasSinTitular(con.sim, 'diputados', 'buenos_aires', 'mnp');
    expect(n).toBeGreaterThan(5);
    expect(con.v.porBloque.mnp![0] - sin.v.porBloque.mnp![0]).toBe(n);
    expect(con.sim.history.count({ tipo: 'apoyo_comprometido' })).toBe(1);
    expect(sin.sim.history.count({ tipo: 'apoyo_rechazado' })).toBe(1);
  });
});

describe('legisladores clave y línea provincial', () => {
  it('un legislador de la IA decide solo; si acepta, anuncia su voto a favor', () => {
    const sim = comoJugador(PRES);
    irA(sim, '2028-03-02');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const p = ultimo(sim);
    sim.act(PRES, 'ejecutivo.pedir_apoyo', { proyecto: p.id, a: DIPUTADO });
    irA(sim, '2028-03-11');
    expect(sim.decisions.forActor(DIPUTADO).some((d) => d.tipo.startsWith('apoyo:'))).toBe(false);
    const acepto = sim.history.count({ tipo: 'apoyo_comprometido' }) === 1;
    expect(acepto || sim.history.count({ tipo: 'apoyo_rechazado' }) === 1).toBe(true);
    if (acepto) expect(p.compromisos[DIPUTADO]).toBeNull();
  });

  it('sin compromiso, los diputados del partido del gobernador siguen su opinión del autor', () => {
    const cfg = conCalibracion((c) => {
      c.voto.dispersion = 0;
      c.voto.ausentismo = 0;
      c.voto.gobernador = 5;
    });
    const votar = (opinion: number) => {
      const sim = comoJugador(PRES, cfg);
      irA(sim, '2028-03-02');
      for (let i = 0; i < 3; i++) sim.inyectar([{ op: 'relacion', de: GOB, hacia: PRES, valor: opinion, texto: 'test', dias: 3650 }], { tipo: 'escenario', id: 'test' });
      sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
      const p = ultimo(sim);
      p.etapa = 'orden_del_dia';
      p.revisar = sim.today;
      irA(sim, '2028-03-10');
      return p.votaciones.find((x) => x.instancia === 'recinto')!;
    };
    const amigo = votar(100);
    const enemigo = votar(-100);
    expect(amigo.porBloque.mnp![0]).toBeGreaterThan(enemigo.porBloque.mnp![0]);
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con un pedido de apoyo pendiente', () => {
    const a = comoJugador(PRES, config, 'g1');
    irA(a, '2028-03-02');
    a.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    a.act(PRES, 'ejecutivo.pedir_apoyo', { proyecto: ultimo(a).id, a: DIPUTADO });
    const { sim: b } = deserialize(serialize(a), config);
    irA(a, '2028-04-20');
    irA(b, '2028-04-20');
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 5B carga con la migración de los compromisos', () => {
    const sim = comoJugador(PRES, config, 'm5');
    irA(sim, '2028-03-02');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const g = JSON.parse(serialize(sim));
    aFormato5C2(g);
    for (const p of Object.values(g.estado.congreso.proyectos) as Record<string, unknown>[]) delete p.compromisos;
    g.sistemas.congreso = 3;
    const { sim: cargada } = deserialize(JSON.stringify(g), config);
    expect(ultimo(cargada).compromisos).toEqual({});
    expect(cargada.act(PRES, 'ejecutivo.pedir_apoyo', { proyecto: ultimo(cargada).id, a: GOB }).estado).toBe('ejecutada');
  });
});

