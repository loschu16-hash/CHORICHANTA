/**
 * Etapa 4E: productive sectors, banks, trade by partner and expropriation.
 * Pure functions for the relations; the real scenario for the links and the
 * constitutional rule (CN-017, allowed and forbidden case).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  deserialize, estadoInicialEconomia, estadoInicialSectores, parseISO, pasoDiario, pasoDiarioSectores, serialize, Simulation, sistemasDelJuego,
  type Calibracion, type CalibracionSectores, type ContentBundle, type DatosEconomia, type DatosSectores, type Entradas, type EstadoConstitucion,
  type EstadoEconomia, type EstadoEjecutivo, type EstadoExterior, type EstadoFiscal, type EstadoSectores, type Scenario, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
let calS: CalibracionSectores;
let calE: Calibracion;
let esc: Scenario;
const PRES = 'martin_echeverry';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
  calS = bundle['sectores.calibracion'] as CalibracionSectores;
  calE = bundle['economia.calibracion'] as Calibracion;
  esc = (bundle['nucleo.escenarios'] as Scenario[]).find((s) => s.id === 'asuncion_2027')!;
});

const SIN = { cosechaGruesa: false, cosechaFina: false, invierno: false, paritarias: false };
const economia = () => estadoInicialEconomia(esc.datos.economia as DatosEconomia, calE, SIN);
const relaciones0 = () =>
  Object.fromEntries(Object.entries((esc.datos.exterior as { entidades: Record<string, { relacion: number }> }).entidades).map(([k, v]) => [k, v.relacion]));
const sectores = (eco = economia()) => estadoInicialSectores(esc.datos.sectores as DatosSectores, calS, eco, relaciones0());
const correr = (s: EstadoSectores, eco: EstadoEconomia, dias: number, rel = relaciones0()) => {
  const eventos = [];
  for (let i = 0; i < dias; i++) eventos.push(...pasoDiarioSectores(s, calS, eco, rel));
  return eventos;
};

describe('sectores productivos', () => {
  it('el promedio ponderado de los sectores es el EMAE', () => {
    const eco = economia();
    eco.actividad.emae = 104;
    eco.cambio.tcr = 112;
    const s = sectores(eco);
    correr(s, eco, 30);
    const p = (esc.datos.sectores as DatosSectores).participacion;
    const promedio = Object.entries(p).reduce((acc, [k, w]) => acc + w * s.indices[k]!, 0);
    expect(promedio).toBeCloseTo(104, 6);
  });

  it('un tipo de cambio real alto favorece al agro y la energía frente al comercio', () => {
    const base = economia();
    const sBase = sectores(base);
    correr(sBase, base, 10);
    const caro = economia();
    caro.cambio.tcr = 125;
    const sCaro = sectores(caro);
    correr(sCaro, caro, 10);
    expect(sCaro.indices.agro! / sCaro.indices.comercio!).toBeGreaterThan(sBase.indices.agro! / sBase.indices.comercio!);
    expect(sCaro.indices.energia_mineria!).toBeGreaterThan(sBase.indices.energia_mineria!);
  });

  it('una tasa real alta castiga a la construcción más que a los servicios', () => {
    // The sectors are built on the starting economy; then the real rate goes up.
    const eco = economia();
    const s = sectores(eco);
    eco.monetario.tasaReal += 3;
    correr(s, eco, 10);
    expect(s.indices.construccion!).toBeLessThan(97);
    expect(s.indices.construccion!).toBeLessThan(s.indices.servicios!);
  });

  it('las regiones con recursos naturales sienten más el precio de las materias primas (regalías)', () => {
    const eco = economia();
    eco.externo.terminosIntercambio = 1.3;
    const s = sectores(eco);
    correr(s, eco, 5);
    expect(s.regiones.patagonia!).toBeGreaterThan(s.regiones.metropolitana!);
  });
});

describe('sistema bancario', () => {
  it('con confianza baja se retiran depósitos en dólares y se van reservas; bajo el umbral, corrida', () => {
    const eco = economia();
    eco.mercado.confianza = calS.bancos.umbral_corrida - 5;
    const s = sectores(eco);
    const depositos = s.bancos.depositosUSD;
    const eventos = correr(s, eco, 30);
    expect(eventos).toEqual([{ tipo: 'corrida_inicia' }]);
    expect(s.bancos.enCorrida).toBe(true);
    expect(s.bancos.depositosUSD).toBeLessThan(depositos * 0.95);
    expect(s.bancos.encajesHoy).toBeLessThan(0);
    eco.mercado.confianza = 60;
    expect(correr(s, eco, 1)).toEqual([{ tipo: 'corrida_termina' }]);
  });

  it('una tasa real más alta atrae depósitos en pesos pero encarece el crédito', () => {
    const base = economia();
    const sBase = sectores(base);
    correr(sBase, base, 200);
    const dura = economia();
    const sDura = sectores(dura);
    dura.monetario.tasaReal += 2;
    correr(sDura, dura, 200);
    expect(sDura.bancos.depositosPesos).toBeGreaterThan(sBase.bancos.depositosPesos);
    expect(sDura.bancos.creditoReal).toBeLessThan(sBase.bancos.creditoReal);
    expect(sDura.bancos.factorInversion).toBeLessThan(sBase.bancos.factorInversion);
  });

  it('la economía siente al crédito, a los encajes y a los socios (modelo puro)', () => {
    const ent = (sectorial: Entradas['sectorial']): Entradas => ({
      legitimidad: 65, gobernabilidad: 40, ipcPublicado: null, periodos: SIN,
      fiscal: { gastoRealIndice: null, emisionMensual: 0, pagosDivisasHoy: 0, resultadoPrimarioPBI: null, deudaPBI: null, enDefault: false, precioExportador: 1 },
      sectorial,
      factores: { presionInflacionaria: 0, impulsoConsumo: 0, impulsoInversion: 0, confianza: 0, emision: 0, flujoFinanciero: 0, gastoPublico: 0, produccion: 0, exportaciones: 0 },
    });
    const neutro = { factorConsumo: 1, factorInversion: 1, factorSocios: 1, encajesHoy: 0 };
    const a = economia();
    pasoDiario(a, calE, ent(neutro), () => 0);
    const b = economia();
    pasoDiario(b, calE, ent({ ...neutro, encajesHoy: -500 }), () => 0);
    expect(b.externo.reservas).toBeCloseTo(a.externo.reservas - 500, 3);
    const c = economia();
    for (let i = 0; i < 90; i++) pasoDiario(c, calE, ent({ factorConsumo: 1.1, factorInversion: 1.2, factorSocios: 1.1, encajesHoy: 0 }), () => 0);
    const d = economia();
    for (let i = 0; i < 90; i++) pasoDiario(d, calE, ent(neutro), () => 0);
    expect(c.actividad.consumo).toBeGreaterThan(d.actividad.consumo);
    expect(c.actividad.inversion).toBeGreaterThan(d.actividad.inversion);
    expect(c.externo.exportaciones).toBeGreaterThan(d.externo.exportaciones);
  });
});

describe('comercio por socio (conectado con exterior)', () => {
  it('mejorar la relación con un socio sube lo que le vendemos', () => {
    const eco = economia();
    const s = sectores(eco);
    const rel = { ...relaciones0(), brasil: relaciones0().brasil! + 40 };
    correr(s, eco, 1, rel);
    expect(s.comercio.factorSocios).toBeCloseTo(1 + 0.16 * calS.comercio.relacion * 0.4, 6);
    const exportacionesBrasil = s.comercio.exportaciones.brasil!;
    correr(s, eco, 1);
    expect(exportacionesBrasil).toBeGreaterThan(s.comercio.exportaciones.brasil!);
  });
});

describe('expropiación (CN-017)', () => {
  const crear = () => Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'e5' });
  const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
  const sect = (sim: Simulation) => sim.state.sectores as EstadoSectores;

  it('prohibido: por decreto es inconstitucional y el ministro no firma; permitido: por ley', () => {
    const sim = crear();
    irA(sim, '2028-01-15');
    // Etapa 5A: by law it is legal (its full cycle is tested in etapa5a.test.ts).
    const porLey = sim.preview(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'ley' });
    expect(porLey.estado === 'disponible' && porLey.veredicto.nivel).toBe('legal');
    const r = sim.preview(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'decreto' });
    expect(r.estado === 'disponible' && r.veredicto.nivel).toBe('inconstitucional');
    expect(r.estado === 'disponible' && r.veredicto.hallazgos.some((h) => h.fuentes.includes('CN-017'))).toBe(true);
    sim.act(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'decreto' }, { aceptarRiesgo: true });
    expect((sim.state.ejecutivo as EstadoEjecutivo).normas.at(-1)).toMatchObject({ eficaz: false, negativas: ['lucas_bergman'] });
    expect(sect(sim).empresas.petrolera_austral!.estatizada).toBeNull();
    expect((sim.state.constitucion as EstadoConstitucion).violaciones.some((v) => v.reglas.includes('CN-017'))).toBe(true);
  });

  it('si se aplica, la empresa pasa al Estado, cae la confianza y se enfría la relación con el país del accionista', () => {
    const sim = crear();
    irA(sim, '2028-01-15');
    const relacion = (sim.state.exterior as EstadoExterior).entidades.espana!.relacion;
    // Without a minister of Economy, the Chief of Cabinet countersigns (CN art. 100), and in this game he signs.
    sim.act(PRES, 'ejecutivo.remover_cargo', { cargo: 'ministro:economia' });
    sim.act(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'decreto' }, { aceptarRiesgo: true });
    expect((sim.state.ejecutivo as EstadoEjecutivo).normas.at(-1)).toMatchObject({ eficaz: true, refrendos: ['ignacio_barreiro'] });
    expect(sim.state.nucleo.modificadores.some((m) => m.id === 'sectores.expropiacion.petrolera_austral' && m.valor < 0)).toBe(true);
    expect(sim.history.count({ tipo: 'expropiacion', etiqueta: 'petrolera_austral' })).toBe(1);
    expect(sect(sim).empresas.petrolera_austral).toMatchObject({ accionista: 'estado', estatizada: sim.today });
    expect((sim.state.exterior as EstadoExterior).entidades.espana!.relacion).toBe(relacion - 25);
    expect(sim.preview(PRES, 'sectores.expropiar', { empresa: 'petrolera_austral', instrumento: 'decreto' }).estado).toBe('no_disponible');
  });
});

describe('integración y guardado', () => {
  it('el Tesoro cobra recursos propios provinciales según la mezcla sectorial de la región', () => {
    const sim = Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'r5' });
    sim.advance(120, { detenerEnDecision: false });
    const s = sim.state.sectores as EstadoSectores;
    const f = sim.state.fiscal as EstadoFiscal;
    const eco = sim.state.economia as EstadoEconomia;
    const nqn = f.provincias.neuquen!;
    const base = f.base.provincias.neuquen!.propios;
    // The Treasury runs before the sectors within the day: it uses yesterday's regional factor.
    const esperado = base * (eco.precios.nivel / 100) * (eco.actividad.emae / 100) * s.regiones.patagonia!;
    expect(Math.abs(nqn.recursosPropios / esperado - 1)).toBeLessThan(0.002);
    expect(s.regiones.patagonia).not.toBe(1);
  });

  it('una partida de la Etapa 4D carga: el sistema de sectores se suma desde el contenido actual', () => {
    const sim = Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'm7' });
    sim.advance(60, { detenerEnDecision: false });
    const g = JSON.parse(serialize(sim));
    delete g.estado.sectores;
    delete g.sistemas.sectores;
    delete g.estado.meta.escenario.datos.sectores;
    const { sim: cargada, advertencias } = deserialize(JSON.stringify(g), config);
    expect(advertencias.join(' ')).toMatch(/"sectores" no existía/);
    cargada.advance(30, { detenerEnDecision: false });
    expect(Number.isFinite((cargada.state.sectores as EstadoSectores).indices.agro!)).toBe(true);
  });
});
