/** D-115: own bills with one measure or several, spending by law, which result a cut moves, and the media of each period. */
import { beforeAll, describe, expect, it } from 'vitest';
import { crearPartida, sistemasDelJuego, type EstadoCongreso, type EstadoFiscal, type SimulationConfig } from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { diario, ensayo, examinar } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
const partida = (o: object = {}, dias = 100) => {
  const s = crearPartida(config, { semilla: 'leyes', ...o });
  s.advance(dias, { detenerEnDecision: false });
  return s;
};
const yo = (s: ReturnType<typeof partida>) => s.playerActors()[0]!.id;

describe('proyectos propios', () => {
  it('con una sola medida se presenta con su título y su texto, y empieza en Diputados', () => {
    const s = partida();
    const p = { titulo: 'Jubilaciones primero', fundamentacion: 'Artículo 1.º: súbanse.', partes: [{ accion: 'fiscal.ley_de_gasto', params: { partida: 'jubilaciones', variacion: 5 } }] };
    expect(examinar(s, 'congreso.presentar_omnibus', p).motivos).toEqual([]);
    expect(s.act(yo(s), 'congreso.presentar_omnibus', p).estado).toBe('ejecutada');
    const x = Object.values((s.state.congreso as EstadoCongreso).proyectos).find((y) => y.titulo === 'Jubilaciones primero')!;
    expect(x).toMatchObject({ origen: 'diputados', fundamentacion: 'Artículo 1.º: súbanse.' });
    expect(examinar(s, 'congreso.presentar_omnibus', { titulo: 'Vacío', partes: [] }).estado).not.toBe('disponible');
  });

  it('presentarlo no cambia el gasto: recién al promulgarse', () => {
    const s = partida();
    const antes = (s.state.fiscal as EstadoFiscal).gasto.salarios;
    const e = ensayo(s, config, 'fiscal.ley_de_gasto', { partida: 'salarios', variacion: 10 });
    expect(s.act(yo(s), 'fiscal.ley_de_gasto', { partida: 'salarios', variacion: 10 }).estado).toBe('ejecutada');
    expect((s.state.fiscal as EstadoFiscal).gasto.salarios).toBe(antes);
    expect(e.cuando).toMatch(/Congreso/);
    expect(e.cambios.map((c) => c.que)).toEqual(expect.arrayContaining(['Costo por mes']));
  });
});

describe('qué resultado cambia un recorte', () => {
  it.each([100, 1])('dice el ahorro y separa el primario del financiero (día %i)', (dias) => {
    const e = ensayo(partida({}, dias), config, 'fiscal.reducir_gasto_discrecional', { partida: 'subsidios', porcentaje: 10, motivo: 'Ordenar las cuentas' });
    const fila = (x: RegExp) => e.cambios.find((c) => x.test(c.que))!;
    expect(fila(/^Ahorro/)).toBeDefined();
    expect(fila(/primario.*sin intereses/).despues).toMatch(/déficit|superávit/);
    expect(fila(/financiero.*con intereses/).despues).toMatch(/déficit|superávit/);
    expect(fila(/primario/).antes).not.toBe(fila(/financiero/).antes);
  });
});

describe('medios de cada época', () => {
  it('en 1880 hay diarios; la radio y la televisión llegan después', () => {
    const formatos = (historico?: string) => new Set(diario(partida(historico ? { historico } : {}, 2)).medios.map((m) => m.formato));
    expect([...formatos('roca_1880')]).toEqual(['Diario']);
    expect(formatos('peron_1946').has('Radio')).toBe(true);
    expect(formatos('peron_1946').has('Televisión')).toBe(false);
    expect(formatos().has('Streaming')).toBe(true);
  });
});
