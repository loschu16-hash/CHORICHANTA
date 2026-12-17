/** Etapa 11: balance. What the mass simulations of 11A found, so that it does not come back (D-082 to D-084). */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  conNucleoDuro, deserialize, estadoInicialEconomia, parseISO, pasoDiario, presionCambiaria, serialize, Simulation, sistemasDelJuego, toYMD,
  type Calibracion, type ContentBundle, type DatosEconomia, type Entradas, type EstadoEconomia, type EstadoEjecutivo, type EstadoMedios, type EstadoPresupuesto, type EstadoSociedad, type SaveFile, type Scenario,
  type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { ESTILOS } from '../../../tools/lib/estilos';
import { jugar } from '../../../tools/lib/partida';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

const PRES = 'martin_echeverry';
let bundle: ContentBundle;
let config: SimulationConfig;
let cal: Calibracion;
beforeAll(async () => {
  bundle = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
  cal = bundle['economia.calibracion'] as Calibracion;
});
const crear = (semilla = 'b11', ia = false) => {
  const sim = Simulation.create(config, { escenario: 'asuncion_2027', semilla });
  if (ia) sim.state.nucleo.actores[PRES]!.controlador = 'ia';
  return sim;
};
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const eco = (sim: Simulation) => sim.state.economia as EstadoEconomia;

const SIN: Entradas['periodos'] = { cosechaGruesa: false, cosechaFina: false, invierno: false, paritarias: false };
const puro = () => estadoInicialEconomia((bundle['nucleo.escenarios'] as Scenario[])[0]!.datos.economia as DatosEconomia, cal, SIN);
const entradas = (ipc: number | null = null): Entradas => ({
  legitimidad: 65, gobernabilidad: 40, ipcPublicado: ipc, periodos: SIN,
  fiscal: { gastoRealIndice: null, emisionMensual: 0, pagosDivisasHoy: 0, resultadoPrimarioPBI: null, deudaPBI: null, enDefault: false, precioExportador: 1 },
  sectorial: { factorConsumo: 1, factorInversion: 1, factorSocios: 1, encajesHoy: 0 },
  factores: { presionInflacionaria: 0, impulsoConsumo: 0, impulsoInversion: 0, confianza: 0, emision: 0, flujoFinanciero: 0, gastoPublico: 0, produccion: 0, exportaciones: 0 },
});

describe('corrida cambiaria (modelo puro)', () => {
  it('con reservas no hay presión; sin ellas, crece con la salida de dólares', () => {
    const e = puro();
    expect(presionCambiaria(e, cal)).toBe(0);
    e.externo.reservas = cal.flujos.reservas_piso;
    e.externo.flujoFinanciero = -5000;
    const maxima = presionCambiaria(e, cal);
    expect(maxima).toBeGreaterThan(10);
    e.externo.flujoFinanciero = 9000;
    expect(presionCambiaria(e, cal)).toBeLessThan(maxima);
    e.externo.flujoFinanciero = -5000;
    e.politica.cepo = false;
    expect(presionCambiaria(e, cal)).toBeGreaterThan(maxima);
  });
  it('se apaga sola cuando el peso queda barato', () => {
    const e = puro();
    e.externo.reservas = cal.flujos.reservas_piso;
    e.externo.flujoFinanciero = -5000;
    e.cambio.atraso = -cal.corrida.desahogo;
    expect(presionCambiaria(e, cal)).toBe(0);
  });
  it('atrasar el dólar ya no es gratis: sin reservas, el oficial se escapa y arrastra a los precios', () => {
    const conDolares = puro();
    const sinDolares = puro();
    sinDolares.externo.reservas = 1200;
    for (const e of [conDolares, sinDolares]) {
      e.politica.crawlMensual = 0;
      for (let i = 0; i < 120; i++) {
        if (e === sinDolares) e.externo.reservas = Math.min(e.externo.reservas, 1200);
        pasoDiario(e, cal, entradas(), () => 0);
      }
    }
    expect(conDolares.cambio.oficial).toBeCloseTo(conDolares.base.oficialInicial, 6);
    expect(sinDolares.cambio.oficial).toBeGreaterThan(conDolares.cambio.oficial * 1.1);
    expect(sinDolares.precios.nivel).toBeGreaterThan(conDolares.precios.nivel);
  });
});

describe('nada se va de escala', () => {
  it('con inflación alta los salarios la siguen; con baja, pierden un poco', () => {
    const real = (ipc: number) => {
      const e = puro();
      for (let i = 0; i < 180; i++) {
        e.precios.inflacionMensual = ipc;
        pasoDiario(e, cal, entradas(ipc), () => 0);
      }
      return e.trabajo.salarioReal;
    };
    expect(real(2)).toBeLessThan(100);
    expect(real(15)).toBeGreaterThan(85);
  });
  it('una depresión tiene fondo: la actividad no cae más de un tercio', () => {
    const e = puro();
    for (let i = 0; i < 720; i++) {
      e.mercado.confianza = 0;
      e.trabajo.salarioReal = 55;
      e.trabajo.salarioNominal = (55 * e.precios.nivel) / 100;
      pasoDiario(e, cal, entradas(), () => 0);
    }
    expect(e.actividad.emae).toBeGreaterThan(66);
    expect(e.actividad.emae).toBeLessThan(95);
  });
  it('el núcleo duro: nadie baja del piso, y por encima del umbral no cambia nada', () => {
    const n = { piso: 14, desde: 32 };
    expect([-20, 0, 16, 32, 50, 120].map((x) => conNucleoDuro(n, x))).toEqual([14, 14, 23, 32, 50, 98]);
  });
});

describe('la corrida en la partida', () => {
  it('sale en los diarios, se recuerda, cuenta como devaluación y después se calma', () => {
    const sim = crear();
    irA(sim, '2028-03-01');
    const avisos: string[] = [];
    sim.observe('economia.corrida', (s) => void avisos.push((s.datos as { evento: string }).evento));
    for (let i = 0; i < 60 && avisos.length === 0; i++) {
      eco(sim).externo.reservas = 1000;
      sim.advance(1, { detenerEnDecision: false });
    }
    expect(avisos).toEqual(['empieza']);
    expect(sim.history.last({ tipo: 'devaluacion' })!.datos).toMatchObject({ corrida: true });
    expect((sim.state.sociedad as EstadoSociedad).impactos.some((x) => x.evento === 'corrida_cambiaria')).toBe(true);
    sim.advance(3, { detenerEnDecision: false });
    expect((sim.state.medios as EstadoMedios).noticias.some((n) => n.tipo === 'corrida_cambiaria')).toBe(true);
    eco(sim).externo.reservas = 40_000;
    sim.advance(60, { detenerEnDecision: false });
    expect(avisos).toEqual(['empieza', 'termina']);
  });

  it('una partida guardada antes se migra y sigue', () => {
    const sim = crear();
    irA(sim, '2028-01-20');
    const vieja = JSON.parse(serialize(sim)) as SaveFile;
    vieja.sistemas['economia'] = 3;
    const cambio = (vieja.estado as unknown as { economia: { cambio: Record<string, unknown> } }).economia.cambio;
    delete cambio['deslizamiento'];
    delete cambio['corrida'];
    const cargada = deserialize(JSON.stringify(vieja), config).sim;
    expect(eco(cargada).cambio).toMatchObject({ deslizamiento: 0, corrida: false });
    sim.advance(30, { detenerEnDecision: false });
    cargada.advance(30, { detenerEnDecision: false });
    expect(serialize(cargada)).toBe(serialize(sim));
  });
});

describe('la computadora gobierna con lo básico', () => {
  it('manda el Presupuesto, y el Congreso lo trata', () => {
    const sim = crear('b11', true);
    irA(sim, '2028-09-16');
    expect((sim.state.presupuesto as EstadoPresupuesto).proyecto?.anio).toBe(2029);
    // One a year, not one a week.
    expect(sim.history.query({ tipo: 'proyecto_presupuesto' })).toHaveLength(1);
  });

  it('cubre un ministerio vacante', () => {
    const sim = crear('b11', true);
    irA(sim, '2028-02-01');
    const m = () => (sim.state.ejecutivo as EstadoEjecutivo).ministerios['salud']!.titular;
    sim.act(PRES, 'ejecutivo.remover_cargo', { cargo: 'ministro:salud' });
    expect(m()).toBeNull();
    sim.advance(60, { detenerEnDecision: false });
    expect(m()).not.toBeNull();
  });

  it('no firma el mismo DNU todas las semanas', () => {
    const sim = crear('b11', true);
    irA(sim, '2031-12-01');
    const porAnio = new Map<number, number>();
    for (const n of (sim.state.ejecutivo as EstadoEjecutivo).normas) if (n.medida === 'diplomacia.permiso_de_salida') porAnio.set(toYMD(n.dia).y, (porAnio.get(toYMD(n.dia).y) ?? 0) + 1);
    for (const n of porAnio.values()) expect(n).toBe(1);
  });
});

describe('jugadores automáticos', () => {
  it('cada estilo juega sin romper nada, y la misma semilla da lo mismo', () => {
    for (const e of ESTILOS) {
      const p = jugar(bundle, e, 'prueba', 260);
      expect(JSON.stringify(p)).not.toMatch(/NaN/);
      expect(p.actividad).toBeGreaterThan(60);
    }
    const prudente = ESTILOS.find((e) => e.id === 'prudente')!;
    expect(jugar(bundle, prudente, 'x', 200)).toEqual(jugar(bundle, prudente, 'x', 200));
  }, 90_000);

  it('gobernar importa: el que cuida el país lo deja mejor que el que emite y regala', () => {
    const jugadas = (id: string) => ['g1', 'g2', 'g3'].map((x) => jugar(bundle, ESTILOS.find((e) => e.id === id)!, x, 1000));
    const media = (ps: ReturnType<typeof jugar>[], f: (p: ReturnType<typeof jugar>) => number) => ps.reduce((s, p) => s + f(p), 0) / ps.length;
    const [prudente, popular] = [jugadas('prudente'), jugadas('popular')];
    expect(media(prudente, (p) => p.inflacionFinal)).toBeLessThan(media(popular, (p) => p.inflacionFinal) / 2);
    expect(media(prudente, (p) => p.aprobacion.at(-1) ?? 0)).toBeGreaterThan(media(popular, (p) => p.aprobacion.at(-1) ?? 0) + 10);
  }, 240_000);
});
