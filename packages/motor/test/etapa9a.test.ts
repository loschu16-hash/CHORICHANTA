/**
 * Etapa 9A: events (EVT-01 to EVT-03, CON-02 to CON-04). They come out of the
 * state of the simulation, with people taken from it, and what is answered comes
 * back later.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  deserialize, marcadores, parseISO, serialize, Simulation, sistemasDelJuego,
  type ContentBundle, type EstadoActores, type EstadoEjecutivo, type EstadoEventos, type EstadoMedios, type EstadoSociedad, type Evento, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let catalogo: Evento[];
const PRES = 'martin_echeverry';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = carga.bundle;
  catalogo = bundle['eventos.catalogo'] as Evento[];
});

/** A quiet country where only these events can happen. */
const con = (eventos: unknown[]): SimulationConfig => ({ sistemas: sistemasDelJuego(), contenido: { ...sinIniciativa(bundle), 'eventos.catalogo': eventos } });
const crear = (c: SimulationConfig, hasta = '2028-01-10') => {
  const sim = Simulation.create(c, { escenario: 'asuncion_2027', semilla: 'a1' });
  sim.advance(parseISO(hasta) - sim.today, { detenerEnDecision: false });
  return sim;
};
const ev = (sim: Simulation) => sim.state.eventos as EstadoEventos;
const per = (sim: Simulation) => (sim.state.actores as EstadoActores).personajes;
const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const dejar = (sim: Simulation, evento: string, dia = 1, reparto: Record<string, string> = {}) => sim.inyectar([{ op: 'continuar_evento', evento, dia, reparto }], CAUSA);
const decision = (sim: Simulation, id: string) => sim.decisions.forActor(PRES).find((x) => x.tipo === `evento:${id}`);
const veces = (sim: Simulation, id: string) => sim.history.count({ tipo: 'acontecimiento', etiqueta: id });

/** An event that always comes as soon as it can. */
const base = (id: string, mas: object = {}) => ({
  id, titulo: id, texto: 'texto', porque: 'porque', por_anio: 365, condicion: { siempre: true }, enfriamiento: 0,
  opciones: [{ id: 'a', texto: 'A', aportes: {} }, { id: 'b', texto: 'B', aportes: {} }], por_defecto: 'a', ...mas,
});

describe('el contenido', () => {
  const error = (eventos: unknown[]) => { try { Simulation.create(con(eventos), { escenario: 'asuncion_2027' }); return ''; } catch (e) { return (e as Error).message; } };

  it('prohibido: sin motivo en la simulación (EVT-02), con una sola opción, con gente que no está o que no puede ocurrir', () => {
    expect(error([base('bien')])).toBe('');
    expect(error([base('x', { condicion: undefined })])).toMatch(/necesita una condición/);
    expect(error([base('x', { opciones: [{ id: 'a', texto: 'A', aportes: {} }] })])).toMatch(/una sola opción/);
    expect(error([base('x', { por_defecto: 'z' })])).toMatch(/opción por defecto/);
    expect(error([base('x', { texto: 'Hola, {fulano}' })])).toMatch(/fulano.*no está en el reparto/);
    expect(error([base('x', { por_anio: undefined })])).toMatch(/no puede ocurrir nunca/);
    expect(error([base('x', { sigue: [{ evento: 'nada', en_dias: [1, 2] }] })])).toMatch(/inexistente: "nada"/);
    expect(error([base('x', { condicion: { var: 'economia.inventada', mayor: 1 } })])).toMatch(/no registrada/);
    expect(error([base('x', { reparto: { m: { rol: ['ministro:*'], donde: { var: '$.rasgos', mayor: 1 } } } })])).toMatch(/no registrada/);
    expect(error([base('x'), base('x')])).toMatch(/mismo id/);
  });

  it('cada acontecimiento del juego puede ocurrir, y cada opción se puede elegir', () => {
    // The same events, without waiting for their conditions.
    const libres = catalogo.map((e) => ({ ...structuredClone(e), historia: undefined, condicion: { siempre: true }, por_anio: 0.0001, provincia: e.provincia && {}, reparto: Object.fromEntries(Object.entries(e.reparto ?? {}).map(([k, p]) => [k, { rol: p.rol }])) }));
    const origen = serialize(crear(con(libres)));
    for (const e of libres.filter((x) => !x.jugador)) {
      const opciones = e.opciones?.length ? e.opciones : [null];
      for (const o of opciones) {
        const { sim } = deserialize(origen, con(libres));
        dejar(sim, e.id);
        dias(sim, 1);
        expect(veces(sim, e.id), e.id).toBe(1);
        if (o) {
          const d = decision(sim, e.id)!;
          expect(d, e.id).toBeDefined();
          expect(marcadores([d.titulo, d.descripcion, d.opciones]), `${e.id}: quedó algo sin completar`).toEqual([]);
          expect(d.descripcion).toContain('Por qué pasa:');
          sim.decide(d.id, o.id, PRES);
          expect(sim.history.count({ tipo: 'efectos_sin_aplicar' }), `${e.id}:${o.id}`).toBe(0);
          expect(sim.history.count({ tipo: 'respuesta_a_un_acontecimiento', etiqueta: `${e.id}:${o.id}` })).toBe(1);
        }
      }
    }
  }, 120_000);
});

describe('cuándo ocurren', () => {
  it('solo si la simulación los justifica', () => {
    const caso = (menor: number) => crear(con([base('x', { condicion: { var: 'economia.cambio.brecha', menor } })]));
    expect(veces(caso(0), 'x')).toBe(0);
    expect(veces(caso(1000), 'x')).toBeGreaterThan(0);
  });

  it('guardan distancia entre sí, descansan, y algunos pasan una sola vez', () => {
    const sim = crear(con([base('a'), base('b', { maximo: 1 }), base('c', { enfriamiento: 60 })]), '2028-06-01');
    const hechos = sim.history.query({ tipo: 'acontecimiento' }).map((h) => h.dia).sort((x, y) => x - y);
    for (let i = 1; i < hechos.length; i++) expect(hechos[i]! - hechos[i - 1]!).toBeGreaterThanOrEqual(12);
    const solo = crear(con([base('b', { maximo: 1 })]), '2028-06-01');
    expect(veces(solo, 'b')).toBe(1);
    const lento = crear(con([base('c', { enfriamiento: 60 })]), '2028-06-01');
    const c = lento.history.query({ tipo: 'acontecimiento' }).map((h) => h.dia).sort((x, y) => x - y);
    expect(c.length).toBeGreaterThan(1);
    expect(c[1]! - c[0]!).toBeGreaterThanOrEqual(60);
  });

  it('el reparto sale de la partida: rol, campo, condición y quién más', () => {
    const sim = crear(con([
      base('x', {
        reparto: {
          ego: { rol: ['ministro:*'], elige: { mas: 'rasgos.ego' } }, rival: { rol: ['gobernador:*'], campo: 'oposicion' }, propio: { rol: ['gobernador:*'], campo: 'gobierno' },
        },
        maximo: 1,
        texto: '{ego} ({ego.cargo}), {rival} y {propio}',
      }),
    ]));
    const actores = sim.history.query({ tipo: 'acontecimiento' })[0]!.actores!;
    const [, ego, rival, propio] = actores;
    const ministros = Object.values(per(sim)).filter((p) => sim.state.nucleo.actores[p.id]!.roles.some((r) => r.startsWith('ministro:')));
    expect(per(sim)[ego!]!.rasgos.ego).toBe(Math.max(...ministros.map((p) => p.rasgos.ego)));
    expect(per(sim)[rival!]!.partido).not.toBe('arc');
    expect(['arc', 'cre']).toContain(per(sim)[propio!]!.partido);
    // Nobody fits: it does not happen.
    expect(veces(crear(con([base('x', { reparto: { m: { rol: ['ministro:*'], donde: { var: '$.rasgos.ego', mayor: 101 } } } })])), 'x')).toBe(0);
  });

  it('los del juego miran lo suyo: sin brecha no hay corrida, sin enero no hay ola de calor', () => {
    const e = (id: string) => catalogo.find((x) => x.id === id)!;
    const sim = crear(con([]), '2028-07-15');
    expect(sim.evaluate(e('falta_gas').condicion!)).toBe(true);
    expect(sim.evaluate(e('apagon').condicion!)).toBe(false);
    expect(sim.evaluate(e('dolar_de_domingo').condicion!)).toBe(false);
    expect(sim.evaluate(e('saqueos').condicion!)).toBe(false);
  });
});

describe('las consecuencias (EVT-03, CON-02)', () => {
  const cadena = [
    base('promesa', { maximo: 1, reparto: { m: { rol: ['ministro:*'] } }, opciones: [{ id: 'a', texto: 'Prometer', aportes: {}, sigue: [{ evento: 'reclamo', en_dias: [30, 30] }] }, { id: 'b', texto: 'No', aportes: {} }], por_defecto: 'b' }),
    { ...base('reclamo', { reparto: { m: { rol: ['ministro:*'] } }, titulo: 'Vuelve {m}' }), por_anio: undefined },
  ];

  it('lo que se contesta vuelve, con la misma gente; lo que no, no', () => {
    const sim = crear(con(cadena), '2027-12-12');
    const d = decision(sim, 'promesa')!;
    const quien = sim.history.query({ tipo: 'acontecimiento' })[0]!.actores![1]!;
    const otra = deserialize(serialize(sim), con(cadena)).sim;
    sim.decide(d.id, 'a', PRES);
    expect(ev(sim).pendientes).toEqual([expect.objectContaining({ evento: 'reclamo', dia: sim.today + 30 })]);
    dias(sim, 29);
    expect(veces(sim, 'reclamo')).toBe(0);
    dias(sim, 1);
    expect(sim.history.query({ tipo: 'acontecimiento', etiqueta: 'reclamo' })[0]!.actores![1]).toBe(quien);
    expect(decision(sim, 'reclamo')!.titulo).toBe(`Vuelve ${per(sim)[quien]!.nombre}`);
    dias(otra, 60);
    expect(veces(otra, 'reclamo')).toBe(0);
  });

  it('si esa persona ya no está en el cargo, la historia se corta', () => {
    const sim = crear(con(cadena), '2027-12-12');
    sim.decide(decision(sim, 'promesa')!.id, 'a', PRES);
    const quien = ev(sim).pendientes[0]!.reparto.m!;
    const cargo = roles(sim, quien).find((r) => r.startsWith('ministro:'))!;
    sim.inyectar([{ op: 'dejar_cargo', cargo, motivo: 'renuncia' }], CAUSA);
    dias(sim, 60);
    expect(veces(sim, 'reclamo')).toBe(0);
    expect(ev(sim).pendientes).toEqual([]);
  });
  const roles = (sim: Simulation, id: string) => sim.state.nucleo.actores[id]!.roles;

  it('el historial recuerda cada respuesta y otro acontecimiento puede depender de ella', () => {
    const c = con([
      base('uno', { maximo: 1 }),
      base('dos', { maximo: 1, condicion: { historial: { tipo: 'respuesta_a_un_acontecimiento', etiqueta: 'uno:b' } } }),
    ]);
    const correr = (opcion: string) => {
      const sim = crear(c, '2027-12-12');
      sim.decide(decision(sim, 'uno')!.id, opcion, PRES);
      dias(sim, 60);
      return veces(sim, 'dos');
    };
    expect([correr('a'), correr('b')]).toEqual([0, 1]);
  });

  it('mandar al ministro a su casa lo saca del Gabinete; un papelón se nota en la gente', () => {
    const sim = crear(con(catalogo));
    dejar(sim, 'audio_filtrado');
    dias(sim, 1);
    const d = decision(sim, 'audio_filtrado')!;
    const quien = sim.history.query({ tipo: 'acontecimiento', etiqueta: 'audio_filtrado' })[0]!.actores![1]!;
    expect((sim.state.sociedad as EstadoSociedad).impactos.map((x) => x.evento)).toContain('papelon');
    sim.decide(d.id, 'echar', PRES);
    const gabinete = [(sim.state.ejecutivo as EstadoEjecutivo).jefatura, ...Object.values((sim.state.ejecutivo as EstadoEjecutivo).ministerios)].map((m) => m.titular);
    expect(gabinete).not.toContain(quien);
  });

  it('`agendar` puede dejar un acontecimiento para más adelante, y los medios lo cuentan con sus propios títulos', () => {
    const sim = crear(con(catalogo));
    sim.inyectar([{ op: 'agendar', en_dias: 5, evento: 'campeones' }], CAUSA);
    dias(sim, 7);
    expect(veces(sim, 'campeones')).toBe(1);
    expect((sim.state.medios as EstadoMedios).noticias.some((n) => n.tipo === 'acontecimiento' && n.titular.includes('Campeones'))).toBe(true);
  });
});

describe('la IA y el guardado', () => {
  const libre = () => ({ sistemas: sistemasDelJuego(), contenido: bundle });

  it('un presidente de la IA contesta; guardar y seguir = no guardar', () => {
    const a = Simulation.create(libre(), { escenario: 'asuncion_2027', semilla: 'a1' });
    a.state.nucleo.actores[PRES]!.controlador = 'ia';
    dias(a, 500);
    const { sim: b } = deserialize(serialize(a), libre());
    for (const s of [a, b]) dias(s, 200);
    expect(serialize(b)).toBe(serialize(a));
    const [pasaron, contestadas] = [a.history.count({ tipo: 'acontecimiento' }), a.history.count({ tipo: 'respuesta_a_un_acontecimiento' })];
    expect(pasaron).toBeGreaterThan(5);
    expect(contestadas).toBeGreaterThan(pasaron / 2);
  }, 60_000);

  it('una partida de la Etapa 8 carga y empieza a tener acontecimientos', () => {
    const c = con([base('x')]);
    const g = JSON.parse(serialize(crear(con([]), '2028-03-05')));
    delete g.estado.eventos;
    delete g.sistemas.eventos;
    const { sim } = deserialize(JSON.stringify(g), c);
    dias(sim, 5);
    expect(veces(sim, 'x')).toBe(1);
  });
});
