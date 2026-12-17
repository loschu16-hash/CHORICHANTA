/**
 * Etapa 8D: sanctions, summits, multilateral credit and the clubs a country joins
 * (EXT-02, EXT-05). Closes Etapa 8.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aporteDelRumbo, comercioConSanciones, deserialize, parseISO, serialize, Simulation, sistemasDelJuego, topeDeCredito,
  type ContentBundle, type DatosDiplomacia, type DatosMultilateral, type DatosTratados, type EstadoActores, type EstadoDiplomacia, type EstadoEconomia, type EstadoEjecutivo, type EstadoExterior, type EstadoFiscal, type EstadoSectores, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let d: DatosMultilateral;
const PRES = 'martin_echeverry';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = carga.bundle;
  d = bundle['diplomacia.multilateral'] as DatosMultilateral;
});

/** Nobody else's initiative; what each test needs of this stage is turned on by hand. */
const config = (cambiar: (x: DatosMultilateral) => void = () => {}): SimulationConfig => {
  const b = sinIniciativa(bundle);
  const m = structuredClone(b['diplomacia.multilateral']) as DatosMultilateral;
  m.credito.organismos = [...d.credito.organismos];
  cambiar(m);
  const c = (b['diplomacia.datos'] as DatosDiplomacia).conflictos;
  c.apagarse = 0;
  return { sistemas: sistemasDelJuego(), contenido: { ...b, 'diplomacia.multilateral': m, 'diplomacia.tratados': structuredClone(bundle['diplomacia.tratados']) } };
};
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const crear = (hasta = '2028-03-05', c = config()) => {
  const sim = Simulation.create(c, { escenario: 'asuncion_2027', semilla: 'a1' });
  irA(sim, hasta);
  // Every minister signs: here the point is what the measure does.
  for (const p of Object.values((sim.state.actores as EstadoActores).personajes)) p.rasgos.lealtad = 100;
  return sim;
};
const dip = (sim: Simulation) => sim.state.diplomacia as EstadoDiplomacia;
const rel = (sim: Simulation, id: string) => (sim.state.exterior as EstadoExterior).entidades[id]!.relacion;
const ponerRel = (sim: Simulation, id: string, valor: number) => sim.inyectar([{ op: 'fijar', ruta: `exterior.entidades.${id}.relacion`, valor }], CAUSA);
const motivos = (sim: Simulation, accion: string, p: unknown) => {
  const r = sim.preview(PRES, `diplomacia.${accion}`, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const pleito = (sim: Simulation, pais: string, motivo: string, nivel: number) => sim.inyectar([{ op: 'abrir_conflicto', entidad: pais, motivo, nivel }], CAUSA);
const siempre = (m: DatosMultilateral) => { m.sanciones.mensual = 1; m.sanciones.levantar.mensual = 1; };

describe('sanciones que recibimos', () => {
  it('con los embajadores retirados, un socio corta el comercio; un conflicto menor no alcanza', () => {
    const sim = crear('2028-03-05', config(siempre));
    pleito(sim, 'estados_unidos', 'acero', 3);
    pleito(sim, 'brasil', 'frontera_autos', 1);
    const gemela = crear('2028-03-05', config());
    const confianza = sim.modifiers.total('economia.confianza');
    for (const s of [sim, gemela]) irA(s, '2028-05-10');
    expect(Object.keys(dip(sim).sanciones)).toEqual(['estados_unidos']);
    const x = (s: Simulation) => (s.state.sectores as EstadoSectores).comercio;
    expect(x(sim).exportaciones.estados_unidos!).toBeLessThan(x(gemela).exportaciones.estados_unidos! * 0.8);
    expect(sim.modifiers.total('economia.confianza')).toBeCloseTo(confianza + d.sanciones.confianza.estados_unidos!, 6);
  });

  it('se levantan cuando se cierra el conflicto y la relación se recompone', () => {
    const sim = crear('2028-03-05', config(siempre));
    pleito(sim, 'estados_unidos', 'acero', 3);
    irA(sim, '2028-03-16');
    expect(dip(sim).sanciones.estados_unidos).toBeDefined();
    sim.inyectar([{ op: 'cerrar_conflicto', entidad: 'estados_unidos', fin: 'acuerdo' }], CAUSA);
    ponerRel(sim, 'estados_unidos', -30);
    irA(sim, '2028-04-16');
    expect(dip(sim).sanciones.estados_unidos).toBeDefined();
    ponerRel(sim, 'estados_unidos', 0);
    irA(sim, '2028-05-16');
    expect(dip(sim).sanciones).toEqual({});
    expect(sim.history.count({ tipo: 'sancion_levantada' })).toBe(1);
  });
});

describe('sanciones que ponemos', () => {
  it('se puede sancionar a un país, no a un organismo; es discutible por decreto (CN-075-1, CN-076)', () => {
    const sim = crear();
    const m = (pais: string) => motivos(sim, 'sancionar', { pais, medida: 'arancel' });
    expect(m('onu')).toMatch(/No hay comercio/);
    expect(m('santa_sede')).toMatch(/No hay comercio/);
    expect(motivos(sim, 'levantar_sancion', { pais: 'china' })).toMatch(/ninguna medida/);
    const r = sim.preview(PRES, 'diplomacia.sancionar', { pais: 'china', medida: 'arancel' });
    expect(r.estado === 'disponible' && r.veredicto.nivel).toBe('gris');
  });

  it('cuesta relación y precios, baja las importaciones y puede traer represalias; al levantarla, se recompone', () => {
    const c = config((m) => { m.sanciones.propias.embargo.represalia = 1; });
    const [a, b] = [crear('2028-03-05', c), crear('2028-03-05', c)];
    const antes = rel(a, 'china');
    expect(a.act(PRES, 'diplomacia.sancionar', { pais: 'china', medida: 'embargo' }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    expect(rel(a, 'china')).toBeCloseTo(antes + d.sanciones.propias.embargo.relacion, 6);
    expect(a.modifiers.total('economia.presionInflacionaria')).toBeGreaterThan(0.2);
    expect(motivos(a, 'sancionar', { pais: 'china', medida: 'embargo' })).toMatch(/ya está vigente/);
    for (const s of [a, b]) irA(s, '2028-05-20');
    expect(dip(a).sanciones.china).toBeDefined();
    expect((a.state.economia as EstadoEconomia).externo.importaciones).toBeLessThan((b.state.economia as EstadoEconomia).externo.importaciones * 0.95);
    const luego = rel(a, 'china');
    a.act(PRES, 'diplomacia.levantar_sancion', { pais: 'china' });
    expect(dip(a).medidas).toEqual({});
    expect(a.modifiers.total('economia.presionInflacionaria')).toBe(0);
    expect(rel(a, 'china')).toBeCloseTo(luego + d.sanciones.al_levantar, 6);
  });

  it('la represalia se decide una sola vez; si la Justicia anula el decreto, la medida cae', () => {
    const c = config((m) => { m.sanciones.propias.arancel.represalia = 0; });
    const sim = crear('2028-03-05', c);
    sim.act(PRES, 'diplomacia.sancionar', { pais: 'brasil', medida: 'arancel' }, { aceptarRiesgo: true });
    irA(sim, '2028-06-16');
    expect(dip(sim).medidas.brasil).toMatchObject({ medida: 'arancel', contestada: true });
    expect(dip(sim).sanciones).toEqual({});
    const norma = (sim.state.ejecutivo as EstadoEjecutivo).normas.find((n) => n.medida === 'diplomacia.sancionar')!;
    sim.inyectar([{ op: 'cambiar_vigencia', norma: norma.id, cambio: 'nula' }], CAUSA);
    sim.advance(1, { detenerEnDecision: false });
    expect(dip(sim).medidas).toEqual({});
  });

  it('los cortes se suman a los tratados', () => {
    const c = comercioConSanciones(d, { exportaciones: { china: 1.2 }, importaciones: 1.1 }, { china: 5, brasil: 5 }, { china: { medida: 'embargo' } }, () => 0.2);
    expect(c.exportaciones.china).toBeCloseTo(1.2 * 0.7, 9);
    expect(c.exportaciones.brasil).toBeCloseTo(0.7, 9);
    expect(c.importaciones).toBeCloseTo(1.1 - 0.8 * 0.2, 9);
  });
});

describe('crédito de los organismos (L-24156-60)', () => {
  it('permitido: hasta lo que da la relación, sin ley; prohibido: de más, al FMI, dos veces seguidas o en default', () => {
    const sim = crear();
    expect(topeDeCredito(d, 50)).toBe(d.credito.tope);
    expect(topeDeCredito(d, 25)).toBe(d.credito.tope / 2);
    expect(topeDeCredito(d, 0)).toBe(0);
    const m = (organismo: string, monto: number) => motivos(sim, 'pedir_credito', { organismo, monto });
    const tope = topeDeCredito(d, rel(sim, 'bid'));
    expect(m('bid', tope + 100)).toMatch(/no prestaría más/);
    expect(m('fmi', 500)).toMatch(/fiscal.acuerdo_fmi/);
    const r = sim.preview(PRES, 'diplomacia.pedir_credito', { organismo: 'bid', monto: 1000 });
    expect(r.estado === 'disponible' && r.veredicto.nivel).toBe('legal');
    expect(sim.act(PRES, 'diplomacia.pedir_credito', { organismo: 'bid', monto: 1000 }).estado).toBe('ejecutada');
    expect(m('bid', 1000)).toMatch(/en trámite/);
    (sim.state.fiscal as EstadoFiscal).indicadores.enDefault = 1;
    expect(m('banco_mundial', 500)).toMatch(/default/);
  });

  it('la plata llega después: más reservas, más deuda y obras', () => {
    const [a, b] = [crear(), crear()];
    const deuda = (s: Simulation) => (s.state.fiscal as EstadoFiscal).deuda!.instrumentos.find((i) => i.acreedor === 'organismos')!.capital;
    a.act(PRES, 'diplomacia.pedir_credito', { organismo: 'bid', monto: 1500 });
    a.advance(10, { detenerEnDecision: false });
    b.advance(10, { detenerEnDecision: false });
    expect(deuda(a)).toBe(deuda(b));
    for (const s of [a, b]) s.advance(d.credito.demora, { detenerEnDecision: false });
    expect(deuda(a)).toBeGreaterThan(deuda(b) + 1400);
    expect((a.state.economia as EstadoEconomia).externo.reservas).toBeGreaterThan((b.state.economia as EstadoEconomia).externo.reservas + 1000);
    expect(a.modifiers.total('economia.impulsoInversion')).toBeCloseTo(d.credito.inversion * 1.5, 6);
    expect(motivos(a, 'pedir_credito', { organismo: 'bid', monto: 500 })).toMatch(/menos de un año/);
  });
});

describe('cumbres', () => {
  const conCumbres = () => config((m) => { m.cumbres = structuredClone(d.cumbres); });
  const decision = (sim: Simulation, id: string) => sim.decisions.forActor(PRES).find((x) => x.tipo === `cumbre:${id}`);

  it('antes de cada una, el presidente decide; sin permiso del Congreso no puede viajar (CN-099-18)', () => {
    const sim = crear('2028-06-09', conCumbres());
    const sin = decision(sim, 'descolonizacion')!;
    expect(sin.opciones.map((o) => o.id)).toEqual(['canciller', 'callar']);
    const con = crear('2028-06-07', conCumbres());
    con.inyectar([{ op: 'permitir_salida', anio: 2028 }], CAUSA);
    con.advance(2, { detenerEnDecision: false });
    const x = decision(con, 'descolonizacion')!;
    expect(x.opciones.map((o) => o.id)).toEqual(['presidente', 'canciller', 'callar']);
    const antes = rel(con, 'reino_unido');
    con.decide(x.id, 'presidente', PRES);
    expect(rel(con, 'reino_unido')).toBeCloseTo(antes - 4, 6);
    // Saying nothing sends the Foreign Ministry.
    sim.advance(12, { detenerEnDecision: false });
    expect(sim.history.query({ tipo: 'cumbre' })[0]!.etiquetas).toEqual(['descolonizacion', 'canciller']);
  });

  it('todas las cumbres ocurren una vez por año', () => {
    const sim = crear('2028-01-01', conCumbres());
    irA(sim, '2029-01-01');
    expect(sim.history.query({ tipo: 'cumbre' }).map((h) => h.etiquetas![0]).sort()).toEqual(d.cumbres.map((c) => c.id).sort());
  });

  it('quien tiene ideas fuertes no se queda en el medio', () => {
    expect(aporteDelRumbo(0, 0)).toBeGreaterThan(0);
    expect(aporteDelRumbo(0.9, 0)).toBeLessThan(0);
    expect(aporteDelRumbo(-0.8, -1)).toBeGreaterThan(aporteDelRumbo(-0.8, 1));
  });
});

describe('la OCDE y los BRICS', () => {
  it('el ingreso a la OCDE ya está en marcha; firmar los BRICS enoja a Washington', () => {
    const sim = crear();
    expect(dip(sim).tratados.ingreso_ocde).toMatchObject({ etapa: 'negociando' });
    expect(dip(sim).tratados.ingreso_ocde!.avance).toBeGreaterThanOrEqual(15);
    const brics = (bundle['diplomacia.tratados'] as DatosTratados).tratados.find((t) => t.id === 'ingreso_brics')!;
    sim.inyectar([{ op: 'tratado_pasa_a', tratado: 'ingreso_brics', etapa: 'acordado' }], CAUSA);
    const [eeuu, china] = [rel(sim, 'estados_unidos'), rel(sim, 'china')];
    expect(sim.act(PRES, 'diplomacia.firmar_tratado', { tratado: 'ingreso_brics' }).estado).toBe('ejecutada');
    expect(rel(sim, 'estados_unidos')).toBeCloseTo(eeuu + brics.enoja.estados_unidos!, 6);
    expect(rel(sim, 'china')).toBeGreaterThan(china);
  });

  it('cada presidente de la IA busca su club', () => {
    const correr = (internacional: number, economia: number) => {
      const sim = Simulation.create({ sistemas: sistemasDelJuego(), contenido: bundle }, { escenario: 'asuncion_2027', semilla: 'a1' });
      sim.state.nucleo.actores[PRES]!.controlador = 'ia';
      const yo = (sim.state.actores as EstadoActores).personajes[PRES]!;
      yo.ideologia = { ...yo.ideologia, internacional, economia };
      irA(sim, '2029-12-01');
      return dip(sim).tratados.ingreso_brics!.etapa;
    };
    expect(correr(80, 50)).toBe('ninguno');
    expect(['acordado', 'firmado', 'vigente']).toContain(correr(-80, -50));
  }, 60_000);
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con sanciones, créditos y cumbres en marcha', () => {
    const c = { sistemas: sistemasDelJuego(), contenido: bundle };
    const a = Simulation.create(c, { escenario: 'asuncion_2027', semilla: 'a1' });
    irA(a, '2028-06-10');
    a.act(PRES, 'diplomacia.sancionar', { pais: 'china', medida: 'arancel' }, { aceptarRiesgo: true });
    a.act(PRES, 'diplomacia.pedir_credito', { organismo: 'bid', monto: 1000 });
    const { sim: b } = deserialize(serialize(a), c);
    for (const s of [a, b]) irA(s, '2028-12-01');
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 8C carga y sigue', () => {
    const c = config();
    const g = JSON.parse(serialize(crear('2028-03-05', c)));
    for (const k of ['sanciones', 'medidas', 'creditos', 'ultimoCredito']) delete g.estado.diplomacia[k];
    delete g.estado.diplomacia.tratados.ingreso_ocde;
    g.sistemas.diplomacia = 2;
    const { sim } = deserialize(JSON.stringify(g), c);
    sim.advance(40, { detenerEnDecision: false });
    expect(dip(sim)).toMatchObject({ sanciones: {}, medidas: {}, creditos: [] });
    expect(dip(sim).tratados.ingreso_ocde!.etapa).toBe('negociando');
  });
});
