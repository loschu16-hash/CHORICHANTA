/**
 * Etapa 5D: Congress's control of the Executive. Summons (CN art. 71), censure
 * of the Chief of Cabinet (art. 101), impeachment (arts. 53, 59 and 60),
 * resignation (art. 75 inc. 21) and the Legislative Assembly (art. 88, Ley
 * 20.972). Each rule has its allowed and its forbidden case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  candidatosDeLaAsamblea, deserialize, gravedad, parseISO, serialize, Simulation, sistemasDelJuego,
  type CalibracionCongreso, type ContentBundle, type EstadoCongreso, type EstadoConstitucion, type EstadoEjecutivo, type EstadoProvincias, type Proyecto, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';
const VICE = 'claudia_ferran';
const JEFE = 'ignacio_barreiro';
const DIPUTADA = 'romina_spadaro';
const SENADOR = 'carlos_vitale';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const cong = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const roles = (sim: Simulation, id: string) => sim.state.nucleo.actores[id]!.roles;
const ultimo = (sim: Simulation): Proyecto => Object.values(cong(sim).proyectos).at(-1)!;
const motivos = (sim: Simulation, actor: string, accion: string, p: unknown = {}) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const conCalibracion = (cambio: (c: CalibracionCongreso) => void): SimulationConfig => {
  const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
  cambio(cal);
  return { ...config, contenido: { ...bundle, 'congreso.calibracion': cal } };
};
/** Everybody votes for (or against) any motion, whatever they think of the Government. */
const unanime = (aFavor: boolean) =>
  conCalibracion((c) => {
    Object.assign(c.voto, { dispersion: 0, ausentismo: 0, umbral_quorum: -100, gobernador: 0 });
    const p = aFavor ? -10 : 10;
    c.responsabilidad.prudencia = { interpelacion: p, censura: p, juicio_politico: p, desafuero: p };
  });
const crear = (cfg = config, semilla = 'a1') => {
  const sim = Simulation.create(cfg, { escenario: 'asuncion_2027', semilla });
  dias(sim, parseISO('2028-03-02') - sim.today);
  return sim;
};

describe('interpelación (CN-071)', () => {
  it('prohibido: citar al presidente o a quien no es ministro; permitido: a un ministro, y solo vota la Cámara que cita', () => {
    const sim = crear(unanime(true));
    expect(motivos(sim, DIPUTADA, 'congreso.interpelacion', { funcionario: PRES })).toMatch(/CN-071/);
    expect(motivos(sim, DIPUTADA, 'congreso.interpelacion', { funcionario: SENADOR })).toMatch(/No tiene un cargo/);
    expect(sim.act(SENADOR, 'congreso.interpelacion', { funcionario: JEFE }).estado).toBe('ejecutada');
    expect(motivos(sim, DIPUTADA, 'congreso.interpelacion', { funcionario: JEFE })).toMatch(/en trámite/);
    const p = ultimo(sim);
    dias(sim, 8);
    expect(p.votaciones.map((v) => [v.camara, v.aprobado])).toEqual([['senado', true]]);
    expect(sim.history.count({ tipo: 'interpelacion_aprobada' })).toBe(1);
  });

  it('el citado decide si va: si falta, le cuesta legitimidad al Gobierno y suma un motivo en su contra', () => {
    const correr = (opcion: 'concurrir' | 'faltar') => {
      const sim = crear(unanime(true));
      sim.state.nucleo.actores[JEFE]!.controlador = 'jugador';
      sim.act(DIPUTADA, 'congreso.interpelacion', { funcionario: JEFE });
      dias(sim, 7);
      const d = sim.decisions.forActor(JEFE).find((x) => x.tipo.startsWith('interpelacion:'))!;
      expect(sim.decide(d.id, opcion, JEFE).ok).toBe(true);
      return { leg: (sim.state.constitucion as EstadoConstitucion).legitimidad, grav: gravedad(sim.state, JEFE, sim.today), desaires: cong(sim).desaires.length };
    };
    const [fue, falto] = [correr('concurrir'), correr('faltar')];
    expect(falto.leg).toBeLessThan(fue.leg);
    expect([fue.grav, falto.grav]).toEqual([0, 4 / 24]);
    expect([fue.desaires, falto.desaires]).toEqual([0, 1]);
  });
});

describe('moción de censura (CN-101)', () => {
  it('permitido: interpelación y remoción con la mayoría absoluta del total, en las dos Cámaras; el Jefe de Gabinete deja el cargo', () => {
    const sim = crear(unanime(true));
    expect(sim.act(DIPUTADA, 'congreso.censura', {}).estado).toBe('ejecutada');
    const p = ultimo(sim);
    expect(p.mayoria).toBe('absoluta_total');
    dias(sim, 45);
    expect(p.votaciones.map((v) => v.camara)).toEqual(['diputados', 'diputados', 'senado']);
    expect(p.votaciones.map((v) => v.requerido)).toEqual([129, 129, 37]);
    expect(roles(sim, JEFE)).not.toContain('jefe_gabinete');
    expect((sim.state.ejecutivo as EstadoEjecutivo).jefatura.titular).toBeNull();
    expect(sim.history.count({ tipo: 'censura_funcionario' })).toBe(1);
    // The President can appoint another one.
    expect(motivos(sim, PRES, 'ejecutivo.ofrecer_cargo', { cargo: 'jefe_gabinete', personaje: 'ramiro_aguirre_lanus' })).toBe('');
  });

  it('prohibido: removerlo sin esa mayoría; y no se repite enseguida', () => {
    const sim = crear(unanime(false));
    sim.act(DIPUTADA, 'congreso.censura', {});
    dias(sim, 8);
    expect(ultimo(sim).etapa).toBe('desechado');
    expect(roles(sim, JEFE)).toContain('jefe_gabinete');
    expect(motivos(sim, DIPUTADA, 'congreso.censura')).toMatch(/seis meses/);
  });

  it('si el presidente lo reemplaza antes de la votación, la moción queda sin objeto', () => {
    const sim = crear(unanime(true));
    sim.act(DIPUTADA, 'congreso.censura', {});
    const p = ultimo(sim);
    sim.act(PRES, 'ejecutivo.remover_cargo', { cargo: 'jefe_gabinete' });
    dias(sim, 8);
    expect(p).toMatchObject({ etapa: 'resuelto', votaciones: [] });
    expect(sim.history.count({ tipo: 'mocion_abstracta' })).toBe(1);
  });
});

describe('juicio político (CN-053)', () => {
  it('prohibido: que lo pida un senador, o contra quien no responde ante el Congreso', () => {
    const sim = crear();
    expect(sim.preview(SENADOR, 'congreso.juicio_politico', { funcionario: PRES }).estado).toBe('imposible');
    expect(motivos(sim, DIPUTADA, 'congreso.juicio_politico', { funcionario: 'gustavo_ledesma' })).toMatch(/No tiene un cargo/);
  });

  it('comisión, acusación de Diputados y fallo del Senado, por dos tercios de los presentes; destituido el presidente, asume la vice', () => {
    const sim = crear(unanime(true));
    sim.act(DIPUTADA, 'congreso.juicio_politico', { funcionario: PRES });
    const p = ultimo(sim);
    expect(p).toMatchObject({ comision: 'juicio_politico_dip', etapa: 'comision', mayoria: 'dos_tercios' });
    dias(sim, 90);
    expect(p.votaciones.map((v) => `${v.camara}:${v.instancia}`)).toEqual(['diputados:comision', 'diputados:recinto', 'senado:recinto']);
    expect(roles(sim, PRES)).not.toContain('presidente');
    expect(roles(sim, VICE)).toContain('presidente');
    expect(roles(sim, VICE)).not.toContain('vicepresidente');
    expect((sim.state.ejecutivo as EstadoEjecutivo).presidenciaInterina).toBe(false);
    expect(cong(sim).asamblea).toBeNull();
  });

  it('los dos tercios cuentan a los presentes, con las abstenciones', () => {
    const sim = crear(conCalibracion((c) => {
      // Blocs split by what they think of the President; a wide band makes many abstain.
      Object.assign(c.voto, { dispersion: 0.3, umbral_quorum: -100, banda_abstencion: 0.15 });
      c.responsabilidad.prudencia.juicio_politico = -0.3;
    }));
    sim.act(DIPUTADA, 'congreso.juicio_politico', { funcionario: PRES });
    const p = ultimo(sim);
    Object.assign(p, { etapa: 'orden_del_dia', revisar: sim.today });
    dias(sim, 8);
    const v = p.votaciones[0]!;
    expect(v.abstenciones).toBeGreaterThan(0);
    expect(v.requerido).toBe(Math.ceil((2 * (v.si + v.no + v.abstenciones)) / 3));
    expect(v.aprobado).toBe(v.si >= v.requerido);
  });

  it('pesan los motivos: con actos inconstitucionales se junta más apoyo que sin ellos', () => {
    const votos = (irregular: boolean) => {
      const sim = crear();
      if (irregular) for (let i = 0; i < 2; i++) sim.act(PRES, 'fiscal.modificar_tributo_dnu', { tributo: 'iva', variacion: 5 + i }, { aceptarRiesgo: true });
      expect(gravedad(sim.state, PRES, sim.today)).toBe(irregular ? 1 : 0);
      sim.act(DIPUTADA, 'congreso.juicio_politico', { funcionario: PRES });
      const p = ultimo(sim);
      Object.assign(p, { etapa: 'orden_del_dia', revisar: sim.today });
      dias(sim, 8);
      return p.votaciones[0]!.si;
    };
    expect(votos(true)).toBeGreaterThan(votos(false) + 20);
  });
});

describe('renuncia y Asamblea Legislativa (CN-088)', () => {
  it('la renuncia no vale hasta que el Congreso la acepta; aceptada, asume la vice', () => {
    const sim = crear();
    expect(sim.preview(JEFE, 'congreso.renunciar', {}).estado).toBe('imposible');
    expect(sim.act(PRES, 'congreso.renunciar', {}).estado).toBe('ejecutada');
    expect(roles(sim, PRES)).toContain('presidente');
    expect(motivos(sim, PRES, 'congreso.renunciar')).toMatch(/ya está convocada/);
    dias(sim, 4);
    expect(sim.history.count({ tipo: 'renuncia_aceptada' })).toBe(1);
    expect(roles(sim, VICE)).toContain('presidente');
  });

  it('el Congreso puede rechazarla: el presidente sigue', () => {
    const sim = crear(conCalibracion((c) => { c.responsabilidad.aceptar_renuncia = -5; }));
    sim.act(PRES, 'congreso.renunciar', {});
    dias(sim, 4);
    expect(sim.history.count({ tipo: 'renuncia_rechazada' })).toBe(1);
    expect(roles(sim, PRES)).toContain('presidente');
    expect(cong(sim).asamblea).toBeNull();
  });

  it('sin presidente ni vice: ejerce el presidente provisional del Senado y en 48 horas la Asamblea designa, aun en el receso', () => {
    const sim = Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'a1' });
    dias(sim, 20);
    sim.act(VICE, 'congreso.renunciar', {});
    dias(sim, 4);
    expect(roles(sim, VICE)).not.toContain('vicepresidente');
    const lista = candidatosDeLaAsamblea(sim.state, sim.today);
    // Ley 20.972 art. 4: only senators, deputies and governors.
    for (const c of lista) expect(roles(sim, c).some((r) => /^(senador|diputado|gobernador):/.test(r)), c).toBe(true);
    expect(lista).not.toContain(PRES);
    sim.act(PRES, 'congreso.renunciar', {});
    dias(sim, 3);
    expect((sim.state.ejecutivo as EstadoEjecutivo).presidenciaInterina).toBe(true);
    expect(roles(sim, 'jose_maria_ocampo')).toContain('presidente');
    dias(sim, 4);
    const designado = sim.history.query({ tipo: 'presidente_designado' })[0]!;
    const quien = designado.actores[0]!;
    expect(lista).toContain(quien);
    const { votos, presentes } = designado.datos as { votos: number; presentes: number };
    expect(votos).toBeGreaterThan(presentes / 2);
    expect(Object.values(sim.state.nucleo.actores).filter((a) => a.roles.includes('presidente')).map((a) => a.id)).toEqual([quien]);
    expect((sim.state.ejecutivo as EstadoEjecutivo).presidenciaInterina).toBe(false);
    // The new President's camp is the Government's side now.
    const partido = (sim.state.actores as { personajes: Record<string, { partido: string }> }).personajes[quien]!.partido;
    expect(cong(sim).oficialismo).toContain(partido);
    expect(roles(sim, quien).some((r) => /^(senador|diputado|gobernador):/.test(r))).toBe(false);
    for (const j of Object.values((sim.state.provincias as EstadoProvincias).jurisdicciones)) expect(j.gobernador).not.toBe(quien);
    for (const b of Object.values(cong(sim).bancas)) expect(b.titular).not.toBe(quien);
  });

  it('un legislador jugador vota en la Asamblea solo si lo anuncia, y solo por quien la ley permite', () => {
    const sim = crear();
    expect(motivos(sim, DIPUTADA, 'congreso.votar_en_asamblea', { voto: 'si' })).toMatch(/no está convocada/);
    sim.act(PRES, 'congreso.renunciar', {});
    expect(motivos(sim, DIPUTADA, 'congreso.votar_en_asamblea', { voto: 'tal_vez' })).toMatch(/"si" o "no"/);
    expect(sim.act(DIPUTADA, 'congreso.votar_en_asamblea', { voto: 'no' }).estado).toBe('ejecutada');
    expect(cong(sim).asamblea!.votos).toEqual({ [DIPUTADA]: 'no' });
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con un juicio político, una censura y una renuncia en curso', () => {
    const a = crear();
    a.act(DIPUTADA, 'congreso.juicio_politico', { funcionario: PRES });
    a.act(DIPUTADA, 'congreso.censura', {});
    a.act(VICE, 'congreso.renunciar', {});
    const { sim: b } = deserialize(serialize(a), config);
    dias(a, 120);
    dias(b, 120);
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 5C5 carga con la migración del Congreso', () => {
    const sim = crear();
    sim.act(PRES, 'fiscal.ley_tributaria', { tributo: 'iva', variacion: -5 });
    const g = JSON.parse(serialize(sim));
    for (const p of Object.values(g.estado.congreso.proyectos) as Record<string, unknown>[]) delete p.mocion;
    delete g.estado.congreso.asamblea;
    delete g.estado.congreso.desaires;
    g.sistemas.congreso = 7;
    const { sim: cargada } = deserialize(JSON.stringify(g), config);
    expect(cong(cargada)).toMatchObject({ asamblea: null, desaires: [] });
    expect(ultimo(cargada).mocion).toBeNull();
    dias(cargada, 20);
    expect(cargada.act(DIPUTADA, 'congreso.censura', {}).estado).toBe('ejecutada');
  });
});
