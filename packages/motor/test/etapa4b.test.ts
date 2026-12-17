/**
 * Etapa 4B: Treasury, automatic coparticipation (Ley 23.548), provincial
 * accounts, ATN with its legality check, and the fiscal component of
 * governability. Pure functions where possible; integration with the real
 * scenario for the action, the check and the links between systems.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  cierreMensualFiscal, deserialize, esquemaCoparticipacion, estadoInicialEconomia, estadoInicialFiscal, formatISO, parseISO,
  participaciones, parteNacion, pasoDiarioFiscal, serialize, Simulation, sistemasDelJuego,
  type Calibracion, type CalibracionFiscal, type ContentBundle, type DatosCoparticipacion, type DatosEconomia, type DatosFiscal,
  type DatosJurisdicciones, type EstadoActores, type EstadoConstitucion, type EstadoEconomia, type EstadoEjecutivo,
  type EstadoFiscal, type EstadoInformacion, type Scenario, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

let bundle: ContentBundle;
let config: SimulationConfig;
let copa: DatosCoparticipacion;
let calF: CalibracionFiscal;
let datosF: DatosFiscal;
let eco0: () => EstadoEconomia;
const PRES = 'martin_echeverry';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = carga.bundle;
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
  copa = bundle['fiscal.coparticipacion'] as DatosCoparticipacion;
  calF = bundle['fiscal.calibracion'] as CalibracionFiscal;
  const esc = (bundle['nucleo.escenarios'] as Scenario[]).find((s) => s.id === 'asuncion_2027')!;
  datosF = esc.datos.fiscal as DatosFiscal;
  const sin = { cosechaGruesa: false, cosechaFina: false, invierno: false, paritarias: false };
  eco0 = () => estadoInicialEconomia(esc.datos.economia as DatosEconomia, bundle['economia.calibracion'] as Calibracion, sin);
});

const jurisdicciones = () => (bundle['provincias.jurisdicciones'] as DatosJurisdicciones).jurisdicciones;
const nuevoFiscal = (eco = eco0()) => estadoInicialFiscal(datosF, calF, copa, eco, jurisdicciones(), 2027);
/** Without a budget (no credit limit) and on a day without debt payments. */
const SIN = { invierno: false, ipcPublicado: null, hoy: parseISO('2027-12-11'), creditos: null, autorizacionDeudaUSD: null, pisoRiesgo: 250, factorRegional: null };

describe('coparticipación: Ley 23.548 (datos verificados)', () => {
  it('carga los porcentajes de los arts. 3 y 4 y el esquema rechaza un reparto que no suma', () => {
    expect(copa.primaria).toEqual({ nacion: 42.34, provincias: 54.66, recupero_nivel_relativo: 2, fondo_atn: 1 });
    expect(copa.secundaria.buenos_aires).toBe(19.93);
    expect(copa.secundaria.santa_cruz).toBe(1.38);
    expect(copa.recupero.buenos_aires).toBe(1.5701);
    const esquema = esquemaCoparticipacion();
    expect(esquema.safeParse(copa).success).toBe(true);
    expect(esquema.safeParse({ ...copa, secundaria: { ...copa.secundaria, cordoba: 10 } }).success).toBe(false);
    expect(esquema.safeParse({ ...copa, primaria: { ...copa.primaria, nacion: 45 } }).success).toBe(false);
  });

  it('todas las jurisdicciones cobran y el reparto cierra: provincias + Nación + ATN = 100 %', () => {
    const s = participaciones(copa);
    expect(Object.keys(s).sort()).toEqual(jurisdicciones().map((j) => j.id).sort());
    const total = Object.values(s).reduce((a, b) => a + b, 0) + parteNacion(copa) + copa.primaria.fondo_atn / 100;
    expect(total).toBeCloseTo(1, 10);
    // Buenos Aires: 19,93 % of the 54,66 % plus its 1,5701 % of "recupero".
    expect(s.buenos_aires).toBeCloseTo(0.5466 * 0.1993 + 0.015701, 10);
  });

  it('la transferencia es diaria y automática, en la proporción exacta de la ley', () => {
    const f = nuevoFiscal();
    const fondo = f.fondoAtn;
    const t = pasoDiarioFiscal(f, calF, copa, eco0(), SIN).transferencias;
    const masa = f.hoy.coparticipable;
    expect(masa).toBeGreaterThan(0);
    for (const [id, share] of Object.entries(participaciones(copa))) expect(t[id]).toBeCloseTo(masa * share, 6);
    expect(f.fondoAtn - fondo).toBeCloseTo(masa * 0.01, 6);
    expect(f.provincias.cordoba!.mes.coparticipacion).toBeCloseTo(t.cordoba!, 6);
  });
});

describe('Tesoro: la recaudación y el gasto siguen a la economía', () => {
  it('más precios y actividad, más recaudación; más exportaciones, más retenciones', () => {
    const base = nuevoFiscal();
    pasoDiarioFiscal(base, calF, copa, eco0(), SIN);
    const eco = eco0();
    eco.precios.nivel = 110;
    eco.actividad.emae = 103;
    eco.externo.exportaciones *= 1.2;
    const mas = nuevoFiscal();
    pasoDiarioFiscal(mas, calF, copa, eco, SIN);
    expect(mas.recaudacion.iva!).toBeGreaterThan(base.recaudacion.iva! * 1.1);
    // Income tax is more elastic to the cycle than VAT.
    expect(mas.recaudacion.ganancias! / base.recaudacion.ganancias!).toBeGreaterThan(mas.recaudacion.iva! / base.recaudacion.iva!);
    expect(mas.recaudacion.derechos_exportacion!).toBeCloseTo(base.recaudacion.derechos_exportacion! * 1.2, 3);
  });

  it('efecto Olivera-Tanzi: una inflación más alta licúa la recaudación real', () => {
    const base = nuevoFiscal();
    pasoDiarioFiscal(base, calF, copa, eco0(), SIN);
    const eco = eco0();
    eco.precios.inflacionMensual = 12;
    const alta = nuevoFiscal();
    pasoDiarioFiscal(alta, calF, copa, eco, SIN);
    expect(alta.recaudacion.iva!).toBeLessThan(base.recaudacion.iva!);
    expect(alta.recaudacion.derechos_exportacion!).toBeCloseTo(base.recaudacion.derechos_exportacion!, 6);
  });

  it('las jubilaciones se actualizan cada mes por el IPC PUBLICADO; los subsidios siguen al dólar', () => {
    const f = nuevoFiscal();
    const jub = f.gasto.jubilaciones!;
    cierreMensualFiscal(f, calF, eco0(), { ...SIN, ipcPublicado: 3 }, parseISO('2028-01-01'));
    expect(f.gasto.jubilaciones!).toBeCloseTo(jub * 1.03, 6);
    const eco = eco0();
    eco.cambio.oficial *= 1.5;
    pasoDiarioFiscal(f, calF, copa, eco, { ...SIN, invierno: true, ipcPublicado: 3 });
    expect(f.gasto.subsidios!).toBeCloseTo(datosF.gasto_mensual.subsidios! * 1.5 * (1 + calF.coeficientes.subsidios_invierno), 3);
  });

  it('un déficit se financia con emisión según la política, o con deuda en pesos', () => {
    const conDeficit = (financiamientoBcra: number) => {
      const f = nuevoFiscal();
      f.politica.financiamientoBcra = financiamientoBcra;
      f.base.gasto.otros = 10_000_000; // forces a deficit
      pasoDiarioFiscal(f, calF, copa, eco0(), SIN);
      return f;
    };
    const emite = conDeficit(1);
    expect(emite.hoy.resultadoFinanciero).toBeLessThan(0);
    expect(emite.indicadores.emisionMensual).toBeCloseTo(-emite.hoy.resultadoFinanciero * 30.4375, 3);
    expect(emite.financiamiento.deudaPesos).toBeCloseTo(0, 6);
    const deuda = conDeficit(0);
    expect(deuda.indicadores.emisionMensual).toBe(0);
    expect(deuda.financiamiento.deudaPesos).toBeCloseTo(-deuda.hoy.resultadoFinanciero, 6);
    // Printing money and a deficit lower the fiscal capacity.
    expect(emite.indicadores.capacidadFiscal).toBeLessThan(nuevoFiscalTrasUnDia().indicadores.capacidadFiscal);
  });
});

function nuevoFiscalTrasUnDia(): EstadoFiscal {
  const f = nuevoFiscal();
  pasoDiarioFiscal(f, calF, copa, eco0(), SIN);
  return f;
}

describe('integración con la partida', () => {
  const crear = (semilla = 'f4') => Simulation.create(config, { escenario: 'asuncion_2027', semilla });
  const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
  const fiscal = (sim: Simulation) => sim.state.fiscal as EstadoFiscal;

  it('la economía siente al Tesoro: el gasto real mueve la demanda', () => {
    const sim = crear();
    irA(sim, '2027-12-12');
    const eco = sim.state.economia as EstadoEconomia;
    expect(eco.actividad.gasto).toBeCloseTo(fiscal(sim).indicadores.gastoRealIndice, 0);
  });

  it('la gobernabilidad suma la capacidad fiscal (D-026 revisada)', () => {
    const sim = crear();
    irA(sim, '2028-01-31');
    const g = (sim.state.ejecutivo as EstadoEjecutivo).gobernabilidad;
    expect(g.fiscal).toBeCloseTo(fiscal(sim).indicadores.capacidadFiscal, 0);
    expect(g.total).toBeCloseTo(0.35 * g.legislativo + 0.25 * g.territorial + 0.15 * g.gabinete + 0.1 * g.fiscal + 0.15 * g.social, 0);
  });

  it('ATN (L-23548-5) — permitido: provincia en desequilibrio; gris: provincia sin desequilibrio', () => {
    const sim = crear();
    irA(sim, '2027-12-15');
    expect(fiscal(sim).provincias.buenos_aires!.desequilibrio).toBe(true);
    expect(fiscal(sim).provincias.caba!.desequilibrio).toBe(false);

    const legal = sim.preview(PRES, 'fiscal.asignar_atn', { provincia: 'buenos_aires', monto: 50_000 });
    expect(legal.estado === 'disponible' && legal.veredicto.nivel).toBe('legal');
    const gris = sim.preview(PRES, 'fiscal.asignar_atn', { provincia: 'caba', monto: 50_000 });
    expect(gris.estado === 'disponible' && gris.veredicto.nivel).toBe('gris');
    expect(gris.estado === 'disponible' && gris.veredicto.hallazgos.some((h) => h.fuentes.includes('L-23548-5'))).toBe(true);
    // The grey one needs the risk accepted; once done it is recorded as a violation.
    expect(sim.act(PRES, 'fiscal.asignar_atn', { provincia: 'caba', monto: 50_000 }).estado).toBe('requiere_confirmacion');
    const fondo = fiscal(sim).fondoAtn;
    const saldo = fiscal(sim).provincias.caba!.saldo;
    expect(sim.act(PRES, 'fiscal.asignar_atn', { provincia: 'caba', monto: 50_000 }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    expect(fiscal(sim).fondoAtn).toBeCloseTo(fondo - 50_000, 6);
    expect(fiscal(sim).provincias.caba!.saldo).toBeCloseTo(saldo + 50_000, 6);
    expect(fiscal(sim).provincias.caba!.atnAnio).toBe(50_000);
    expect((sim.state.constitucion as EstadoConstitucion).violaciones.some((v) => v.reglas.includes('L-23548-5') && v.nivel === 'gris')).toBe(true);
    expect(sim.history.count({ tipo: 'atn', etiqueta: 'caba' })).toBe(1);
    // The governor remembers who sent the money.
    const gob = (sim.state.provincias as { jurisdicciones: Record<string, { gobernador: string | null }> }).jurisdicciones.caba!.gobernador!;
    expect((sim.state.actores as EstadoActores).personajes[gob]!.relaciones[PRES]!.some((m) => m.texto === 'Le giró ATN')).toBe(true);
  });

  it('ATN no disponible: más que el saldo del fondo, o sin ministro del Interior', () => {
    const sim = crear();
    irA(sim, '2027-12-15');
    const r = sim.preview(PRES, 'fiscal.asignar_atn', { provincia: 'buenos_aires', monto: fiscal(sim).fondoAtn + 1 });
    expect(r.estado).toBe('no_disponible');
    sim.act(PRES, 'ejecutivo.remover_cargo', { cargo: 'ministro:interior' });
    const sinMinistro = sim.preview(PRES, 'fiscal.asignar_atn', { provincia: 'buenos_aires', monto: 1000 });
    expect(sinMinistro.estado === 'no_disponible' && sinMinistro.motivos.join(' ')).toMatch(/Interior/);
  });

  it('ARCA publica la recaudación el primer día hábil del mes siguiente', () => {
    const sim = crear();
    irA(sim, '2028-01-02');
    expect((sim.state.informacion as EstadoInformacion).ultimo.recaudacion).toBeNull();
    irA(sim, '2028-01-03'); // 1/1/2028 es sábado
    const pub = (sim.state.informacion as EstadoInformacion).ultimo.recaudacion!;
    expect(pub.periodo).toBe('2027-12');
    expect(formatISO(pub.dia)).toBe('2028-01-03');
    // A whole month at the starting pace (partial December, extrapolated).
    expect(pub.valores.total).toBeGreaterThan(20_000_000);
    expect(pub.valores.total).toBeLessThan(30_000_000);
  });

  it('una partida de la Etapa 4A carga con migraciones y sigue igual que una nueva', () => {
    const sim = crear('m4');
    irA(sim, '2028-02-10');
    const guardado = JSON.parse(serialize(sim));
    // Turns it into a 4A save: no fiscal system, economy v1 and executive v1.
    delete guardado.estado.fiscal;
    delete guardado.sistemas.fiscal;
    delete guardado.estado.meta.escenario.datos.fiscal;
    delete guardado.estado.economia.externo.deudaPublica;
    delete guardado.estado.ejecutivo.gobernabilidad.fiscal;
    guardado.sistemas.economia = 1;
    guardado.sistemas.ejecutivo = 1;
    const { sim: cargada, advertencias } = deserialize(JSON.stringify(guardado), config);
    expect(advertencias.join(' ')).toMatch(/"fiscal" no existía/);
    cargada.advance(60, { detenerEnDecision: false });
    const eco = cargada.state.economia as EstadoEconomia;
    expect(Number.isFinite(eco.externo.reservas)).toBe(true);
    expect((cargada.state.ejecutivo as EstadoEjecutivo).gobernabilidad.fiscal).toBeGreaterThan(0);
    // The Treasury was anchored to the prices of the moment it was added, not to those of 2027 (revisión de código).
    const jub = (cargada.state.fiscal as EstadoFiscal).gasto.jubilaciones! / datosF.gasto_mensual.jubilaciones!;
    expect(jub).toBeGreaterThan((eco.precios.nivel / 100) * 0.97);
    expect(jub).toBeLessThan((eco.precios.nivel / 100) * 1.05);
  });
});
