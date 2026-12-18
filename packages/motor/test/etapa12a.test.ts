/** Etapa 12A: game modes (D-086). */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buscarModo, crearPartida, deserialize, elegibles, escenarioDe, formatISO, parseISO, serialize, sistemasDelJuego,
  type CatalogoModos, type ContentBundle, type EstadoActores, type EstadoCongreso, type EstadoEconomia, type EstadoElecciones, type EstadoModos, type SaveFile, type Simulation, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

let bundle: ContentBundle;
let config: SimulationConfig;
let catalogo: CatalogoModos;
beforeAll(async () => {
  bundle = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
  catalogo = bundle['modos.catalogo'] as CatalogoModos;
});
const yo = (sim: Simulation) => sim.playerActors()[0]!;
const modos = (sim: Simulation) => sim.state.modos as EstadoModos;
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });

describe('modos', () => {
  it('todos arrancan y se juegan medio año, con un solo jugador', () => {
    for (const m of catalogo.modos) {
      const quien = elegibles(bundle, m)[0]!;
      const sim = crearPartida(config, { modo: m.id, personaje: quien.id, semilla: 'm' });
      expect(sim.playerActors().map((a) => a.id)).toEqual([quien.id]);
      expect(modos(sim).modo).toBe(m.id);
      sim.advance(180, { detenerEnDecision: false });
      expect(Object.values(sim.state.nucleo.actores).filter((a) => a.roles.includes('presidente'))).toHaveLength(1);
    }
    // Nine modes × half a year each (the ninth, Dictadura, came with the 2026 interface): it needs more than the default 30 s.
  }, 90_000);

  it('la Presidencia es la partida de siempre, y el escenario original no se toca', () => {
    const antes = JSON.stringify(bundle['nucleo.escenarios']);
    const sim = crearPartida(config, { semilla: 'a1' });
    expect(yo(sim).nombre).toBe('Martín Echeverry');
    for (const m of catalogo.modos) escenarioDe(bundle, m.id, elegibles(bundle, m)[0]!.id);
    expect(JSON.stringify(bundle['nucleo.escenarios'])).toBe(antes);
  });

  it('la crisis empieza en crisis, y lo que no cambia queda igual', () => {
    const [normal, crisis] = [crearPartida(config, { semilla: 'm' }), crearPartida(config, { modo: 'crisis', semilla: 'm' })];
    const e = (s: Simulation) => s.state.economia as EstadoEconomia;
    expect(e(crisis).externo.reservas).toBeLessThan(e(normal).externo.reservas / 2);
    expect(e(crisis).precios.inflacionMensual).toBe(9);
    expect(e(crisis).base.exportacionesBase).toBe(e(normal).base.exportacionesBase);
  });

  it('en la historia alternativa gobierna otra, con otro oficialismo', () => {
    const sim = crearPartida(config, { modo: 'alternativa', semilla: 'm' });
    expect(yo(sim)).toMatchObject({ id: 'dolores_malbran', controlador: 'jugador' });
    expect(yo(sim).roles).toContain('presidente');
    expect((sim.state.elecciones as EstadoElecciones).mandatos[0]).toMatchObject({ presidente: 'dolores_malbran', vicepresidente: 'federico_zanotti' });
    expect((sim.state.congreso as EstadoCongreso).oficialismo).toContain('fl');
    expect((sim.state.actores as EstadoActores).personajes['martin_echeverry']!.activo).toBe(true);
  });

  it('la campaña empieza en 2031, con el país ya vivido, y el jugador recupera el mando', () => {
    const sim = crearPartida(config, { modo: 'campania', personaje: 'agustina_rocca', semilla: 'm' });
    expect(formatISO(sim.today)).toBe('2031-03-20');
    expect(yo(sim).id).toBe('agustina_rocca');
    expect((sim.state.elecciones as EstadoElecciones).historial.legislativas).toHaveLength(1);
  });

  it('solo se puede elegir a quien el modo permite', () => {
    expect(elegibles(bundle, buscarModo(bundle, 'gobernador'))).toHaveLength(24);
    expect(() => escenarioDe(bundle, 'gobernador', 'agustina_rocca')).toThrow(/no se puede jugar/);
    expect(() => escenarioDe(bundle, 'gobernador')).toThrow(/no se puede jugar/);
    expect(() => buscarModo(bundle, 'nada')).toThrow(/inexistente/);
  });
});

describe('objetivos', () => {
  it('se miden una vez, el día que toca, y quedan', () => {
    const sim = crearPartida(config, { modo: 'crisis', semilla: 'm' });
    yo(sim).controlador = 'ia';
    const avisos: unknown[] = [];
    sim.observe('modos.objetivo', (s) => void avisos.push(s.datos));
    irA(sim, '2028-12-30');
    expect(modos(sim).resultados).toEqual({});
    sim.state.nucleo.actores['martin_echeverry']!.controlador = 'jugador';
    irA(sim, '2028-12-31');
    expect(modos(sim).resultados).toEqual({ 0: true });
    sim.state.nucleo.actores['martin_echeverry']!.roles = [];
    sim.advance(30, { detenerEnDecision: false });
    expect(modos(sim).resultados).toEqual({ 0: true });
    expect(avisos).toHaveLength(1);
    (sim.state.economia as EstadoEconomia).precios.inflacionMensual = 1;
    sim.state.meta.dia = parseISO('2030-12-30');
    sim.advance(1, { detenerEnDecision: false });
    expect(modos(sim).resultados).toEqual({ 0: true, 1: true });
  });

  it('una partida de antes de los modos sigue como Presidencia', () => {
    const sim = crearPartida(config, { semilla: 'a1' });
    sim.advance(20, { detenerEnDecision: false });
    const vieja = JSON.parse(serialize(sim)) as SaveFile;
    delete vieja.sistemas['modos'];
    delete (vieja.estado as Record<string, unknown>)['modos'];
    delete vieja.estado.meta.escenario.parametros['modo'];
    const cargada = deserialize(JSON.stringify(vieja), config).sim;
    expect(modos(cargada)).toEqual({ modo: 'presidente', resultados: {} });
    cargada.advance(5, { detenerEnDecision: false });
  });
});
