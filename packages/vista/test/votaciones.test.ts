/** D-120: the day a chamber votes is shown seat by seat, with who, how and why; and the Senate has the seats of its time. */
import { beforeAll, describe, expect, it } from 'vitest';
import { crearPartida, deserialize, serialize, sistemasDelJuego, type EstadoCongreso, type SimulationConfig } from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { escenasDelDia, examinar, modos, votacionesHechas, type EscenaVotacion } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
type Sim = ReturnType<typeof crearPartida>;
const legislador = () => {
  const quien = modos(config.contenido).find((m) => m.id === 'legislador')!.personajes.find((p) => p.cargo.startsWith('Diputad'))!;
  return crearPartida(config, { semilla: 'voto', modo: 'legislador', personaje: quien.id });
};
const yo = (s: Sim) => s.playerActors()[0]!;
const congreso = (s: Sim) => s.state.congreso as EstadoCongreso;
/** Plays day by day and collects every scene, until there are `cuantas` or the days run out. */
function jugar(s: Sim, dias: number, cuantas: number): EscenaVotacion[] {
  const out: EscenaVotacion[] = [];
  for (let i = 0; i < dias && out.length < cuantas; i++) {
    const antes = votacionesHechas(s);
    s.advance(1, { detenerEnDecision: false });
    out.push(...escenasDelDia(s, antes));
  }
  return out;
}

describe('la escena de una votación', () => {
  it('en modo Congreso aparecen las de la propia Cámara, con las cuentas cerradas', () => {
    const s = legislador();
    const suya = yo(s).roles.some((r) => r.startsWith('diputado:')) ? 'Cámara de Diputados' : 'Senado';
    const escenas = jugar(s, 260, 4);
    expect(escenas.length).toBeGreaterThan(0);
    expect(new Set(escenas.map((e) => e.id)).size).toBe(escenas.length);
    for (const e of escenas) {
      expect(e.camara).toBe(suya);
      const { si, no, duda, ausente } = e.cuenta;
      const porBloque = e.bloques.reduce((t, b) => t + b.cuenta.si + b.cuenta.no + b.cuenta.duda + b.cuenta.ausente, 0);
      expect(porBloque).toBe(si + no + duda + ausente);
      for (const l of ['si', 'no', 'duda', 'ausente'] as const) if (e.bancas.length) expect(e.bancas.filter((b) => b.voto === l)).toHaveLength(e.cuenta[l]);
      expect(e.bloques.filter((b) => b.mio).length).toBeLessThanOrEqual(1);
      expect(e.sigue.length).toBeGreaterThan(5);
      for (const x of e.personas) {
        expect(x.razon.length).toBeGreaterThan(5);
        expect(x.nombre, x.nombre).toMatch(/\(.+\)$/);
      }
    }
  }, 60_000);

  it('el color es del bloque, no del voto: hay propios en contra o ajenos a favor', () => {
    const s = legislador();
    const b = jugar(s, 260, 4).flatMap((e) => e.bancas);
    expect(b.some((x) => (x.mia && x.voto === 'no') || (!x.mia && x.voto === 'si'))).toBe(true);
  }, 60_000);

  it('a la Presidencia le muestra lo suyo, no cada votación del Congreso; guardar y cargar no repite escenas', () => {
    const s = crearPartida(config, { semilla: 'voto' });
    s.advance(90, { detenerEnDecision: false });
    s.act(yo(s).id, 'fiscal.ley_de_gasto', { partida: 'capital', variacion: 5 });
    const id = Object.values(congreso(s).proyectos).at(-1)!.id;
    const escenas = jugar(s, 200, 1);
    for (const e of escenas) {
      const p = congreso(s).proyectos[e.id.split(':')[0]!]!;
      expect(p.autor === yo(s).id || p.tipo === 'control' || p.tipo === 'mocion' || p.vetado).toBe(true);
    }
    expect(congreso(s).proyectos[id]).toBeDefined();
    const t = deserialize(serialize(s), config).sim;
    expect(escenasDelDia(t, votacionesHechas(t))).toEqual([]);
  }, 60_000);

  it('sin Congreso no se simula ninguna sesión', () => {
    const s = crearPartida(config, { semilla: 'voto', modo: 'dictadura' });
    expect(jugar(s, 60, 1)).toEqual([]);
  });
});

describe('el veto', () => {
  it('se puede vetar aunque la primera sanción haya juntado dos tercios: la insistencia viene después', () => {
    const s = crearPartida(config, { semilla: 'veto' });
    s.advance(90, { detenerEnDecision: false });
    s.act(yo(s).id, 'fiscal.ley_de_gasto', { partida: 'capital', variacion: 5 });
    const p = Object.values(congreso(s).proyectos).at(-1)!;
    Object.assign(p, { etapa: 'sancionado', plazoPromulgacion: s.today + 10 });
    p.votaciones.push({ dia: s.today, camara: 'senado', instancia: 'recinto', presentesQuorum: 72, quorum: true, si: 70, no: 2, abstenciones: 0, ausentes: 0, requerido: 37, aprobado: true, porBloque: {}, nominales: {}, desempate: null });
    expect(examinar(s, 'congreso.vetar', { proyecto: p.id, motivo: 'No hay con qué pagarlo' }).estado).toBe('disponible');
    expect(s.act(yo(s).id, 'congreso.vetar', { proyecto: p.id, motivo: 'No hay con qué pagarlo' }).estado).toBe('ejecutada');
    expect(congreso(s).proyectos[p.id]).toMatchObject({ vetado: true, insistencia: true });
  });
});

describe('el Senado de cada época', () => {
  const porProvincia = (historico: string) => {
    const s = crearPartida(config, { semilla: 'senado', historico });
    const n: Record<string, number> = {};
    for (const b of Object.values(congreso(s).bancas)) if (b.camara === 'senado') n[b.distrito] = (n[b.distrito] ?? 0) + 1;
    return n;
  };
  it('dos por provincia hasta la reforma de 1994, tres después', () => {
    for (const id of ['urquiza_1854', 'roca_1880', 'peron_1946', 'alfonsin_1983', 'menem_1989']) expect(new Set(Object.values(porProvincia(id))), id).toEqual(new Set([2]));
    for (const id of ['de_la_rua_1999', 'milei_2023']) expect(new Set(Object.values(porProvincia(id))), id).toEqual(new Set([3]));
    expect(porProvincia('urquiza_1854').buenos_aires).toBeUndefined();
  });

  it('siguen siendo dos después de una renovación', () => {
    const s = crearPartida(config, { semilla: 'senado', historico: 'alfonsin_1983' });
    s.advance(900, { detenerEnDecision: false });
    const n: Record<string, number> = {};
    for (const b of Object.values(congreso(s).bancas)) if (b.camara === 'senado') n[b.distrito] = (n[b.distrito] ?? 0) + 1;
    expect(new Set(Object.values(n))).toEqual(new Set([2]));
  }, 60_000);
});
