import { describe, expect, it } from 'vitest';
import { deserialize, serialize, Simulation, type SimulationConfig, type SystemDef } from '../src';
import { escenarioPrueba, sistemaPrueba, type EstadoPrueba } from './fixtures';

const config = (sistemas: SystemDef<any>[] = [sistemaPrueba]): SimulationConfig => ({
  sistemas,
  contenido: { 'nucleo.escenarios': [escenarioPrueba] },
  hashContenido: 'h1',
});

/** Exercises randomness, agenda, modifiers, decisions and history on top of the daily process. */
function jugar(sim: Simulation, desde: number, hasta: number): void {
  for (let dia = desde; dia < hasta; dia++) {
    if (dia % 7 === 0) sim.act('pres', 'prueba.subir', { cantidad: 3 });
    if (dia % 11 === 0) {
      sim.inyectar(
        [
          { op: 'modificador', id: `m${dia}`, clave: 'prueba.presion', valor: -0.5, dias: 5 },
          { op: 'agendar', en_dias: 9, efectos: [{ op: 'hecho', tipo: 'eco', etiquetas: [`d${dia}`] }] },
        ],
        { tipo: 'escenario', id: 'jugar' },
      );
    }
    sim.advance(1);
  }
}

describe('guardado (TEC-02)', () => {
  it('guardar en el día N, cargar y seguir = no haber guardado nunca', () => {
    const continua = Simulation.create(config(), { escenario: 'prueba', semilla: 'eq' });
    jugar(continua, 0, 200);

    const parcial = Simulation.create(config(), { escenario: 'prueba', semilla: 'eq' });
    jugar(parcial, 0, 100);
    const texto = serialize(parcial);
    const { sim: cargada, advertencias } = deserialize(texto, config());
    expect(advertencias).toEqual([]);
    jugar(cargada, 100, 200);

    expect(JSON.stringify(cargada.state)).toBe(JSON.stringify(continua.state));
  });

  it('avisa si cambió el contenido e inicializa sistemas nuevos', () => {
    const sim = Simulation.create(config(), { escenario: 'prueba', semilla: 'a' });
    sim.advance(10);
    const nuevo: SystemDef<{ x: number }> = { id: 'nuevo', version: 1, estadoInicial: () => ({ x: 1 }) };
    const { sim: cargada, advertencias } = deserialize(serialize(sim), { ...config([sistemaPrueba, nuevo]), hashContenido: 'h2' });
    expect(advertencias.join(' ')).toMatch(/contenido del juego cambió/);
    expect(advertencias.join(' ')).toMatch(/"nuevo" no existía/);
    expect(cargada.state.nuevo).toEqual({ x: 1 });
    expect((cargada.state.prueba as EstadoPrueba).contador).toBe(10);
  });

  it('migra la porción de un sistema cuya versión cambió', () => {
    const sim = Simulation.create(config(), { escenario: 'prueba', semilla: 'a' });
    sim.advance(3);
    const v2: SystemDef<EstadoPrueba & { nivelMaximo: number }> = {
      ...(sistemaPrueba as unknown as SystemDef<EstadoPrueba & { nivelMaximo: number }>),
      version: 2,
      migraciones: { 1: (viejo) => ({ ...(viejo as EstadoPrueba), nivelMaximo: 100 }) },
    };
    const { sim: cargada } = deserialize(serialize(sim), config([v2]));
    expect(cargada.state.prueba).toMatchObject({ contador: 3, nivelMaximo: 100 });
  });

  it('rechaza archivos ajenos, partidas más nuevas y migraciones faltantes', () => {
    expect(() => deserialize('no es json', config())).toThrow(/JSON/);
    expect(() => deserialize('{"formato":"otro"}', config())).toThrow(/no es una partida/);
    const sim = Simulation.create(config(), { escenario: 'prueba' });
    const v3: SystemDef<EstadoPrueba> = { ...sistemaPrueba, version: 3 };
    expect(() => deserialize(serialize(sim), config([v3]))).toThrow(/Falta la migración/);
    const texto = serialize(Simulation.create(config([v3]), { escenario: 'prueba' }));
    expect(() => deserialize(texto, config())).toThrow(/más nueva/);
  });
});
