/**
 * Etapa 7A: daily life and public opinion by segment (SOC-04, SOC-05), and
 * polls with error (D-010), which cannot be published near an election (Ley
 * 26.215 art. 44 quáter).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aprobacion, desempenoActual, deserialize, diaDeElecciones, enVeda, gini, intencionDeVoto, margenDeError, metaDeAprobacion, metaDeServicio, parseISO, redistribuir, serialize, Simulation, sistemasDelJuego, sondear, toYMD,
  type CalibracionElecciones, type CalibracionSociedad, type ContentBundle, type DatosEncuestadoras, type EstadoEconomia, type EstadoEncuestas, type EstadoFiscal, type EstadoPoblacion, type EstadoSociedad, type Juicio, type SimulationConfig, type Vida,
} from '../src';
import { rngStream } from '../src/core/rng';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
let cal: CalibracionSociedad;
const PRES = 'martin_echeverry';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };
const ESTRATOS = ['indigencia', 'pobreza', 'vulnerable', 'media', 'acomodada'];

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
  cal = bundle['sociedad.calibracion'] as CalibracionSociedad;
});

const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const irA = (sim: Simulation, iso: string) => dias(sim, parseISO(iso) - sim.today);
const crear = (hasta = '2028-03-06', semilla = 'a1') => {
  const sim = Simulation.create(config, { escenario: 'asuncion_2027', semilla });
  irA(sim, hasta);
  return sim;
};
const soc = (sim: Simulation) => sim.state.sociedad as EstadoSociedad;
const enc = (sim: Simulation) => sim.state.encuestas as EstadoEncuestas;
const gente = (sim: Simulation) => (sim.state.poblacion as EstadoPoblacion).jurisdicciones;
const ctx = (sim: Simulation) => ({ estado: sim.state, contenido: <T,>(k: string) => bundle[k] as T });

describe('la vida cotidiana (SOC-05)', () => {
  const quieto = { cajaProvincial: 0, transferencias: 0, obraPublica: 1, salario: 1, desempleo: 0, pobreza: 0 };
  it('cada servicio depende de quién lo paga: la provincia, la Nación, la obra pública y el empleo', () => {
    const s = cal.servicios;
    for (const x of ['salud', 'educacion', 'vivienda', 'seguridad'] as const) expect(metaDeServicio(s, x, 50, quieto)).toBe(50);
    expect(metaDeServicio(s, 'salud', 50, { ...quieto, cajaProvincial: 1 })).toBeLessThan(50);
    expect(metaDeServicio(s, 'educacion', 50, { ...quieto, transferencias: 1 })).toBeLessThan(50);
    expect(metaDeServicio(s, 'vivienda', 50, { ...quieto, obraPublica: 0.3 })).toBeLessThan(50);
    expect(metaDeServicio(s, 'vivienda', 50, { ...quieto, cajaProvincial: 1 })).toBe(50);
    expect(metaDeServicio(s, 'seguridad', 50, { ...quieto, desempleo: 5 })).toBeLessThan(50);
  });

  it('la pobreza de la economía mueve a la gente entre estratos, sin crear ni perder a nadie', () => {
    const partes = { indigencia: 0.08, pobreza: 0.26, vulnerable: 0.22, media: 0.36, acomodada: 0.08 };
    const antes = { pobreza: 34, indigencia: 8 };
    expect(redistribuir(partes, antes, antes).media).toBeCloseTo(0.36, 10);
    const peor = redistribuir(partes, antes, { pobreza: 51, indigencia: 12 });
    expect(peor.indigencia! + peor.pobreza!).toBeCloseTo(0.51, 10);
    expect(peor.media!).toBeLessThan(0.36);
    expect(Object.values(peor).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    const extremo = redistribuir(partes, antes, { pobreza: 95, indigencia: 60 });
    expect(Math.min(...Object.values(extremo))).toBeGreaterThan(0);

    const sim = crear();
    const total = () => Object.values(gente(sim)).reduce((s, j) => s + Object.values(j.estratos).reduce((a, x) => a + x.personas, 0), 0);
    const [todos, pobres] = [total(), gente(sim).chaco!.estratos.pobreza!.personas];
    Object.assign((sim.state.economia as EstadoEconomia).social, { pobreza: 55, indigencia: 14 });
    irA(sim, '2028-04-02');
    expect(gente(sim).chaco!.estratos.pobreza!.personas).toBeGreaterThan(pobres);
    expect(total()).toBe(todos);
  });

  it('la desigualdad va de 0 a 1 y sube si los de arriba ganan más', () => {
    const g = (a: number, b: number) => gini([{ personas: 50, ingreso: a }, { personas: 50, ingreso: b }]);
    expect(g(1, 1)).toBeCloseTo(0, 10);
    expect(g(1, 3)).toBeCloseTo(0.25, 10);
    expect(g(1, 9)).toBeGreaterThan(g(1, 3));
    expect(soc(crear()).desigualdad).toBeGreaterThan(0.3);
  });

  it('lo que no se paga no llega: los programas sociales sin crédito bajan el ingreso de los más pobres, no el de los ricos', () => {
    const correr = (impago: number) => {
      const sim = crear();
      const f = sim.state.fiscal as EstadoFiscal;
      f.ejecucion.impago.programas_sociales = impago;
      const c = (sim.state.presupuesto as { vigente: { creditos: Record<string, number> } }).vigente.creditos;
      if (impago) c.programas_sociales = 0;
      dias(sim, 8);
      return soc(sim).vida.chaco!.ingreso;
    };
    const [bien, mal] = [correr(0), correr(9_000_000)];
    expect(mal.indigencia!).toBeLessThan(bien.indigencia! - 5);
    expect(Math.abs(mal.acomodada! - bien.acomodada!)).toBeLessThan(1);
  });
});

describe('la opinión por segmento (SOC-04)', () => {
  const vida = (ingreso = 100, servicio = 50): Vida => ({ ingreso: Object.fromEntries(ESTRATOS.map((e) => [e, ingreso])), servicios: { salud: servicio, educacion: servicio, vivienda: servicio, seguridad: servicio } });
  const juicio = (c: Partial<Juicio> = {}): Juicio => ({
    ideologiaPresidente: { economia: 0, social: 0, institucional: 0, federal: 0, internacional: 0 }, voto: 0, vida: vida(), vidaAntes: vida(), inflacion: 3, inflacionAntes: 3, desempleo: 8, desempleoAntes: 8,
    legitimidad: 60, dias: 400, eventos: 0, medios: 0, ...c,
  });
  const m = (e: string, c: Partial<Juicio> = {}) => metaDeAprobacion(cal, e, juicio(c));

  it('sube si la vida mejora y baja si empeora; perder duele más que ganar', () => {
    for (const e of ESTRATOS) {
      const [sube, igual, baja] = [m(e, { vida: vida(105) }), m(e), m(e, { vida: vida(95) })];
      expect(sube).toBeGreaterThan(igual);
      expect(igual - baja).toBeGreaterThan(sube - igual);
      expect(m(e, { inflacion: 6 })).toBeLessThan(igual);
      expect(m(e, { desempleo: 12 })).toBeLessThan(igual);
      expect(m(e, { vida: vida(100, 40) })).toBeLessThan(igual);
    }
  });

  it('cada estrato mira cosas distintas: las instituciones pesan más arriba, los ingresos más abajo', () => {
    const cae = (e: string, c: Partial<Juicio>) => m(e) - m(e, c);
    expect(cae('acomodada', { legitimidad: 30 })).toBeGreaterThan(cae('indigencia', { legitimidad: 30 }));
    expect(cae('indigencia', { vida: vida(90) })).toBeGreaterThan(cae('acomodada', { vida: vida(90) }));
    const mercado = { ideologiaPresidente: { economia: 80, social: 0, institucional: 0, federal: 0, internacional: 0 } };
    expect(m('acomodada', mercado) - m('acomodada')).toBeGreaterThan(m('pobreza', mercado) - m('pobreza'));
  });

  it('hay luna de miel y desgaste', () => {
    expect(m('media', { dias: 0 })).toBeGreaterThan(m('media', { dias: 300 }));
    expect(m('media', { dias: 1400 })).toBeLessThan(m('media', { dias: 400 }));
  });

  it('la popularidad nacional es el promedio de la gente, y cambia de a poco', () => {
    const sim = crear();
    const provincias = Object.keys(gente(sim));
    const personas = (p: string) => Object.values(gente(sim)[p]!.estratos).reduce((s, x) => s + x.personas, 0);
    const mano = provincias.reduce((s, p) => s + aprobacion(sim.state, { provincia: p })! * personas(p), 0) / provincias.reduce((s, p) => s + personas(p), 0);
    expect(soc(sim).popularidad).toBeCloseTo(mano, 6);
    const antes = soc(sim).popularidad;
    Object.assign((sim.state.economia as EstadoEconomia).precios, { inflacionMensual: 20 });
    dias(sim, 8);
    expect(soc(sim).popularidad).toBeLessThan(antes);
    expect(antes - soc(sim).popularidad).toBeLessThan(5);
  });

  it('la gente recuerda lo que pasó, un tiempo: un desacato duele arriba y casi nada abajo; un evento inventado no existe', () => {
    const sim = crear();
    sim.inyectar([{ op: 'senal', nombre: 'justicia.desacato', datos: { causa: 'x', norma: null, presidente: PRES } }], CAUSA);
    const i = soc(sim).impactos.find((x) => x.evento === 'desacato')!;
    expect(i.puntos.acomodada!).toBeLessThan(i.puntos.indigencia!);
    dias(sim, i.dias + 8);
    expect(soc(sim).impactos.some((x) => x.evento === 'desacato')).toBe(false);
    expect(() => sim.inyectar([{ op: 'impacto_opinion', evento: 'nada' }], CAUSA)).toThrow(/falta el evento/);
    expect(() => sim.inyectar([{ op: 'impacto_opinion', evento: 'desacato', provincia: 'uqbar' }], CAUSA)).toThrow(/inexistente/);
  });

  it('un Gobierno nuevo se compara con el país que recibe, y no carga con lo que hizo el anterior', () => {
    const sim = crear('2029-03-01');
    sim.inyectar([{ op: 'impacto_opinion', evento: 'default' }], CAUSA);
    for (const p of Object.values(soc(sim).aprobacion)) for (const e of ESTRATOS) p[e] = 5;
    sim.inyectar([{ op: 'asumir_formula', presidente: 'adriana_malvido', vicepresidente: 'gustavo_ledesma', porcentaje: 52 }], CAUSA);
    expect(soc(sim).impactos).toEqual([]);
    expect(soc(sim).referencia!.dia).toBe(sim.today);
    expect(aprobacion(sim.state)!).toBeGreaterThan(40);
  });
});

describe('la opinión pesa en la política', () => {
  it('en las elecciones, provincia por provincia: un presidente querido suma votos', () => {
    const sim = crear();
    const votos = (a: number) => {
      for (const p of Object.values(soc(sim).aprobacion)) for (const e of ESTRATOS) p[e] = a;
      const i = intencionDeVoto({ ...ctx(sim), servicio: (id) => sim.service(id) });
      expect(Object.values(i).reduce((s, v) => s + v, 0)).toBeLessThanOrEqual(1 + 1e-9);
      return i.arc!;
    };
    const { neutral } = (bundle['elecciones.calibracion'] as CalibracionElecciones).opinion;
    expect(votos(65)).toBeGreaterThan(votos(neutral));
    expect(votos(neutral)).toBeGreaterThan(votos(20));
    for (const e of ESTRATOS) soc(sim).aprobacion.formosa![e] = 80;
    expect(desempenoActual(ctx(sim), 'formosa')).toBe(1);
    expect(desempenoActual(ctx(sim), 'chaco')).toBeLessThan(0);
  });
});

describe('las encuestas (D-010)', () => {
  it('tienen margen de error: repetidas, rodean el valor real; con más casos, menos error', () => {
    const rng = rngStream(structuredClone(crear().state.meta.rng), 'test');
    const error = (n: number) => {
      const x = Array.from({ length: 400 }, () => sondear(40, n, rng) - 40);
      expect(Math.abs(x.reduce((a, b) => a + b, 0) / x.length)).toBeLessThan(0.5);
      return x.filter((v) => Math.abs(v) > margenDeError(n)).length / x.length;
    };
    expect(error(1000)).toBeLessThan(0.08);
    expect(margenDeError(1000)).toBeCloseTo(3.1, 1);
    expect(margenDeError(4000)).toBeLessThan(margenDeError(1000));
  });

  it('se publican todos los meses y forman lo que todos creen; el valor real no es público', () => {
    const sim = crear('2028-04-01');
    const casas = new Set(enc(sim).publicadas.map((e) => e.encuestadora));
    expect(casas.size).toBe(3);
    const ultima = enc(sim).publicadas.at(-1)!;
    expect(Object.keys(ultima.porEstrato).sort()).toEqual([...ESTRATOS].sort());
    expect(ultima.intencion).toBeNull(); // 2028 is not an election year
    expect(Math.abs(enc(sim).percibida! - soc(sim).popularidad)).toBeLessThan(6);
  });

  it('en año electoral miden la intención de voto, y desde ocho días antes no se publica ninguna (L-26215-44)', () => {
    const sim = crear('2029-10-12');
    expect(Object.values(enc(sim).publicadas.at(-1)!.intencion!).reduce((a, b) => a + b, 0)).toBeGreaterThan(60);
    const eleccion = diaDeElecciones(2029);
    const veda = (bundle['encuestas.encuestadoras'] as DatosEncuestadoras).veda_dias;
    expect([enVeda(sim.state, eleccion - 9, veda), enVeda(sim.state, eleccion - 8, veda), enVeda(sim.state, eleccion, veda), enVeda(sim.state, eleccion + 1, veda)]).toEqual([false, true, true, false]);
    irA(sim, '2029-12-01');
    expect(enc(sim).publicadas.filter((e) => e.dia >= eleccion - 8 && e.dia <= eleccion)).toEqual([]);
    // The 22nd fell within the ban; the 14th did not.
    expect(enc(sim).publicadas.some((e) => toYMD(e.dia).m === 10 && e.dia < eleccion)).toBe(true);
  });

  it('el presidente puede encargar una propia, con el detalle por provincia; no dos a la vez, ni lo hace otro', () => {
    const sim = crear();
    expect(sim.preview('gustavo_ledesma', 'encuestas.encargar', {}).estado).toBe('imposible');
    expect(sim.act(PRES, 'encuestas.encargar', {}).estado).toBe('ejecutada');
    expect(sim.act(PRES, 'encuestas.encargar', {}).estado).toBe('no_disponible');
    expect(enc(sim).privadas).toHaveLength(0);
    dias(sim, 22);
    expect(Object.keys(enc(sim).privadas[0]!.aprobacion)).toHaveLength(24);
    expect(sim.act(PRES, 'encuestas.encargar', {}).estado).toBe('ejecutada');
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar', () => {
    const a = crear('2028-05-10');
    a.act(PRES, 'encuestas.encargar', {});
    const { sim: b } = deserialize(serialize(a), config);
    dias(a, 600);
    dias(b, 600);
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la Etapa 6 carga, sin luna de miel nueva, y vota en 2029', () => {
    const g = JSON.parse(serialize(crear('2029-03-01')));
    for (const k of ['sociedad', 'encuestas']) {
      delete g.estado[k];
      delete g.sistemas[k];
    }
    delete g.estado.poblacion.base;
    g.sistemas.poblacion = 1;
    g.estado.elecciones.referencia = { inflacion: 2, actividad: 100, salario: 100, desempleo: 8, pobreza: 33 };
    g.sistemas.elecciones = 1;
    const { sim } = deserialize(JSON.stringify(g), config);
    dias(sim, 2);
    expect(soc(sim).referencia!.dia).toBe(parseISO('2027-12-10'));
    expect(sim.state.elecciones).not.toHaveProperty('referencia');
    irA(sim, '2029-11-15');
    expect((sim.state.elecciones as { historial: { legislativas: unknown[] } }).historial.legislativas).toHaveLength(1);
  });
});
