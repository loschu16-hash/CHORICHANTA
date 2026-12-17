/** Etapa 10F: the count on election night, and the clock stopping for it. */
import { beforeAll, describe, expect, it } from 'vitest';
import { serialize, Simulation, sistemasDelJuego, type SimulationConfig } from '@chorichanta/motor';
import { elecciones } from '@chorichanta/vista';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { AlmacenMemoria } from '../src/motor/almacen';
import { ESCENARIO, Mesa } from '../src/motor/mesa';
import type { Aviso } from '../src/motor/protocolo';
import { parcial } from '../src/pantallas/noche';

let config: SimulationConfig;
beforeAll(async () => {
  config = { sistemas: sistemasDelJuego(), contenido: (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle };
});
const hasta = (dias: number) => {
  const sim = Simulation.create(config, { escenario: ESCENARIO, semilla: 'a1' });
  sim.advance(dias, { detenerEnDecision: false });
  return sim;
};

describe('noche de elecciones', () => {
  it('empieza en cero, crece y termina en el resultado', () => {
    const e = elecciones(hasta(700)).resultados[0]!;
    expect(parcial(e, 0)).toMatchObject({ escrutado: 0, ganadores: {} });
    let antes = 0;
    for (let n = 1; n <= 24; n++) {
      const p = parcial(e, n);
      expect(p.escrutado).toBeGreaterThan(antes);
      expect(Object.keys(p.ganadores)).toHaveLength(n);
      expect(p.filas.reduce((s, f) => s + f.porcentaje, 0)).toBeCloseTo(100, 6);
      antes = p.escrutado;
    }
    const fin = parcial(e, 24);
    expect(fin.escrutado).toBeCloseTo(100, 6);
    for (const f of fin.filas) {
      const o = e.opciones.find((x) => x.id === f.id)!;
      expect(f.porcentaje).toBeCloseTo(o.porcentaje, 6);
      expect([f.diputados, f.senadores]).toEqual([o.diputados, o.senadores]);
    }
  });

  it('el reloj se detiene el día que se vota, y cuando se deja la Presidencia', async () => {
    const almacen = new AlmacenMemoria();
    const avisos: Aviso[] = [];
    const mesa = new Mesa(config, { almacen, avisar: (a) => avisos.push(a), ahora: () => 1, esperar: () => () => {} });
    const cuadro = () => avisos.filter((a): a is Extract<Aviso, { tipo: 'cuadro' }> => a.tipo === 'cuadro').at(-1)!;
    const sim = hasta(684);
    // Nothing to answer, so that only the election stops the clock.
    sim.state.nucleo.decisiones.length = 0;
    await almacen.escribir({ id: 'x', nombre: 'x', fecha: '', guardada: 0 }, serialize(sim));
    await mesa.recibir({ tipo: 'cargar', id: 'x' });
    for (let i = 0; i < 12 && !cuadro().resumen.ultimaEleccion; i++) await mesa.recibir({ tipo: 'un_dia' });
    expect(cuadro().resumen.ultimaEleccion).toBe('legislativas-2029');
    expect(cuadro().resumen.fecha).toMatch(/28 de octubre de 2029/);
    expect(cuadro().velocidad).toBe(0);
    expect(cuadro().pausa).toMatch(/Cerraron las mesas|decidir|decisiones/);
    await mesa.recibir({ tipo: 'balance' });
    expect(avisos.at(-1)).toEqual({ tipo: 'balance', balance: null });
  });
});
