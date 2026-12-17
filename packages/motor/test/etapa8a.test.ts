/**
 * Etapa 8A: the world moves by itself (EXT-03, EXT-04). Markets and crises reach
 * our economy; governments abroad change by their own calendar, and relations
 * follow the interests of whoever governs there and here.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  afinidadExterior, chanceOficialismo, deserialize, eligeHoy, formatISO, mundoInicial, parseISO, pasoMundo, proximaEleccionExterior, puntosDeAfinidad, serialize, Simulation, sistemasDelJuego,
  type CatalogoExterior, type ContentBundle, type DatosMundo, type EstadoActores, type EstadoEconomia, type EstadoExterior, type EstadoFiscal, type EstadoSectores, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let d: DatosMundo;
const PRES = 'martin_echeverry';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  d = bundle['exterior.mundo'] as DatosMundo;
});

/** The same content with the world changed: by default, no crisis ever happens. */
const config = (cambiar: (m: DatosMundo) => void = () => {}): SimulationConfig => {
  const m = structuredClone(d);
  for (const c of m.crisis) c.anual = 0;
  cambiar(m);
  return { sistemas: sistemasDelJuego(), contenido: { ...bundle, 'exterior.mundo': m } };
};
const crear = (c = config()) => Simulation.create(c, { escenario: 'asuncion_2027', semilla: 'a1' });
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const ext = (sim: Simulation) => sim.state.exterior as EstadoExterior;
const eco = (sim: Simulation) => sim.state.economia as EstadoEconomia;
/** No luck: nothing random happens, crises included. */
const QUIETO = { normal: () => 0, chance: () => false, int: (a: number) => a, range: (a: number, b: number) => (a + b) / 2 };

describe('mercados y crisis (EXT-04)', () => {
  const correr = (id: string | null, dias: number, rng = QUIETO) => {
    const m = mundoInicial(d, ['brasil', 'china', 'union_europea']);
    if (id) m.crisis.push({ id, inicio: 0, fin: 300, intensidad: 1 });
    for (let i = 1; i <= dias; i++) pasoMundo(m, d, i, rng);
    return m;
  };

  it('sin crisis ni azar, el mundo queda quieto', () => {
    const m = correr(null, 365);
    expect(m).toMatchObject({ mercados: { granos: 1, energia: 1, minerales: 1 }, tasa: d.tasa.base, aversion: 0, terminos: 0, tasaDif: 0 });
  });

  it('cada crisis empuja lo suyo, y cuando termina el mundo vuelve de a poco', () => {
    const guerra = correr('guerra_granera', 200);
    expect(guerra.mercados.granos).toBeGreaterThan(1.25);
    expect(guerra.terminos).toBeGreaterThan(0);
    const panico = correr('crisis_financiera', 200);
    expect(panico.aversion).toBeGreaterThan(0.3);
    expect(panico.tasa).toBeLessThan(d.tasa.base);
    expect(panico.terminos).toBeLessThan(0);
    const recesion = correr('recesion_brasil', 200);
    expect(recesion.economias.brasil!).toBeLessThan(0.95);
    expect(recesion.economias.china).toBe(1);
    const despues = correr('guerra_granera', 1500);
    expect(despues.crisis).toEqual([]);
    expect(despues.pasadas.guerra_granera).toBe(300);
    expect(despues.mercados.granos).toBeLessThan(1.05);
  });

  it('prohibido: la misma crisis dos veces a la vez o enseguida, y más de tres juntas', () => {
    const siempre = { ...QUIETO, chance: () => true };
    const m = correr(null, 1, siempre);
    expect(m.crisis).toHaveLength(d.crisis_reglas.a_la_vez);
    expect(new Set(m.crisis.map((c) => c.id)).size).toBe(m.crisis.length);
    const vuelve = mundoInicial(d, []);
    vuelve.pasadas.crisis_financiera = 0;
    pasoMundo(vuelve, d, 100, siempre);
    expect(vuelve.crisis.map((c) => c.id)).not.toContain('crisis_financiera');
    const tarde = mundoInicial(d, []);
    tarde.pasadas.crisis_financiera = 0;
    pasoMundo(tarde, d, d.crisis_reglas.enfriamiento_dias, siempre);
    expect(tarde.crisis.map((c) => c.id)).toContain('crisis_financiera');
  });
});

describe('cómo nos pega', () => {
  /** A game with that crisis from the first days, against its calm twin. */
  const par = (id: string, dias: number) => {
    const poner = (sim: Simulation) => { ext(sim).mundo!.crisis.push({ id, inicio: sim.today, fin: sim.today + 400, intensidad: 1 }); };
    const [a, b] = [crear(), crear()];
    for (const s of [a, b]) irA(s, '2027-12-20');
    poner(a);
    for (const s of [a, b]) s.advance(dias, { detenerEnDecision: false });
    return [a, b] as const;
  };

  it('una crisis financiera sube el riesgo país, saca dólares y abarata lo que vendemos', () => {
    const [crisis, calma] = par('crisis_financiera', 150);
    expect(eco(crisis).mercado.riesgoPais).toBeGreaterThan(eco(calma).mercado.riesgoPais * 1.15);
    expect(eco(crisis).externo.reservas).toBeLessThan(eco(calma).externo.reservas);
    expect(eco(crisis).externo.terminosIntercambio).toBeLessThan(eco(calma).externo.terminosIntercambio);
  });

  it('una guerra que encarece los granos nos deja más dólares', () => {
    const [guerra, calma] = par('guerra_granera', 200);
    expect(eco(guerra).externo.terminosIntercambio).toBeGreaterThan(eco(calma).externo.terminosIntercambio);
    expect(eco(guerra).externo.exportaciones).toBeGreaterThan(eco(calma).externo.exportaciones);
  });

  it('si Brasil entra en recesión, Brasil nos compra menos', () => {
    const [recesion, calma] = par('recesion_brasil', 200);
    const a = (s: Simulation) => (s.state.sectores as EstadoSectores).comercio;
    expect(a(recesion).exportaciones.brasil!).toBeLessThan(a(calma).exportaciones.brasil! * 0.95);
    expect(a(recesion).factorSocios).toBeLessThan(a(calma).factorSocios);
  });

  it('el Banco Central no vende dólares que no tiene: lo que falta queda como demanda reprimida', () => {
    const sim = crear();
    irA(sim, '2028-01-10');
    eco(sim).externo.reservas = 900;
    eco(sim).mercado.confianza = 5;
    eco(sim).externo.exportaciones *= 0.3;
    const antes = eco(sim).externo.demandaReprimida;
    sim.advance(20, { detenerEnDecision: false });
    expect(eco(sim).externo.reservas).toBeGreaterThanOrEqual(0);
    expect(eco(sim).externo.demandaReprimida).toBeGreaterThan(antes + 500);
  });

  it('un presidente de la IA devalúa cuando se queda sin dólares, y no antes', () => {
    const correr = (parte: number) => {
      const sim = crear();
      sim.state.nucleo.actores[PRES]!.controlador = 'ia';
      irA(sim, '2028-02-01');
      eco(sim).externo.reservas = parte * eco(sim).base.reservas;
      sim.advance(30, { detenerEnDecision: false });
      return sim.history.count({ tipo: 'devaluacion' });
    };
    expect(correr(1)).toBe(0);
    expect(correr(0.2)).toBe(1);
  });
});

describe('gobiernos extranjeros', () => {
  it('cada país vota con su calendario; China y Rusia no tienen elecciones que cambien el gobierno', () => {
    const g = d.gobiernos;
    expect(proximaEleccionExterior(g.estados_unidos!, parseISO('2027-12-10'))).toBe('2028-11-07');
    expect(proximaEleccionExterior(g.estados_unidos!, parseISO('2028-11-08'))).toBe('2032-11-07');
    expect(proximaEleccionExterior(g.brasil!, parseISO('2027-12-10'))).toBe('2030-10-06');
    expect(proximaEleccionExterior(g.china!, parseISO('2027-12-10'))).toBeNull();
    expect(eligeHoy(g.paraguay!, parseISO('2028-04-30'))).toBe(true);
    expect(eligeHoy(g.paraguay!, parseISO('2029-04-30'))).toBe(false);
    // No government of the catalogue is left without rules.
    for (const { id } of (bundle['exterior.catalogo'] as CatalogoExterior).entidades) expect(g[id], id).toBeDefined();
  });

  it('el oficialismo paga las recesiones', () => {
    expect(chanceOficialismo(d, 1)).toBeGreaterThan(0.5);
    expect(chanceOficialismo(d, 0.9)).toBeLessThan(chanceOficialismo(d, 1) - 0.15);
  });

  it('el que gana asume en su fecha, con las ideas de su lado; mientras tanto gobierna el anterior', () => {
    const sim = crear(config((m) => { m.elecciones.oficialismo = -50; for (const g of Object.values(m.gobiernos)) g.relevo_anual = 0; }));
    irA(sim, '2028-11-01');
    const antes = ext(sim).entidades.estados_unidos!.conduccion;
    irA(sim, '2028-11-20');
    const electo = ext(sim).gobiernos.estados_unidos!.electo!;
    expect(electo).toMatchObject({ alternativa: true, sigue: false });
    expect(formatISO(electo.fecha)).toBe('2029-01-20');
    expect(ext(sim).entidades.estados_unidos!.conduccion).toEqual(antes);
    irA(sim, '2029-01-22');
    const nuevo = ext(sim).entidades.estados_unidos!.conduccion;
    expect(nuevo).toEqual(electo.conduccion);
    expect(nuevo.nombre).not.toBe(antes.nombre);
    expect(Math.abs(nuevo.ideologia!.institucional - d.gobiernos.estados_unidos!.alternativa!.institucional)).toBeLessThan(45);
    // Four years later the other side comes back with its own ideas, not with those of whoever leaves.
    irA(sim, '2033-01-25');
    expect(ext(sim).gobiernos.estados_unidos!.alternativa).toBe(false);
    expect(ext(sim).entidades.estados_unidos!.conduccion.ideologia!.institucional).toBeLessThan(45);
    expect(sim.history.count({ tipo: 'eleccion_extranjera', etiqueta: 'estados_unidos' })).toBe(2);
  }, 60_000);

  it('permitido: reelegirse donde se puede; prohibido: seguir con los mandatos cumplidos', () => {
    const sim = crear(config((m) => { m.elecciones.oficialismo = 50; for (const g of Object.values(m.gobiernos)) g.relevo_anual = 0; }));
    const lider = (id: string) => ext(sim).entidades[id]!.conduccion.nombre;
    const [eeuu, paraguay] = [lider('estados_unidos'), lider('paraguay')];
    irA(sim, '2029-02-01');
    expect(lider('estados_unidos')).toBe(eeuu);
    expect(ext(sim).gobiernos.estados_unidos!.seguidos).toBe(2);
    // Paraguay allows no second term: the same party, another person.
    expect(lider('paraguay')).not.toBe(paraguay);
    expect(ext(sim).gobiernos.paraguay).toMatchObject({ alternativa: false, seguidos: 1 });
  });
});

describe('relaciones según los intereses de cada uno (EXT-03)', () => {
  const ideas = (internacional: number, economia = 0, institucional = 0) => ({ economia, social: 0, institucional, federal: 0, internacional });

  it('cada gobierno mira lo que le importa', () => {
    const { rusia, estados_unidos: eeuu, fmi } = d.gobiernos;
    expect(afinidadExterior(rusia!.intereses, ideas(-90), ideas(-80), 0)).toBeGreaterThan(0.5);
    expect(afinidadExterior(rusia!.intereses, ideas(-90), ideas(80), 0)).toBeLessThan(0);
    expect(afinidadExterior(eeuu!.intereses, ideas(80), ideas(80), 0.4)).toBeGreaterThan(afinidadExterior(eeuu!.intereses, ideas(80), ideas(80), -1));
    // The IMF has no ideology: it looks at how we treat creditors.
    expect(afinidadExterior(fmi!.intereses, null, ideas(80), -1)).toBe(-1);
    expect(afinidadExterior(d.gobiernos.onu!.intereses, null, ideas(80), -1)).toBe(0);
  });

  it('si nada cambia, la relación queda donde está; un enojo se pasa con los años, pero no del todo', () => {
    const quieto = config((m) => { for (const g of Object.values(m.gobiernos)) { g.relevo_anual = 0; delete g.eleccion; } });
    const sim = crear(quieto);
    const inicial = ext(sim).entidades.espana!.relacion;
    irA(sim, '2028-06-02');
    expect(ext(sim).entidades.espana!.relacion).toBeCloseTo(inicial, 6);
    ext(sim).entidades.espana!.relacion -= 25;
    irA(sim, '2029-06-02');
    const luego = ext(sim).entidades.espana!.relacion;
    expect(luego).toBeGreaterThan(inicial - 18);
    expect(luego).toBeLessThan(inicial - 3);
  });

  it('cambiar de rumbo acerca a unos y aleja a otros; el default aleja a los acreedores', () => {
    const sim = crear();
    irA(sim, '2027-12-15');
    const puntos = (id: string) => puntosDeAfinidad(sim.state, d, id);
    const antes = { eeuu: puntos('estados_unidos'), rusia: puntos('rusia'), fmi: puntos('fmi') };
    const yo = (sim.state.actores as EstadoActores).personajes[PRES]!;
    yo.ideologia = { ...yo.ideologia, internacional: -80 };
    expect(puntos('estados_unidos')).toBeLessThan(antes.eeuu);
    expect(puntos('rusia')).toBeGreaterThan(antes.rusia);
    (sim.state.fiscal as EstadoFiscal).indicadores.enDefault = 1;
    expect(puntos('fmi')).toBeLessThan(antes.fmi);
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con una crisis en marcha', () => {
    const c = config((m) => { for (const x of m.crisis) x.anual = 1; });
    const a = crear(c);
    irA(a, '2028-11-20');
    expect(ext(a).mundo!.crisis.length).toBeGreaterThan(0);
    const { sim: b } = deserialize(serialize(a), c);
    for (const s of [a, b]) irA(s, '2029-03-01');
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la Etapa 7 carga: el mundo arranca en calma y conserva las relaciones', () => {
    const c = config();
    const a = crear(c);
    irA(a, '2028-03-15');
    const g = JSON.parse(serialize(a));
    g.estado.exterior = { entidades: g.estado.exterior.entidades };
    g.sistemas.exterior = 1;
    const { sim } = deserialize(JSON.stringify(g), c);
    const relacion = ext(sim).entidades.chile!.relacion;
    sim.advance(1);
    expect(ext(sim).mundo!.tasa).toBeCloseTo(d.tasa.base, 0);
    expect(ext(sim).entidades.chile!.relacion).toBe(relacion);
    expect(Object.keys(ext(sim).gobiernos)).toHaveLength(18);
  });
});
