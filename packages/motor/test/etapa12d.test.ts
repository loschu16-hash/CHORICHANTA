/** Etapa 12D: a country made to measure (D-090). */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buscarModo, crearPartida, DE_SIEMPRE, deserialize, elegibles, escenarioDe, serialize, sistemasDelJuego,
  type CatalogoModos, type ContentBundle, type EstadoCongreso, type EstadoEconomia, type EstadoFiscal, type Simulation, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

const PRES = 'martin_echeverry';
let config: SimulationConfig;
let catalogo: CatalogoModos;
beforeAll(async () => {
  const contenido: ContentBundle = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
  config = { sistemas: sistemasDelJuego(), contenido };
  catalogo = contenido['modos.catalogo'] as CatalogoModos;
});
const crear = (ajustes?: Record<string, string>, personaje = PRES) => crearPartida(config, { modo: 'libre', personaje, semilla: 'd12', ajustes });
const deuda = (s: Simulation) => (s.state.fiscal as EstadoFiscal).deuda!.instrumentos.reduce((t, d) => t + d.capital, 0);
const bancas = (s: Simulation, camara: string) => Object.values((s.state.congreso as EstadoCongreso).bancas).filter((b) => b.camara === camara && ['arc', 'cre'].includes(b.partido)).length;

describe('modo libre', () => {
  it('todas las combinaciones arrancan: cada legislador con nombre conserva su banca', () => {
    let combinaciones: Record<string, string>[] = [{}];
    for (const a of catalogo.ajustes) combinaciones = combinaciones.flatMap((c) => a.opciones.map((o) => ({ ...c, [a.id]: o.id })));
    expect(combinaciones).toHaveLength(81);
    for (const c of combinaciones) expect(() => crear(c), JSON.stringify(c)).not.toThrow();
  }, 60_000);
  it('sin tocar nada es el escenario de siempre', () => {
    const siempre = Object.fromEntries(catalogo.ajustes.map((a) => [a.id, DE_SIEMPRE]));
    expect(escenarioDe(config.contenido, 'libre', PRES, siempre).datos).toEqual(escenarioDe(config.contenido, 'presidente').datos);
  });
  it('cada ajuste cambia el país, y no el escenario original', () => {
    const base = crear();
    const eco = (s: Simulation) => s.state.economia as EstadoEconomia;
    expect(eco(crear({ economia: 'ordenada' })).precios.inflacionMensual).toBeLessThan(eco(base).precios.inflacionMensual);
    expect(eco(crear({ economia: 'incendio' })).precios.inflacionMensual).toBeGreaterThan(eco(base).precios.inflacionMensual);
    expect(deuda(crear({ deuda: 'liviana' }))).toBeCloseTo(deuda(base) / 2, 0);
    expect(deuda(crear())).toBe(deuda(base));
  });
  it('si arrasó, el presidente tiene mayoría en las dos Cámaras; si no tiene a nadie, ni cerca', () => {
    const propio = crear({ congreso: 'propio' });
    expect(bancas(propio, 'diputados')).toBeGreaterThan(257 / 2);
    expect(bancas(propio, 'senado')).toBeGreaterThan(72 / 2);
    const hostil = crear({ congreso: 'hostil' });
    expect(bancas(hostil, 'diputados')).toBeLessThan(257 / 4);
    expect(bancas(hostil, 'senado')).toBeLessThan(72 / 4);
  });
  it('se puede ser presidente, gobernador o legislador, y no hay objetivos', () => {
    const modo = buscarModo(config.contenido, 'libre');
    const ids = elegibles(config.contenido, modo).map((p) => p.id);
    for (const id of [PRES, 'claudia_ferran', 'silvina_bianchi', 'romina_spadaro']) expect(ids).toContain(id);
    expect(modo.objetivos).toEqual([]);
  });
  it('no existe cualquier ajuste, y los otros modos no se arman a medida', () => {
    expect(() => crear({ economia: 'perfecta' })).toThrow(/No existe el ajuste/);
    expect(() => crear({ clima: 'lluvia' })).toThrow(/No existe el ajuste/);
    expect(() => crearPartida(config, { modo: 'presidente', ajustes: { deuda: 'liviana' } })).toThrow(/no se arma a medida/);
  });
  it('guardar y seguir da lo mismo', () => {
    const a = crear({ economia: 'incendio', congreso: 'hostil' }, 'silvina_bianchi');
    a.advance(40, { detenerEnDecision: false });
    const b = deserialize(serialize(a), config).sim;
    for (const s of [a, b]) s.advance(40, { detenerEnDecision: false });
    expect(serialize(b)).toBe(serialize(a));
  });
});
