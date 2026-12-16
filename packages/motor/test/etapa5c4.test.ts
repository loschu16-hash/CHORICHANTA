/**
 * Etapa 5C4: the law-agreement on revenue sharing (CN art. 75 inc. 2) and the
 * consent of a chamber for its members to take office (CN arts. 72 and 105).
 * Each rule has its allowed and its forbidden case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  coparticipacionVigente, deserialize, parseISO, participaciones, parteNacion, repartoPorPoblacion, serialize, Simulation, sistemasDelJuego,
  type CalibracionCongreso, type ContentBundle, type DatosCoparticipacion, type EstadoCongreso, type EstadoEjecutivo, type EstadoFiscal, type Proyecto, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const cong = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const fiscal = (sim: Simulation) => sim.state.fiscal as EstadoFiscal;
const ultimo = (sim: Simulation): Proyecto => Object.values(cong(sim).proyectos).at(-1)!;
const motivos = (sim: Simulation, accion: string, p: unknown) => {
  const r = sim.preview(PRES, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const enSesiones = (cfg = config) => {
  const sim = Simulation.create(cfg, { escenario: 'asuncion_2027', semilla: 'a1' });
  dias(sim, parseISO('2028-03-02') - sim.today);
  return sim;
};
/** The test answers for the governors: yes, except the provinces listed. */
const responder = (sim: Simulation, no: string[] = []) => {
  for (const d of [...sim.state.nucleo.decisiones].filter((x) => x.tipo.startsWith('convenio:'))) {
    expect(sim.decide(d.id, no.includes(d.tipo.split(':')[2]!) ? 'rechazar' : 'aceptar', d.actor).ok).toBe(true);
  }
};
const promulgar = (sim: Simulation, p: Proyecto) => {
  p.etapa = 'sancionado';
  p.plazoPromulgacion = sim.today + 14;
  expect(sim.act(PRES, 'congreso.promulgar', { proyecto: p.id }).estado).toBe('ejecutada');
};
const copa = (sim: Simulation) => coparticipacionVigente({ estado: sim.state, contenido: <T>(t: string) => bundle[t] as T });

describe('reparto (funciones puras)', () => {
  it('el peso de la población va de los coeficientes actuales a la proporción de habitantes, y siempre suma 100', () => {
    const actual = { a: 70, b: 30 };
    expect(repartoPorPoblacion(actual, { a: 1, b: 3 }, 0)).toEqual(actual);
    expect(repartoPorPoblacion(actual, { a: 1, b: 3 }, 100)).toEqual({ a: 25, b: 75 });
    const r = repartoPorPoblacion(actual, { a: 1, b: 3 }, 40);
    expect(r.a! + r.b!).toBeCloseTo(100, 9);
  });
});

describe('ley-convenio de coparticipación (CN-075-2)', () => {
  it('prohibido: enviarla sin acuerdo, con menos de la mitad de las firmas o adentro de una ómnibus', () => {
    const sim = enSesiones();
    expect(motivos(sim, 'ejecutivo.enviar_ley_convenio', {})).toMatch(/CN-075-2/);
    sim.act(PRES, 'ejecutivo.convocar_acuerdo_federal', { nacion: 38 });
    expect(motivos(sim, 'ejecutivo.enviar_ley_convenio', {})).toMatch(/Faltan respuestas/);
    const provincias = Object.keys(fiscal(sim).provincias).filter((x) => x !== 'caba');
    responder(sim, provincias.slice(0, 12));
    expect(motivos(sim, 'ejecutivo.enviar_ley_convenio', {})).toMatch(/Firmaron 11 de 23/);
    const omnibus = [{ accion: 'fiscal.ley_tributaria', params: { tributo: 'iva', variacion: -5 } }, { accion: 'ejecutivo.enviar_ley_convenio', params: {} }];
    expect(motivos(sim, 'congreso.presentar_omnibus', { partes: omnibus })).toMatch(/va sola/);
  });

  it('permitido: con el acuerdo firmado empieza en el Senado con mayoría absoluta del total; firmantes a favor y los demás en contra', () => {
    const sim = enSesiones();
    sim.act(PRES, 'ejecutivo.convocar_acuerdo_federal', { nacion: 38 });
    responder(sim, ['formosa', 'salta']);
    expect(sim.act(PRES, 'ejecutivo.enviar_ley_convenio', {}).estado).toBe('ejecutada');
    const p = ultimo(sim);
    expect(p).toMatchObject({ origen: 'senado', camara: 'senado', mayoria: 'absoluta_total', tipo: 'ley' });
    // It cannot be changed unilaterally: it has no milder version for a committee to propose.
    expect(p.partes.every((x) => x.moderada === null)).toBe(true);
    expect(Object.values(p.compromisos)).toHaveLength(21);
    expect(Object.values(p.oposiciones).sort()).toEqual(['formosa', 'salta']);
    expect(motivos(sim, 'ejecutivo.convocar_acuerdo_federal', { nacion: 30 })).toMatch(/en curso/);
  });

  it('promulgada, no rige hasta que la aprueba la última provincia; entonces cambia lo que cobran todas', () => {
    const sim = enSesiones();
    const antes = participaciones(copa(sim));
    sim.act(PRES, 'ejecutivo.convocar_acuerdo_federal', { nacion: 38 });
    responder(sim, ['formosa']);
    sim.act(PRES, 'ejecutivo.enviar_ley_convenio', {});
    promulgar(sim, ultimo(sim));
    expect(fiscal(sim).convenio).toMatchObject({ etapa: 'adhesion' });
    // Formosa is asked by law; it refuses, and Ley 23.548 stays.
    responder(sim, ['formosa']);
    expect(fiscal(sim).regimen).toBeNull();
    expect(participaciones(copa(sim))).toEqual(antes);
    expect(motivos(sim, 'ejecutivo.pedir_adhesion', { provincia: 'salta' })).toMatch(/ya la aprobó/);
    expect(motivos(sim, 'ejecutivo.pedir_adhesion', { provincia: 'caba' })).toMatch(/no es una provincia/);
    // The way out of a province that never approves it: a new agreement, from the beginning.
    expect(motivos(sim, 'ejecutivo.convocar_acuerdo_federal', { nacion: 36 })).toBe('');
    expect(sim.act(PRES, 'ejecutivo.pedir_adhesion', { provincia: 'formosa' }).estado).toBe('ejecutada');
    responder(sim);
    expect(fiscal(sim)).toMatchObject({ regimen: { nacion: 38 }, convenio: null });
    const despues = participaciones(copa(sim));
    for (const id of Object.keys(antes)) {
      if (id === 'caba' || id === 'tierra_del_fuego') expect(despues[id]).toBeCloseTo(antes[id]!, 12);
      else expect(despues[id]!).toBeGreaterThan(antes[id]!);
    }
    const suma = Object.values(despues).reduce((s, x) => s + x, 0) + parteNacion(copa(sim));
    expect(suma).toBeCloseTo(0.99, 9); // the remaining 1 % is the ATN fund
    expect(sim.history.count({ tipo: 'coparticipacion_nueva' })).toBe(1);
  });

  it('la Nación paga lo que ganan las provincias: con el mismo día, recauda igual y le queda menos', () => {
    const correr = (conAcuerdo: boolean) => {
      const sim = enSesiones();
      if (conAcuerdo) fiscal(sim).regimen = { nacion: 38, secundaria: { ...(bundle['fiscal.coparticipacion'] as DatosCoparticipacion).secundaria } };
      dias(sim, 1);
      return fiscal(sim).hoy;
    };
    const [con, sin] = [correr(true), correr(false)];
    expect(con.recaudacionTotal).toBeCloseTo(sin.recaudacionTotal, 6);
    expect(con.recursosNacion).toBeLessThan(sin.recursosNacion);
    expect(sin.recursosNacion - con.recursosNacion).toBeCloseTo(sin.coparticipable * 0.0434, 6);
  });

  it('si el Congreso la rechaza, las firmas caen y hay que empezar de nuevo', () => {
    const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
    Object.assign(cal.voto, { compromiso: -5, dispersion: 0, umbral_quorum: -100 });
    const sim = enSesiones({ ...config, contenido: { ...bundle, 'congreso.calibracion': cal } });
    sim.act(PRES, 'ejecutivo.convocar_acuerdo_federal', { nacion: 38 });
    responder(sim);
    sim.act(PRES, 'ejecutivo.enviar_ley_convenio', {});
    const p = ultimo(sim);
    Object.assign(p, { etapa: 'orden_del_dia', revisar: sim.today });
    dias(sim, 8);
    expect(p.etapa).toBe('desechado');
    expect(fiscal(sim).convenio).toBeNull();
  });

  it('los gobernadores de la IA firman lo que les conviene: casi todos si la Nación cede, casi ninguno si se queda con más', () => {
    const firmas = (nacion: number) => {
      const sim = enSesiones();
      sim.act(PRES, 'ejecutivo.convocar_acuerdo_federal', { nacion });
      dias(sim, 12);
      return Object.values(fiscal(sim).convenio!.respuestas).filter((x) => x === 'si').length;
    };
    expect(firmas(35)).toBeGreaterThan(18);
    expect(firmas(47)).toBeLessThan(5);
  });
});

describe('consentimiento de la Cámara (CN-072)', () => {
  const DIPUTADA = 'ines_vidal_ruiz';
  const ofrecer = { cargo: 'ministro:salud', personaje: DIPUTADA };

  it('prohibido: ofrecerle un ministerio a un legislador sin permiso; permitido: con él, y al asumir deja la banca', () => {
    const sim = enSesiones();
    expect(motivos(sim, 'ejecutivo.ofrecer_cargo', ofrecer)).toMatch(/72/);
    expect(sim.act(PRES, 'congreso.pedir_consentimiento', { personaje: DIPUTADA }).estado).toBe('ejecutada');
    const p = ultimo(sim);
    expect(p).toMatchObject({ tipo: 'consentimiento', camara: 'diputados', etapa: 'orden_del_dia' });
    expect(motivos(sim, 'congreso.pedir_consentimiento', { personaje: DIPUTADA })).toMatch(/ya tiene ese pedido/);
    dias(sim, 7);
    // Only her chamber votes.
    expect(p.votaciones.map((v) => v.camara)).toEqual(['diputados']);
    expect(p.etapa).toBe('resuelto');
    const bancas = () => Object.values(cong(sim).bancas);
    const banca = bancas().find((b) => b.titular === DIPUTADA)!;
    const total = bancas().length;
    expect(sim.act(PRES, 'ejecutivo.ofrecer_cargo', ofrecer).estado).toBe('ejecutada');
    const d = sim.decisions.forActor(DIPUTADA).find((x) => x.tipo.startsWith('oferta_cargo'))!;
    sim.decide(d.id, 'aceptar', DIPUTADA);
    expect((sim.state.ejecutivo as EstadoEjecutivo).ministerios.salud!.titular).toBe(DIPUTADA);
    const roles = sim.state.nucleo.actores[DIPUTADA]!.roles;
    expect(roles).toContain('ministro:salud');
    expect(roles.some((r) => r.startsWith('diputado:'))).toBe(false);
    // The party keeps the seat: the next on the list takes it.
    expect(cong(sim).bancas[banca.id]).toMatchObject({ titular: null, partido: 'arc' });
    expect(bancas()).toHaveLength(total);
  });

  it('la Cámara puede negarlo, y quien la preside no puede irse', () => {
    const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
    Object.assign(cal, { consentimiento: { cortesia: -5 } });
    Object.assign(cal.voto, { umbral_quorum: -100 });
    const sim = enSesiones({ ...config, contenido: { ...bundle, 'congreso.calibracion': cal } });
    expect(motivos(sim, 'congreso.pedir_consentimiento', { personaje: 'gabriel_bertone' })).toMatch(/Preside/);
    expect(motivos(sim, 'congreso.pedir_consentimiento', { personaje: 'gustavo_ledesma' })).toMatch(/no es un legislador/);
    sim.act(PRES, 'congreso.pedir_consentimiento', { personaje: DIPUTADA });
    dias(sim, 7);
    expect(sim.history.count({ tipo: 'consentimiento_negado' })).toBe(1);
    expect(motivos(sim, 'ejecutivo.ofrecer_cargo', ofrecer)).toMatch(/72/);
    expect(motivos(sim, 'congreso.pedir_consentimiento', { personaje: DIPUTADA })).toMatch(/hace poco/);
  });

  it('llevarse a un legislador opositor enoja al líder de su partido', () => {
    const sim = enSesiones();
    const opositor = 'franco_dellepiane';
    sim.act(PRES, 'congreso.pedir_consentimiento', { personaje: opositor });
    dias(sim, 7);
    sim.act(PRES, 'ejecutivo.ofrecer_cargo', { cargo: 'ministro:salud', personaje: opositor });
    sim.decide(sim.decisions.forActor(opositor).find((x) => x.tipo.startsWith('oferta_cargo'))!.id, 'aceptar', opositor);
    const motivosDe = (sim.state.actores as { personajes: Record<string, { relaciones: Record<string, { texto: string }[]> }> }).personajes.agustina_rocca!.relaciones;
    expect(motivosDe[opositor]!.map((m) => m.texto)).toContain('Se fue al Gobierno');
    expect(motivosDe[PRES]!.map((m) => m.texto)).toContain('Le llevó un legislador');
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con una ley-convenio y un consentimiento en curso', () => {
    const a = enSesiones();
    a.act(PRES, 'ejecutivo.convocar_acuerdo_federal', { nacion: 38, poblacion: 10 });
    responder(a, ['formosa']);
    a.act(PRES, 'ejecutivo.enviar_ley_convenio', {});
    a.act(PRES, 'congreso.pedir_consentimiento', { personaje: 'carlos_vitale' });
    const { sim: b } = deserialize(serialize(a), config);
    dias(a, 150);
    dias(b, 150);
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 5C3 carga con las migraciones de fiscal y congreso', () => {
    const sim = enSesiones();
    sim.act(PRES, 'fiscal.ley_tributaria', { tributo: 'iva', variacion: -5 });
    const g = JSON.parse(serialize(sim));
    for (const p of Object.values(g.estado.congreso.proyectos) as Record<string, unknown>[]) delete p.oposiciones;
    delete g.estado.fiscal.regimen;
    delete g.estado.fiscal.convenio;
    g.sistemas.congreso = 5;
    g.sistemas.fiscal = 3;
    const { sim: cargada } = deserialize(JSON.stringify(g), config);
    expect(fiscal(cargada)).toMatchObject({ regimen: null, convenio: null });
    expect(ultimo(cargada).oposiciones).toEqual({});
    dias(cargada, 30);
    expect(cargada.act(PRES, 'ejecutivo.convocar_acuerdo_federal', { nacion: 38 }).estado).toBe('ejecutada');
  });
});
