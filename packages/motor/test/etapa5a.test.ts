/**
 * Etapa 5A: formation and sanction of laws. Pure functions for the procedural
 * rules (majorities, chamber of origin); the real scenario for the life of a
 * bill, the votes and the laws that the Etapa 4 left waiting for Congress.
 * Each rule has its allowed and its forbidden case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  afinidadOrientacion, camaraObligatoria, FUENTES_TRAMITE, deserialize, mayoriaRequerida, parseISO, resultado, serialize, Simulation, sistemasDelJuego,
  type CalibracionCongreso, type ContentBundle, type EstadoConstitucion, type EstadoCongreso, type EstadoFiscal, type EstadoPresupuesto, type EstadoSectores,
  type Proyecto, type SimulationConfig,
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

const crear = (semilla = 'a1', cfg = config) => Simulation.create(cfg, { escenario: 'asuncion_2027', semilla });
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const cong = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const ultimo = (sim: Simulation): Proyecto => Object.values(cong(sim).proyectos).at(-1)!;
const motivos = (sim: Simulation, accion: string, p: unknown) => {
  const r = sim.preview(PRES, accion, p);
  return r.estado === 'disponible' ? [] : r.motivos;
};
/** Test shortcut: a bill that both chambers already passed (its votes are tested elsewhere in this file). */
const sancionar = (sim: Simulation, p: Proyecto) => {
  p.etapa = 'sancionado';
  p.plazoPromulgacion = sim.today + 14;
};
/** Same content with a different Congress calibration. */
const conCalibracion = (cambio: (c: CalibracionCongreso) => void): SimulationConfig => {
  const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
  cambio(cal);
  return { sistemas: sistemasDelJuego(), contenido: { ...bundle, 'congreso.calibracion': cal } };
};

describe('reglas de procedimiento (funciones puras)', () => {
  it('mayoría simple: más de la mitad de los votos emitidos; sin abstenciones en el cómputo (⚠ reglamento)', () => {
    expect(resultado('simple', 257, 120, 100, 30, false)).toMatchObject({ aprobado: true, requerido: 111 });
    expect(resultado('simple', 257, 100, 120, 30, false)).toMatchObject({ aprobado: false });
    expect(resultado('simple', 72, 30, 30, 5, false)).toMatchObject({ aprobado: false, empate: true });
  });

  it('CN-077 — permitido: régimen electoral con la mayoría absoluta del total; prohibido: con más sí que no pero sin 129', () => {
    expect(mayoriaRequerida(['electoral'])).toBe('absoluta_total');
    expect(mayoriaRequerida(['coparticipacion'])).toBe('absoluta_total');
    expect(mayoriaRequerida(['deuda'])).toBe('simple');
    expect(resultado('absoluta_total', 257, 129, 20, 0, false).aprobado).toBe(true);
    expect(resultado('absoluta_total', 257, 128, 20, 0, false)).toMatchObject({ aprobado: false, requerido: 129 });
  });

  it('la cámara de origen la impone la Constitución en tributos (CN-052) y coparticipación (CN-075-2)', () => {
    expect(camaraObligatoria(['tributaria'])?.camara).toBe('diputados');
    expect(camaraObligatoria(['coparticipacion'])?.camara).toBe('senado');
    expect(camaraObligatoria(['deuda'])).toBeNull();
  });

  it('cada regla del trámite que se cita existe en el catálogo de reglas', () => {
    const ids = new Set((bundle['constitucion.reglas'] as { reglas: { id: string }[] }).reglas.map((r) => r.id));
    for (const f of FUENTES_TRAMITE) expect(ids.has(f), f).toBe(true);
  });

  it('la afinidad con un proyecto va de −1 a 1 y es 0 si el proyecto no declara ejes', () => {
    const neutra = { economia: 0, social: 0, institucional: 0, federal: 0, internacional: 0 };
    expect(afinidadOrientacion({ ...neutra, economia: 60 }, { economia: 60 })).toBe(1);
    expect(afinidadOrientacion({ ...neutra, economia: -60 }, { economia: 60 })).toBe(-1);
    expect(afinidadOrientacion(neutra, {})).toBe(0);
  });
});

describe('presentación (restricciones con caso permitido y prohibido)', () => {
  it('CN-052 — permitido: un impuesto por ley que entra por Diputados; prohibido: que entre por el Senado', () => {
    const sim = crear();
    irA(sim, '2027-12-11');
    expect(motivos(sim, 'fiscal.ley_tributaria', { tributo: 'ganancias', variacion: -10, camara: 'senado' }).join(' ')).toMatch(/CN-052/);
    expect(sim.act(PRES, 'fiscal.ley_tributaria', { tributo: 'ganancias', variacion: -10 }).estado).toBe('ejecutada');
    expect(ultimo(sim)).toMatchObject({ origen: 'diputados', camara: 'diputados', etapa: 'comision', comision: 'presupuesto_hacienda_dip', mayoria: 'simple' });
  });

  it('CN-081 — prohibido: repetir en el año un proyecto desechado; permitido: al año siguiente; y nunca dos iguales en trámite', () => {
    const sim = crear();
    irA(sim, '2027-12-11');
    const p = { monto: 10000, instrumento: 'ley' };
    expect(sim.act(PRES, 'fiscal.acuerdo_fmi', p).estado).toBe('ejecutada');
    expect(motivos(sim, 'fiscal.acuerdo_fmi', p).join(' ')).toMatch(/en trámite/);
    const proyecto = ultimo(sim);
    proyecto.etapa = 'desechado';
    proyecto.desechadoEn = 2027;
    expect(motivos(sim, 'fiscal.acuerdo_fmi', p).join(' ')).toMatch(/CN-081/);
    irA(sim, '2028-01-02');
    expect(motivos(sim, 'fiscal.acuerdo_fmi', p)).toEqual([]);
  });

  it('las vías por ley son legales: FMI (L-27612), retenciones (CN-075-1) y expropiación (CN-017)', () => {
    const sim = crear();
    irA(sim, '2027-12-11');
    for (const [accion, params] of [
      ['fiscal.acuerdo_fmi', { monto: 5000, instrumento: 'ley' }],
      ['fiscal.fijar_retenciones', { alicuota: 5, instrumento: 'ley' }],
      ['sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' }],
    ] as const) {
      const r = sim.preview(PRES, accion, params);
      expect(r.estado === 'disponible' && r.veredicto.nivel).toBe('legal');
    }
  });
});

describe('sesiones (CN-099-9, CN-064)', () => {
  it('prohibido: tratar un proyecto en el receso sin convocatoria; permitido: en extraordinarias que lo incluyen', () => {
    const sim = crear();
    irA(sim, '2027-12-11');
    sim.act(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' });
    const p = ultimo(sim);
    irA(sim, '2028-02-20');
    expect(p.votaciones).toHaveLength(0);

    const otra = crear();
    irA(otra, '2027-12-11');
    otra.act(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' });
    const q = ultimo(otra);
    expect(otra.preview(PRES, 'congreso.convocar_extraordinarias', { hasta: '2028-03-15', proyectos: [q.id] }).estado).toBe('no_disponible');
    expect(otra.act(PRES, 'congreso.convocar_extraordinarias', { hasta: '2028-02-28', proyectos: [q.id] }).estado).toBe('ejecutada');
    irA(otra, '2028-02-20');
    expect(q.votaciones.length).toBeGreaterThan(0);
    expect(q.votaciones[0]).toMatchObject({ instancia: 'comision', camara: 'diputados' });
  });

  it('con las extraordinarias el Congreso sesiona: un DNU deja de ser legal por receso y pasa a gris (JUR-VERROCCHI)', () => {
    const sim = crear();
    irA(sim, '2027-12-11');
    const dnu = { operacion: 'crear', id: 'ministerio_de_prueba', nombre: 'Ministerio de Prueba' };
    const nivel = () => {
      const r = sim.preview(PRES, 'ejecutivo.dnu_ley_de_ministerios', dnu);
      return r.estado === 'disponible' ? r.veredicto.nivel : r.estado;
    };
    expect(nivel()).toBe('legal');
    sim.act(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' });
    sim.act(PRES, 'congreso.convocar_extraordinarias', { hasta: '2028-02-28', proyectos: [ultimo(sim).id] });
    expect(nivel()).toBe('gris');
  });

  it('CN-064 — prohibido: votar sin quórum; permitido: con la mayoría absoluta de los miembros presentes', () => {
    // With this threshold every bloc denies the quorum: only the key legislators who vote yes sit down.
    const sinQuorum = crear('a1', conCalibracion((c) => { c.voto.umbral_quorum = 1; }));
    const conQuorum = crear('a1');
    for (const sim of [sinQuorum, conQuorum]) {
      irA(sim, '2027-12-11');
      sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
      sim.act(PRES, 'congreso.convocar_extraordinarias', { hasta: '2028-02-28', proyectos: [ultimo(sim).id] });
      irA(sim, '2028-01-10');
    }
    const fallida = ultimo(sinQuorum).votaciones.find((v) => v.instancia === 'recinto')!;
    expect(fallida).toMatchObject({ quorum: false, si: 0, no: 0, aprobado: false });
    expect(fallida.presentesQuorum).toBeLessThan(129);
    expect(ultimo(sinQuorum).etapa).toBe('orden_del_dia');
    expect(sinQuorum.history.count({ tipo: 'sesion_sin_quorum' })).toBeGreaterThan(0);
    const valida = ultimo(conQuorum).votaciones.find((v) => v.instancia === 'recinto')!;
    expect(valida.quorum).toBe(true);
    expect(valida.presentesQuorum).toBeGreaterThanOrEqual(129);
  });
});

describe('votación banca por banca', () => {
  it('se vota banca por banca: las 257 bancas de Diputados figuran por bloque y los bloques votan según su interés', () => {
    const sim = crear();
    irA(sim, '2027-12-11');
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    sim.act(PRES, 'congreso.convocar_extraordinarias', { hasta: '2028-02-28', proyectos: [ultimo(sim).id] });
    irA(sim, '2028-01-10');
    const v = ultimo(sim).votaciones.find((x) => x.instancia === 'recinto' && x.camara === 'diputados')!;
    // 257 seats minus the one of the chamber's president, who presides.
    expect(v.si + v.no + v.abstenciones + v.ausentes).toBe(256);
    // The free-market bloc supports an IMF program; the left votes against it.
    expect(v.porBloque.fl![0]).toBeGreaterThan(v.porBloque.fl![1]);
    expect(v.porBloque.iut![1]).toBe(Object.values((sim.state.congreso as EstadoCongreso).bancas).filter((b) => b.camara === 'diputados' && b.partido === 'iut').length);
  });

  it('D-007: los legisladores clave votan con la misma acción que usaría el jugador, y un jugador que no anuncia su voto figura ausente', () => {
    const esc = structuredClone((bundle['nucleo.escenarios'] as { id: string; parametros: Record<string, unknown> }[]).find((e) => e.id === 'asuncion_2027')!);
    esc.parametros.jugador = 'agustina_rocca';
    const sim = Simulation.create(config, { escenario: esc as never, semilla: 'a1' });
    irA(sim, '2027-12-11');
    // The AI president of this game does not send bills; the test sends it in its name.
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    sim.act(PRES, 'congreso.convocar_extraordinarias', { hasta: '2028-02-28', proyectos: [ultimo(sim).id] });
    irA(sim, '2028-01-10');
    const v = ultimo(sim).votaciones.find((x) => x.instancia === 'recinto')!;
    expect(v.nominales.agustina_rocca).toBe('ausente');
    expect(sim.history.count({ tipo: 'accion', etiqueta: 'congreso.votar', actor: 'franco_dellepiane' })).toBe(1);

    const otra = Simulation.create(config, { escenario: esc as never, semilla: 'a1' });
    irA(otra, '2027-12-11');
    otra.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const id = ultimo(otra).id;
    otra.act(PRES, 'congreso.convocar_extraordinarias', { hasta: '2028-02-28', proyectos: [id] });
    expect(otra.act('agustina_rocca', 'congreso.votar', { proyecto: id, voto: 'no' }).estado).toBe('ejecutada');
    // A senator cannot vote on a bill that is in Diputados.
    expect(otra.preview('diego_santillan', 'congreso.votar', { proyecto: id, voto: 'si' }).estado).toBe('no_disponible');
    irA(otra, '2028-01-10');
    expect(ultimo(otra).votaciones.find((x) => x.instancia === 'recinto')!.nominales.agustina_rocca).toBe('no');
  });
});

describe('del proyecto a la ley', () => {
  it('ciclo completo: dictamen, media sanción, revisora, sanción y promulgación tácita a los diez días útiles (CN-078, CN-080)', () => {
    const sim = crear();
    irA(sim, '2027-12-11');
    sim.act(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' });
    const p = ultimo(sim);
    sim.act(PRES, 'congreso.convocar_extraordinarias', { hasta: '2028-02-28', proyectos: [p.id] });
    irA(sim, '2028-03-15');
    expect(p.votaciones.map((v) => `${v.camara}:${v.instancia}:${v.aprobado}`)).toEqual([
      'diputados:comision:true', 'diputados:recinto:true', 'senado:comision:true', 'senado:recinto:true',
    ]);
    expect(p).toMatchObject({ etapa: 'promulgado', ley: 'Ley 27.950' });
    expect(sim.history.query({ tipo: 'ley_promulgada' })[0]!.etiquetas).toContain('tacita');
    // Promulgated after the ten working days that followed the sanction.
    const sancion = p.votaciones.at(-1)!.dia;
    const dia = sim.history.query({ tipo: 'ley_promulgada' })[0]!.dia;
    expect(dia).toBeGreaterThan(sancion + 13);
    expect((sim.state.sectores as EstadoSectores).empresas.petrolera_austral!.estatizada).toBe(dia);
    expect(cong(sim).proximaLey).toBe(27951);
  });

  it('promulgación expresa: el presidente puede promulgar antes del plazo; un proyecto sin sanción no se promulga', () => {
    const sim = crear();
    irA(sim, '2027-12-11');
    sim.act(PRES, 'fiscal.fijar_retenciones', { alicuota: 8, instrumento: 'ley' });
    const p = ultimo(sim);
    expect(p.origen).toBe('diputados');
    expect(sim.preview(PRES, 'congreso.promulgar', { proyecto: p.id }).estado).toBe('no_disponible');
    sancionar(sim, p);
    expect(sim.act(PRES, 'congreso.promulgar', { proyecto: p.id }).estado).toBe('ejecutada');
    expect(p.ley).toBe('Ley 27.950');
    expect((sim.state.fiscal as EstadoFiscal).politica.retenciones).toBe(8);
    expect(sim.history.query({ tipo: 'ley_promulgada' })[0]!.etiquetas).toContain('expresa');
  });

  it('la ley del FMI desembolsa sin ser un acto excepcional; la ley tributaria cambia la recaudación', () => {
    const sim = crear();
    irA(sim, '2027-12-11');
    const fmi = () => (sim.state.fiscal as EstadoFiscal).deuda!.instrumentos.find((i) => i.acreedor === 'fmi')!.capital;
    const antes = fmi();
    const ganancias = (sim.state.fiscal as EstadoFiscal).base.recaudacion.ganancias!;
    const excepcionales = (sim.state.constitucion as EstadoConstitucion).excepcionales.length;
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 8000, instrumento: 'ley' });
    sancionar(sim, ultimo(sim));
    sim.act(PRES, 'congreso.promulgar', { proyecto: ultimo(sim).id });
    sim.act(PRES, 'fiscal.ley_tributaria', { tributo: 'ganancias', variacion: -20 });
    sancionar(sim, ultimo(sim));
    sim.act(PRES, 'congreso.promulgar', { proyecto: ultimo(sim).id });
    expect(fmi()).toBeCloseTo(antes + 8000, 6);
    expect(sim.history.count({ tipo: 'acuerdo_fmi' })).toBe(1);
    // A law does not lower legitimacy as an exceptional act (D-025); the same program by DNU would.
    expect((sim.state.constitucion as EstadoConstitucion).excepcionales.length).toBe(excepcionales);
    expect((sim.state.fiscal as EstadoFiscal).base.recaudacion.ganancias).toBeCloseTo(ganancias * 0.8, 6);
  });

  it('si el mundo cambió, la ley queda sin efecto en lugar de romper la partida', () => {
    const sim = crear();
    irA(sim, '2027-12-11');
    sim.act(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' });
    const p = ultimo(sim);
    // Meanwhile, the company was taken over by decree.
    sim.inyectar([{ op: 'estatizar_empresa', empresa: 'petrolera_austral' }], { tipo: 'escenario', id: 'test' });
    sancionar(sim, p);
    sim.act(PRES, 'congreso.promulgar', { proyecto: p.id });
    expect(p.etapa).toBe('promulgado');
    expect(sim.history.count({ tipo: 'ley_sin_efecto' })).toBe(1);
  });
});

describe('presupuesto por ley (CN-075-8, L-24156-26, -27 y -60)', () => {
  const pres = (sim: Simulation) => sim.state.presupuesto as EstadoPresupuesto;

  it('el proyecto entra por Diputados; aprobado antes del 1/1, rige como ley con su autorización de deuda', () => {
    const sim = crear();
    irA(sim, '2028-09-01');
    sim.act(PRES, 'presupuesto.presentar_proyecto', { inflacion_proyectada: 20, autorizacion_deuda_usd: 7000 });
    const p = ultimo(sim);
    expect(p).toMatchObject({ origen: 'diputados', clave: 'presupuesto:2029' });
    sancionar(sim, p);
    sim.act(PRES, 'congreso.promulgar', { proyecto: p.id });
    expect(pres(sim).aprobado).toMatchObject({ anio: 2029, origen: 'ley', norma: p.ley, autorizacionDeudaUSD: 7000 });
    irA(sim, '2029-01-02');
    expect(pres(sim).vigente).toMatchObject({ anio: 2029, origen: 'ley', norma: p.ley });
    expect(sim.history.count({ tipo: 'presupuesto_prorrogado', etiqueta: 'presupuesto_2029' })).toBe(0);
  });

  it('sin ley el 1/1 se prorroga; si la ley llega en el año, reemplaza la prórroga desde ese día', () => {
    // Committees that never sign a dictamen: the bill is still in Congress on January 1.
    const sim = crear('a1', conCalibracion((c) => { c.tramite.dias_estudio = 400; }));
    irA(sim, '2028-09-01');
    sim.act(PRES, 'presupuesto.presentar_proyecto', { inflacion_proyectada: 20, autorizacion_deuda_usd: 7000 });
    const p = ultimo(sim);
    irA(sim, '2029-01-02');
    expect(pres(sim).vigente).toMatchObject({ anio: 2029, origen: 'prorroga' });
    sancionar(sim, p);
    sim.act(PRES, 'congreso.promulgar', { proyecto: p.id });
    expect(pres(sim).vigente).toMatchObject({ anio: 2029, origen: 'ley', norma: p.ley, autorizacionDeudaUSD: 7000 });
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con proyectos en trámite', () => {
    const a = crear('g1');
    irA(a, '2027-12-11');
    a.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    a.act(PRES, 'congreso.convocar_extraordinarias', { hasta: '2028-02-28', proyectos: [ultimo(a).id] });
    irA(a, '2028-01-04');
    const { sim: b } = deserialize(serialize(a), config);
    irA(a, '2028-03-20');
    irA(b, '2028-03-20');
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la Etapa 4 carga con las migraciones del Congreso y del presupuesto', () => {
    const sim = crear('m5');
    irA(sim, '2028-01-10');
    const g = JSON.parse(serialize(sim));
    for (const k of ['proyectos', 'contador', 'proximaLey', 'extraordinarias']) delete g.estado.congreso[k];
    delete g.estado.presupuesto.aprobado;
    g.sistemas.congreso = 1;
    g.sistemas.presupuesto = 1;
    const { sim: cargada } = deserialize(JSON.stringify(g), config);
    expect(cong(cargada)).toMatchObject({ proyectos: {}, proximaLey: 27950, extraordinarias: null });
    expect(cargada.act(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' }).estado).toBe('ejecutada');
    cargada.advance(30, { detenerEnDecision: false });
    expect((cargada.state.presupuesto as EstadoPresupuesto).aprobado).toBeNull();
  });
});
