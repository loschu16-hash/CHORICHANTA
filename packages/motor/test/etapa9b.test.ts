/**
 * Etapa 9B: what is said (HUM-01). Speeches say what is true that day, promises
 * are measured a year later, and journalists ask. Closes Etapa 9.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  cumplida, deserialize, parseISO, serialize, Simulation, sistemasDelJuego, TONOS, valorDelDiscurso,
  type ContentBundle, type DatosPalabra, type EstadoActores, type EstadoEconomia, type EstadoMedios, type EstadoPalabra, type EstadoSociedad, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let d: DatosPalabra;
const PRES = 'martin_echeverry';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = carga.bundle;
  d = bundle['palabra.datos'] as DatosPalabra;
});

const config = (cambiar: (x: DatosPalabra) => void = () => {}): SimulationConfig => {
  const b = sinIniciativa(bundle);
  const p = structuredClone(b['palabra.datos']) as DatosPalabra;
  cambiar(p);
  return { sistemas: sistemasDelJuego(), contenido: { ...b, 'palabra.datos': p } };
};
const crear = (hasta = '2028-01-10', c = config()) => {
  const sim = Simulation.create(c, { escenario: 'asuncion_2027', semilla: 'a1' });
  sim.advance(parseISO(hasta) - sim.today, { detenerEnDecision: false });
  return sim;
};
const pal = (sim: Simulation) => sim.state.palabra as EstadoPalabra;
const eco = (sim: Simulation) => sim.state.economia as EstadoEconomia;
const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const hablar = (sim: Simulation, tono: string, promesa: string | null = null) => sim.act(PRES, 'palabra.discurso', { tono, promesa });
const motivos = (sim: Simulation, p: unknown) => {
  const r = sim.preview(PRES, 'palabra.discurso', p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const impactos = (sim: Simulation) => (sim.state.sociedad as EstadoSociedad).impactos.map((x) => x.evento);

describe('discursos', () => {
  const medio = { carisma: 50, competencia: 50 };
  const v = (tono: (typeof TONOS)[number], r = medio, humor = 0, recientes = 0, promete = false) => valorDelDiscurso(d.discurso, tono, r, humor, recientes, promete);

  it('cada tono le sirve a una persona y a un momento', () => {
    expect(v('triunfalista', medio, 0.8)).toBeGreaterThan(v('sincero', medio, 0.8));
    expect(v('triunfalista', medio, -0.8)).toBeLessThan(-0.5);
    expect(v('sincero', medio, -0.8)).toBeGreaterThan(v('sincero', medio, 0.8));
    expect(v('epico', { carisma: 90, competencia: 50 })).toBeGreaterThan(v('epico', { carisma: 30, competencia: 50 }));
    expect(v('tecnico', { carisma: 50, competencia: 90 })).toBeGreaterThan(v('tecnico', medio));
    expect(v('sincero', medio, 0, 3)).toBeLessThan(v('sincero', medio, 0, 0));
    expect(v('sincero', medio, 0, 0, true)).toBeGreaterThan(v('sincero', medio));
  });

  it('el texto dice lo que es verdad ese día, sin huecos', () => {
    const sim = crear();
    eco(sim).precios.inflacionMensual = 9.5;
    for (const tono of TONOS) {
      const gemela = deserialize(serialize(sim), config()).sim;
      expect(hablar(gemela, tono, 'empleo').estado).toBe('ejecutada');
      const { texto } = pal(gemela).discursos.at(-1)!;
      expect(texto).not.toMatch(/[{}]/);
      expect(texto).not.toContain('ya no saben qué hacer los martes');
      expect(texto).toContain(d.promesas.opciones.find((x) => x.id === 'empleo')!.texto);
      expect(impactos(gemela)).toContain('discurso');
    }
  });

  it('prohibido: hablar a cada rato, prometer lo que no existe o dos veces lo mismo; y solo el presidente', () => {
    const sim = crear();
    expect(motivos(sim, { tono: 'sincero', promesa: 'asfalto_lunar' })).toMatch(/No existe la promesa/);
    expect(sim.preview('claudia_ferran', 'palabra.discurso', { tono: 'epico' }).estado).toBe('imposible');
    hablar(sim, 'sincero', 'empleo');
    dias(sim, 10);
    expect(motivos(sim, { tono: 'epico' })).toMatch(/Hablaste hace poco/);
    dias(sim, 20);
    expect(motivos(sim, { tono: 'epico', promesa: 'empleo' })).toMatch(/ya lo prometiste/);
    expect(motivos(sim, { tono: 'epico', promesa: 'pobreza' })).toBe('');
  });

  it('no repite la apertura del discurso anterior', () => {
    const sim = crear();
    const aperturas = [0, 1, 2].map(() => {
      hablar(sim, 'epico');
      dias(sim, 26);
      return d.aperturas.epico.findIndex((a) => pal(sim).discursos.at(-1)!.texto.startsWith(a));
    });
    expect(new Set(aperturas).size).toBe(3);
  });

  it('el discurso de apertura de sesiones también tiene texto, y su efecto es el de siempre', () => {
    const sim = crear('2028-02-25');
    expect(sim.act(PRES, 'ejecutivo.discurso_apertura', { tono: 'conciliador' }).estado).toBe('ejecutada');
    sim.advance(1, { detenerEnDecision: false });
    expect(pal(sim).discursos.at(-1)).toMatchObject({ ocasion: 'apertura', promesa: null });
    expect(impactos(sim)).not.toContain('discurso');
  });
});

describe('promesas', () => {
  it('se miden: bajar, subir, llegar a un mínimo o no hacer algo', () => {
    expect([cumplida({ var: 'x', baja: 0.5 }, 4, 2, 0), cumplida({ var: 'x', baja: 0.5 }, 4, 2.1, 0)]).toEqual([true, false]);
    expect([cumplida({ var: 'x', sube: 0.2 }, 100, 120, 0), cumplida({ var: 'x', sube: 0.2 }, 100, 119, 0)]).toEqual([true, false]);
    expect([cumplida({ var: 'x', al_menos: 0 }, null, 0.1, 0), cumplida({ var: 'x', al_menos: 0 }, null, -0.1, 0)]).toEqual([true, false]);
    expect([cumplida({ sin_hecho: 'x' }, null, 0, 0), cumplida({ sin_hecho: 'x' }, null, 0, 1)]).toEqual([true, false]);
  });

  const corta = () => config((x) => { x.promesas.plazo = 60; });
  it('a su plazo, cumplir o no cumplir se nota en la gente y en los diarios', () => {
    const correr = (devalua: boolean) => {
      const sim = crear('2028-01-10', corta());
      hablar(sim, 'sincero', 'dolar');
      dias(sim, 20);
      if (devalua) sim.act(PRES, 'economia.devaluar', { porcentaje: 20 });
      dias(sim, 41);
      return sim;
    };
    const [bien, mal] = [correr(false), correr(true)];
    expect(bien.history.count({ tipo: 'promesa_cumplida', etiqueta: 'dolar' })).toBe(1);
    expect(impactos(bien)).toContain('promesa_cumplida');
    expect(mal.history.count({ tipo: 'promesa_incumplida', etiqueta: 'dolar' })).toBe(1);
    expect((mal.state.medios as EstadoMedios).noticias.some((n) => n.tipo === 'promesa_incumplida')).toBe(true);
    expect(pal(mal).promesas).toEqual([]);
  });

  it('a quien ya no es presidente no se le reclama', () => {
    const sim = crear('2028-01-10', corta());
    hablar(sim, 'sincero', 'dolar');
    sim.inyectar([{ op: 'roles', actor: PRES, quitar: ['presidente'] }, { op: 'roles', actor: 'claudia_ferran', agregar: ['presidente'], quitar: ['vicepresidente'] }], CAUSA);
    dias(sim, 61);
    expect(sim.history.count({ tipo: 'promesa_cumplida' }) + sim.history.count({ tipo: 'promesa_incumplida' })).toBe(0);
  });
});

describe('conferencias de prensa', () => {
  const conferencia = () => {
    const sim = crear();
    expect(sim.act(PRES, 'medios.conferencia_de_prensa', {}).estado).toBe('ejecutada');
    dias(sim, 1);
    return { sim, x: sim.decisions.forActor(PRES).find((y) => y.tipo.startsWith('pregunta:'))! };
  };

  it('después, un periodista pregunta algo que viene al caso', () => {
    const { sim, x } = conferencia();
    const p = d.preguntas.find((y) => `pregunta:${y.id}` === x.tipo)!;
    expect(sim.evaluate(p.condicion)).toBe(true);
    expect(x.titulo).not.toMatch(/[{}]/);
    expect(x.opciones.map((o) => o.id)).toEqual(['concreta', 'evasiva', 'pelea']);
  });

  it('contestar cae bien; pelearse deja un enemigo con micrófono', () => {
    const opinion = (opcion: string) => {
      const { sim, x } = conferencia();
      sim.decide(x.id, opcion, PRES);
      const periodista = sim.history.query({ tipo: 'respuesta_en_conferencia' })[0]!.actores![1]!;
      return ((sim.state.actores as EstadoActores).personajes[periodista]!.relaciones[PRES] ?? []).reduce((t, m) => t + m.valor, 0);
    };
    expect(opinion('concreta')).toBeGreaterThan(opinion('evasiva'));
    expect(opinion('pelea')).toBeLessThan(opinion('evasiva') - 10);
  });
});

describe('frases', () => {
  it('cada uno habla como quien es, y nadie repite enseguida', () => {
    const c = config((x) => { x.frases = structuredClone(d.frases); x.frases_cada = 2; });
    const sim = crear('2028-03-20', c);
    const dichas = pal(sim).frases;
    expect(dichas.length).toBeGreaterThan(15);
    expect(new Set(dichas.map((f) => f.texto)).size).toBe(dichas.length);
    const per = (sim.state.actores as EstadoActores).personajes;
    for (const f of dichas) {
      const def = d.frases.find((x) => x.id === f.id)!;
      expect(def.textos).toContain(f.texto);
      const donde = def.quien.donde as { igual?: string } | undefined;
      if (donde?.igual) expect(per[f.quien]!.arquetipo, f.texto).toBe(donde.igual);
      expect(f.quien).not.toBe(PRES);
    }
  });
});

describe('la IA y el guardado', () => {
  const libre = () => ({ sistemas: sistemasDelJuego(), contenido: bundle });

  it('un presidente de la IA habla y contesta; guardar y seguir = no guardar', () => {
    const a = Simulation.create(libre(), { escenario: 'asuncion_2027', semilla: 'a1' });
    a.state.nucleo.actores[PRES]!.controlador = 'ia';
    dias(a, 400);
    const { sim: b } = deserialize(serialize(a), libre());
    for (const s of [a, b]) dias(s, 200);
    expect(serialize(b)).toBe(serialize(a));
    expect(a.history.count({ tipo: 'discurso' })).toBeGreaterThan(1);
    const respuestas = new Set(a.history.query({ tipo: 'respuesta_en_conferencia' }).map((h) => h.etiquetas![1]));
    expect(respuestas.size).toBeGreaterThan(0);
    expect([...respuestas]).not.toEqual(['evasiva']);
  }, 60_000);

  it('una partida de la 9A carga y ya se puede hablar', () => {
    const c = config();
    const g = JSON.parse(serialize(crear('2028-03-05', c)));
    delete g.estado.palabra;
    delete g.sistemas.palabra;
    const { sim } = deserialize(JSON.stringify(g), c);
    dias(sim, 1);
    expect(hablar(sim, 'tecnico').estado).toBe('ejecutada');
    expect(pal(sim).discursos).toHaveLength(1);
  });
});
