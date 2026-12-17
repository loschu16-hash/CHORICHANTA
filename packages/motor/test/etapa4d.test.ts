/**
 * Etapa 4D: economic policy actions. Each new rule has an allowed and a
 * forbidden case; each action is checked for its effect on the economy.
 * Outcomes that depend on the cabinet are deterministic for the seed.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  deserialize, estadoInicialEconomia, parseISO, pasoDiario, serialize, Simulation, sistemasDelJuego,
  type Calibracion, type ContentBundle, type DatosEconomia, type Entradas, type EstadoConstitucion, type EstadoEconomia,
  type EstadoEjecutivo, type EstadoFiscal, type Scenario, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { conPartidosUnidos } from './unidos';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = conPartidosUnidos(carga.bundle);
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

const crear = (semilla = 'd4') => Simulation.create(config, { escenario: 'asuncion_2027', semilla });
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const eco = (sim: Simulation) => sim.state.economia as EstadoEconomia;
const fiscal = (sim: Simulation) => sim.state.fiscal as EstadoFiscal;
const ultimaNorma = (sim: Simulation) => (sim.state.ejecutivo as EstadoEjecutivo).normas.at(-1)!;
const nivel = (sim: Simulation, accion: string, p: unknown) => {
  const r = sim.preview(PRES, accion, p);
  return r.estado === 'disponible' ? r.veredicto.nivel : r.estado;
};

describe('política monetaria y cambiaria', () => {
  it('fijar la tasa y el crawl cambia los instrumentos y deja un hecho', () => {
    const sim = crear();
    irA(sim, '2028-01-05');
    expect(sim.act(PRES, 'economia.fijar_tasa', { tna: 60 }).estado).toBe('ejecutada');
    expect(sim.act(PRES, 'economia.fijar_crawl', { mensual: 1 }).estado).toBe('ejecutada');
    expect(eco(sim).politica).toMatchObject({ tasaPolitica: 60, crawlMensual: 1 });
    const expectativa = eco(sim).precios.expectativa;
    irA(sim, '2028-01-06');
    // The real rate of the day uses the expectation at the start of the day.
    expect(eco(sim).monetario.tasaReal).toBeCloseTo(60 / 12 - expectativa, 6);
    expect(sim.history.count({ tipo: 'politica_monetaria' })).toBe(1);
    // The verdict states the BCRA's autarchy (Ley 24.144 art. 4).
    const r = sim.preview(PRES, 'economia.fijar_tasa', { tna: 80 });
    expect(r.estado === 'disponible' && r.veredicto.hallazgos.some((h) => h.fuentes.includes('L-24144-4'))).toBe(true);
  });

  it('devaluar sube el oficial, deja quieto el paralelo y achica la brecha', () => {
    const sim = crear();
    irA(sim, '2028-01-05');
    const antes = { ...eco(sim).cambio };
    expect(antes.brecha).toBeGreaterThan(10);
    sim.act(PRES, 'economia.devaluar', { porcentaje: 10 });
    expect(eco(sim).cambio.oficial).toBeCloseTo(antes.oficial * 1.1, 6);
    expect(eco(sim).cambio.paralelo).toBeCloseTo(antes.paralelo, 6);
    expect(eco(sim).cambio.brecha).toBeLessThan(antes.brecha);
    // Jumping past the parallel rate closes the gap and drags the parallel rate up with it.
    sim.act(PRES, 'economia.devaluar', { porcentaje: 30 });
    expect(eco(sim).cambio.brecha).toBe(0);
    expect(eco(sim).cambio.paralelo).toBeCloseTo(eco(sim).cambio.oficial, 6);
    expect(sim.history.count({ tipo: 'devaluacion' })).toBe(2);
  });

  it('levantar el cepo libera la demanda reprimida: salen dólares en los meses siguientes', () => {
    const conCepo = crear();
    const sinCepo = crear();
    for (const s of [conCepo, sinCepo]) irA(s, '2028-01-05');
    const reprimida = eco(sinCepo).externo.demandaReprimida;
    expect(reprimida).toBeGreaterThan(15_000);
    expect(sinCepo.act(PRES, 'economia.cepo', { activo: false }).estado).toBe('ejecutada');
    expect(sinCepo.preview(PRES, 'economia.cepo', { activo: false }).estado).toBe('no_disponible');
    for (const s of [conCepo, sinCepo]) irA(s, '2028-04-05');
    expect(eco(sinCepo).externo.demandaReprimida).toBeLessThan(reprimida / 2);
    expect(eco(conCepo).externo.demandaReprimida).toBeGreaterThan(reprimida);
    expect(eco(sinCepo).cambio.brecha).toBeLessThan(eco(conCepo).cambio.brecha);
    expect(eco(sinCepo).externo.reservas).toBeLessThan(eco(conCepo).externo.reservas);
    // Under the cepo it saturates at four months of normal imports, as long as the BCRA has dollars to sell (11B).
    irA(conCepo, '2029-08-05');
    const e = eco(conCepo);
    expect(e.externo.demandaReprimida).toBeLessThanOrEqual((4 * e.base.normaImportaciones * e.actividad.potencial * 1.01) / 100);
  });

  it('las retenciones frenan las exportaciones (modelo puro)', () => {
    const esc = (bundle['nucleo.escenarios'] as Scenario[]).find((s) => s.id === 'asuncion_2027')!;
    const cal = bundle['economia.calibracion'] as Calibracion;
    const sin: Entradas['periodos'] = { cosechaGruesa: false, cosechaFina: false, invierno: false, paritarias: false };
    const correr = (precioExportador: number) => {
      const e = estadoInicialEconomia(esc.datos.economia as DatosEconomia, cal, sin);
      const ent: Entradas = {
        legitimidad: 65, gobernabilidad: 40, ipcPublicado: null, periodos: sin,
        fiscal: { gastoRealIndice: null, emisionMensual: 0, pagosDivisasHoy: 0, resultadoPrimarioPBI: null, deudaPBI: null, enDefault: false, precioExportador },
        sectorial: { factorConsumo: 1, factorInversion: 1, factorSocios: 1, encajesHoy: 0 },
        factores: { presionInflacionaria: 0, impulsoConsumo: 0, impulsoInversion: 0, confianza: 0, emision: 0, flujoFinanciero: 0, gastoPublico: 0, produccion: 0, exportaciones: 0 },
      };
      for (let i = 0; i < 120; i++) pasoDiario(e, cal, ent, () => 0);
      return e.externo.exportaciones;
    };
    expect(correr(0.85)).toBeLessThan(correr(1) * 0.95);
  });
});

describe('controles nuevos (caso permitido y caso prohibido)', () => {
  it('CN-075-1: retenciones por decreto — gris con emergencia delegante; inconstitucional sin ella', () => {
    const conEmergencia = crear();
    irA(conEmergencia, '2028-02-15');
    expect(nivel(conEmergencia, 'fiscal.fijar_retenciones', { alicuota: 12 })).toBe('gris');
    conEmergencia.act(PRES, 'fiscal.fijar_retenciones', { alicuota: 12 }, { aceptarRiesgo: true });
    expect(ultimaNorma(conEmergencia).eficaz).toBe(true);
    expect(fiscal(conEmergencia).politica.retenciones).toBe(12);
    irA(conEmergencia, '2028-02-16');
    expect(fiscal(conEmergencia).indicadores.precioExportador).toBeCloseTo(0.88 / 0.93, 6);

    // The emergency law expires on 31/12/2028: without delegation, it is unconstitutional and the minister refuses.
    const sinEmergencia = crear();
    irA(sinEmergencia, '2029-02-15');
    expect(nivel(sinEmergencia, 'fiscal.fijar_retenciones', { alicuota: 12 })).toBe('inconstitucional');
    sinEmergencia.act(PRES, 'fiscal.fijar_retenciones', { alicuota: 12 }, { aceptarRiesgo: true });
    expect(ultimaNorma(sinEmergencia)).toMatchObject({ eficaz: false, negativas: ['lucas_bergman'] });
    expect(fiscal(sinEmergencia).politica.retenciones).toBe(7);
  });

  it('CN-099-3: un impuesto por DNU es inconstitucional y los ministros no lo firman', () => {
    const sim = crear();
    irA(sim, '2028-01-15');
    expect(nivel(sim, 'fiscal.modificar_tributo_dnu', { tributo: 'ganancias', variacion: 10 })).toBe('inconstitucional');
    const base = fiscal(sim).base.recaudacion.ganancias!;
    sim.act(PRES, 'fiscal.modificar_tributo_dnu', { tributo: 'ganancias', variacion: 10 }, { aceptarRiesgo: true });
    expect(ultimaNorma(sim).eficaz).toBe(false);
    expect(fiscal(sim).base.recaudacion.ganancias).toBe(base);
    expect((sim.state.constitucion as EstadoConstitucion).violaciones.some((v) => v.nivel === 'inconstitucional' && v.reglas.includes('CN-099-3'))).toBe(true);
    // With a signed DNU, the tax's yield changes (the effect, applied directly).
    sim.inyectar([{ op: 'modificar_tributo', tributo: 'ganancias', factor: 1.1 }], { tipo: 'escenario', id: 'test' });
    expect(fiscal(sim).base.recaudacion.ganancias).toBeCloseTo(base * 1.1, 6);
  });

  it('L-27833 — permitido: sin emisión para el Tesoro; prohibido: pedirla (ilegal), y el déficit se monetiza', () => {
    const sim = crear();
    irA(sim, '2028-01-15');
    expect(nivel(sim, 'fiscal.financiar_con_emision', { fraccion: 0 })).toBe('legal');
    expect(nivel(sim, 'fiscal.financiar_con_emision', { fraccion: 0.5 })).toBe('ilegal');
    expect(sim.act(PRES, 'fiscal.financiar_con_emision', { fraccion: 0.5 }).estado).toBe('requiere_confirmacion');
    const excedente = eco(sim).monetario.excedente;
    sim.act(PRES, 'fiscal.financiar_con_emision', { fraccion: 1 }, { aceptarRiesgo: true });
    irA(sim, '2028-03-15');
    expect(fiscal(sim).financiamiento.emision).toBeGreaterThan(0);
    expect(eco(sim).monetario.excedente).toBeGreaterThan(excedente);
  });

  it('L-27612: un programa con el FMI por DNU es ilegal y sin refrendo no tiene eficacia; por ley es legal', () => {
    const sim = crear();
    irA(sim, '2028-01-15');
    // Etapa 5A: the law path exists (its full cycle is tested in etapa5a.test.ts).
    expect(nivel(sim, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' })).toBe('legal');
    expect(nivel(sim, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'dnu' })).toBe('ilegal');
    const capital = fiscal(sim).deuda!.instrumentos.find((i) => i.acreedor === 'fmi')!.capital;
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'dnu' }, { aceptarRiesgo: true });
    expect(ultimaNorma(sim).eficaz).toBe(false);
    expect(fiscal(sim).deuda!.instrumentos.find((i) => i.acreedor === 'fmi')!.capital).toBe(capital);
  });

  it('un desembolso del FMI suma deuda con el Fondo y llega a las reservas', () => {
    const sim = crear();
    irA(sim, '2028-01-15');
    const capital = fiscal(sim).deuda!.instrumentos.find((i) => i.acreedor === 'fmi')!.capital;
    const reservas = eco(sim).externo.reservas;
    sim.inyectar([{ op: 'desembolso_fmi', monto: 10000 }], { tipo: 'escenario', id: 'test' });
    irA(sim, '2028-01-17');
    expect(fiscal(sim).deuda!.instrumentos.find((i) => i.acreedor === 'fmi')!.capital).toBeCloseTo(capital + 10000, 3);
    expect(eco(sim).externo.reservas).toBeGreaterThan(reservas + 9000);
  });
});

describe('reestructuración de la deuda', () => {
  it('sin default no se puede; en default, la quita baja el capital y se sale del default', () => {
    const sim = crear();
    irA(sim, '2028-01-15');
    expect(sim.preview(PRES, 'fiscal.reestructurar_deuda', { quita: 30 }).estado).toBe('no_disponible');
    // TEST setup: the private bonds in default, as a payment without reserves would leave them.
    const bonos = fiscal(sim).deuda!.instrumentos.find((i) => i.id === 'bonos_usd')!;
    bonos.estado = 'default';
    bonos.atrasos = 5_000;
    sim.inyectar([{ op: 'modificador', id: 'fiscal.default.bonos_usd', clave: 'economia.confianza', valor: -25 }], { tipo: 'escenario', id: 'test' });
    const deuda = bonos.capital + bonos.atrasos;
    expect(sim.act(PRES, 'fiscal.reestructurar_deuda', { quita: 30 }).estado).toBe('ejecutada');
    expect(ultimaNorma(sim).eficaz).toBe(true);
    expect(bonos).toMatchObject({ estado: 'normal', atrasos: 0 });
    expect(bonos.capital).toBeCloseTo(deuda * 0.7, 3);
    expect(sim.state.nucleo.modificadores.some((m) => m.id === 'fiscal.default.bonos_usd')).toBe(false);
    irA(sim, '2028-01-16');
    expect(fiscal(sim).indicadores.enDefault).toBe(0);
    expect(sim.history.count({ tipo: 'reestructuracion_deuda' })).toBe(1);
  });
});

describe('guardado', () => {
  it('una partida de la Etapa 4C carga con las migraciones de economía y fiscal', () => {
    const sim = crear('m6');
    irA(sim, '2028-03-01');
    const g = JSON.parse(serialize(sim));
    delete g.estado.economia.externo.demandaReprimida;
    g.sistemas.economia = 2;
    delete g.estado.fiscal.base.retenciones;
    delete g.estado.fiscal.indicadores.precioExportador;
    delete g.estado.fiscal.deuda.desembolsosPendientesUSD;
    g.sistemas.fiscal = 2;
    const { sim: cargada } = deserialize(JSON.stringify(g), config);
    expect(eco(cargada).externo.demandaReprimida).toBe(0);
    cargada.advance(30, { detenerEnDecision: false });
    expect(Number.isFinite(eco(cargada).externo.reservas)).toBe(true);
    expect(fiscal(cargada).indicadores.precioExportador).toBeCloseTo(1, 6);
  });
});
