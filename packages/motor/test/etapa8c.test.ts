/**
 * Etapa 8C: treaties (EXT-02, EXT-05). The President negotiates and signs (CN
 * art. 99 inc. 11); Congress approves or rejects (art. 75 incs. 22 and 24). In
 * force, they move trade with each partner little by little.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  avanceMensual, comercioPorTratados, deserialize, formatISO, mayoriaRequerida, parseISO, relacionPorTratados, serialize, Simulation, sistemasDelJuego, vigencia,
  type ContentBundle, type DatosDiplomacia, type DatosTratados, type EstadoActores, type EstadoCongreso, type EstadoDiplomacia, type EstadoEconomia, type EstadoEjecutivo, type EstadoExterior, type EstadoSectores, type EtapaTratado, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let d: DatosTratados;
const PRES = 'martin_echeverry';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = carga.bundle;
  // The formulas need the default values the game fills in when it reads the file.
  d = structuredClone(bundle['diplomacia.tratados']) as DatosTratados;
  for (const t of d.tratados) { t.exportaciones ??= {}; t.factores ??= {}; t.estado_inicial ??= 'ninguno'; t.enoja ??= {}; }
});

/** Nobody else's initiative, but the real treaties. */
const config = (cambiar: (x: DatosTratados) => void = () => {}): SimulationConfig => {
  const t = structuredClone(d);
  cambiar(t);
  const b = sinIniciativa(bundle);
  (b['diplomacia.datos'] as DatosDiplomacia).conflictos.apagarse = 0;
  return { sistemas: sistemasDelJuego(), contenido: { ...b, 'diplomacia.tratados': t } };
};
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const crear = (hasta = '2028-03-05', c = config()) => {
  const sim = Simulation.create(c, { escenario: 'asuncion_2027', semilla: 'a1' });
  irA(sim, hasta);
  return sim;
};
const dip = (sim: Simulation) => sim.state.diplomacia as EstadoDiplomacia;
const etapa = (sim: Simulation, id: string) => dip(sim).tratados[id]!.etapa;
const rel = (sim: Simulation, id: string) => (sim.state.exterior as EstadoExterior).entidades[id]!.relacion;
const proyectos = (sim: Simulation) => Object.values((sim.state.congreso as EstadoCongreso).proyectos);
const poner = (sim: Simulation, tratado: string, e: EtapaTratado) => sim.inyectar([{ op: 'tratado_pasa_a', tratado, etapa: e }], CAUSA);
const motivos = (sim: Simulation, accion: string, p: unknown) => {
  const r = sim.preview(PRES, `diplomacia.${accion}`, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const nivel = (sim: Simulation, p: unknown) => {
  const r = sim.preview(PRES, 'diplomacia.denunciar_tratado', p);
  return r.estado === 'disponible' ? r.veredicto.nivel : r.motivos.join(' ');
};
/** The bill sent becomes law, whatever Congress thinks of it. */
const promulgar = (sim: Simulation) => {
  const p = proyectos(sim).filter((x) => x.accion.startsWith('diplomacia.')).at(-1)!;
  p.etapa = 'promulgado';
  sim.inyectar([{ op: 'senal', nombre: 'congreso.leyPromulgada', datos: { accion: p.accion, params: p.partes[0]!.params, proyecto: p.id, ley: 'Ley X', autor: PRES, titulo: p.titulo } }], CAUSA);
  sim.advance(1, { detenerEnDecision: false });
  return p;
};

describe('negociar y firmar (CN-075-22)', () => {
  it('permitido: con quien quiere sentarse; prohibido: con mala relación, si ya está en marcha o con la Cancillería desbordada', () => {
    const sim = crear();
    const m = (tratado: string) => motivos(sim, 'negociar_tratado', { tratado });
    expect(m('mercosur_ue')).toMatch(/Ya está vigente/);
    expect(m('nuclear_rusia')).toMatch(/no quiere sentarse/);
    expect(m('inexistente')).toMatch(/inexistente/);
    for (const x of ['minero_chile', 'automotor_brasil']) expect(sim.act(PRES, 'diplomacia.negociar_tratado', { tratado: x }).estado).toBe('ejecutada');
    expect(m('minero_chile')).toMatch(/en marcha/);
    // The OECD accession is already under way: with these two, three.
    expect(m('inversiones_espana')).toMatch(/más de 3/);
    expect(sim.preview('claudia_ferran', 'diplomacia.negociar_tratado', { tratado: 'inversiones_espana' }).estado).toBe('imposible');
  });

  it('avanza mes a mes: más rápido con buena relación y buen canciller, y se frena si hay un conflicto', () => {
    const t = d.tratados.find((x) => x.id === 'minero_chile')!;
    expect(avanceMensual(d, t, 60, 80)).toBeGreaterThan(avanceMensual(d, t, 20, 80));
    expect(avanceMensual(d, t, 40, 80)).toBeGreaterThan(avanceMensual(d, t, 40, 20));
    expect(avanceMensual(d, t, 40, null)).toBeLessThan(avanceMensual(d, t, 40, 0));
    const [a, b] = [crear(), crear()];
    for (const s of [a, b]) s.act(PRES, 'diplomacia.negociar_tratado', { tratado: 'minero_chile' });
    b.inyectar([{ op: 'abrir_conflicto', entidad: 'chile', motivo: 'hielos', nivel: 1 }], CAUSA);
    for (const s of [a, b]) irA(s, '2028-04-16');
    expect(dip(a).tratados.minero_chile!.avance).toBeGreaterThan(5);
    expect(dip(b).tratados.minero_chile!.avance).toBeLessThan(dip(a).tratados.minero_chile!.avance);
    expect(motivos(a, 'firmar_tratado', { tratado: 'minero_chile' })).toMatch(/No hay un texto/);
    irA(a, '2029-06-01');
    expect(etapa(a, 'minero_chile')).toBe('acordado');
    expect(a.act(PRES, 'diplomacia.firmar_tratado', { tratado: 'minero_chile' }).estado).toBe('ejecutada');
    // Signed is not in force.
    expect(etapa(a, 'minero_chile')).toBe('firmado');
    expect(dip(a).comercio.exportaciones.chile).toBe(1);
  });

  it('firmar solo lo que el Mercosur negocia junto enoja a los socios', () => {
    const sim = crear();
    poner(sim, 'tlc_china', 'acordado');
    const [brasil, china] = [rel(sim, 'brasil'), rel(sim, 'china')];
    sim.act(PRES, 'diplomacia.firmar_tratado', { tratado: 'tlc_china' });
    expect(rel(sim, 'brasil')).toBeLessThan(brasil - 10);
    expect(rel(sim, 'china')).toBeGreaterThan(china);
  });

  it('otro presidente no sigue las negociaciones, pero lo firmado queda', () => {
    const sim = crear();
    poner(sim, 'minero_chile', 'negociando');
    poner(sim, 'automotor_brasil', 'firmado');
    sim.inyectar([{ op: 'senal', nombre: 'ejecutivo.asuncion', datos: { cambia: true } }], CAUSA);
    sim.advance(1, { detenerEnDecision: false });
    expect([etapa(sim, 'minero_chile'), etapa(sim, 'automotor_brasil')]).toEqual(['ninguno', 'firmado']);
    // The OECD accession started before any of them.
    expect(etapa(sim, 'ingreso_ocde')).toBe('negociando');
  });

  it('se puede abandonar, salvo que el Congreso lo esté tratando', () => {
    const sim = crear();
    const m = (tratado: string) => motivos(sim, 'abandonar_negociacion', { tratado });
    expect(m('minero_chile')).toMatch(/No hay nada/);
    sim.act(PRES, 'diplomacia.enviar_tratado', { tratado: 'comercio_eeuu' });
    expect(m('comercio_eeuu')).toMatch(/Congreso/);
    poner(sim, 'minero_chile', 'firmado');
    const antes = rel(sim, 'chile');
    expect(sim.act(PRES, 'diplomacia.abandonar_negociacion', { tratado: 'minero_chile' }).estado).toBe('ejecutada');
    expect(rel(sim, 'chile')).toBeLessThan(antes);
  });
});

describe('el Congreso (CN-075-22 y CN-075-24)', () => {
  it('cada clase de tratado pide su mayoría', () => {
    expect(mayoriaRequerida(['tratado'])).toBe('simple');
    expect(mayoriaRequerida(['tratado', 'integracion'])).toBe('absoluta_total');
    expect(mayoriaRequerida(['tratado', 'integracion_declaracion'])).toBe('absoluta_presentes');
  });

  it('un tratado común: se envía, va a Relaciones Exteriores y rige cuando se aprueba; prohibido enviarlo sin firma', () => {
    const sim = crear();
    const m = (tratado: string) => motivos(sim, 'enviar_tratado', { tratado });
    expect(m('minero_chile')).toMatch(/no está firmado/);
    expect(m('mercosur_ue')).toMatch(/vigente/);
    expect(sim.act(PRES, 'diplomacia.enviar_tratado', { tratado: 'comercio_eeuu' }).estado).toBe('ejecutada');
    expect(m('comercio_eeuu')).toMatch(/en trámite/);
    const p = promulgar(sim);
    expect(p).toMatchObject({ mayoria: 'simple', comision: 'relaciones_exteriores_dip' });
    // Approve or reject: there is no milder version to fall back on.
    expect(p.partes[0]!.moderada).toBeNull();
    expect(etapa(sim, 'comercio_eeuu')).toBe('vigente');
    expect(sim.modifiers.total('economia.confianza')).toBeGreaterThan(0);
  });

  it('con Latinoamérica, mayoría absoluta en un paso; con otros, dos pasos separados por 120 días', () => {
    const sim = crear();
    poner(sim, 'tribunal_mercosur', 'firmado');
    sim.act(PRES, 'diplomacia.enviar_tratado', { tratado: 'tribunal_mercosur' });
    expect(promulgar(sim).mayoria).toBe('absoluta_total');
    expect(etapa(sim, 'tribunal_mercosur')).toBe('vigente');

    poner(sim, 'tribunal_inversiones_ue', 'firmado');
    sim.act(PRES, 'diplomacia.enviar_tratado', { tratado: 'tribunal_inversiones_ue' });
    expect(promulgar(sim).mayoria).toBe('absoluta_presentes');
    expect(etapa(sim, 'tribunal_inversiones_ue')).toBe('declarado');
    expect(motivos(sim, 'enviar_tratado', { tratado: 'tribunal_inversiones_ue' })).toMatch(/120 días/);
    sim.advance(120, { detenerEnDecision: false });
    expect(sim.act(PRES, 'diplomacia.enviar_tratado', { tratado: 'tribunal_inversiones_ue' }).estado).toBe('ejecutada');
    expect(promulgar(sim).mayoria).toBe('absoluta_total');
    expect(etapa(sim, 'tribunal_inversiones_ue')).toBe('vigente');
  });

  it('si el tratado se abandonó mientras se votaba, la ley no tiene efecto', () => {
    const sim = crear();
    sim.act(PRES, 'diplomacia.enviar_tratado', { tratado: 'comercio_eeuu' });
    poner(sim, 'comercio_eeuu', 'ninguno');
    promulgar(sim);
    expect(etapa(sim, 'comercio_eeuu')).toBe('ninguno');
    expect(sim.history.count({ tipo: 'ley_sin_efecto' })).toBe(1);
  });
});

describe('lo que hacen', () => {
  const t = (id: string) => d.tratados.find((x) => x.id === id)!;

  it('lo que regía al empezar ya está en la economía; lo nuevo entra de a poco, en cuatro años', () => {
    const e = (etapa_: EtapaTratado, desde: number) => ({ etapa: etapa_, avance: 100, desde });
    expect(vigencia(d, t('mercosur_ue'), e('vigente', 0), 10, 0)).toBe(1);
    expect(vigencia(d, t('comercio_eeuu'), e('vigente', 0), 365, 0)).toBeCloseTo(0.25, 6);
    expect(vigencia(d, t('comercio_eeuu'), e('vigente', 0), 9999, 0)).toBe(1);
    expect(vigencia(d, t('comercio_eeuu'), e('firmado', 0), 9999, 0)).toBe(0);
    const estados = { mercosur_ue: e('vigente', 0), comercio_eeuu: e('vigente', 0) };
    const c = comercioPorTratados(d, estados, 9999, 0);
    expect(c.exportaciones.union_europea).toBeCloseTo(1, 9);
    expect(c.exportaciones.estados_unidos).toBeCloseTo(1.12, 9);
    expect(c.importaciones).toBeCloseTo(1.012, 9);
    // Leaving the one that was in force loses what it gave.
    expect(comercioPorTratados(d, { mercosur_ue: e('ninguno', 5) }, 9999, 0).exportaciones.union_europea).toBeCloseTo(1 / 1.12, 9);
    expect(relacionPorTratados(d, estados, 'estados_unidos')).toBe(t('comercio_eeuu').relacion);
    expect(relacionPorTratados(d, { comercio_eeuu: e('firmado', 0) }, 'estados_unidos')).toBe(0);
  });

  it('vigente, el socio compra más y nosotros también', () => {
    const rapido = config((x) => { x.desgravacion_anios = 0.1; });
    const [a, b] = [crear('2028-03-05', rapido), crear('2028-03-05', rapido)];
    poner(a, 'tlc_china', 'vigente');
    for (const s of [a, b]) irA(s, '2029-03-05');
    const x = (s: Simulation) => (s.state.sectores as EstadoSectores).comercio.exportaciones.china!;
    expect(x(a)).toBeGreaterThan(x(b) * 1.1);
    expect((a.state.economia as EstadoEconomia).externo.importaciones).toBeGreaterThan((b.state.economia as EstadoEconomia).externo.importaciones * 1.01);
  });
});

describe('denunciar', () => {
  it('uno común por decreto es discutible; uno de integración, inconstitucional: hace falta una ley', () => {
    const sim = crear();
    poner(sim, 'tribunal_mercosur', 'vigente');
    expect(nivel(sim, { tratado: 'mercosur_ue' })).toBe('gris');
    expect(nivel(sim, { tratado: 'tribunal_mercosur' })).toBe('inconstitucional');
    expect(nivel(sim, { tratado: 'minero_chile' })).toMatch(/no está vigente/);
    expect(sim.act(PRES, 'diplomacia.denunciar_tratado', { tratado: 'tribunal_mercosur', instrumento: 'ley' }).estado).toBe('ejecutada');
    const p = promulgar(sim);
    expect(p.mayoria).toBe('absoluta_total');
    // Who liked the treaty is against leaving it.
    expect(p.partes[0]!.orientacion.institucional).toBe(-40);
    expect(etapa(sim, 'tribunal_mercosur')).toBe('ninguno');
  });

  it('se pierde lo que daba y la relación se resiente; si la Justicia anula el decreto, vuelve a regir', () => {
    const sim = crear();
    sim.act(PRES, 'diplomacia.enviar_tratado', { tratado: 'comercio_eeuu' });
    promulgar(sim);
    const [conf, antes] = [sim.modifiers.total('economia.confianza'), rel(sim, 'estados_unidos')];
    for (const p of Object.values((sim.state.actores as EstadoActores).personajes)) p.rasgos.lealtad = 100;
    expect(sim.act(PRES, 'diplomacia.denunciar_tratado', { tratado: 'comercio_eeuu' }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    expect(etapa(sim, 'comercio_eeuu')).toBe('ninguno');
    expect(rel(sim, 'estados_unidos')).toBeCloseTo(antes - 15, 6);
    expect(sim.modifiers.total('economia.confianza')).toBeLessThan(conf);
    const norma = (sim.state.ejecutivo as EstadoEjecutivo).normas.find((n) => n.medida === 'diplomacia.denunciar_tratado')!;
    sim.inyectar([{ op: 'cambiar_vigencia', norma: norma.id, cambio: 'nula' }], CAUSA);
    sim.advance(1, { detenerEnDecision: false });
    expect(etapa(sim, 'comercio_eeuu')).toBe('vigente');
    expect(sim.modifiers.total('economia.confianza')).toBeCloseTo(conf, 6);
  });
});

describe('la IA y el guardado', () => {
  const libre = () => ({ sistemas: sistemasDelJuego(), contenido: bundle });

  it('un presidente de la IA negocia, firma y lleva los tratados al Congreso; guardar y seguir = no guardar', () => {
    const a = Simulation.create(libre(), { escenario: 'asuncion_2027', semilla: 'a1' });
    a.state.nucleo.actores[PRES]!.controlador = 'ia';
    irA(a, '2029-06-01');
    const { sim: b } = deserialize(serialize(a), libre());
    for (const s of [a, b]) irA(s, '2030-01-15');
    expect(serialize(b)).toBe(serialize(a));
    expect(a.history.count({ tipo: 'tratado_firmado' })).toBeGreaterThan(0);
    expect(proyectos(a).some((p) => p.accion === 'diplomacia.enviar_tratado')).toBe(true);
    // Nobody signs what goes against their own ideas.
    expect(['ninguno', 'negociando']).toContain(etapa(a, 'nuclear_rusia'));
  }, 60_000);

  it('una partida de la 8B carga con los tratados de hoy', () => {
    const c = config();
    const g = JSON.parse(serialize(crear('2028-03-05', c)));
    delete g.estado.diplomacia.tratados;
    delete g.estado.diplomacia.comercio;
    g.sistemas.diplomacia = 1;
    const { sim } = deserialize(JSON.stringify(g), c);
    sim.advance(1, { detenerEnDecision: false });
    expect([etapa(sim, 'mercosur_ue'), etapa(sim, 'comercio_eeuu'), etapa(sim, 'tlc_china')]).toEqual(['vigente', 'firmado', 'ninguno']);
    expect(dip(sim).comercio.exportaciones.union_europea).toBeCloseTo(1, 9);
    expect(formatISO(sim.today)).toBe('2028-03-06');
  });
});
