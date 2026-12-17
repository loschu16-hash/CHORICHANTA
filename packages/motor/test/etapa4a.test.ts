/**
 * Etapa 4A: the daily macro model (economia) and official statistics with lag
 * (informacion). The model is tested as a pure function with the real
 * calibration and scenario data, without noise, comparing a baseline against
 * the same economy with one thing changed (ECO-02: nothing moves on its own).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  crearServicioCalendario, deserialize, esquemaCalibracion, estadoInicialEconomia, fechaPublicacion, finDePeriodo, formatISO,
  parseISO, pasoDiario, periodoDe, serialize, Simulation, sistemasDelJuego, toYMD,
  type Calibracion, type ContentBundle, type DatosEconomia, type DatosIndicadores, type Entradas, type EstadoEconomia,
  type EstadoInformacion, type Scenario, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

let bundle: ContentBundle;
let config: SimulationConfig;
let cal: Calibracion;
let datos: DatosEconomia;
let escenario: Scenario;
beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = carga.bundle;
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
  cal = bundle['economia.calibracion'] as Calibracion;
  escenario = (bundle['nucleo.escenarios'] as Scenario[]).find((s) => s.id === 'asuncion_2027')!;
  datos = escenario.datos.economia as DatosEconomia;
});

// ------------------------------------------------------------------ pure model

const SIN_PERIODOS: Entradas['periodos'] = { cosechaGruesa: false, cosechaFina: false, invierno: false, paritarias: false };
const SIN_FACTORES: Entradas['factores'] = {
  presionInflacionaria: 0, impulsoConsumo: 0, impulsoInversion: 0, confianza: 0, emision: 0, flujoFinanciero: 0, gastoPublico: 0, produccion: 0, exportaciones: 0,
};
const entradas = (cambios: Partial<Omit<Entradas, 'factores' | 'periodos'>> & { factores?: Partial<Entradas['factores']>; periodos?: Partial<Entradas['periodos']> } = {}): Entradas => ({
  legitimidad: 65,
  gobernabilidad: 40,
  ipcPublicado: null,
  // Without the Treasury (pure model): public spending stays at 100 and nothing is printed or paid.
  fiscal: { gastoRealIndice: null, emisionMensual: 0, pagosDivisasHoy: 0, resultadoPrimarioPBI: null, deudaPBI: null, enDefault: false, precioExportador: 1 },
  sectorial: { factorConsumo: 1, factorInversion: 1, factorSocios: 1, encajesHoy: 0 },
  ...cambios,
  periodos: { ...SIN_PERIODOS, ...cambios.periodos },
  factores: { ...SIN_FACTORES, ...cambios.factores },
});

/** Runs the model `dias` days without noise; `ajustar` changes the starting state (policy, for example). */
function correr(dias: number, ent: Entradas = entradas(), ajustar?: (e: EstadoEconomia) => void): EstadoEconomia {
  const e = estadoInicialEconomia(datos, cal, SIN_PERIODOS);
  ajustar?.(e);
  for (let i = 0; i < dias; i++) pasoDiario(e, cal, ent, () => 0);
  return e;
}

describe('calibración como contenido (D-011)', () => {
  it('está marcada "a calibrar" y el esquema rechaza coeficientes faltantes o incoherentes', () => {
    expect(cal.estado).toBe('a_calibrar');
    const esquema = esquemaCalibracion();
    expect(esquema.safeParse(cal).success).toBe(true);
    const { okun: _o, ...trabajoSinOkun } = cal.trabajo;
    expect(esquema.safeParse({ ...cal, trabajo: trabajoSinOkun }).success).toBe(false);
    expect(esquema.safeParse({ ...cal, inflacion: { ...cal.inflacion, peso_devaluacion: 0.5 } }).success).toBe(false);
    expect(esquema.safeParse({ ...cal, demanda: { ...cal.demanda, participacion_consumo: 0.7 } }).success).toBe(false);
    expect(esquema.safeParse({ ...cal, trabajo: { ...cal.trabajo, velocidad: 1.5 } }).success).toBe(false);
  });
});

describe('modelo diario: las variables se mueven por relaciones (ECO-02)', () => {
  it('sin shocks, cuatro años sin ruido quedan en rangos verosímiles y finitos', () => {
    const e = correr(1461);
    for (const grupo of Object.values(e)) for (const v of Object.values(grupo as object)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
    expect(e.precios.inflacionMensual).toBeGreaterThan(0.5);
    expect(e.precios.inflacionMensual).toBeLessThan(6);
    expect(e.trabajo.desempleo).toBeGreaterThan(2);
    expect(e.trabajo.desempleo).toBeLessThan(20);
    expect(e.social.indigencia).toBeLessThanOrEqual(e.social.pobreza);
    expect(Math.abs(e.actividad.brechaProducto)).toBeLessThan(10);
  });

  it('una presión inflacionaria sube la inflación, licúa el salario real y aumenta la pobreza', () => {
    const base = correr(240);
    const shock = correr(240, entradas({ factores: { presionInflacionaria: 1.5 } }));
    expect(shock.precios.nivel).toBeGreaterThan(base.precios.nivel * 1.05);
    expect(shock.precios.expectativa).toBeGreaterThan(base.precios.expectativa);
    expect(shock.trabajo.salarioReal).toBeLessThan(base.trabajo.salarioReal);
    expect(shock.social.pobreza).toBeGreaterThan(base.social.pobreza);
    expect(shock.social.indigencia).toBeGreaterThan(base.social.indigencia);
    // Inflation above the crawl appreciates the peso: the real exchange rate falls and the parallel premium widens.
    expect(shock.cambio.tcr).toBeLessThan(base.cambio.tcr);
    expect(shock.cambio.brecha).toBeGreaterThan(base.cambio.brecha);
  });

  it('una crisis política (legitimidad y gobernabilidad bajas) baja la confianza y sube brecha y riesgo país', () => {
    const base = correr(180);
    const crisis = correr(180, entradas({ legitimidad: 30, gobernabilidad: 15 }));
    expect(crisis.mercado.confianza).toBeLessThan(base.mercado.confianza - 10);
    expect(crisis.cambio.brecha).toBeGreaterThan(base.cambio.brecha);
    expect(crisis.mercado.riesgoPais).toBeGreaterThan(base.mercado.riesgoPais);
    expect(crisis.actividad.inversion).toBeLessThan(base.actividad.inversion);
    expect(crisis.externo.reservas).toBeLessThan(base.externo.reservas);
  });

  it('una tasa real más alta enfría la demanda pero achica la brecha y atrae capitales', () => {
    const base = correr(180);
    const dura = correr(180, entradas(), (e) => (e.politica.tasaPolitica = 70));
    expect(dura.monetario.tasaReal).toBeGreaterThan(base.monetario.tasaReal);
    expect(dura.actividad.consumo).toBeLessThan(base.actividad.consumo);
    expect(dura.actividad.inversion).toBeLessThan(base.actividad.inversion);
    expect(dura.cambio.brecha).toBeLessThan(base.cambio.brecha);
    expect(dura.externo.flujoFinanciero).toBeGreaterThan(base.externo.flujoFinanciero);
  });

  it('devaluar más rápido da competitividad transitoria: la inflación la alcanza (ECO-03)', () => {
    const rapido = (e: EstadoEconomia) => (e.politica.crawlMensual = 4);
    const base90 = correr(90);
    const rapido90 = correr(90, entradas(), rapido);
    expect(rapido90.cambio.tcr).toBeGreaterThan(base90.cambio.tcr + 2);
    expect(rapido90.precios.inflacionMensual).toBeGreaterThan(base90.precios.inflacionMensual);
    expect(rapido90.trabajo.salarioReal).toBeLessThan(base90.trabajo.salarioReal);
    // A year later inflation has caught up with the crawl; with a fixed nominal rate, the real rate turns negative and the gap widens.
    const base = correr(365);
    const anio = correr(365, entradas(), rapido);
    expect(anio.precios.inflacionMensual).toBeGreaterThan(3.5);
    expect(anio.cambio.tcr - base.cambio.tcr).toBeLessThan(rapido90.cambio.tcr - base90.cambio.tcr);
    expect(anio.monetario.tasaReal).toBeLessThan(0);
    expect(anio.cambio.brecha).toBeGreaterThan(base.cambio.brecha);
  });

  it('salir del cepo achica la brecha y libera importaciones; en una crisis, también la fuga', () => {
    const sinCepo = (e: EstadoEconomia) => (e.politica.cepo = false);
    const base = correr(120);
    const libre = correr(120, entradas(), sinCepo);
    expect(libre.cambio.brecha).toBeLessThan(base.cambio.brecha / 2);
    expect(libre.externo.importaciones).toBeGreaterThan(base.externo.importaciones);
    const crisis = entradas({ legitimidad: 20, gobernabilidad: 10, factores: { confianza: -20 } });
    const conCepo = correr(120, crisis);
    const fuga = correr(120, crisis, sinCepo);
    expect(conCepo.externo.flujoFinanciero).toBeLessThan(0);
    expect(fuga.externo.flujoFinanciero).toBeLessThan(conCepo.externo.flujoFinanciero);
  });

  it('la emisión sin respaldo genera un excedente de pesos que termina en inflación', () => {
    const base = correr(240);
    const emision = correr(240, entradas({ factores: { emision: 3_000_000 } }));
    expect(emision.monetario.excedente).toBeGreaterThan(base.monetario.excedente + 5);
    expect(emision.precios.nivel).toBeGreaterThan(base.precios.nivel);
  });

  it('la cosecha gruesa trae dólares; el invierno se los lleva en energía', () => {
    const base = correr(90);
    const cosecha = correr(90, entradas({ periodos: { cosechaGruesa: true } }));
    expect(cosecha.externo.exportaciones).toBeGreaterThan(base.externo.exportaciones * 1.15);
    expect(cosecha.externo.reservas).toBeGreaterThan(base.externo.reservas);
    const invierno = correr(90, entradas({ periodos: { invierno: true } }));
    expect(invierno.externo.importaciones).toBeGreaterThan(base.externo.importaciones);
    expect(invierno.externo.reservas).toBeLessThan(base.externo.reservas);
  });

  it('las paritarias recuperan salario real', () => {
    const conInflacion = entradas({ factores: { presionInflacionaria: 1 } });
    const sin = correr(300, conInflacion);
    const con = correr(300, { ...conInflacion, periodos: { ...SIN_PERIODOS, paritarias: true } });
    expect(con.trabajo.salarioReal).toBeGreaterThan(sin.trabajo.salarioReal);
  });

  it('las expectativas siguen al IPC PUBLICADO, no a la inflación real (D-010)', () => {
    const base = correr(60);
    const datoAlto = correr(60, entradas({ ipcPublicado: 6 }));
    expect(datoAlto.precios.expectativa).toBeGreaterThan(base.precios.expectativa + 1);
  });

  it('un impulso al consumo hace crecer la actividad, la industria y baja el desempleo', () => {
    const base = correr(365);
    const impulso = correr(365, entradas({ factores: { impulsoConsumo: 8 } }));
    expect(impulso.actividad.emae).toBeGreaterThan(base.actividad.emae);
    expect(impulso.actividad.industria).toBeGreaterThan(base.actividad.industria);
    expect(impulso.trabajo.desempleo).toBeLessThan(base.trabajo.desempleo);
    expect(impulso.externo.importaciones).toBeGreaterThan(base.externo.importaciones);
  });
});

// ------------------------------------------------------------------ statistics

describe('estadísticas publicadas con rezago (informacion)', () => {
  const crear = (semilla = 'e4') => Simulation.create(config, { escenario: 'asuncion_2027', semilla });
  const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
  const info = (sim: Simulation) => sim.state.informacion as EstadoInformacion;

  it('períodos y regla de publicación del INDEC (día hábil del mes que corresponde)', () => {
    expect(periodoDe(parseISO('2028-05-17'), 'trimestral')).toMatchObject({ id: '2028-T2', desde: parseISO('2028-04-01'), hasta: parseISO('2028-06-30') });
    expect(periodoDe(parseISO('2028-11-03'), 'semestral').id).toBe('2028-S2');
    expect(finDePeriodo('2028-02', 'mensual')).toBe(parseISO('2028-02-29'));
    expect(() => finDePeriodo('2028-T2', 'mensual')).toThrow();
    const cal = crearServicioCalendario(bundle, escenario);
    const ipc = (bundle['informacion.indicadores'] as DatosIndicadores).indicadores.find((i) => i.id === 'ipc')!;
    // Fechas reales de los calendarios de difusión del INDEC.
    expect(formatISO(fechaPublicacion(parseISO('2026-06-30'), ipc.rezago, cal))).toBe('2026-07-15');
    expect(formatISO(fechaPublicacion(parseISO('2026-12-31'), ipc.rezago, cal))).toBe('2027-01-15');
  });

  it('al empezar se ve lo ya publicado; lo demás aparece en su fecha', () => {
    const sim = crear();
    expect(info(sim).ultimo.ipc).toMatchObject({ periodo: '2027-10' });
    irA(sim, '2027-12-14');
    expect(info(sim).ultimo.ipc?.periodo).toBe('2027-10');
    irA(sim, '2027-12-15'); // 10.º día hábil de diciembre de 2027 (el 8 es feriado)
    expect(info(sim).ultimo.ipc).toMatchObject({ periodo: '2027-11', valores: { variacion: 2.6 } });
  });

  it('el IPC de un mes se conoce recién a mediados del siguiente y coincide con la inflación real medida', () => {
    const sim = crear();
    const publicaciones: { indicador: string; periodo: string; dia: number }[] = [];
    sim.observe('informacion.publicacion', (s) => publicaciones.push({ ...(s.datos as { indicador: string; periodo: string }), dia: s.dia }));
    let nivelFinDeEnero = 0;
    let nivelFinDeFebrero = 0;
    irA(sim, '2028-01-31');
    nivelFinDeEnero = (sim.state.economia as EstadoEconomia).precios.nivel;
    irA(sim, '2028-02-29');
    nivelFinDeFebrero = (sim.state.economia as EstadoEconomia).precios.nivel;
    irA(sim, '2028-03-12');
    expect(info(sim).ultimo.ipc?.periodo).toBe('2028-01');
    irA(sim, '2028-03-31');
    const feb = info(sim).ultimo.ipc!;
    expect(feb.periodo).toBe('2028-02');
    expect(toYMD(feb.dia).m).toBe(3);
    expect(feb.valores.variacion).toBeCloseTo((nivelFinDeFebrero / nivelFinDeEnero - 1) * 100, 1);
    // Every publication leaves a fact in the history, with its tag.
    expect(sim.history.count({ tipo: 'estadistica_publicada', etiqueta: 'ipc' })).toBeGreaterThanOrEqual(4);
    expect(publicaciones.some((p) => p.indicador === 'ica' && p.periodo === '2028-01')).toBe(true);
    // Quarterly data come out about 80 days after the quarter ends.
    expect(info(sim).ultimo.desocupacion?.periodo).toBe('2027-T4');
    expect(info(sim).ultimo.pbi?.periodo).toBe('2027-T4');
  });

  it('la variación interanual aparece cuando hay un año de datos medidos', () => {
    const sim = crear();
    irA(sim, '2029-02-20');
    const ipc = info(sim).ultimo.ipc!;
    expect(ipc.periodo).toBe('2029-01');
    expect(ipc.valores.interanual).toBeGreaterThan(5);
    // The second semester of 2028 is published only at the end of March 2029.
    expect(info(sim).ultimo.pobreza?.periodo).toBe('2028-S1');
    irA(sim, '2029-03-31');
    expect(info(sim).ultimo.pobreza?.periodo).toBe('2028-S2');
  });

  it('el aguinaldo empuja el consumo (señal del calendario)', () => {
    const sim = crear();
    irA(sim, '2027-12-18');
    expect(sim.state.nucleo.modificadores.some((m) => m.clave === 'economia.impulsoConsumo' && m.valor === cal.demanda.aguinaldo_impulso)).toBe(true);
  });
});

describe('determinismo y guardado con la economía', () => {
  it('misma semilla, misma economía; guardar y seguir = no guardar', () => {
    const a = Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'g4' });
    a.advance(300, { detenerEnDecision: false });
    const b = Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'g4' });
    b.advance(140, { detenerEnDecision: false });
    const { sim: c, advertencias } = deserialize(serialize(b), config);
    expect(advertencias).toEqual([]);
    c.advance(160, { detenerEnDecision: false });
    expect(JSON.stringify(c.state.economia)).toBe(JSON.stringify(a.state.economia));
    expect(JSON.stringify(c.state.informacion)).toBe(JSON.stringify(a.state.informacion));
    expect(JSON.stringify(c.state)).toBe(JSON.stringify(a.state));
    const otra = Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'otra' });
    otra.advance(300, { detenerEnDecision: false });
    expect((otra.state.economia as EstadoEconomia).precios.nivel).not.toBe((a.state.economia as EstadoEconomia).precios.nivel);
  });

  it('una partida guardada antes de la Etapa 4A carga y publica bien (revisión de código)', () => {
    const vieja = Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'v3' });
    vieja.advance(150, { detenerEnDecision: false });
    // Simulates an Etapa 3 save: no economy slices and a stored scenario without their data.
    const guardado = JSON.parse(serialize(vieja));
    const estado = guardado.estado;
    delete estado.economia;
    delete estado.informacion;
    delete estado.meta.escenario.datos.economia;
    delete estado.meta.escenario.datos.informacion;
    delete guardado.sistemas.economia;
    delete guardado.sistemas.informacion;
    const { sim, advertencias } = deserialize(JSON.stringify(guardado), config);
    expect(advertencias.join(' ')).toMatch(/"economia" no existía/);
    sim.advance(70, { detenerEnDecision: false });
    const ipc = (sim.state.informacion as EstadoInformacion).ultimo.ipc!;
    expect(ipc.periodo >= '2028-05').toBe(true);
    expect(ipc.valores.variacion).toBeGreaterThan(0);
  });
});
