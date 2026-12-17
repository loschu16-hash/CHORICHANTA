/** Etapa 10D: the provinces on the screen (D-079). */
import { beforeAll, describe, expect, it } from 'vitest';
import { serialize, Simulation, sistemasDelJuego, type ContentBundle, type EstadoProvincias } from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { examinar, plata, provincias } from '../src';

const PRES = 'martin_echeverry';
let contenido: ContentBundle;
beforeAll(async () => {
  contenido = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
});
const crear = (dias: number) => {
  const sim = Simulation.create({ sistemas: sistemasDelJuego(), contenido }, { escenario: 'asuncion_2027', semilla: 'a1' });
  sim.advance(dias, { detenerEnDecision: false });
  return sim;
};
const una = (sim: Simulation, id: string) => provincias(sim).find((p) => p.id === id)!;

describe('provincias', () => {
  it('muestra las 24 en todo el mandato, sin datos rotos ni cambiar la partida', () => {
    const sim = crear(1);
    for (let i = 0; i < 6; i++) {
      const antes = serialize(sim);
      const ps = provincias(sim);
      expect(serialize(sim)).toBe(antes);
      expect(ps).toHaveLength(24);
      expect(ps.reduce((s, p) => s + p.congreso.diputados, 0)).toBe(257);
      expect(ps.every((p) => p.congreso.senadores === 3)).toBe(true);
      expect(JSON.stringify(ps)).not.toMatch(/undefined|NaN/);
      sim.advance(250, { detenerEnDecision: false });
    }
  });

  it('un ATN se ve en la ficha de la provincia que lo recibe', () => {
    const sim = crear(40);
    expect(una(sim, 'salta').atn.porHabitante).toBe(0);
    sim.act(PRES, 'fiscal.asignar_atn', { provincia: 'salta', monto: 20_000 }, { aceptarRiesgo: true });
    sim.advance(1, { detenerEnDecision: false });
    expect(una(sim, 'salta').atn.porHabitante).toBeGreaterThan(10_000);
    expect(una(sim, 'jujuy').atn.porHabitante).toBe(0);
  });

  it('dice el trato en palabras, y cambia con el gobernador', () => {
    const sim = crear(10);
    const j = (sim.state.provincias as EstadoProvincias).jurisdicciones['formosa']!;
    const con = (a: number) => {
      j.alineamiento = a;
      return una(sim, 'formosa').trato;
    };
    expect([-80, -30, 0, 30, 80].map(con)).toEqual([-2, -1, 0, 1, 2]);
  });

  it('una intervención cambia quién gobierna y lo que se puede hacer', () => {
    const sim = crear(20);
    expect(una(sim, 'formosa').puede.map((x) => x.accion)).toContain('ejecutivo.intervencion_federal');
    sim.act(PRES, 'ejecutivo.intervencion_federal', { provincia: 'formosa', causal: 'sedicion', interventor: 'ramiro_aguirre_lanus' }, { aceptarRiesgo: true });
    const p = una(sim, 'formosa');
    expect(p).toMatchObject({ intervenida: true, gobernador: { nombre: 'Ramiro Aguirre Lanús' }, mandato: '' });
    expect(p.puede.map((x) => x.accion)).toEqual(['ejecutivo.finalizar_intervencion']);
  });

  it('cada botón abre un formulario que existe, con la provincia ya elegida; sin el cargo no hay botones', () => {
    const sim = crear(40);
    for (const p of provincias(sim)) for (const x of p.puede) expect(examinar(sim, x.accion, x.params).campos.map((c) => c.id)).toEqual(expect.arrayContaining(Object.keys(x.params)));
    sim.state.nucleo.actores[PRES]!.roles = [];
    expect(provincias(sim).every((p) => p.puede.length === 0)).toBe(true);
  });
});

describe('plata', () => {
  it('usa la unidad que se lee mejor', () => {
    expect([820, 1500, 45_300, 1_200_000, -20_000].map(plata)).toEqual(['$820 millones', '$1,5 mil millones', '$45 mil millones', '$1,2 billones', '−$20 mil millones']);
  });
});
