/** D-124: the national territories, Los Andes included, and the governors the President appoints to them. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  crearPartida, deserialize, gobernadoresDeTerritorio, personajes, serialize, sistemasDelJuego, territoriosEl,
  type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { catalogo, examinar, resumir } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
type Sim = ReturnType<typeof crearPartida>;
const ACCION = 'historia.designar_gobernador';
const partida = (historico?: string) => {
  const s = crearPartida(config, { semilla: 'territorios', ...(historico ? { historico } : {}) });
  s.advance(3, { detenerEnDecision: false });
  return s;
};
const yo = (s: Sim) => s.playerActors()[0]!.id;
const libres = (s: Sim) => Object.values(s.state.nucleo.actores).filter((a) => a.roles.length === 0 && personajes(s.state)[a.id]?.activo).map((a) => a.id);
const ofrece = (s: Sim) => catalogo(s).some((a) => a.acciones.some((x) => x.id === ACCION));
const ids = (f: string) => territoriosEl(f).map((t) => t.id);

describe('qué era territorio en cada fecha', () => {
  it('Los Andes existe entre 1900 y 1943, y Tierra del Fuego es territorio hasta 1990', () => {
    expect(ids('1884-10-15')).toEqual([]);
    expect(ids('1899-12-31')).not.toContain('los_andes');
    expect(ids('1900-01-09')).toContain('los_andes');
    expect(ids('1943-09-20')).toHaveLength(10);
    expect(ids('1943-09-21')).not.toContain('los_andes');
    expect(ids('1990-04-25')).toEqual(['tierra_del_fuego']);
    expect(ids('1990-04-26')).toEqual([]);
  });
  it('la pantalla lo cuenta, sin bancas ni coparticipación', () => {
    const t = resumir(partida('yrigoyen_1916')).mapaHistorico!.territorios;
    expect(t.find((x) => x.id === 'los_andes')!.nota).toMatch(/Puna.*Jujuy, Salta y Catamarca/);
    expect(t.find((x) => x.id === 'chaco')!.nota).toMatch(/no tiene legisladores ni coparticipación.*lo nombra el Presidente/);
    expect(resumir(partida('peron_1946')).mapaHistorico!.territorios.some((x) => x.id === 'los_andes')).toBe(false);
  }, 60_000);
});

describe('nombrar gobernadores', () => {
  it('asume, lo agradece, figura en la pantalla, y se guarda', () => {
    const s = partida('yrigoyen_1916');
    const [a, b] = libres(s) as [string, string];
    expect(s.act(yo(s), ACCION, { territorio: 'chaco', personaje: a }).estado).toBe('ejecutada');
    expect(gobernadoresDeTerritorio(s.state).chaco!.persona).toBe(a);
    expect(resumir(s).mapaHistorico!.territorios.find((x) => x.id === 'chaco')!.nota).toContain(personajes(s.state)[a]!.nombre);
    // The one replaced loses the office; nobody holds two.
    expect(examinar(s, ACCION, { territorio: 'formosa', personaje: a }).estado).toBe('no_disponible');
    expect(s.act(yo(s), ACCION, { territorio: 'chaco', personaje: b }).estado).toBe('ejecutada');
    expect(s.state.nucleo.actores[a]!.roles).toEqual([]);
    const c = deserialize(serialize(s), config).sim;
    expect(gobernadoresDeTerritorio(c.state)).toEqual(gobernadoresDeTerritorio(s.state));
  }, 60_000);

  it('dura tres años', () => {
    const s = partida('yrigoyen_1916');
    const a = libres(s)[0]!;
    s.act(yo(s), ACCION, { territorio: 'chaco', personaje: a });
    (gobernadoresDeTerritorio(s.state).chaco!).hasta = s.today + 2;
    s.advance(1, { detenerEnDecision: false });
    expect(gobernadoresDeTerritorio(s.state).chaco).toBeDefined();
    s.advance(2, { detenerEnDecision: false });
    expect(gobernadoresDeTerritorio(s.state).chaco).toBeUndefined();
    expect(s.state.nucleo.actores[a]!.roles).not.toContain('gobernador_territorial:chaco');
  }, 60_000);

  it('no se puede con una provincia, ni donde no hay territorios, ni sin ser presidente', () => {
    const s = partida('yrigoyen_1916');
    const a = libres(s)[0]!;
    expect(s.act(yo(s), ACCION, { territorio: 'cordoba', personaje: a }).estado).not.toBe('ejecutada');
    expect(ofrece(s)).toBe(true);
    for (const h of [undefined, 'rosas_1835', 'urquiza_1854', 'menem_1989'] as const) {
      const x = partida(h);
      // Tierra del Fuego was the last one, until April 1990.
      if (h === 'menem_1989') { expect(ofrece(x)).toBe(true); continue; }
      expect(ofrece(x), h ?? 'actual').toBe(false);
      expect(x.act(yo(x), ACCION, { territorio: 'chaco', personaje: libres(x)[0]! }).estado, h ?? 'actual').not.toBe('ejecutada');
    }
    expect(s.act(a, ACCION, { territorio: 'chaco', personaje: a }).estado).not.toBe('ejecutada');
  }, 90_000);
});
