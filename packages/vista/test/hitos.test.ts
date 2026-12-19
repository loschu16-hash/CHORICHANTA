/** D-121: the dated decisions of history. They arrive on their day, may be decided otherwise, and are never forced. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  crearPartida, deserialize, dictaduraVigente, gobernantesDe, parseISO, serialize, sistemasDelJuego, formatISO, diaHistorico,
  type DatosHitos, type EstadoCongreso, type EstadoControl, type EstadoHitos, type EstadoProvincias, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { archivoPartida, libro } from '../src';

let config: SimulationConfig;
let datos: DatosHitos;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
  datos = c.bundle['hitos.hitos'] as DatosHitos;
});
type Sim = ReturnType<typeof crearPartida>;
const nueva = (historico: string) => crearPartida(config, { semilla: 'hitos', historico });
const est = (s: Sim) => s.state.hitos as EstadoHitos;
const hoy = (s: Sim) => formatISO(diaHistorico(s.state, s.today));
const pendiente = (s: Sim, id: string) => Object.values(s.state.nucleo.decisiones).find((d) => d.tipo === `historia:hito:${id}`);
/** Day by day until a date, choosing what the test says and the default of everything else. */
function hasta(s: Sim, fecha: string, elecciones: Record<string, string> = {}, cada?: (s: Sim) => void): void {
  for (let i = 0; i < 12_000 && hoy(s) < fecha; i++) {
    s.advance(1, { detenerEnDecision: false });
    for (const [id, o] of Object.entries(elecciones)) {
      const d = pendiente(s, id);
      if (d) s.decide(d.id, o, d.actor);
    }
    cada?.(s);
  }
}

/** Nobody governs in this test: without this, the barracks would end the term before the date arrives. */
const sinGolpe = (s: Sim) => { (s.state.control as EstadoControl).conspiracion.tension = 0; };

describe('el contenido', () => {
  it('cada hito cae dentro del mandato que nombra', () => {
    const g = new Map(gobernantesDe(config.contenido).map((x) => [x.id, x]));
    for (const h of datos.hitos) {
      for (const m of h.mandatos) {
        expect(g.get(m), `${h.id}: ${m}`).toBeDefined();
        expect(h.fecha >= g.get(m)!.desde && (!g.get(m)!.hasta || h.fecha <= g.get(m)!.hasta!), `${h.id} en ${m}: ${h.fecha} (${g.get(m)!.desde} a ${g.get(m)!.hasta})`).toBe(true);
      }
    }
  });
});

describe('lo que firma cada opción', () => {
  it('toda medida existe y se puede firmar al empezar ese mandato', () => {
    for (const h of datos.hitos) {
      const con = (h.opciones ?? []).flatMap((o) => (o.medidas ?? []).map((m) => ({ o: o.id, ...m })));
      if (con.length === 0) continue;
      const s = nueva(h.mandatos[0]!);
      for (const m of con) expect(s.preview(s.playerActors()[0]!.id, m.accion, m.params).estado, `${h.id}/${m.o}: ${m.accion}`).toBe('disponible');
    }
  }, 60_000);

  it('reprimir nunca es una ventaja: ninguna opción con represión mejora la imagen ni la confianza', () => {
    for (const h of datos.hitos) {
      for (const o of h.opciones ?? []) {
        const efectos = (o.efectos ?? []) as { op: string; evento?: string; clave?: string; valor?: number }[];
        if (!efectos.some((e) => e.evento === 'represion')) continue;
        expect(o.aportes?.imagen ?? 0, `${h.id}/${o.id}`).toBeLessThanOrEqual(0);
        expect(efectos.some((e) => e.clave === 'economia.confianza' && e.valor! > 0), `${h.id}/${o.id}`).toBe(false);
      }
    }
  });

  it('Malvinas: la guerra se pierde y se paga después; no ordenarla es posible', () => {
    const [guerra, sin] = ['desembarcar', 'negociar'].map((o) => {
      const s = nueva('galtieri_1981');
      hasta(s, '1982-06-18', { malvinas: o }, sinGolpe);
      return s;
    }) as [Sim, Sim];
    expect(guerra.history.query({ tipo: 'rendicion_en_malvinas' })).toHaveLength(1);
    expect(sin.history.query({ tipo: 'rendicion_en_malvinas' })).toHaveLength(0);
    expect(libro(sin).alternativo.join()).toMatch(/Malvinas/);
  }, 60_000);
});

describe('en la partida', () => {
  it('llega el día que ocurrió, una sola vez, y no antes', () => {
    const s = nueva('rosas_1835');
    hasta(s, '1835-12-17');
    expect(est(s).resueltos.ley_de_aduanas).toBeUndefined();
    hasta(s, '1835-12-18');
    expect(est(s).resueltos.ley_de_aduanas).toBe('pendiente');
    const d = pendiente(s, 'ley_de_aduanas')!;
    s.decide(d.id, 'proteger', d.actor);
    s.advance(2, { detenerEnDecision: false });
    expect(est(s).resueltos.ley_de_aduanas).toBe('proteger');
    expect(s.history.query({ tipo: 'hito_historico' })).toHaveLength(1);
    expect(s.history.query({ tipo: 'hito_historico' })[0]!.datos!.motivo).toMatch(/En la historia real: Rosas dictó/);
    expect(pendiente(s, 'ley_de_aduanas')).toBeUndefined();
  }, 60_000);

  it('guardar con un hito pendiente no lo pierde ni lo repite', () => {
    const s = nueva('rosas_1835');
    hasta(s, '1835-12-18');
    const c = deserialize(serialize(s), config).sim;
    for (const x of [s, c]) { x.decide(pendiente(x, 'ley_de_aduanas')!.id, 'nada', x.playerActors()[0]!.id); x.advance(20, { detenerEnDecision: false }); }
    expect(serialize(c)).toBe(serialize(s));
    expect(c.history.query({ tipo: 'hito_historico' })).toHaveLength(1);
  }, 60_000);

  it('Urquiza gobierna sin Congreso hasta el 22 de octubre de 1854, en la misma partida', () => {
    const s = nueva('urquiza_1854');
    const solo = () => dictaduraVigente(s.state, s.today);
    expect(solo()).toBe(true);
    hasta(s, '1854-10-21');
    expect(solo()).toBe(true);
    hasta(s, '1854-10-23');
    expect(solo()).toBe(false);
    expect(Object.keys((s.state.congreso as EstadoCongreso).bancas).length).toBeGreaterThan(0);
    expect(est(s).resueltos.congreso_de_parana).toBeDefined();
  }, 60_000);

  it('la escena de Alberdi se puede saltear y no cambia ninguna regla', () => {
    const s = nueva('urquiza_director');
    hasta(s, '1852-07-22');
    const d = pendiente(s, 'las_bases')!;
    expect(d.opciones).toHaveLength(1);
    const antes = JSON.stringify(s.state.constitucion);
    s.decide(d.id, 'seguir', d.actor);
    expect(JSON.stringify(s.state.constitucion)).toBe(antes);
    s.advance(1, { detenerEnDecision: false });
    expect(est(s).resueltos.las_bases).toBe('seguir');
  }, 60_000);
});

describe('lo que el jugador hace imposible no ocurre', () => {
  it('sin Convención no hay artículo 14 bis; con ella, sí', () => {
    const [con, sin] = ['convocar', 'no'].map((o) => {
      const s = nueva('aramburu_1955');
      hasta(s, '1957-11-10', { convocar_convencion_1957: o, articulo_14_bis: 'aceptar' }, sinGolpe);
      return s;
    }) as [Sim, Sim];
    expect(est(sin).resueltos.articulo_14_bis).toBe('evitado');
    expect(sin.history.query({ tipo: 'hito_evitado' })).toHaveLength(1);
    expect(libro(sin).alternativo.join()).toMatch(/no hubo artículo 14 bis/);
    expect(est(con).resueltos.articulo_14_bis).toBe('aceptar');
    expect(con.history.query({ tipo: 'acta_institucional' }).length).toBeGreaterThan(0);
    expect(archivoPartida(con, '14 bis').total).toBeGreaterThan(0);
  }, 120_000);

  it('si Entre Ríos sigue con Rosas, no hay Pronunciamiento ni Caseros', () => {
    const s = nueva('rosas_1835');
    const leal = (x: Sim) => { (x.state.provincias as EstadoProvincias).jurisdicciones.entre_rios!.alineamiento = 95; };
    hasta(s, '1852-02-10', {}, leal);
    expect(est(s).resueltos.pronunciamiento).toBe('evitado');
    expect(est(s).resueltos.caseros).toBe('evitado');
    expect(s.playerActors()[0]!.roles).toContain('presidente');
  }, 240_000);
});

describe('lo que ya pasó', () => {
  it('una partida de antes de esto no recibe de golpe los hitos viejos', () => {
    const s = nueva('rosas_1835');
    hasta(s, '1835-11-01');
    const guardado = JSON.parse(serialize(s)) as Record<string, unknown>;
    for (const k of [guardado, ...Object.values(guardado)]) if (k && typeof k === 'object' && 'hitos' in k) delete (k as Record<string, unknown>).hitos;
    const c = deserialize(JSON.stringify(guardado), config).sim;
    c.advance(1, { detenerEnDecision: false });
    expect(est(c).desde).toBe(diaHistorico(c.state, c.today));
    expect(est(c).desde).toBeGreaterThan(parseISO('1835-04-13'));
  }, 60_000);
});
