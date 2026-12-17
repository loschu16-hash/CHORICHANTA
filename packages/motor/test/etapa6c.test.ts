/**
 * Etapa 6C: criminal cases against officials, immunity (CN art. 70, Ley
 * 25.320), pardons (CN art. 99 inc. 5), compensation for expropriations (CN
 * art. 17, Ley 21.499) and what the Nation owes the provinces (CN art. 117).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  corte, deserialize, gravedad, parseISO, puedeSerPresidente, serialize, Simulation, sistemasDelJuego, transferenciasAdeudadas,
  type CalibracionCongreso, type CalibracionJusticia, type CausaPenal, type ContentBundle, type EstadoActores, type EstadoCongreso, type EstadoConstitucion, type EstadoEjecutivo, type EstadoFiscal, type EstadoJusticia,
  type EstadoProvincias, type EstadoSectores, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';
const GOB = 'gustavo_ledesma';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = con(() => {});
});

/** No AI takes kickbacks unless the test asks, and the Supreme Court never takes a criminal appeal. */
const con = (cambio: (j: CalibracionJusticia, c: CalibracionCongreso) => void): SimulationConfig => {
  const j = structuredClone(bundle['justicia.calibracion']) as CalibracionJusticia;
  const c = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
  j.penal.plazos.entre_retornos = 1;
  j.penal.ruido = 0;
  j.penal.rechazo_280 = 1;
  j.penal.remocion_provincial = 0;
  j.penal.denuncia = { desobediencia: 1, abuso_de_autoridad: 0 };
  cambio(j, c);
  return { sistemas: sistemasDelJuego(), contenido: { ...bundle, 'justicia.calibracion': j, 'congreso.calibracion': c } };
};
const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const irA = (sim: Simulation, iso: string) => dias(sim, parseISO(iso) - sim.today);
const jus = (sim: Simulation) => sim.state.justicia as EstadoJusticia;
const ps = (sim: Simulation) => (sim.state.actores as EstadoActores).personajes;
const roles = (sim: Simulation, id: string) => sim.state.nucleo.actores[id]!.roles;
const fiscal = (sim: Simulation) => sim.state.fiscal as EstadoFiscal;
const ej = (sim: Simulation) => sim.state.ejecutivo as EstadoEjecutivo;
const proyectos = (sim: Simulation) => Object.values((sim.state.congreso as EstadoCongreso).proyectos);
const crear = (cfg = config, hasta = '2028-03-06') => {
  const sim = Simulation.create(cfg, { escenario: 'asuncion_2027', semilla: 'a1' });
  // Honest officials: nobody else commits crimes.
  for (const p of Object.values(ps(sim))) p.objetivos.enriquecimiento = 0;
  irA(sim, hasta);
  return sim;
};
const gabineteDocil = (sim: Simulation) => {
  for (const m of [ej(sim).jefatura, ...Object.values(ej(sim).ministerios)]) {
    if (!m.titular) continue;
    Object.assign(ps(sim)[m.titular]!.rasgos, { honestidad: 0, lealtad: 100 });
    sim.inyectar([{ op: 'relacion', de: m.titular, hacia: PRES, valor: 100, texto: 'test', dias: 3650 }], CAUSA);
  }
};
const motivos = (sim: Simulation, actor: string, accion: string, p: unknown) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const nivel = (sim: Simulation, accion: string, p: unknown) => {
  const r = sim.preview(PRES, accion, p);
  return r.estado === 'disponible' ? r.veredicto.nivel : r.estado;
};
/** Opens a case at a given stage, due the next day. */
const causa = (sim: Simulation, imputado: string, cambios: Partial<CausaPenal> = {}): CausaPenal => {
  const c: CausaPenal = {
    id: '', imputado, delito: 'corrupcion', dia: sim.today, prueba: 0.9, monto: 100, etapa: 'investigacion', proxima: sim.today + 1, procesado: null, fallos: [], votosAnunciados: {}, resultado: null, pedido: null, cumplida: false, antesDelIndulto: null,
    ...cambios,
  };
  sim.inyectar([{ op: 'abrir_penal', causa: c as unknown as Record<string, unknown> }], CAUSA);
  return Object.values(jus(sim).penales).at(-1)!;
};
const firme = (sim: Simulation, imputado: string, cambios: Partial<CausaPenal> = {}) => causa(sim, imputado, { etapa: 'firme', resultado: 'condena', ...cambios });
const decision = (sim: Simulation, tipo: string) => sim.decisions.forActor(PRES).find((d) => d.tipo.startsWith(tipo));

describe('la corrupción (CP-256)', () => {
  it('permitido a un funcionario, aunque es un delito: lo paga el Tesoro o la provincia, y nadie se entera', () => {
    const sim = crear();
    const ministro = ej(sim).ministerios.interior!.titular!;
    const legitimidad = (sim.state.constitucion as EstadoConstitucion).legitimidad;
    const deuda = fiscal(sim).financiamiento.deudaPesos;
    expect(nivel(sim, 'justicia.cobrar_retorno', { tamano: 'grande' })).toBe('ilegal');
    expect(sim.act(ministro, 'justicia.cobrar_retorno', { tamano: 'grande' }).estado).toBe('requiere_confirmacion');
    expect(sim.act(ministro, 'justicia.cobrar_retorno', { tamano: 'grande' }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    expect(fiscal(sim).financiamiento.deudaPesos).toBeGreaterThan(deuda);
    expect((sim.state.constitucion as EstadoConstitucion).legitimidad).toBe(legitimidad);
    expect((sim.state.constitucion as EstadoConstitucion).violaciones.some((v) => v.accion === 'justicia.cobrar_retorno')).toBe(false);
    expect(Object.keys(jus(sim).penales)).toHaveLength(0);
    const caja = fiscal(sim).provincias.buenos_aires!.saldo;
    sim.act(GOB, 'justicia.cobrar_retorno', { tamano: 'chico' }, { aceptarRiesgo: true });
    expect(fiscal(sim).provincias.buenos_aires!.saldo).toBeLessThan(caja);
    expect(jus(sim).ilicitos).toHaveLength(2);
  });

  it('prohibido: a quien no maneja fondos, y dos veces seguidas', () => {
    const sim = crear(con((j) => { j.penal.plazos.entre_retornos = 365; }));
    expect(sim.preview(corte(sim.state)[0]!, 'justicia.cobrar_retorno', { tamano: 'chico' }).estado).toBe('imposible');
    sim.act(GOB, 'justicia.cobrar_retorno', { tamano: 'chico' }, { aceptarRiesgo: true });
    expect(motivos(sim, GOB, 'justicia.cobrar_retorno', { tamano: 'chico' })).toMatch(/Hace poco/);
  });

  it('tarde o temprano puede salir a la luz; si nadie la descubre, prescribe', () => {
    const sale = crear(con((j) => { j.penal.deteccion_anual = 1; j.penal.deteccion_en_el_poder = 365; }));
    sale.act(GOB, 'justicia.cobrar_retorno', { tamano: 'grande' }, { aceptarRiesgo: true });
    dias(sale, 2);
    expect(Object.values(jus(sale).penales)[0]).toMatchObject({ imputado: GOB, delito: 'corrupcion', etapa: 'investigacion' });
    // Another fact while it is being investigated joins the same case.
    sale.act(GOB, 'justicia.cobrar_retorno', { tamano: 'grande' }, { aceptarRiesgo: true });
    dias(sale, 2);
    expect(Object.values(jus(sale).penales)).toHaveLength(1);
    const prescribe = crear(con((j) => { j.penal.deteccion_anual = 0; j.penal.plazos.prescripcion = 100; }));
    prescribe.act(GOB, 'justicia.cobrar_retorno', { tamano: 'grande' }, { aceptarRiesgo: true });
    dias(prescribe, 103);
    expect(jus(prescribe).ilicitos).toHaveLength(0);
    expect(Object.keys(jus(prescribe).penales)).toHaveLength(0);
  });
});

describe('la causa penal', () => {
  it('con prueba sólida llega a condena firme; con prueba floja termina en sobreseimiento', () => {
    const sim = crear(con((j) => { j.penal.plazos = { ...j.penal.plazos, investigacion: 5, juicio: 5, casacion: 5, corte: 5 }; }));
    const solida = causa(sim, GOB);
    const floja = causa(sim, 'hector_manrique_soto', { prueba: 0.1 });
    dias(sim, 60);
    expect(solida).toMatchObject({ etapa: 'firme', resultado: 'condena' });
    expect(solida.procesado).not.toBeNull();
    expect(solida.fallos.map((f) => f.instancia)).toEqual(['primera', 'camara']);
    expect(floja).toMatchObject({ etapa: 'cerrada', resultado: 'sobreseimiento', fallos: [] });
  });

  it('la Corte puede revocar la condena, por mayoría, y cada juez vota por el circuito común', () => {
    const sim = crear(con((j) => { j.penal.rechazo_280 = 0; }));
    const c = causa(sim, GOB, { etapa: 'corte' });
    for (const j of corte(sim.state)) expect(sim.act(j, 'justicia.votar', { causa: c.id, voto: 'anular' }).estado).toBe('ejecutada');
    dias(sim, 1);
    expect(c).toMatchObject({ etapa: 'cerrada', resultado: 'absolucion' });
    expect(Object.keys(c.fallos.at(-1)!.votos)).toHaveLength(5);
    const propia = causa(sim, corte(sim.state)[0]!, { etapa: 'corte' });
    expect(motivos(sim, corte(sim.state)[0]!, 'justicia.votar', { causa: propia.id, voto: 'anular' })).toMatch(/sus propios actos/);
  });

  it('procesar a un ministro mancha al Gobierno, y el presidente lo respalda o lo aparta', () => {
    for (const opcion of ['sostener', 'apartar']) {
      const sim = crear();
      const ministro = ej(sim).ministerios.interior!.titular!;
      const antes = gravedad(sim.state, ministro, sim.today);
      causa(sim, ministro);
      dias(sim, 1);
      expect(gravedad(sim.state, ministro, sim.today)).toBeGreaterThan(antes);
      sim.decide(decision(sim, 'procesado:')!.id, opcion, PRES);
      expect(ej(sim).ministerios.interior!.titular).toBe(opcion === 'apartar' ? null : ministro);
    }
  });

  it('desobedecer un fallo es un delito (CP-239): abre una causa contra el presidente', () => {
    const sim = crear();
    sim.inyectar([{ op: 'senal', nombre: 'justicia.desacato', datos: { causa: 'x', norma: null, presidente: PRES } }], CAUSA);
    expect(Object.values(jus(sim).penales)[0]).toMatchObject({ imputado: PRES, delito: 'desobediencia' });
    // It carries a short sentence: nobody leaves office for it.
    const c = firme(sim, PRES, { delito: 'desobediencia' });
    dias(sim, 2);
    expect(c.cumplida).toBe(true);
    expect(roles(sim, PRES)).toContain('presidente');
    expect(ps(sim)[PRES]!.activo).toBe(true);
  });
});

describe('cumplir la condena: los fueros (CN-070)', () => {
  it('quien no tiene cargo queda inhabilitado enseguida; por abuso de autoridad, por un tiempo', () => {
    const sim = crear(con((j) => { j.penal.inhabilitacion_meses = 2; }));
    const [a, b] = ['hector_manrique_soto', 'gabriel_wainer'];
    firme(sim, a!);
    firme(sim, b!, { delito: 'abuso_de_autoridad' });
    dias(sim, 1);
    expect(ps(sim)[a!]!.activo).toBe(false);
    expect(ps(sim)[b!]!.activo).toBe(false);
    dias(sim, 70);
    expect(ps(sim)[a!]!.activo).toBe(false);
    expect(ps(sim)[b!]!.activo).toBe(true);
  });

  const legislador = (sim: Simulation) => Object.values(sim.state.nucleo.actores).find((x) => x.roles.some((r) => r.startsWith('senador:')) && x.id !== PRES)!.id;
  it('un legislador sigue en su banca hasta que su Cámara lo desafuere por dos tercios', () => {
    for (const [prudencia, sale] of [[-5, true], [0.6, false]] as const) {
      const sim = crear(con((_j, c) => { c.responsabilidad.prudencia.desafuero = prudencia; }));
      const id = legislador(sim);
      firme(sim, id);
      dias(sim, 1);
      const m = proyectos(sim).find((p) => p.mocion?.clase === 'desafuero')!;
      expect(m).toMatchObject({ camara: 'senado', mayoria: 'dos_tercios', etapa: 'orden_del_dia' });
      expect(roles(sim, id).some((r) => r.startsWith('senador:'))).toBe(true);
      expect(ps(sim)[id]!.activo).toBe(true);
      dias(sim, 90);
      expect(m.votaciones.at(-1)!.aprobado).toBe(sale);
      expect(roles(sim, id).some((r) => r.startsWith('senador:'))).toBe(!sale);
      expect(ps(sim)[id]!.activo).toBe(!sale);
      if (sale) expect(Object.values((sim.state.congreso as EstadoCongreso).bancas).some((b) => b.titular === id)).toBe(false);
    }
  });

  it('un ministro condenado tiene que irse: si el presidente lo sostiene, desobedece a la Justicia', () => {
    for (const opcion of ['acatar', 'desacatar']) {
      const sim = crear();
      const ministro = ej(sim).ministerios.interior!.titular!;
      firme(sim, ministro);
      dias(sim, 1);
      sim.decide(decision(sim, 'fallo:')!.id, opcion, PRES);
      dias(sim, 1);
      expect(roles(sim, ministro).includes('ministro:interior')).toBe(opcion === 'desacatar');
      expect(ps(sim)[ministro]!.activo).toBe(opcion === 'desacatar');
      expect(sim.history.count({ tipo: 'desacato' })).toBe(opcion === 'desacatar' ? 1 : 0);
    }
  });

  it('un presidente condenado sigue hasta que el Congreso lo destituya; un gobernador, hasta que lo saque su provincia', () => {
    const sim = crear(con((j) => { j.penal.remocion_provincial = 1; }));
    firme(sim, PRES);
    firme(sim, GOB);
    dias(sim, 3);
    expect(roles(sim, PRES)).toContain('presidente');
    expect(gravedad(sim.state, PRES, sim.today)).toBe(1);
    expect(roles(sim, GOB)).not.toContain('gobernador:buenos_aires');
    // The deputy governor, of the same party, completes the term (7D).
    const j = (sim.state.provincias as EstadoProvincias).jurisdicciones.buenos_aires!;
    expect([j.gobernador, j.partido]).not.toContain(GOB);
    expect([roles(sim, j.gobernador!).includes('gobernador:buenos_aires'), j.partido]).toEqual([true, 'mnp']);
    expect(ps(sim)[GOB]!.activo).toBe(false);
  });
});

describe('la condena firme inhabilita para ser candidato', () => {
  it('el presidente condenado no puede ir por la reelección; sin condena, sí', () => {
    const sim = crear();
    expect(puedeSerPresidente(sim.state, PRES, 2031)).toBe(true);
    firme(sim, PRES, { delito: 'desobediencia' });
    expect(puedeSerPresidente(sim.state, PRES, 2031)).toBe(true);
    firme(sim, PRES);
    expect(puedeSerPresidente(sim.state, PRES, 2031)).toBe(false);
  });

  it('el legislador condenado pierde la banca, y los fueros, cuando vence su mandato', () => {
    const sim = crear(con((_j, c) => { c.responsabilidad.prudencia.desafuero = 5; }), '2029-08-01');
    const b = Object.values((sim.state.congreso as EstadoCongreso).bancas).find((x) => x.titular && x.fin <= parseISO('2029-12-31'))!;
    const id = b.titular!;
    firme(sim, id);
    irA(sim, '2029-12-05');
    expect(ps(sim)[id]!.activo).toBe(true);
    irA(sim, '2029-12-15');
    expect(roles(sim, id).some((r) => /^(diputado|senador):/.test(r))).toBe(false);
    expect(ps(sim)[id]!.activo).toBe(false);
  });
});

describe('el indulto (CN-099-5)', () => {
  const A = 'hector_manrique_soto';
  it('legal con condena firme; discutible antes, por corrupción o a uno mismo; inconstitucional si lo acusó Diputados', () => {
    const sim = crear();
    const grado = (c: CausaPenal) => nivel(sim, 'justicia.indultar', { causa: c.id });
    expect(grado(firme(sim, A, { delito: 'abuso_de_autoridad' }))).toBe('legal');
    expect(grado(firme(sim, A))).toBe('gris');
    expect(grado(causa(sim, A, { delito: 'abuso_de_autoridad', proxima: sim.today + 500 }))).toBe('gris');
    expect(grado(firme(sim, PRES, { delito: 'abuso_de_autoridad' }))).toBe('gris');
    const c = firme(sim, GOB, { delito: 'abuso_de_autoridad' });
    const m = { ...structuredClone(proyectos(sim)[0]!), id: 'MO-t', tipo: 'mocion', mocion: { clase: 'juicio_politico', objetivo: GOB, cargo: 'x', impulsor: 'x', fase: 'juicio', camaras: [] }, votaciones: [{ camara: 'diputados', instancia: 'recinto', aprobado: true }], etapa: 'resuelto' };
    (sim.state.congreso as EstadoCongreso).proyectos['MO-t'] = m as never;
    expect(grado(c)).toBe('inconstitucional');
    expect(sim.preview(GOB, 'justicia.indultar', { causa: c.id }).estado).toBe('imposible');
    expect(motivos(sim, PRES, 'justicia.indultar', { causa: 'penal-999' })).toMatch(/No hay una causa/);
  });

  it('devuelve a la política a quien estaba inhabilitado; si la Justicia lo anula, la condena vuelve', () => {
    const sim = crear();
    gabineteDocil(sim);
    const c = firme(sim, A);
    dias(sim, 1);
    expect(ps(sim)[A]!.activo).toBe(false);
    expect(sim.act(PRES, 'justicia.indultar', { causa: c.id }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    expect(c).toMatchObject({ etapa: 'cerrada', resultado: 'indulto' });
    expect(ps(sim)[A]!.activo).toBe(true);
    sim.inyectar([{ op: 'cambiar_vigencia', norma: ej(sim).normas.at(-1)!.id, cambio: 'nula' }], CAUSA);
    expect(c).toMatchObject({ etapa: 'firme', resultado: 'condena' });
    dias(sim, 1);
    expect(ps(sim)[A]!.activo).toBe(false);
  });
});

describe('la indemnización por expropiar (CN-017, L-21499)', () => {
  const empresa = 'petrolera_austral';
  const deudaUSD = (sim: Simulation) => fiscal(sim).deuda!.instrumentos.filter((i) => i.nombre.startsWith('Bonos por sentencias')).reduce((s, i) => s + i.capital, 0);
  const expropiar = (cfg = config) => {
    const sim = crear(cfg);
    sim.inyectar([{ op: 'senal', nombre: 'congreso.leyPromulgada', datos: { proyecto: 'x', titulo: 't', accion: 'sectores.expropiar', params: { empresa, instrumento: 'ley' }, ley: 'Ley X', autor: PRES } }], CAUSA);
    expect((sim.state.sectores as EstadoSectores).empresas[empresa]!.estatizada).not.toBeNull();
    return sim;
  };

  it('el presidente puede acordar y pagar con bonos, y calma a los mercados', () => {
    const sim = expropiar();
    expect(deudaUSD(sim)).toBe(0);
    expect(sim.decide(decision(sim, 'indemnizacion:')!.id, 'acordar', PRES).ok).toBe(true);
    expect(deudaUSD(sim)).toBe(9000);
    expect(Object.values(jus(sim).patrimoniales)[0]).toMatchObject({ etapa: 'cerrada', resultado: 'acuerdo' });
    dias(sim, 400);
    expect(deudaUSD(sim)).toBeGreaterThan(0);
  });

  it('si litiga, un juez fija el monto con el 6 % anual; y si no lo paga, es un desacato', () => {
    const sin = (j: CalibracionJusticia) => { j.patrimonial.plazo_expropiacion = 365; j.patrimonial.dispersion_tasacion = 0; };
    for (const opcion of ['acatar', 'desacatar']) {
      const sim = expropiar(con(sin));
      sim.decide(decision(sim, 'indemnizacion:')!.id, 'litigar', PRES);
      expect(deudaUSD(sim)).toBe(0);
      dias(sim, 366);
      sim.decide(decision(sim, 'fallo:')!.id, opcion, PRES);
      if (opcion === 'acatar') expect(Math.abs(deudaUSD(sim) - 9000 * 1.06)).toBeLessThan(10);
      else expect([deudaUSD(sim), sim.history.count({ tipo: 'desacato' })]).toEqual([0, 1]);
    }
  });

  it('si la empresa vuelve a su dueño, no hay nada que pagar', () => {
    const sim = expropiar();
    sim.inyectar([{ op: 'devolver_empresa', empresa, accionista: 'extranjero' }], CAUSA);
    dias(sim, 1);
    expect(Object.values(jus(sim).patrimoniales)[0]!.resultado).toBe('abstracta');
    // The decision is still on the desk, but there is nothing left to agree on.
    sim.decide(decision(sim, 'indemnizacion:')!.id, 'acordar', PRES);
    expect(deudaUSD(sim)).toBe(0);
  });

  it('si ya se les pagó a los dueños, un fallo contra el decreto no les devuelve además la empresa', () => {
    const sim = crear();
    gabineteDocil(sim);
    sim.act(PRES, 'sectores.expropiar', { empresa, instrumento: 'decreto' }, { aceptarRiesgo: true });
    sim.decide(decision(sim, 'indemnizacion:')!.id, 'acordar', PRES);
    sim.inyectar([{ op: 'cambiar_vigencia', norma: ej(sim).normas.at(-1)!.id, cambio: 'nula' }], CAUSA);
    expect((sim.state.sectores as EstadoSectores).empresas[empresa]!.estatizada).not.toBeNull();
    expect(deudaUSD(sim)).toBe(9000);
  });
});

describe('las transferencias que la Nación no pagó (CN-117)', () => {
  const ctx = (sim: Simulation) => ({ estado: sim.state, contenido: <T,>(k: string) => sim.config.contenido[k] as T });
  const deber = (sim: Simulation) => { fiscal(sim).ejecucion.impago.transferencias_corrientes = 5_000_000; };

  it('permitido cuando hay deuda, y las provincias comparten el juicio; prohibido sin deuda o dos veces', () => {
    const sim = crear();
    expect(motivos(sim, GOB, 'justicia.reclamar_fondos', {})).toMatch(/no le debe/);
    deber(sim);
    expect(sim.preview(PRES, 'justicia.reclamar_fondos', {}).estado).toBe('imposible');
    expect(sim.act(GOB, 'justicia.reclamar_fondos', {}).estado).toBe('ejecutada');
    expect(motivos(sim, GOB, 'justicia.reclamar_fondos', {})).toMatch(/ya reclamó/);
    expect(sim.act('anselmo_benitez', 'justicia.reclamar_fondos', {}).estado).toBe('ejecutada');
    expect(Object.values(jus(sim).patrimoniales)).toHaveLength(1);
    expect(Object.values(jus(sim).patrimoniales)[0]!.reclamos).toHaveLength(2);
  });

  it('si la Corte condena y la Nación cumple, la plata entra en la caja de la provincia; si la Corte rechaza, no', () => {
    for (const voto of ['anular', 'confirmar'] as const) {
      const sim = crear();
      for (const p of Object.values(ps(sim))) p.objetivos.fondos_provincia = -5; // nobody else claims
      deber(sim);
      sim.act(GOB, 'justicia.reclamar_fondos', {});
      const c = Object.values(jus(sim).patrimoniales)[0]!;
      c.proxima = sim.today + 1;
      for (const j of corte(sim.state)) sim.act(j, 'justicia.votar', { causa: c.id, voto });
      deber(sim);
      dias(sim, 1);
      expect(c.resultado).toBe(voto === 'anular' ? 'condena' : 'rechazada');
      if (voto === 'confirmar') {
        expect(decision(sim, 'fallo:')).toBeUndefined();
        continue;
      }
      const [caja, impago] = [fiscal(sim).provincias.buenos_aires!.saldo, fiscal(sim).ejecucion.impago.transferencias_corrientes!];
      const debido = Math.min(c.reclamos[0]!.monto, transferenciasAdeudadas(ctx(sim), 'buenos_aires'));
      sim.decide(decision(sim, 'fallo:')!.id, 'acatar', PRES);
      const pagado = fiscal(sim).provincias.buenos_aires!.saldo - caja;
      expect(pagado).toBeGreaterThan(0);
      expect(Math.abs(pagado / debido - 1)).toBeLessThan(0.05);
      expect(impago - fiscal(sim).ejecucion.impago.transferencias_corrientes!).toBeCloseTo(pagado, 3);
    }
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con causas de todo tipo', () => {
    const a = crear(con((j) => { j.penal.ruido = 0.12; j.penal.rechazo_280 = 0.5; }));
    causa(a, GOB);
    causa(a, ej(a).ministerios.interior!.titular!);
    fiscal(a).ejecucion.impago.transferencias_corrientes = 5_000_000;
    a.act(GOB, 'justicia.reclamar_fondos', {});
    a.act(GOB, 'justicia.cobrar_retorno', { tamano: 'grande' }, { aceptarRiesgo: true });
    const cfg = con((j) => { j.penal.ruido = 0.12; j.penal.rechazo_280 = 0.5; });
    const { sim: b } = deserialize(serialize(a), cfg);
    dias(a, 700);
    dias(b, 700);
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 6B carga sin causas penales y sigue', () => {
    const g = JSON.parse(serialize(crear()));
    for (const k of ['ilicitos', 'penales', 'inhabilitados', 'patrimoniales']) delete g.estado.justicia[k];
    g.sistemas.justicia = 2;
    const { sim } = deserialize(JSON.stringify(g), config);
    expect(jus(sim)).toMatchObject({ ilicitos: [], penales: {}, inhabilitados: {}, patrimoniales: {}, miembros: 5 });
    dias(sim, 30);
    causa(sim, GOB);
    dias(sim, 1);
    expect(Object.values(jus(sim).penales)[0]!.etapa).toBe('juicio');
  });
});
