/** Etapa 12C: the 2031 campaign (D-089). */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buscarModo, crearPartida, deserialize, diaDeElecciones, elegibles, empujeDeCampania, enCarrera, escenarioDe, espacioDe, precandidatos, serialize, siSeVotaraHoy, Simulation, sistemasDelJuego,
  type ContentBundle, type EstadoActores, type EstadoCampania, type EstadoElecciones, type EstadoPalabra, type Evento, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

const YO = 'gustavo_ledesma';
const OTRO = 'martin_echeverry';
const VOTO = diaDeElecciones(2031);
let config: SimulationConfig;
let marzo: string;
let lanzada: string;
const abrir = (guardada: string, c = config) => deserialize(guardada, c).sim;
const cam = (s: Simulation) => s.state.campania as EstadoCampania;
const el = (s: Simulation) => s.state.elecciones as EstadoElecciones;
const hasta = (s: Simulation, dia: number) => { s.advance(dia - s.today, { detenerEnDecision: false }); return s; };
const motivos = (s: Simulation, quien: string, accion: string, p: unknown) => {
  const r = s.preview(quien, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};

beforeAll(async () => {
  const contenido: ContentBundle = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
  config = { sistemas: sistemasDelJuego(), contenido };
  const sim = crearPartida(config, { modo: 'campania', personaje: YO, semilla: 'k1' });
  marzo = serialize(sim);
  sim.act(YO, 'elecciones.postularse', {});
  lanzada = serialize(hasta(sim, VOTO - 58));
}, 60_000);

describe('la pelea interna', () => {
  it('hay que postularse antes de pedir apoyos, y solo se le piden a gente del espacio', () => {
    const sim = abrir(marzo);
    expect(motivos(sim, YO, 'campania.pedir_aval', { a: 'romina_spadaro' })).toMatch(/Primero hay que postularse/);
    sim.act(YO, 'elecciones.postularse', {});
    expect(motivos(sim, YO, 'campania.pedir_aval', { a: 'romina_spadaro' })).toBe('');
    expect(motivos(sim, YO, 'campania.pedir_aval', { a: 'franco_dellepiane' })).toMatch(/de tu espacio/);
  });
  it('un apoyo suma fuerza, y nadie apoya a dos', () => {
    const sim = abrir(marzo);
    sim.act(YO, 'elecciones.postularse', {});
    const fuerza = () => precandidatos(sim.contexto, espacioDe(sim.state, YO)!, 2031).find((x) => x.id === YO)!.fuerza;
    const antes = fuerza();
    sim.act(YO, 'campania.pedir_aval', { a: 'romina_spadaro' });
    const d = sim.decisions.all().find((x) => x.tipo === 'pedido_de_aval')!;
    sim.decide(d.id, 'apoyar', d.actor);
    expect(fuerza()).toBeGreaterThan(antes);
    sim.step();
    expect(motivos(sim, YO, 'campania.pedir_aval', { a: 'romina_spadaro' })).toMatch(/Ya te apoya/);
    sim.act('adriana_malvido', 'elecciones.postularse', {});
    expect(motivos(sim, 'adriana_malvido', 'campania.pedir_aval', { a: 'romina_spadaro' })).toMatch(/otra persona/);
  });
  it('quien no tiene cargo también puede querer ser presidente', () => {
    const modo = buscarModo(config.contenido, 'campania');
    const ids = elegibles(config.contenido, modo).map((p) => p.id);
    expect(ids).toContain('ramiro_aguirre_lanus');
    expect(ids).not.toContain('facundo_arias_toledo');
    const sim = Simulation.create(config, { escenario: escenarioDe(config.contenido, 'campania', 'ramiro_aguirre_lanus'), semilla: 'x' });
    expect(sim.state.nucleo.actores['ramiro_aguirre_lanus']!.roles).toEqual([]);
    expect(motivos(sim, 'ramiro_aguirre_lanus', 'elecciones.postularse', {})).toMatch(/No hay elección presidencial este año/);
  });
});

describe('la campaña', () => {
  it('la plata juntada antes se suma al aporte público', () => {
    const sim = abrir(marzo);
    sim.act(YO, 'elecciones.postularse', {});
    sim.act(YO, 'campania.recaudar', { origen: 'empresarios' });
    const antes = cam(sim).caja[YO]!;
    hasta(sim, VOTO - 59);
    expect(enCarrera(sim.state)).toContain(YO);
    expect(cam(sim).caja[YO]).toBeGreaterThan(antes + 5000);
  });
  it('todos reciben la misma plata, y los rivales también hacen campaña', () => {
    const sim = abrir(lanzada);
    expect(enCarrera(sim.state)).toContain(YO);
    const caja = { ...cam(sim).caja };
    hasta(sim, VOTO - 20);
    const rivales = enCarrera(sim.state).filter((x) => x !== YO);
    for (const r of rivales) expect(Object.values(cam(sim).empuje[r]!).some((x) => x !== 0), r).toBe(true);
    expect(caja[YO]).toBeGreaterThan(0);
  });
  it('un acto cuesta plata, suma en esa provincia, y cada uno rinde menos', () => {
    const sim = abrir(lanzada);
    const empuje = (p: string) => empujeDeCampania(sim.contexto, YO, p);
    const [caja, antes, cordoba] = [cam(sim).caja[YO]!, siSeVotaraHoy(sim.contexto), empuje('cordoba')];
    const mio = el(sim).formulas.find((f) => f.presidente === YO)!.id;
    const pasos: number[] = [];
    for (let i = 0; i < 3; i++) {
      const e = empuje('buenos_aires');
      expect(sim.act(YO, 'campania.acto', { provincia: 'buenos_aires' }).estado).toBe('ejecutada');
      pasos.push(empuje('buenos_aires') - e);
      expect(motivos(sim, YO, 'campania.acto', { provincia: 'cordoba' })).toMatch(/muy pronto/);
      if (i === 0) expect(siSeVotaraHoy(sim.contexto)[mio]!).toBeGreaterThan(antes[mio]!);
      if (i === 0) expect(empuje('cordoba')).toBe(cordoba);
      sim.advance(3, { detenerEnDecision: false });
    }
    expect(pasos[1]).toBeLessThan(pasos[0]!);
    expect(pasos[2]).toBeLessThan(pasos[1]!);
    expect(cam(sim).caja[YO]).toBeLessThan(caja);
    cam(sim).caja[YO] = 0;
    expect(motivos(sim, YO, 'campania.acto', { provincia: 'cordoba' })).toMatch(/No alcanza la plata/);
  });
  it('los avisos esperan a los 35 días, y uno en contra le saca al otro y te salpica', () => {
    const sim = abrir(lanzada);
    expect(motivos(sim, YO, 'campania.aviso', { tono: 'propuesta' })).toMatch(/64 ter/);
    hasta(sim, VOTO - 35);
    expect(motivos(sim, YO, 'campania.aviso', { tono: 'contra' })).toMatch(/contra qué candidato/);
    const [yo, otro] = [YO, OTRO].map((x) => empujeDeCampania(sim.contexto, x, 'salta')) as [number, number];
    expect(sim.act(YO, 'campania.aviso', { tono: 'contra', contra: OTRO }).estado).toBe('ejecutada');
    expect(empujeDeCampania(sim.contexto, OTRO, 'salta')).toBeLessThan(otro);
    expect(empujeDeCampania(sim.contexto, YO, 'salta')).toBeLessThan(yo);
  });
  it('quien no es candidato no hace campaña, y en la veda no la hace nadie', () => {
    const sim = abrir(lanzada);
    expect(motivos(sim, 'romina_spadaro', 'campania.acto', { provincia: 'salta' })).toMatch(/Solo para quien es candidato/);
    hasta(sim, VOTO - 1);
    expect(motivos(sim, YO, 'campania.acto', { provincia: 'salta' })).toMatch(/veda/);
  });
  it('la plata en negro es un delito que queda registrado', () => {
    const sim = abrir(lanzada);
    const antes = JSON.stringify(sim.state.justicia);
    sim.act(YO, 'campania.recaudar', { origen: 'militancia' });
    expect(JSON.stringify(sim.state.justicia)).toBe(antes);
    const otra = abrir(lanzada);
    const caja = cam(otra).caja[YO]!;
    otra.act(YO, 'campania.recaudar', { origen: 'en_negro' });
    expect(cam(otra).caja[YO]).toBeGreaterThan(caja);
    expect(JSON.stringify(otra.state.justicia)).not.toBe(antes);
  });
  it('hay dos debates; faltar deja el atril vacío y sin avisos', () => {
    const sim = abrir(lanzada);
    let faltas = 0;
    while (sim.today < VOTO - 6) {
      sim.step();
      for (const d of sim.decisions.forActor(YO).filter((x) => x.tipo === 'debate')) { sim.decide(d.id, 'faltar', YO); faltas++; }
    }
    expect(faltas).toBe(2);
    expect(sim.history.query({ tipo: 'debate_presidencial' }).map((h) => VOTO - h.dia)).toEqual([7, 14]);
    expect(cam(sim).sin_aire).toEqual([YO]);
    expect(motivos(sim, YO, 'campania.aviso', { tono: 'propuesta' })).toMatch(/64 septies/);
  });
});

it('quien gana se lleva sus promesas, y el 10 de diciembre la campaña se cierra', () => {
  const sim = abrir(lanzada);
  sim.act(YO, 'campania.prometer', { promesa: 'pobreza' });
  expect(motivos(sim, YO, 'campania.prometer', { promesa: 'pobreza' })).toMatch(/Ya lo prometiste/);
  // Enough to win whatever happens: what is tested is what comes after.
  for (const x of enCarrera(sim.state)) (sim.state.actores as EstadoActores).personajes[x]!.notoriedad = 50;
  cam(sim).empuje[OTRO] = { pais: -1000 };
  cam(sim).empuje[YO] = { pais: 1000 };
  hasta(sim, VOTO);
  hasta(sim, VOTO + 60);
  expect(sim.state.nucleo.actores[YO]!.roles).toContain('presidente');
  expect((sim.state.palabra as EstadoPalabra).promesas.filter((p) => p.quien === YO).map((p) => p.id)).toContain('pobreza');
  expect(cam(sim)).toMatchObject({ etapa: 'ninguna', avales: {}, empuje: {}, caja: {} });
}, 20_000);

it('cada acontecimiento de campaña puede pasar, y cada opción se puede elegir', () => {
  const todos = (config.contenido['eventos.catalogo'] as Evento[]).filter((e) => e.id.startsWith('cam_'));
  expect(todos.length).toBeGreaterThan(6);
  for (const e of todos) {
    const solo = { ...config, contenido: { ...config.contenido, 'eventos.catalogo': [{ ...e, por_anio: 365, condicion: { siempre: true }, sigue: undefined }] } } as SimulationConfig;
    for (const o of e.opciones) {
      const sim = abrir(lanzada, solo);
      sim.step();
      const d = sim.decisions.forActor(YO).find((x) => x.tipo === `evento:${e.id}`);
      expect(d, e.id).toBeDefined();
      expect(sim.decide(d!.id, o.id, YO)).toEqual({ ok: true });
      expect(sim.history.query({ tipo: 'efectos_sin_aplicar' }), `${e.id}:${o.id}`).toEqual([]);
    }
  }
}, 30_000);

it('guardar y seguir da lo mismo en plena campaña, y una partida de antes de la 12C sigue', () => {
  const a = abrir(lanzada);
  a.act(YO, 'campania.acto', { provincia: 'salta' });
  const b = abrir(serialize(a));
  for (const s of [a, b]) hasta(s, VOTO + 2);
  expect(serialize(b)).toBe(serialize(a));

  const vieja = JSON.parse(lanzada);
  const quitar = (x: any): void => { if (x && typeof x === 'object') { delete x.campania; Object.values(x).forEach(quitar); } };
  quitar(vieja);
  const sim = abrir(JSON.stringify(vieja));
  hasta(sim, VOTO + 1);
  expect(el(sim).historial.presidenciales).toHaveLength(1);
}, 30_000);
