/**
 * Etapa 5B: veto and insistence (CN arts. 80 and 83), "sobre tablas", and
 * Congress's review of decrees: DNU before the Bicameral and both chambers
 * (Ley 26.122), state of siege and federal intervention decreed in recess
 * (CN art. 75 incs. 29 and 31). Each rule has its allowed and its forbidden case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  deserialize, parseISO, resultado, serialize, Simulation, sistemasDelJuego,
  type CalibracionCongreso, type ContentBundle, type EstadoCongreso, type EstadoEjecutivo, type EstadoProvincias, type Proyecto, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { conPartidosUnidos } from './unidos';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { aFormato5C2 } from './formato-5c2';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';
/** A key deputy and a key senator of the scenario. */
const DIPUTADO = 'franco_dellepiane';
const SENADOR = 'diego_santillan';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = conPartidosUnidos(sinIniciativa(carga.bundle));
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

const crear = (semilla = 'a1', cfg = config) => Simulation.create(cfg, { escenario: 'asuncion_2027', semilla });
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const cong = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const ultimo = (sim: Simulation): Proyecto => Object.values(cong(sim).proyectos).at(-1)!;
const motivos = (sim: Simulation, actor: string, accion: string, p: unknown) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? [] : r.motivos;
};
/** Test shortcut: a bill that both chambers already passed (5A tests the votes). */
const sancionar = (sim: Simulation, p: Proyecto) => {
  p.etapa = 'sancionado';
  p.plazoPromulgacion = sim.today + 14;
};
const conCalibracion = (cambio: (c: CalibracionCongreso) => void): SimulationConfig => {
  const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
  cambio(cal);
  return { sistemas: sistemasDelJuego(), contenido: { ...bundle, 'congreso.calibracion': cal } };
};
/** Blocs that vote only by their leader's opinion of the author, without noise. */
const soloOpinion = () => conCalibracion((c) => {
  c.voto.ideologia = 0;
  c.voto.oficialismo = 0;
  c.voto.autor = 1;
  c.voto.dispersion = 0;
  c.voto.ausentismo = 0;
});
/** Every party leader comes to love (+) or hate (−) the President. */
const opinionDeTodos = (sim: Simulation, valor: number) => {
  const lideres = Object.values((sim.state.partidos as { partidos: Record<string, { lider: string }> }).partidos).map((p) => p.lider);
  for (const de of lideres.filter((l) => l !== PRES)) {
    for (let i = 0; i < 3; i++) sim.inyectar([{ op: 'relacion', de, hacia: PRES, valor, texto: 'test', dias: 3650 }], { tipo: 'escenario', id: 'test' });
  }
};
const decretoDe = (sim: Simulation, id: string) => (sim.state.ejecutivo as EstadoEjecutivo).normas.find((n) => n.id === id)!;

describe('mayorías nuevas (funciones puras)', () => {
  it('dos tercios de los votos (CN-083) — permitido: 160 a 80; prohibido: 159 a 81', () => {
    expect(resultado('dos_tercios', 257, 160, 80, 0, false)).toMatchObject({ aprobado: true, requerido: 160 });
    expect(resultado('dos_tercios', 257, 159, 81, 0, false)).toMatchObject({ aprobado: false, requerido: 160 });
    expect(resultado('dos_tercios', 257, 0, 0, 0, false).aprobado).toBe(false);
  });

  it('mayoría absoluta de los presentes, con las abstenciones (L-26122 art. 23)', () => {
    expect(resultado('absoluta_presentes', 257, 101, 90, 10, false)).toMatchObject({ aprobado: true, requerido: 101 });
    expect(resultado('absoluta_presentes', 257, 100, 90, 11, false)).toMatchObject({ aprobado: false, requerido: 101 });
  });
});

describe('veto e insistencia (CN-083)', () => {
  it('prohibido: vetar lo que no está sancionado; permitido: dentro del plazo, y la ley no se promulga sola', () => {
    const sim = crear();
    irA(sim, '2028-03-02');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const p = ultimo(sim);
    expect(motivos(sim, PRES, 'congreso.vetar', { proyecto: p.id }).join(' ')).toMatch(/no está sancionado/);
    sancionar(sim, p);
    expect(sim.act(PRES, 'congreso.vetar', { proyecto: p.id }).estado).toBe('ejecutada');
    expect(p).toMatchObject({ etapa: 'orden_del_dia', camara: 'diputados', vetado: true, insistencia: true, plazoPromulgacion: null });
    expect(sim.preview(PRES, 'congreso.promulgar', { proyecto: p.id }).estado).toBe('no_disponible');
    expect(sim.history.count({ tipo: 'veto' })).toBe(1);
  });

  it('sin dos tercios la insistencia fracasa, la votación es por sí o por no, y el proyecto no vuelve en el año (CN-081)', () => {
    const sim = crear();
    irA(sim, '2028-03-02');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const p = ultimo(sim);
    sancionar(sim, p);
    sim.act(PRES, 'congreso.vetar', { proyecto: p.id });
    irA(sim, '2028-05-01');
    const v = p.votaciones.find((x) => x.instancia === 'insistencia')!;
    expect(v.abstenciones).toBe(0);
    expect(v.aprobado).toBe(3 * v.si >= 2 * (v.si + v.no));
    expect(v.aprobado).toBe(false);
    expect(p).toMatchObject({ etapa: 'desechado', desechadoEn: 2028, insistencia: false });
    expect(sim.history.count({ tipo: 'insistencia_fallida' })).toBe(1);
    expect(motivos(sim, PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' }).join(' ')).toMatch(/CN-081/);
  });

  it('con dos tercios en las dos Cámaras es ley, y el Ejecutivo ya no puede vetarla', () => {
    const sim = crear('a1', soloOpinion());
    irA(sim, '2028-03-02');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const p = ultimo(sim);
    sancionar(sim, p);
    sim.act(PRES, 'congreso.vetar', { proyecto: p.id });
    // Every bloc now wants this law (its leaders love its author).
    opinionDeTodos(sim, 100);
    irA(sim, '2028-06-01');
    expect(p.votaciones.map((v) => `${v.camara}:${v.instancia}:${v.aprobado}`)).toEqual(['diputados:insistencia:true', 'senado:insistencia:true']);
    expect(sim.history.count({ tipo: 'ley_insistida' })).toBe(1);
    // Ten working days later it was promulgated by itself (CN art. 80): the veto had no second chance.
    expect(p.etapa).toBe('promulgado');
    expect(sim.history.count({ tipo: 'veto' })).toBe(1);
    // Prohibited: vetoing again a bill sanctioned by insistence (test shortcut: back to "sancionado").
    sancionar(sim, p);
    expect(motivos(sim, PRES, 'congreso.vetar', { proyecto: p.id }).join(' ')).toMatch(/CN-083/);
  });
});

describe('sobre tablas (REG-CAMARAS ⚠)', () => {
  it('prohibido: pedirlo para un proyecto de la otra Cámara o que no está en comisión; permitido: un diputado en Diputados', () => {
    const sim = crear('a1', conCalibracion((c) => { c.tramite.dias_estudio = 400; }));
    irA(sim, '2028-03-02');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const p = ultimo(sim);
    expect(motivos(sim, SENADOR, 'congreso.pedir_sobre_tablas', { proyecto: p.id }).join(' ')).toMatch(/Diputados/);
    expect(sim.act(DIPUTADO, 'congreso.pedir_sobre_tablas', { proyecto: p.id }).estado).toBe('ejecutada');
    expect(motivos(sim, DIPUTADO, 'congreso.pedir_sobre_tablas', { proyecto: p.id }).join(' ')).toMatch(/Ya hay un pedido/);
    irA(sim, '2028-03-10');
    // The committee never reported (400 days), but the chamber voted the motion at its first session.
    const mocion = p.votaciones[0]!;
    expect(mocion.instancia).toBe('sobre_tablas');
    expect(mocion.aprobado).toBe(3 * mocion.si >= 2 * (mocion.si + mocion.no));
    expect(p.sobreTablas).toBeNull();
    if (mocion.aprobado) expect(p.votaciones[1]).toMatchObject({ instancia: 'recinto', dia: mocion.dia });
    else expect(p).toMatchObject({ etapa: 'comision', camara: 'diputados' });
    // Once out of committee, or for a sanctioned bill, it can no longer be asked.
    sancionar(sim, p);
    expect(motivos(sim, DIPUTADO, 'congreso.pedir_sobre_tablas', { proyecto: p.id }).join(' ')).toMatch(/no está en comisión/);
  });

  it('si la comisión dictamina antes de la sesión, el pedido de sobre tablas queda sin efecto', () => {
    const sim = crear();
    irA(sim, '2028-03-02');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const p = ultimo(sim);
    p.revisar = sim.today + 1;
    sim.act(DIPUTADO, 'congreso.pedir_sobre_tablas', { proyecto: p.id });
    irA(sim, '2028-03-14');
    const comision = p.votaciones.find((v) => v.instancia === 'comision');
    if (comision && comision.dia < (p.votaciones.find((v) => v.instancia === 'sobre_tablas')?.dia ?? Infinity) && comision.aprobado) {
      expect(p.sobreTablas).toBeNull();
      expect(p.votaciones.some((v) => v.instancia === 'sobre_tablas')).toBe(false);
    }
    expect(p.sobreTablas).toBeNull();
  });
});

describe('DNU y Comisión Bicameral (L-26122)', () => {
  it('un DNU en el receso: la Bicameral dictamina en el receso, las Cámaras recién en las ordinarias, y una aprobación lo ratifica', () => {
    const sim = crear();
    irA(sim, '2027-12-15');
    expect(sim.act(PRES, 'ejecutivo.dnu_ley_de_ministerios', { operacion: 'crear', id: 'turismo', nombre: 'Ministerio de Turismo' }).estado).toBe('ejecutada');
    const p = ultimo(sim);
    expect(p).toMatchObject({ tipo: 'control', etapa: 'comision', comision: 'bicameral', autor: PRES });
    irA(sim, '2028-02-27');
    // Works during the recess (art. 6); 16 members, a dictamen needs 9 signatures (arts. 3 and 8).
    const bic = p.votaciones.filter((v) => v.instancia === 'bicameral');
    expect(bic.length).toBeGreaterThan(0);
    expect(bic[0]!.si + bic[0]!.no + bic[0]!.abstenciones).toBe(16);
    expect(p.control!.dictamen).not.toBeNull();
    // Prohibited: the chambers do not treat it in the recess.
    expect(p.votaciones.some((v) => v.instancia === 'recinto')).toBe(false);
    irA(sim, '2028-04-15');
    expect(p.control).toMatchObject({ pronunciamientos: { diputados: 'aprobacion' }, resultado: 'ratificado' });
    expect(p.etapa).toBe('resuelto');
    expect(p.votaciones.filter((v) => v.instancia === 'recinto' && v.camara === 'senado')).toHaveLength(0);
    expect(decretoDe(sim, p.control!.norma).vigente).toBe(true);
  });

  it('solo el rechazo de las dos Cámaras deroga, con los derechos adquiridos a salvo', () => {
    const sim = crear('a1', soloOpinion());
    irA(sim, '2028-03-02');
    // With Congress in session the DNU is grey (JUR-VERROCCHI): the President takes the risk.
    expect(sim.act(PRES, 'ejecutivo.dnu_ley_de_ministerios', { operacion: 'crear', id: 'turismo', nombre: 'Ministerio de Turismo' }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    const p = ultimo(sim);
    opinionDeTodos(sim, -100);
    irA(sim, '2028-04-30');
    expect(p.control).toMatchObject({ pronunciamientos: { diputados: 'rechazo', senado: 'rechazo' }, resultado: 'derogado' });
    expect(decretoDe(sim, p.control!.norma).vigente).toBe(false);
    expect(sim.history.count({ tipo: 'decreto_derogado' })).toBe(1);
    // What it did while in force stands, but the measure ends that day: the ministry no longer exists (D-050).
    expect((sim.state.ejecutivo as EstadoEjecutivo).ministerios.turismo).toBeUndefined();
  });

  it('un decreto sin refrendo no tiene eficacia y no va al Congreso', () => {
    const sim = crear();
    irA(sim, '2028-03-02');
    // Ministers refuse to countersign an unconstitutional DNU (taxes, CN-099-3).
    sim.act(PRES, 'fiscal.modificar_tributo_dnu', { tributo: 'ganancias', variacion: 10 }, { aceptarRiesgo: true });
    const n = (sim.state.ejecutivo as EstadoEjecutivo).normas.at(-1)!;
    expect(n.eficaz).toBe(false);
    expect(Object.values(cong(sim).proyectos).some((p) => p.control?.norma === n.id)).toBe(false);
  });
});

describe('estado de sitio e intervención federal decretados en el receso (CN-006, CN-023)', () => {
  it('la intervención del receso convoca al Congreso (CN art. 99 inc. 20) y el rechazo de las dos Cámaras la revoca', () => {
    const sim = crear('a1', soloOpinion());
    irA(sim, '2027-12-15');
    sim.act(PRES, 'ejecutivo.intervencion_federal', { provincia: 'formosa', causal: 'garantizar_forma_republicana', interventor: 'ramiro_aguirre_lanus' });
    const p = ultimo(sim);
    expect(p).toMatchObject({ tipo: 'control', materias: ['federal'] });
    expect(cong(sim).extraordinarias).toMatchObject({ hasta: parseISO('2028-02-29'), temario: [p.id] });
    opinionDeTodos(sim, -100);
    irA(sim, '2028-02-20');
    expect(p.control!.resultado).toBe('derogado');
    expect((sim.state.provincias as EstadoProvincias).jurisdicciones.formosa!.intervencion).toBeNull();
  });

  it('el estado de sitio del receso va al Congreso sin convocarlo; el Congreso puede suspenderlo', () => {
    const sim = crear('a1', soloOpinion());
    irA(sim, '2027-12-15');
    sim.act(PRES, 'ejecutivo.estado_de_sitio', { alcance: 'nacional', dias: 90 });
    const p = ultimo(sim);
    expect(p.tipo).toBe('control');
    expect(cong(sim).extraordinarias).toBeNull();
    opinionDeTodos(sim, -100);
    irA(sim, '2028-03-20');
    expect(p.control!.resultado).toBe('derogado');
    expect((sim.state.constitucion as { estadoDeSitio: unknown }).estadoDeSitio).toBeNull();
  });

  it('prohibido: que un decreto simple del período de sesiones vaya al Congreso como control', () => {
    const sim = crear();
    irA(sim, '2028-03-02');
    const antes = Object.keys(cong(sim).proyectos).length;
    expect(sim.act(PRES, 'ejecutivo.decretar_no_laborables', { fechas: ['2028-10-13'] }).estado).toBe('ejecutada');
    expect((sim.state.ejecutivo as EstadoEjecutivo).normas.at(-1)).toMatchObject({ tipo: 'decreto', eficaz: true });
    expect(Object.keys(cong(sim).proyectos).length).toBe(antes);
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con un veto y un DNU en trámite', () => {
    const a = crear('g1');
    irA(a, '2028-03-02');
    a.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    sancionar(a, ultimo(a));
    a.act(PRES, 'congreso.vetar', { proyecto: ultimo(a).id });
    expect(a.act(PRES, 'ejecutivo.dnu_ley_de_ministerios', { operacion: 'crear', id: 'turismo', nombre: 'Ministerio de Turismo' }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    irA(a, '2028-03-10');
    const { sim: b } = deserialize(serialize(a), config);
    irA(a, '2028-05-20');
    irA(b, '2028-05-20');
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 5A carga con la migración de los proyectos', () => {
    const sim = crear('m5');
    irA(sim, '2027-12-11');
    sim.act(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' });
    const g = JSON.parse(serialize(sim));
    aFormato5C2(g);
    for (const p of Object.values(g.estado.congreso.proyectos) as Record<string, unknown>[]) {
      for (const k of ['tipo', 'vetado', 'insistencia', 'sobreTablas', 'control']) delete p[k];
    }
    g.sistemas.congreso = 2;
    const { sim: cargada } = deserialize(JSON.stringify(g), config);
    expect(ultimo(cargada)).toMatchObject({ tipo: 'ley', vetado: false, insistencia: false, sobreTablas: null, control: null });
    sancionar(cargada, ultimo(cargada));
    expect(cargada.act(PRES, 'congreso.vetar', { proyecto: ultimo(cargada).id }).estado).toBe('ejecutada');
  });
});
