/** Etapa 13B: what a government says and what it does (D-100). */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  contradicciones, crearPartida, deserialize, ideologiaEfectiva, serialize, sistemasDelJuego,
  type ContentBundle, type EstadoActores, type EstadoDoctrina, type Simulation, type SimulationConfig,
} from '../src';
import { perfil, propuestas } from '../../vista/src/perfil';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

const PRES = 'martin_echeverry';
let config: SimulationConfig;
beforeAll(async () => {
  const contenido: ContentBundle = sinIniciativa((await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle);
  config = { sistemas: sistemasDelJuego(), contenido };
});
const crear = (dias = 3) => {
  const s = crearPartida(config, { semilla: 'd13' });
  s.advance(dias, { detenerEnDecision: false });
  return s;
};
const huella = (s: Simulation, id = PRES) => (s.state.doctrina as EstadoDoctrina).huellas[id];
const ctx = (s: Simulation) => ({ estado: s.state, contenido: <T,>(t: string) => s.contenido[t] as T });
const personajes = (s: Simulation) => (s.state.actores as EstadoActores).personajes;
/** The President takes these measures, a month apart. */
function insistir(s: Simulation, medidas: [string, unknown][]) {
  for (const [accion, params] of medidas) {
    expect(s.act(PRES, accion, params, { aceptarRiesgo: true }).estado, accion).toBe('ejecutada');
    s.advance(31, { detenerEnDecision: false });
  }
}
const AL_MERCADO: [string, unknown][] = [['economia.cepo', { activo: false }], ['fiscal.financiar_con_emision', { fraccion: 0 }], ['fiscal.modificar_tributo_dnu', { tributo: 'ganancias', variacion: -5 }], ['fiscal.modificar_tributo_dnu', { tributo: 'otros', variacion: -5 }]];
const AL_ESTADO: [string, unknown][] = [['fiscal.financiar_con_emision', { fraccion: 0.5 }], ['fiscal.modificar_tributo_dnu', { tributo: 'ganancias', variacion: 10 }], ['fiscal.modificar_tributo_dnu', { tributo: 'otros', variacion: 10 }], ['fiscal.modificar_tributo_dnu', { tributo: 'debitos_creditos', variacion: 10 }]];

describe('lo que hace', () => {
  it('cada medida deja su marca en el eje que corresponde, y la ley la trae del proyecto', () => {
    const s = crear();
    s.act(PRES, 'economia.cepo', { activo: false });
    expect(huella(s)!.medidas.at(-1)!.orientacion).toEqual({ economia: 50 });
    s.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    expect(huella(s)!.medidas.at(-1)!.orientacion.internacional).toBeGreaterThan(0);
  });
  it('prohibido: lo que no tiene que ver con ideas, los nombramientos y lo que hacen los que no gobiernan', () => {
    const s = crear();
    s.act(PRES, 'encuestas.encargar', {});
    expect(huella(s)).toBeUndefined();
    s.act('romina_spadaro', 'carrera.hablar', { postura: 'criticar' });
    expect(huella(s, 'romina_spadaro')).toBeUndefined();
  });
  it('lo viejo se olvida: sin medidas nuevas, al tiempo no se puede juzgar', () => {
    const s = crear();
    s.act(PRES, 'economia.cepo', { activo: false });
    s.act(PRES, 'fiscal.financiar_con_emision', { fraccion: 0 });
    s.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const minimo = (config.contenido['doctrina.medidas'] as { minimo_de_medidas: number }).minimo_de_medidas;
    expect(ideologiaEfectiva(huella(s), minimo).economia).toBeGreaterThan(0);
    s.advance(400, { detenerEnDecision: false });
    expect(ideologiaEfectiva(huella(s), minimo).economia).toBeUndefined();
  });
});

describe('cuando dice una cosa y hace otra', () => {
  it('ir más lejos para el mismo lado no es contradicción', () => {
    const s = crear();
    personajes(s)[PRES]!.ideologia.economia = 20;
    insistir(s, AL_MERCADO);
    expect(contradicciones(ctx(s), PRES)).toEqual([]);
  });
  it('ir para el otro lado sí: se publica, y los que comparten la idea lo anotan', () => {
    const s = crear();
    personajes(s)[PRES]!.ideologia.economia = 40;
    const ofendida = 'agustina_rocca';
    const antes = (personajes(s)[ofendida]!.relaciones[PRES] ?? []).length;
    const senales: { eje: string; dijo: string; hizo: string }[] = [];
    s.observe('doctrina.contradiccion', (x) => { senales.push(x.datos as never); });
    insistir(s, AL_ESTADO);
    s.advance(40, { detenerEnDecision: false });
    expect(senales.find((x) => x.eje === 'economia')).toMatchObject({ dijo: 'mercado', hizo: 'Estado' });
    // Raising taxes by decree also goes against what a republican says.
    expect(senales.find((x) => x.eje === 'institucional')).toMatchObject({ dijo: 'republicano', hizo: 'decisionista' });
    expect((personajes(s)[ofendida]!.relaciones[PRES] ?? []).length).toBeGreaterThan(antes);
    const veces = s.history.query({ tipo: 'contradiccion_ideologica' }).length;
    expect(veces).toBe(senales.length);
    // The same reproach does not come back every month.
    s.advance(60, { detenerEnDecision: false });
    expect(s.history.query({ tipo: 'contradiccion_ideologica' }).length).toBe(veces);
  }, 30_000);
});

describe('en pantalla', () => {
  it('el perfil muestra lo que dice, su partido y, cuando hay datos, lo que hace', () => {
    const s = crear();
    expect(perfil(s, PRES)!.hayDatos).toBe(false);
    insistir(s, AL_MERCADO.slice(0, 3));
    const p = perfil(s, PRES)!;
    expect(p.hayDatos).toBe(true);
    expect(p.ejes.find((e) => e.eje === 'economia')!.efectiva).toBeGreaterThan(0);
    expect(p.medidas.at(-1)!.titulo).toMatch(/cepo/i);
  });
  it('los suyos le proponen lo que va con sus ideas y se puede hacer hoy', () => {
    const s = crear();
    personajes(s)[PRES]!.ideologia.economia = 60;
    const de = propuestas(s, PRES);
    expect(de.length).toBeGreaterThan(0);
    for (const p of de) expect(s.preview(PRES, p.accion, p.params).estado).toBe('disponible');
    expect(de.map((p) => p.texto)).not.toContain('Poner el cepo para cuidar las reservas');
    personajes(s)[PRES]!.ideologia.economia = -60;
    expect(propuestas(s, PRES).map((p) => p.texto)).not.toContain('Levantar el cepo');
  });
});

it('guardar y seguir da lo mismo', () => {
  const a = crear();
  a.act(PRES, 'economia.cepo', { activo: false });
  const b = deserialize(serialize(a), config).sim;
  for (const s of [a, b]) s.advance(70, { detenerEnDecision: false });
  expect(serialize(b)).toBe(serialize(a));
});
