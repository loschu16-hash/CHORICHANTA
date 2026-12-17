/** Etapa 10A: what is shown of a game. It is read-only and shows what the player can know (D-010, D-074). */
import { beforeAll, describe, expect, it } from 'vitest';
import { parseISO, serialize, Simulation, sistemasDelJuego, type ContentBundle, type EstadoEconomia, type EstadoSociedad } from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { AREAS, crearRelator, mill, periodo, resumir, separarIcono, serieDeAprobacion, type Hecho } from '../src';

let contenido: ContentBundle;
beforeAll(async () => {
  contenido = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
});
const crear = (semilla = 'a1') => Simulation.create({ sistemas: sistemasDelJuego(), contenido }, { escenario: 'asuncion_2027', semilla });
const correr = (sim: Simulation, dias: number) => sim.advance(dias, { detenerEnDecision: false });

describe('hechos', () => {
  it('todo lo que se narra en un mandato tiene un área y ningún dato interno a la vista', () => {
    const sim = crear();
    sim.state.nucleo.actores['martin_echeverry']!.controlador = 'ia';
    const hechos: Hecho[] = [];
    const relatar = crearRelator(sim);
    sim.observe('*', (s) => {
      const h = relatar(s);
      if (h) hechos.push(h);
    });
    correr(sim, 1461);
    expect(hechos.length).toBeGreaterThan(500);
    expect(new Set(hechos.map((h) => h.area)).size).toBeGreaterThan(9);
    for (const h of hechos) {
      expect(AREAS[h.area]).toBeTruthy();
      expect(h.texto).not.toMatch(/undefined|NaN|\[object|\(comando/);
      expect(h.texto).not.toMatch(/^\p{Extended_Pictographic}/u);
    }
  });
  it('separa el icono y rechaza uno que no conoce', () => {
    expect(separarIcono('⚖️  la Corte falló')).toEqual({ area: 'justicia', texto: 'La Corte falló' });
    expect(() => separarIcono('🦄 nada')).toThrow(/icono/);
    expect(() => separarIcono('sin icono')).toThrow(/icono/);
  });
});

describe('resumen', () => {
  it('mirar no cambia la partida', () => {
    const a = crear();
    const b = crear();
    for (let i = 0; i < 90; i++) {
      a.step();
      resumir(a);
      b.step();
    }
    expect(serialize(a)).toBe(serialize(b));
  });
  it('se puede mandar entre hilos y trae lo del escritorio', () => {
    const sim = crear();
    const r = sim.advance(200);
    expect(r.motivo).toBe('decision');
    const v = resumir(sim);
    expect(JSON.parse(JSON.stringify(v))).toEqual(structuredClone(v));
    expect(v.jugador).toMatchObject({ nombre: 'Martín Echeverry', gobierna: true });
    expect(v.decisiones).toHaveLength(r.decisiones.length);
    expect(v.decisiones[0]!.faltan).toBe(r.decisiones[0]!.vence! - sim.today);
    expect(v.mandato.desde).toBe(parseISO('2027-12-10'));
    expect(v.mandato.hasta).toBe(parseISO('2031-12-10'));
    expect(v.mandato.hitos[0]!.dia).toBe(parseISO('2029-10-28'));
  });
  it('muestra lo que se publica, no lo que pasa de verdad (D-010)', () => {
    const sim = crear();
    correr(sim, 60);
    const antes = JSON.stringify(resumir(sim).grupos);
    const eco = sim.state.economia as EstadoEconomia & { precios: Record<string, number> };
    for (const k of Object.keys(eco.precios)) if (typeof eco.precios[k] === 'number') eco.precios[k]! *= 3;
    const soc = sim.state.sociedad as unknown as Record<string, unknown>;
    for (const k of Object.keys(soc)) if (typeof soc[k] === 'number') soc[k] = 1;
    expect(JSON.stringify(resumir(sim).grupos)).toBe(antes);
    void (soc as unknown as EstadoSociedad);
  });
  it('junta en uno el mismo titular de varios medios', () => {
    const sim = crear();
    correr(sim, 120);
    const t = resumir(sim).titulares;
    expect(t.length).toBeGreaterThan(3);
    expect(new Set(t.map((x) => x.dia + x.titular)).size).toBe(t.length);
  });
  it('antes del primer día y sin cargo también funciona', () => {
    expect(resumir(crear()).empezo).toBe(false);
    const sim = crear();
    sim.step();
    sim.state.nucleo.actores['martin_echeverry']!.roles = [];
    expect(resumir(sim).jugador).toMatchObject({ cargo: 'Sin cargo público', gobierna: false });
  });
});

describe('cifras', () => {
  it('escribe períodos y montos como la gente', () => {
    expect(periodo('2028-01')).toBe('enero de 2028');
    expect(periodo('2028-T3')).toBe('trimestre 3 de 2028');
    expect(periodo('2028-S1')).toBe('semestre 1 de 2028');
    expect(mill(-770_000)).toBe('−$0,77 billones');
  });
  it('promedia la última de cada encuestadora', () => {
    const e = (encuestadora: string, dia: number, aprobacion: number) => ({ encuestadora, dia, aprobacion, muestra: 1, margen: 1, porEstrato: {}, intencion: null });
    expect(serieDeAprobacion([e('a', 1, 40), e('b', 2, 60), e('a', 3, 50)])).toEqual([{ dia: 1, valor: 40 }, { dia: 2, valor: 50 }, { dia: 3, valor: 55 }]);
  });
});
