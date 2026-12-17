/**
 * Etapa 5C2: bills of the legislators (players and AI), the veto of a
 * President played by the AI, and the cost of a decree repealed by Congress.
 * Each rule has its allowed and its forbidden case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  afinidadOrientacion, deserialize, parseISO, serialize, Simulation, sistemasDelJuego,
  type CalibracionCongreso, type ContentBundle, type EstadoActores, type EstadoCongreso, type EstadoConstitucion, type Proyecto, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';
const DIPUTADO = 'romina_spadaro'; // MNP, Buenos Aires
const DIPUTADA_OFICIALISTA = 'ines_vidal_ruiz'; // ARC, Córdoba
const SENADOR = 'carlos_vitale'; // MNP, Santa Fe

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = carga.bundle;
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const cong = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const ultimo = (sim: Simulation): Proyecto => Object.values(cong(sim).proyectos).at(-1)!;
const motivos = (sim: Simulation, actor: string, accion: string, p: unknown) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? [] : r.motivos;
};
const conIniciativa = (n: number): SimulationConfig => {
  const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
  cal.iniciativa.proyectos_por_anio = n;
  return { sistemas: sistemasDelJuego(), contenido: { ...bundle, 'congreso.calibracion': cal } };
};
const comoJugador = (jugador: string, cfg: SimulationConfig, semilla = 'a1') => {
  const esc = structuredClone((bundle['nucleo.escenarios'] as { id: string; parametros: Record<string, unknown> }[]).find((e) => e.id === 'asuncion_2027')!);
  esc.parametros.jugador = jugador;
  return Simulation.create(cfg, { escenario: esc as never, semilla });
};

describe('proyectos de los legisladores', () => {
  it('permitido: un diputado presenta un impuesto en Diputados y un senador una expropiación en el Senado', () => {
    const sim = comoJugador(DIPUTADO, conIniciativa(0));
    irA(sim, '2028-03-02');
    expect(sim.act(DIPUTADO, 'fiscal.ley_tributaria', { tributo: 'ganancias', variacion: 15 }).estado).toBe('ejecutada');
    expect(ultimo(sim)).toMatchObject({ autor: DIPUTADO, origen: 'diputados', camara: 'diputados', tipo: 'ley' });
    expect(sim.act(SENADOR, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' }).estado).toBe('ejecutada');
    expect(ultimo(sim)).toMatchObject({ autor: SENADOR, origen: 'senado' });
  });

  it('prohibido: un senador no inicia impuestos (CN-052), un legislador no decreta, ni presenta en la otra Cámara, ni manda el FMI o el presupuesto', () => {
    const sim = comoJugador(DIPUTADO, conIniciativa(0));
    irA(sim, '2028-03-02');
    expect(motivos(sim, SENADOR, 'fiscal.ley_tributaria', { tributo: 'ganancias', variacion: 15 }).join(' ')).toMatch(/CN-052/);
    expect(motivos(sim, SENADOR, 'fiscal.fijar_retenciones', { alicuota: 12, instrumento: 'ley' }).join(' ')).toMatch(/CN-052/);
    expect(motivos(sim, DIPUTADO, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'decreto' }).join(' ')).toMatch(/solo puede presentar un proyecto de ley/);
    expect(motivos(sim, DIPUTADO, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley', camara: 'senado' }).join(' ')).toMatch(/propia Cámara/);
    expect(sim.preview(DIPUTADO, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' }).estado).toBe('imposible');
    expect(sim.preview(DIPUTADO, 'presupuesto.presentar_proyecto', { inflacion_proyectada: 20, autorizacion_deuda_usd: 7000 }).estado).toBe('imposible');
  });

  it('los legisladores de la IA presentan proyectos propios acordes a sus ideas, como mucho uno por año cada uno', () => {
    const sim = comoJugador(PRES, config);
    irA(sim, '2028-06-01');
    const propios = Object.values(cong(sim).proyectos).filter((p) => p.tipo === 'ley' && p.autor !== PRES);
    expect(propios.length).toBeGreaterThan(3);
    const personajes = (sim.state.actores as EstadoActores).personajes;
    for (const p of propios) {
      expect(afinidadOrientacion(personajes[p.autor]!.ideologia, p.partes[0]!.orientacion), `${p.id} de ${p.autor}`).toBeGreaterThan(0);
      expect(sim.history.count({ tipo: 'accion', actor: p.autor })).toBeGreaterThan(0); // by the common pipeline (D-007)
    }
    const porAutorYAnio = new Map<string, number>();
    for (const p of propios) {
      const k = `${p.autor}:${p.id.split('-')[2]}`;
      porAutorYAnio.set(k, (porAutorYAnio.get(k) ?? 0) + 1);
    }
    expect(Math.max(...porAutorYAnio.values())).toBe(1);
  });

  it('con la iniciativa en 0 (calibración), ningún legislador de la IA presenta proyectos', () => {
    const sim = comoJugador(PRES, conIniciativa(0));
    irA(sim, '2028-06-01');
    expect(Object.values(cong(sim).proyectos).filter((p) => p.autor !== PRES)).toHaveLength(0);
  });
});

describe('el presidente de la IA', () => {
  const sancionadoDe = (autor: string, accion: string, params: unknown, orientacion: string) => {
    const sim = comoJugador('agustina_rocca', conIniciativa(0));
    irA(sim, '2028-03-02');
    // Without the noise of an impulsive character: this is about what they want.
    (sim.state.actores as EstadoActores).personajes[PRES]!.rasgos.pragmatismo = 100;
    const cal = bundle['congreso.calibracion'] as CalibracionCongreso;
    sim.inyectar(
      [{
        op: 'presentar_proyecto', titulo: 'Proyecto de prueba', clave: `prueba:${accion}`, accion, params, autor, materias: [],
        orientacion: cal.orientaciones[orientacion], origen: 'diputados', comision: 'asuntos_constitucionales_dip', revisar_en_dias: 14,
      }],
      { tipo: 'escenario', id: 'test' },
    );
    const p = ultimo(sim);
    p.etapa = 'sancionado';
    p.plazoPromulgacion = sim.today + 14;
    irA(sim, '2028-03-20');
    return { sim, p };
  };

  it('veta una ley opositora contraria a sus ideas, por la misma acción que el jugador', () => {
    const { sim, p } = sancionadoDe('matias_olmedo', 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' }, 'expropiacion');
    expect(p.vetado).toBe(true);
    expect(sim.history.count({ tipo: 'accion', etiqueta: 'congreso.vetar', actor: PRES })).toBe(1);
  });

  it('no veta la ley de su propio campo que comparte: la deja promulgarse', () => {
    const { p } = sancionadoDe(DIPUTADA_OFICIALISTA, 'fiscal.ley_tributaria', { tributo: 'ganancias', variacion: -15 }, 'bajar_tributo');
    expect(p.vetado).toBe(false);
    expect(p.etapa).toBe('promulgado');
  });
});

describe('costo de una derogación (D-044)', () => {
  it('el decreto que derogan las dos Cámaras le cuesta legitimidad al Gobierno', () => {
    const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
    Object.assign(cal.voto, { ideologia: 0, oficialismo: 0, autor: 1, dispersion: 0, ausentismo: 0 });
    cal.iniciativa.proyectos_por_anio = 0;
    const sim = comoJugador(PRES, { sistemas: sistemasDelJuego(), contenido: { ...bundle, 'congreso.calibracion': cal } });
    irA(sim, '2028-03-02');
    sim.act(PRES, 'ejecutivo.dnu_ley_de_ministerios', { operacion: 'crear', id: 'turismo', nombre: 'Ministerio de Turismo' }, { aceptarRiesgo: true });
    const lideres = Object.values((sim.state.partidos as { partidos: Record<string, { lider: string }> }).partidos).map((x) => x.lider).filter((l) => l !== PRES);
    for (const de of lideres) for (let i = 0; i < 3; i++) sim.inyectar([{ op: 'relacion', de, hacia: PRES, valor: -100, texto: 'test', dias: 3650 }], { tipo: 'escenario', id: 'test' });
    irA(sim, '2028-04-30');
    expect(ultimo(sim).control!.resultado).toBe('derogado');
    expect((sim.state.constitucion as EstadoConstitucion).excepcionales.some((e) => e.tipo === 'decreto_derogado')).toBe(true);
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con legisladores y un presidente de la IA que legislan y vetan', () => {
    const a = comoJugador('agustina_rocca', config, 'g1');
    irA(a, '2028-01-20');
    const { sim: b } = deserialize(serialize(a), config);
    irA(a, '2028-07-01');
    irA(b, '2028-07-01');
    expect(serialize(b)).toBe(serialize(a));
  });
});

