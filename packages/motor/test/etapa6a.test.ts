/**
 * Etapa 6A: lawsuits against the Government's decrees (INS-07 to INS-09).
 * Injunctions (Ley 26.854), instances, the Supreme Court (Ley 26.183, CN art.
 * 117), obeying or defying a ruling, and undoing a measure for real.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  corte, deserialize, gravedad, inclinacion, parseISO, serialize, Simulation, sistemasDelJuego,
  type CalibracionJusticia, type Causa, type ContentBundle, type EstadoActores, type EstadoConstitucion, type EstadoEjecutivo, type EstadoFiscal, type EstadoJusticia, type EstadoPresupuesto, type EstadoSectores,
  type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';
const GOB = 'gustavo_ledesma';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const causas = (sim: Simulation) => Object.values((sim.state.justicia as EstadoJusticia).causas);
const ej = (sim: Simulation) => sim.state.ejecutivo as EstadoEjecutivo;
const ultimaNorma = (sim: Simulation) => ej(sim).normas.at(-1)!;
const fiscal = (sim: Simulation) => sim.state.fiscal as EstadoFiscal;
const legitimidad = (sim: Simulation) => (sim.state.constitucion as EstadoConstitucion).legitimidad;
const motivos = (sim: Simulation, actor: string, accion: string, p: unknown) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const conCalibracion = (cambio: (c: CalibracionJusticia) => void): SimulationConfig => {
  const cal = structuredClone(bundle['justicia.calibracion']) as CalibracionJusticia;
  cambio(cal);
  return { ...config, contenido: { ...bundle, 'justicia.calibracion': cal } };
};
/** Every judge rules against (or for) the decree; nobody but the province sues if `litigio` is 0. */
const jueces = (contra: boolean, litigio = 1) =>
  conCalibracion((c) => {
    const m = contra ? 20 : -20;
    c.juez = { merito: { gris: m, ilegal: m, inconstitucional: m }, exigencia_cautelar: 0.4, sesgo: 0.1, institucional: 0, opinion: 0, ruido: 0 };
    c.litigiosidad = { gris: litigio, ilegal: litigio, inconstitucional: litigio };
    c.rechazo_280 = { gris: 0, ilegal: 0, inconstitucional: 0 };
  });
/** March 2028, with a Cabinet that signs whatever the President asks. */
const crear = (cfg = config, semilla = 'a1') => {
  const sim = Simulation.create(cfg, { escenario: 'asuncion_2027', semilla });
  dias(sim, parseISO('2028-03-06') - sim.today);
  for (const m of [ej(sim).jefatura, ...Object.values(ej(sim).ministerios)]) {
    (sim.state.actores as EstadoActores).personajes[m.titular!]!.rasgos = { ...(sim.state.actores as EstadoActores).personajes[m.titular!]!.rasgos, honestidad: 0, lealtad: 100 };
    sim.inyectar([{ op: 'relacion', de: m.titular!, hacia: PRES, valor: 100, texto: 'test', dias: 3650 }], { tipo: 'escenario', id: 'test' });
  }
  return sim;
};
const retenciones = (sim: Simulation, alicuota = 20) => {
  expect(sim.act(PRES, 'fiscal.fijar_retenciones', { alicuota }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
  expect(ultimaNorma(sim).eficaz).toBe(true);
};
/** Answers as the President to the last ruling. */
const responder = (sim: Simulation, opcion: 'acatar' | 'desacatar') => {
  const d = sim.decisions.forActor(PRES).find((x) => x.tipo.startsWith('fallo:'))!;
  expect(d, 'no hay un fallo para responder').toBeDefined();
  expect(sim.decide(d.id, opcion, PRES).ok).toBe(true);
};
const hastaElFallo = (sim: Simulation, maximo = 60) => {
  for (let i = 0; i < maximo && !sim.decisions.forActor(PRES).some((x) => x.tipo.startsWith('fallo:')); i++) dias(sim, 1);
};

describe('qué llega a juicio', () => {
  it('permitido: un decreto irregular se puede demandar; prohibido: uno legal, o uno sin refrendo, que no tiene eficacia', () => {
    const sim = crear(jueces(true));
    retenciones(sim);
    expect(causas(sim)).toHaveLength(1);
    expect(causas(sim)[0]).toMatchObject({ actora: { tipo: 'afectados' }, instancia: 'primera', etapa: 'presentada' });
    sim.act(PRES, 'ejecutivo.decretar_no_laborables', { fechas: ['2028-10-13'] });
    expect(ultimaNorma(sim).legalidad).toBe('legal');
    expect(causas(sim)).toHaveLength(1);
    expect(motivos(sim, GOB, 'justicia.demandar', { norma: ultimaNorma(sim).id })).toMatch(/no tiene un vicio/);

    const otra = Simulation.create(jueces(true), { escenario: 'asuncion_2027', semilla: 'a1' });
    dias(otra, parseISO('2028-03-06') - otra.today);
    otra.act(PRES, 'fiscal.modificar_tributo_dnu', { tributo: 'iva', variacion: 5 }, { aceptarRiesgo: true });
    expect(ultimaNorma(otra).eficaz).toBe(false);
    expect(causas(otra)).toHaveLength(0);
  });

  it('CN-117 — una provincia va directo a la Corte; las demás se suman al mismo juicio; y la medida la tiene que afectar', () => {
    const sim = crear(jueces(true, 0));
    retenciones(sim);
    const norma = ultimaNorma(sim).id;
    expect(sim.preview(PRES, 'justicia.demandar', { norma }).estado).toBe('imposible');
    expect(sim.act(GOB, 'justicia.demandar', { norma }).estado).toBe('ejecutada');
    expect(motivos(sim, GOB, 'justicia.demandar', { norma })).toMatch(/ya lo demandó/);
    expect(sim.act('anselmo_benitez', 'justicia.demandar', { norma }).estado).toBe('ejecutada');
    expect(causas(sim)).toHaveLength(1);
    expect(causas(sim)[0]).toMatchObject({ instancia: 'corte', actora: { provincia: 'buenos_aires' }, adherentes: ['anselmo_benitez'] });
    sim.act(PRES, 'ejecutivo.dnu_ley_de_ministerios', { operacion: 'crear', id: 'turismo', nombre: 'Turismo' }, { aceptarRiesgo: true });
    expect(motivos(sim, GOB, 'justicia.demandar', { norma: ultimaNorma(sim).id })).toMatch(/no afecta a la provincia/);
  });
});

describe('la cautelar (L-26854)', () => {
  it('llega después del informe del Estado, suspende el decreto si se acata, y la medida se deshace', () => {
    const sim = crear(jueces(true));
    const antes = fiscal(sim).politica.retenciones;
    retenciones(sim);
    expect(fiscal(sim).politica.retenciones).toBe(20);
    const c = causas(sim)[0]!;
    const presentada = c.proxima;
    hastaElFallo(sim);
    expect(c.fallos).toHaveLength(1);
    // Five working days for the report, at least a week.
    expect(c.fallos[0]!.dia - presentada).toBeGreaterThanOrEqual(7);
    expect(c.cautelar!.vence - c.cautelar!.desde).toBeLessThanOrEqual(183);
    // Until the Government complies, the decree goes on.
    expect(fiscal(sim).politica.retenciones).toBe(20);
    responder(sim, 'acatar');
    expect(ultimaNorma(sim)).toMatchObject({ vigente: false, suspendida: true });
    expect(fiscal(sim).politica.retenciones).toBe(antes);
  });

  it('si al final el Gobierno gana, el decreto vuelve a regir', () => {
    const sim = crear(jueces(true));
    retenciones(sim);
    hastaElFallo(sim);
    responder(sim, 'acatar');
    const c = causas(sim)[0]!;
    // Test shortcut: the case reaches the Supreme Court, and the justices confirm the decree.
    Object.assign(c, { instancia: 'corte', etapa: 'sentencia', proxima: sim.today + 1 });
    for (const j of corte(sim.state)) sim.act(j, 'justicia.votar', { causa: c.id, voto: 'confirmar' });
    dias(sim, 1);
    expect(c).toMatchObject({ etapa: 'cerrada', resultado: 'valida' });
    expect(ultimaNorma(sim)).toMatchObject({ vigente: true, suspendida: false });
    expect(fiscal(sim).politica.retenciones).toBe(20);
  });

  it('no dura para siempre: seis meses, con una sola prórroga', () => {
    const cfg = jueces(true);
    (cfg.contenido['justicia.calibracion'] as CalibracionJusticia).plazos.sentencia = { primera: 2000, camara: 2000, corte: 2000 };
    const sim = crear(cfg);
    retenciones(sim);
    hastaElFallo(sim);
    responder(sim, 'acatar');
    dias(sim, 200);
    expect(causas(sim)[0]!.cautelar!.prorrogada).toBe(true);
    expect(ultimaNorma(sim).suspendida).toBe(true);
    dias(sim, 180);
    expect(causas(sim)[0]!.cautelar).toBeNull();
    expect(ultimaNorma(sim).vigente).toBe(true);
    expect(causas(sim)[0]!.fallos.map((f) => f.tipo)).toEqual(['cautelar', 'prorroga', 'prorroga']);
  });
});

describe('la Corte (L-26183)', () => {
  it('tiene cinco miembros y decide por mayoría absoluta de ellos; sin tres votos iguales, no hay fallo', () => {
    const sim = crear(jueces(true, 0));
    expect(corte(sim.state)).toHaveLength(5);
    retenciones(sim);
    sim.act(GOB, 'justicia.demandar', { norma: ultimaNorma(sim).id });
    const c = causas(sim)[0]!;
    dias(sim, 20);
    expect(Object.keys(c.fallos[0]!.votos)).toHaveLength(5);
    // Each AI justice voted through the same action as a player (D-007).
    expect(sim.history.count({ tipo: 'accion', etiqueta: 'justicia.votar' })).toBe(5);
    c.proxima = sim.today + 1;
    const [a, b, d, e, f] = corte(sim.state);
    for (const id of [a, b, d, e, f]) sim.state.nucleo.actores[id!]!.controlador = 'jugador';
    sim.act(a!, 'justicia.votar', { causa: c.id, voto: 'anular' });
    sim.act(b!, 'justicia.votar', { causa: c.id, voto: 'anular' });
    sim.act(d!, 'justicia.votar', { causa: c.id, voto: 'confirmar' });
    dias(sim, 1);
    expect(c.etapa).toBe('sentencia');
    c.proxima = sim.today + 1;
    for (const id of [a, b, e]) sim.act(id!, 'justicia.votar', { causa: c.id, voto: 'anular' });
    sim.act(f!, 'justicia.votar', { causa: c.id, voto: 'confirmar' });
    dias(sim, 1);
    expect(c).toMatchObject({ etapa: 'cerrada', resultado: 'nula' });
    expect(motivos(sim, a!, 'justicia.votar', { causa: c.id, voto: 'anular' })).toMatch(/no está a estudio/);
  });

  it('pesan el vicio, las instituciones y lo que el juez piensa del firmante', () => {
    const cal = (bundle['justicia.calibracion'] as CalibracionJusticia).juez;
    const u = (n: 'gris' | 'inconstitucional', inst: number, op: number) => inclinacion(cal, n, inst, op, 0);
    expect(u('inconstitucional', 0, 0)).toBeGreaterThan(u('gris', 0, 0));
    expect(u('gris', 80, 0)).toBeGreaterThan(u('gris', 0, 0));
    expect(u('gris', 0, 60)).toBeLessThan(u('gris', 0, -60));
  });

  it('el recorrido completo: juez, Cámara y Corte; anulado por la Corte, el decreto cae', () => {
    const sim = crear(jueces(true));
    sim.act(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'decreto' }, { aceptarRiesgo: true });
    const emp = () => (sim.state.sectores as EstadoSectores).empresas.petrolera_austral!;
    expect(emp().estatizada).not.toBeNull();
    const c = causas(sim).find((x) => x.medida === 'sectores.expropiar')!;
    dias(sim, 700);
    expect(c.fallos.filter((f) => f.tipo !== 'prorroga').map((f) => [f.instancia, f.tipo])).toEqual([['primera', 'cautelar'], ['primera', 'sentencia'], ['camara', 'sentencia'], ['corte', 'sentencia']]);
    expect(c.resultado).toBe('nula');
    // The President let the ruling be obeyed (the default answer): the company is private again.
    expect(emp()).toMatchObject({ estatizada: null });
    expect(emp().accionista).not.toBe('estado');
    expect(ultimaNorma(sim).vigente).toBe(false);
  });
});

describe('acatar o desacatar (CN-109, CP-239)', () => {
  it('desobedecer deja la medida en pie, pero cuesta legitimidad y es motivo para un juicio político', () => {
    const correr = (opcion: 'acatar' | 'desacatar') => {
      const sim = crear(jueces(true));
      retenciones(sim);
      hastaElFallo(sim);
      const [leg, grav] = [legitimidad(sim), gravedad(sim.state, PRES, sim.today)];
      responder(sim, opcion);
      return { sim, leg: legitimidad(sim) - leg, grav: gravedad(sim.state, PRES, sim.today) - grav };
    };
    const [cumple, desoye] = [correr('acatar'), correr('desacatar')];
    expect(fiscal(cumple.sim).politica.retenciones).not.toBe(20);
    expect(fiscal(desoye.sim).politica.retenciones).toBe(20);
    expect([cumple.leg, cumple.grav]).toEqual([0, 0]);
    expect(desoye.leg).toBeLessThan(-10);
    expect(desoye.grav).toBeGreaterThan(0.4);
    expect(desoye.sim.history.count({ tipo: 'desacato' })).toBe(1);
  });
});

describe('obedecer la cautelar y desobedecer el fallo final', () => {
  it('el decreto vuelve a regir: no queda suspendido para siempre', () => {
    const sim = crear(jueces(true));
    retenciones(sim);
    hastaElFallo(sim);
    responder(sim, 'acatar');
    const c = causas(sim)[0]!;
    Object.assign(c, { instancia: 'corte', etapa: 'sentencia', proxima: sim.today + 1 });
    dias(sim, 1);
    expect(c.resultado).toBe('nula');
    expect(ultimaNorma(sim).suspendida).toBe(true);
    responder(sim, 'desacatar');
    expect(ultimaNorma(sim)).toMatchObject({ vigente: true, suspendida: false });
    expect(fiscal(sim).politica.retenciones).toBe(20);
  });
});

describe('deshacer una medida', () => {
  it('un fallo viejo no pisa un decreto nuevo: solo se deshace lo que sigue en pie', () => {
    const sim = crear(jueces(true));
    retenciones(sim, 20);
    retenciones(sim, 12);
    const vieja = causas(sim)[0]!;
    sim.inyectar([{ op: 'cambiar_vigencia', norma: vieja.norma, cambio: 'nula' }], { tipo: 'escenario', id: 't' });
    expect(fiscal(sim).politica.retenciones).toBe(12);
  });

  it('anulados dos decretos seguidos, en cualquier orden, la alícuota vuelve al valor anterior a los dos', () => {
    for (const orden of [[0, 1], [1, 0]]) {
      const sim = crear(jueces(true, 0));
      const antes = fiscal(sim).politica.retenciones;
      retenciones(sim, 15);
      retenciones(sim, 20);
      const ids = ej(sim).normas.slice(-2).map((n) => n.id);
      const caer = (i: number, cambio: string) => sim.inyectar([{ op: 'cambiar_vigencia', norma: ids[i]!, cambio }], { tipo: 'escenario', id: 't' });
      caer(orden[0]!, 'suspendida');
      expect(fiscal(sim).politica.retenciones).toBe(orden[0] === 0 ? 20 : 15);
      caer(orden[1]!, 'nula');
      expect(fiscal(sim).politica.retenciones).toBe(antes);
      // The one that was only suspended can still come back.
      caer(orden[0]!, 'restablecida');
      expect(fiscal(sim).politica.retenciones).toBe(orden[0] === 0 ? 15 : 20);
    }
  });

  it('una ampliación del Presupuesto por DNU también se deshace, salvo lo gastado o de otro año', () => {
    const credito = (sim: Simulation) => (sim.state.presupuesto as EstadoPresupuesto).vigente.creditos.capital!;
    const sim = crear(jueces(true, 0));
    const antes = credito(sim);
    sim.act(PRES, 'presupuesto.ampliar_por_dnu', { partida: 'capital', monto: 1000 }, { aceptarRiesgo: true });
    expect(credito(sim)).toBeCloseTo(antes + 1000, 4);
    const norma = ultimaNorma(sim).id;
    sim.inyectar([{ op: 'cambiar_vigencia', norma, cambio: 'suspendida' }], { tipo: 'escenario', id: 't' });
    expect(credito(sim)).toBeCloseTo(antes, 4);
    dias(sim, 365);
    const otro = credito(sim);
    sim.inyectar([{ op: 'cambiar_vigencia', norma, cambio: 'restablecida' }], { tipo: 'escenario', id: 't' });
    expect(credito(sim)).toBe(otro);
  });

  it('un impuesto subido por DNU vuelve a su recaudación, y el derogado por el Congreso también', () => {
    for (const cambio of ['nula', 'derogada']) {
      const sim = crear(jueces(true, 0));
      const antes = fiscal(sim).base.recaudacion.iva!;
      sim.act(PRES, 'fiscal.modificar_tributo_dnu', { tributo: 'iva', variacion: 10 }, { aceptarRiesgo: true });
      expect(fiscal(sim).base.recaudacion.iva).toBeCloseTo(antes * 1.1, 6);
      sim.inyectar([{ op: 'cambiar_vigencia', norma: ultimaNorma(sim).id, cambio }], { tipo: 'escenario', id: 't' });
      expect(fiscal(sim).base.recaudacion.iva).toBeCloseTo(antes, 6);
    }
  });

  it('si el decreto ya no existe, el juicio queda sin objeto', () => {
    const sim = crear(jueces(true));
    retenciones(sim);
    sim.inyectar([{ op: 'cambiar_vigencia', norma: ultimaNorma(sim).id, cambio: 'derogada' }], { tipo: 'escenario', id: 't' });
    dias(sim, 30);
    expect(causas(sim)[0]).toMatchObject({ etapa: 'cerrada', resultado: 'abstracta', fallos: [] } satisfies Partial<Causa>);
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con un decreto suspendido y otro demandado por las provincias', () => {
    const a = crear(config, 'g1');
    retenciones(a);
    a.act(GOB, 'justicia.demandar', { norma: ultimaNorma(a).id });
    dias(a, 40);
    const { sim: b } = deserialize(serialize(a), config);
    dias(a, 400);
    dias(b, 400);
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la Etapa 5 carga con el sistema nuevo y sus decretos viejos', () => {
    const sim = crear(jueces(true));
    retenciones(sim);
    const g = JSON.parse(serialize(sim));
    delete g.estado.justicia;
    delete g.sistemas.justicia;
    for (const n of g.estado.ejecutivo.normas) {
      delete n.suspendida;
      delete n.reversion;
    }
    g.sistemas.ejecutivo = 2;
    const { sim: cargada } = deserialize(JSON.stringify(g), jueces(true));
    expect(ultimaNorma(cargada)).toMatchObject({ suspendida: false, reversion: null, vigente: true });
    dias(cargada, 30);
    cargada.act(PRES, 'ejecutivo.dnu_ley_de_ministerios', { operacion: 'crear', id: 'turismo', nombre: 'Turismo' }, { aceptarRiesgo: true });
    expect(causas(cargada).length).toBeGreaterThan(0);
  });
});
