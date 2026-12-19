/** D-112: the map and the engine use the same table: what is not a province has no seats, governor or share of taxes. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  categoriaTerritorial, crearPartida, deserialize, diaHistorico, formatISO, fronteraDe, gobernantesDe, parseISO, provinciaHistoricaDisponible, serialize, sistemasDelJuego,
  type EstadoCongreso, type EstadoFiscal, type EstadoProvincias, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { provincias, resumir } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
type Sim = ReturnType<typeof crearPartida>;
const gobierno = (historico: string) => { const s = crearPartida(config, { historico, semilla: 'mapa' }); s.step(); return s; };
const bancas = (s: Sim, id: string) => Object.values((s.state.congreso as EstadoCongreso).bancas).filter((b) => b.distrito === id);
const cat = (s: Sim, id: string) => categoriaTerritorial(s.state, s.today, id);
const hasta = (s: Sim, iso: string) => s.advance(parseISO(iso) - diaHistorico(s.state, s.today), { detenerEnDecision: false });

describe('jurisdicciones', () => {
  it('lo que el mapa no llama provincia, el motor tampoco lo trata como tal, en los 66 mandatos', () => {
    for (const g of gobernantesDe(config.contenido)) {
      const s = gobierno(g.id);
      const { jurisdicciones } = s.state.provincias as EstadoProvincias;
      for (const id of Object.keys(jurisdicciones)) {
        const es = provinciaHistoricaDisponible(s.state, s.today, id);
        expect(['provincia', 'provincia_autonoma', 'jurisdiccion_propia', 'capital_federal'].includes(cat(s, id)), `${g.id}: ${id}`).toBe(id === 'caba' && !es ? ['provincia', 'jurisdiccion_propia'].includes(cat(s, 'buenos_aires')) : es);
        if (es) continue;
        expect(bancas(s, id), `${g.id}: bancas de ${id}`).toHaveLength(0);
        expect(jurisdicciones[id]!.gobernador, `${g.id}: gobernador de ${id}`).toBeNull();
        expect((s.state.fiscal as EstadoFiscal).provincias[id]!.mes.coparticipacion, `${g.id}: coparticipación de ${id}`).toBe(0);
        expect(provincias(s).some((p) => p.id === id)).toBe(false);
      }
    }
  }, 60_000);

  it('Rosas gobierna Buenos Aires: las demás son autónomas, y al sur y en el Chaco no manda nadie de Buenos Aires', () => {
    const s = gobierno('rosas_1835');
    expect(cat(s, 'buenos_aires')).toBe('jurisdiccion_propia');
    expect(cat(s, 'cordoba')).toBe('provincia_autonoma');
    expect(cat(s, 'caba')).toBe('jurisdiccion_propia');
    expect(cat(s, 'neuquen')).toBe('frontera');
    const yo = s.playerActors()[0]!.id;
    expect(s.preview(yo, 'ejecutivo.intervencion_federal', { provincia: 'cordoba', causal: 'sedicion', interventor: 'x' }).estado).toBe('no_disponible');
    expect(resumir(s).mapaHistorico!.frontera).toBe('f1835');
  });

  it('el Estado de Buenos Aires está aparte de la Confederación hasta que jura la Constitución, en 1860', () => {
    const s = gobierno('derqui_1860');
    expect(cat(s, 'buenos_aires')).toBe('estado_separado');
    expect(bancas(s, 'buenos_aires')).toHaveLength(0);
    hasta(s, '1860-10-22');
    expect(cat(s, 'buenos_aires')).toBe('provincia');
    expect(cat(gobierno('obligado_1853'), 'buenos_aires')).toBe('jurisdiccion_propia');
  });

  it('Roca: los territorios nacen con la Ley 1532, el 16 de octubre de 1884, no antes', () => {
    const s = gobierno('roca_1880');
    expect(cat(s, 'rio_negro')).toBe('frontera');
    expect(resumir(s).mapaHistorico!.frontera).toBe('f1879');
    const r = gobierno('juarez_celman_1886');
    expect(cat(r, 'rio_negro')).toBe('territorio_nacional');
    expect(resumir(r).mapaHistorico!.territorios).toHaveLength(9);
    expect([fronteraDe('1884-10-15'), fronteraDe('1884-10-16'), fronteraDe('1946-01-01')]).toEqual(['f1879', 'f1884', null]);
  });

  it('Tierra del Fuego es territorio al asumir Menem y provincia desde abril de 1990: gana bancas y las conserva al guardar', () => {
    const s = gobierno('menem_1989');
    expect(cat(s, 'tierra_del_fuego')).toBe('territorio_nacional');
    expect(resumir(s).mapaHistorico!.territorios[0]!.nota).toMatch(/Será provincia el 26\/04\/1990 \(Ley 23\.775\)/);
    hasta(s, '1990-04-25');
    expect(bancas(s, 'tierra_del_fuego')).toHaveLength(0);
    hasta(s, '1990-04-26');
    expect(cat(s, 'tierra_del_fuego')).toBe('provincia');
    const suyas = bancas(s, 'tierra_del_fuego');
    expect(suyas.filter((b) => b.camara === 'senado')).toHaveLength(2);
    expect(suyas.filter((b) => b.camara === 'diputados').length).toBeGreaterThan(0);
    expect(s.history.query({ tipo: 'nueva_provincia' })).toHaveLength(1);
    const r = deserialize(serialize(s), config).sim;
    for (const x of [s, r]) x.advance(40, { detenerEnDecision: false });
    expect(serialize(r)).toBe(serialize(s));
    expect(bancas(r, 'tierra_del_fuego')).toHaveLength(suyas.length);
    expect(r.history.query({ tipo: 'nueva_provincia' })).toHaveLength(1);
    expect(formatISO(diaHistorico(r.state, r.today))).toBe('1990-06-05');
  });

  it('en una partida común siguen las 24 jurisdicciones y las 329 bancas', () => {
    const s = crearPartida(config, { semilla: 'comun' });
    s.step();
    expect(Object.keys((s.state.congreso as EstadoCongreso).bancas)).toHaveLength(329);
    expect(provincias(s)).toHaveLength(24);
  });
});
