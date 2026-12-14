/**
 * Etapa 4C: public debt (payments, refinancing, default) and the budget
 * (bill, extension, credits as the spending limit, modifications). Each new
 * rule has an allowed and a forbidden case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  deserialize, deudaInicial, esDiaDePago, parseISO, pagosRestantes, pasoDiarioDeuda, serialize, Simulation, sistemasDelJuego,
  totalCreditos,
  type CalibracionFiscal, type ContentBundle, type DatosInstrumento, type EstadoConstitucion, type EstadoEconomia, type EstadoEjecutivo,
  type EstadoFiscal, type EstadoPresupuesto, type Mercado, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

let bundle: ContentBundle;
let config: SimulationConfig;
let calDeuda: CalibracionFiscal['deuda'];
const PRES = 'martin_echeverry';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = carga.bundle;
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
  calDeuda = (bundle['fiscal.calibracion'] as CalibracionFiscal).deuda;
});

// ------------------------------------------------------------------ debt (pure)

const bono = (cambios: Partial<DatosInstrumento> = {}): DatosInstrumento => ({
  id: 'b', nombre: 'Bono', moneda: 'USD', acreedor: 'privados', capital: 10_000, tasa: 5, tasa_politica: false,
  pagos: { meses: [1, 7], dia: 9 }, vence: 2032, financia_deficit: false, ...cambios,
});
const letras = (): DatosInstrumento => ({ ...bono({ id: 'l', moneda: 'ARS', capital: 1_000_000, tasa: 40, tasa_politica: true, financia_deficit: true }) });
const mercado = (cambios: Partial<Mercado> = {}): Mercado => ({
  tasaPolitica: 40, riesgoPais: 800, pisoRiesgo: 250, reservas: 30_000, autorizacionDisponibleUSD: Infinity, ...cambios,
});

describe('deuda pública: vencimientos, refinanciación y default', () => {
  it('cronograma: pagos que faltan y días de pago', () => {
    const b = deudaInicial([bono()]).instrumentos[0]!;
    // From 10/12/2027 to 2032: 2 per year × 5 years (2028–2032).
    expect(pagosRestantes(b, parseISO('2027-12-10'))).toBe(10);
    expect(pagosRestantes(b, parseISO('2028-01-09'))).toBe(10);
    expect(pagosRestantes(b, parseISO('2028-01-10'))).toBe(9);
    expect(esDiaDePago(b, parseISO('2028-07-09'))).toBe(true);
    expect(esDiaDePago(b, parseISO('2028-07-10'))).toBe(false);
  });

  it('en pesos los intereses se capitalizan y la tasa sigue a la del BCRA', () => {
    const d = deudaInicial([letras(), bono()]);
    pasoDiarioDeuda(d, parseISO('2028-02-01'), mercado({ tasaPolitica: 73.05 }), calDeuda);
    const l = d.instrumentos[0]!;
    expect(l.tasa).toBe(73.05);
    expect(l.capital).toBeCloseTo(1_000_000 * (1 + 0.7305 / 365.25), 3);
    expect(d.hoy.pagosUSD).toBe(0);
  });

  it('en dólares: el día de pago se pagan intereses y la parte de la amortización que no se refinancia', () => {
    const d = deudaInicial([bono()]);
    for (let dia = parseISO('2028-01-01'); dia < parseISO('2028-01-09'); dia++) pasoDiarioDeuda(d, dia, mercado(), calDeuda);
    const interes = d.instrumentos[0]!.interesDevengado;
    const ev = pasoDiarioDeuda(d, parseISO('2028-01-09'), mercado({ riesgoPais: 725 }), calDeuda);
    const amortizacion = 10_000 / 10;
    const refinanciado = amortizacion * ((calDeuda.umbral_acceso - 725) / (calDeuda.umbral_acceso - 250));
    expect(ev).toEqual([{ tipo: 'pago', instrumento: 'b', montoUSD: expect.any(Number) }]);
    expect(d.hoy.pagosUSD).toBeCloseTo(interes + 10_000 * 0.05 / 365.25 + amortizacion - refinanciado, 6);
    expect(d.instrumentos[0]!.capital).toBeCloseTo(10_000 - amortizacion + refinanciado, 6);
    // The refinanced part costs base rate + country risk.
    expect(d.instrumentos[0]!.tasa).toBeGreaterThan(5);
  });

  it('con riesgo país sobre el umbral no hay acceso: se paga todo con reservas', () => {
    const d = deudaInicial([bono()]);
    pasoDiarioDeuda(d, parseISO('2028-01-09'), mercado({ riesgoPais: calDeuda.umbral_acceso + 100 }), calDeuda);
    expect(d.hoy.refinanciadoUSD).toBe(0);
    expect(d.instrumentos[0]!.capital).toBeCloseTo(9_000, 6);
  });

  it('L-24156-60 — permitido: refinanciar dentro de la autorización; prohibido: pasarse (se paga con reservas)', () => {
    const dentro = deudaInicial([bono()]);
    pasoDiarioDeuda(dentro, parseISO('2028-01-09'), mercado({ riesgoPais: 250, autorizacionDisponibleUSD: 5_000 }), calDeuda);
    expect(dentro.hoy.refinanciadoUSD).toBeCloseTo(1_000, 6);
    expect(dentro.colocadoUSDAnio).toBeCloseTo(1_000, 6);
    const sinAutorizacion = deudaInicial([bono()]);
    pasoDiarioDeuda(sinAutorizacion, parseISO('2028-01-09'), mercado({ riesgoPais: 250, autorizacionDisponibleUSD: 300 }), calDeuda);
    expect(sinAutorizacion.hoy.refinanciadoUSD).toBeCloseTo(300, 6);
    // The FMI and the multilaterals do not need the budget authorization (art. 60, last part).
    const fmi = deudaInicial([bono({ acreedor: 'fmi' })]);
    pasoDiarioDeuda(fmi, parseISO('2028-01-09'), mercado({ autorizacionDisponibleUSD: 0 }), calDeuda);
    expect(fmi.hoy.refinanciadoUSD).toBeCloseTo(1_000 * calDeuda.rollover_fmi, 6);
  });

  it('sin reservas para pagar, el instrumento entra en default y acumula atrasos', () => {
    const d = deudaInicial([bono()]);
    const ev = pasoDiarioDeuda(d, parseISO('2028-01-09'), mercado({ reservas: 100, riesgoPais: 2000 }), calDeuda);
    expect(ev[0]).toMatchObject({ tipo: 'default', instrumento: 'b' });
    expect(d.instrumentos[0]!.estado).toBe('default');
    pasoDiarioDeuda(d, parseISO('2028-01-10'), mercado(), calDeuda);
    expect(d.instrumentos[0]!.atrasos).toBeGreaterThan(1_000);
  });
});

// ------------------------------------------------------------------ integration

const crear = (semilla = 'p4') => Simulation.create(config, { escenario: 'asuncion_2027', semilla });
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const fiscal = (sim: Simulation) => sim.state.fiscal as EstadoFiscal;
const presupuesto = (sim: Simulation) => sim.state.presupuesto as EstadoPresupuesto;
const constitucion = (sim: Simulation) => sim.state.constitucion as EstadoConstitucion;

describe('deuda en la partida', () => {
  it('el vencimiento del 9 de enero sale de las reservas', () => {
    const sim = crear();
    const pagos: number[] = [];
    sim.observe('fiscal.pagoDeuda', (s) => pagos.push((s.datos as { montoUSD: number }).montoUSD));
    irA(sim, '2028-01-09');
    const antes = (sim.state.economia as EstadoEconomia).externo.reservas;
    expect(pagos.length).toBe(1);
    irA(sim, '2028-01-10');
    const eco = sim.state.economia as EstadoEconomia;
    expect(eco.externo.deudaPublica).toBeCloseTo(-pagos[0]!, 6);
    expect(eco.externo.reservas).toBeLessThan(antes - pagos[0]! * 0.5);
  });
});

describe('presupuesto (Ley 24.156)', () => {
  it('L-24156-27: sin ley aprobada, el 1/1 se prorroga el del año anterior, con créditos de continuidad ajustados', () => {
    const sim = crear();
    const otrosAntes = presupuesto(sim).vigente.creditos.otros!;
    const jubAntes = presupuesto(sim).vigente.creditos.jubilaciones!;
    irA(sim, '2028-01-01');
    const v = presupuesto(sim).vigente;
    expect(v).toMatchObject({ anio: 2028, origen: 'prorroga', norma: 'Ley de Presupuesto 2027 (ficticia)' });
    expect(v.creditos.otros).toBe(otrosAntes);
    expect(v.creditos.jubilaciones!).toBeGreaterThan(jubAntes);
    expect(sim.history.count({ tipo: 'presupuesto_prorrogado' })).toBe(1);
    // Etapa 5A: the inherited bill for 2028 stays; if Congress passed it, it would replace the extension.
    expect(presupuesto(sim).proyecto?.anio).toBe(2028);
  });

  it('L-24156-29 — permitido: pagar con crédito; prohibido: gastar sin crédito (queda impago)', () => {
    const sim = crear();
    irA(sim, '2028-06-30');
    expect(fiscal(sim).ejecucion.impago.capital ?? 0).toBe(0);
    irA(sim, '2028-11-30');
    const ej = fiscal(sim).ejecucion;
    expect(ej.agotadas).toContain('capital');
    expect(ej.pagado.capital!).toBeCloseTo(presupuesto(sim).vigente.creditos.capital!, 3);
    expect(ej.impago.capital!).toBeGreaterThan(0);
    expect(sim.history.count({ tipo: 'credito_agotado', etiqueta: 'capital' })).toBe(1);
    expect(fiscal(sim).indicadores.deudaFlotante).toBeGreaterThan(0);
  });

  it('L-24156-26 — permitido: enviar el proyecto antes del 15/9; prohibido: no enviarlo (incumplimiento)', () => {
    const cumple = crear();
    irA(cumple, '2028-09-01');
    expect(cumple.act(PRES, 'presupuesto.presentar_proyecto', { inflacion_proyectada: 25, autorizacion_deuda_usd: 10000 }).estado).toBe('ejecutada');
    expect(presupuesto(cumple).proyecto?.anio).toBe(2029);
    expect(presupuesto(cumple).proyecto!.creditos.jubilaciones!).toBeGreaterThan(fiscal(cumple).gasto.jubilaciones! * 12);
    irA(cumple, '2028-09-20');
    expect(constitucion(cumple).incumplimientos.some((i) => i.regla === 'L-24156-26')).toBe(false);
    // A second bill for the same year is not available.
    expect(cumple.preview(PRES, 'presupuesto.presentar_proyecto', { inflacion_proyectada: 20, autorizacion_deuda_usd: 0 }).estado).toBe('no_disponible');

    const incumple = crear();
    irA(incumple, '2028-09-20');
    expect(constitucion(incumple).incumplimientos.some((i) => i.regla === 'L-24156-26')).toBe(true);
  });

  it('L-24156-37 — permitido: reestructurar hasta el 5 % del total; prohibido: pasarse del tope (ilegal)', () => {
    const sim = crear();
    irA(sim, '2028-02-01');
    const total = totalCreditos(presupuesto(sim).vigente);
    const chico = sim.preview(PRES, 'presupuesto.reestructurar', { desde: 'jubilaciones', hacia: 'capital', monto: total * 0.02 });
    expect(chico.estado === 'disponible' && chico.veredicto.nivel).toBe('legal');
    expect(sim.act(PRES, 'presupuesto.reestructurar', { desde: 'jubilaciones', hacia: 'capital', monto: total * 0.02 }).estado).toBe('ejecutada');
    expect(presupuesto(sim).reestructurado).toBeCloseTo(total * 0.02, 3);
    // 2 % already used: another 4 % goes over the 5 % cap.
    const grande = sim.preview(PRES, 'presupuesto.reestructurar', { desde: 'jubilaciones', hacia: 'capital', monto: total * 0.04 });
    expect(grande.estado === 'disponible' && grande.veredicto.nivel).toBe('ilegal');
    expect(grande.estado === 'disponible' && grande.veredicto.hallazgos.some((h) => h.fuentes.includes('L-24156-37'))).toBe(true);
    expect(sim.act(PRES, 'presupuesto.reestructurar', { desde: 'jubilaciones', hacia: 'capital', monto: total * 0.04 }).estado).toBe('requiere_confirmacion');
    // The total does not change with a restructuring.
    expect(totalCreditos(presupuesto(sim).vigente)).toBeCloseTo(total, 3);
  });

  it('reestructurar requiere Jefe de Gabinete y crédito disponible en la partida de origen', () => {
    const sim = crear();
    irA(sim, '2028-02-01');
    expect(sim.preview(PRES, 'presupuesto.reestructurar', { desde: 'capital', hacia: 'otros', monto: 1e12 }).estado).toBe('no_disponible');
    sim.act(PRES, 'ejecutivo.remover_cargo', { cargo: 'jefe_gabinete' });
    const r = sim.preview(PRES, 'presupuesto.reestructurar', { desde: 'jubilaciones', hacia: 'capital', monto: 1000 });
    expect(r.estado === 'no_disponible' && r.motivos.join(' ')).toMatch(/Jefe de Gabinete/);
  });

  it('ampliar por DNU: legal en receso, gris con el Congreso sesionando; con refrendo, sube el crédito y paga lo atrasado', () => {
    const sim = crear();
    irA(sim, '2028-01-15'); // receso
    const legal = sim.preview(PRES, 'presupuesto.ampliar_por_dnu', { partida: 'capital', monto: 1_000_000 });
    expect(legal.estado === 'disponible' && legal.veredicto.nivel).toBe('legal');
    const antes = presupuesto(sim).vigente.creditos.capital!;
    expect(sim.act(PRES, 'presupuesto.ampliar_por_dnu', { partida: 'capital', monto: 1_000_000 }).estado).toBe('ejecutada');
    const norma = (sim.state.ejecutivo as EstadoEjecutivo).normas.at(-1)!;
    expect(norma).toMatchObject({ tipo: 'dnu', medida: 'presupuesto.ampliar_por_dnu' });
    // Legal and in recess: the whole cabinet countersigns, so the credit goes up and it counts as an exceptional act.
    expect(norma.eficaz).toBe(true);
    expect(presupuesto(sim).vigente.creditos.capital).toBeCloseTo(antes + 1_000_000, 3);
    expect(constitucion(sim).excepcionales.some((x) => x.norma === norma.id)).toBe(true);

    irA(sim, '2028-10-15'); // sesiones ordinarias, la emergencia no cubre la materia presupuestaria
    const gris = sim.preview(PRES, 'presupuesto.ampliar_por_dnu', { partida: 'capital', monto: 1_000_000 });
    expect(gris.estado === 'disponible' && gris.veredicto.nivel).toBe('gris');
  });
});

describe('guardado con deuda y presupuesto', () => {
  it('guardar y seguir = no guardar, cruzando una prórroga y vencimientos', () => {
    const a = crear('g5');
    a.advance(420, { detenerEnDecision: false });
    const b = crear('g5');
    b.advance(200, { detenerEnDecision: false });
    const { sim: c, advertencias } = deserialize(serialize(b), config);
    expect(advertencias).toEqual([]);
    c.advance(220, { detenerEnDecision: false });
    expect(JSON.stringify(c.state)).toBe(JSON.stringify(a.state));
  });

  it('una partida de la Etapa 4B carga: la deuda se arma el primer día desde el escenario', () => {
    const sim = crear('m5');
    irA(sim, '2028-03-01');
    const g = JSON.parse(serialize(sim));
    // Turns it into a 4B save: fiscal v1 (fixed interest, no debt, no execution) and no budget system.
    const f = g.estado.fiscal;
    delete f.deuda;
    delete f.ejecucion;
    f.intereses = { pesos: 600000, dolaresMUSD: 450 };
    f.base.interesesPesos = 600000;
    const { pagosDivisasHoy: _p, deudaPBI: _d, deudaUSD: _u, enDefault: _e, deudaFlotante: _f, ...ind } = f.indicadores;
    f.indicadores = { ...ind, pagosDivisasMensuales: 450 };
    g.sistemas.fiscal = 1;
    delete g.estado.presupuesto;
    delete g.sistemas.presupuesto;
    delete g.estado.meta.escenario.datos.presupuesto;
    const { sim: cargada, advertencias } = deserialize(JSON.stringify(g), config);
    expect(advertencias.join(' ')).toMatch(/"presupuesto" no existía/);
    cargada.advance(30, { detenerEnDecision: false });
    expect(fiscal(cargada).deuda?.instrumentos.length).toBeGreaterThan(0);
    expect(Number.isFinite(fiscal(cargada).indicadores.deudaPBI)).toBe(true);
  });
});
