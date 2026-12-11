import { describe, expect, it } from 'vitest';
import { conditionPaths, formatISO, parseISO, runsOn, type Condition } from '../src';
import { crearSim, type EstadoPrueba } from './fixtures';

const causa = { tipo: 'escenario' as const, id: 'test' };

describe('efectos', () => {
  it('sumar, fijar y multiplicar respetan el rango y quedan en el libro con su causa', () => {
    const sim = crearSim();
    sim.inyectar(
      [
        { op: 'sumar', ruta: 'prueba.nivel', valor: 80 }, // 50 + 80 → acotado a 100
        { op: 'multiplicar', ruta: 'prueba.nivel', valor: 0.5 },
      ],
      causa,
    );
    expect((sim.state.prueba as EstadoPrueba).nivel).toBe(50);
    const libro = sim.ledger.forPath('prueba.nivel');
    expect(libro).toHaveLength(2);
    expect(libro[1]).toMatchObject({ antes: 50, despues: 100, causa });
  });

  it('una variable de solo lectura no se modifica desde afuera de su sistema', () => {
    const sim = crearSim();
    expect(() => sim.inyectar([{ op: 'fijar', ruta: 'prueba.bloqueada', valor: 9 }], causa)).toThrow(/sistema dueño/);
    expect(() => sim.inyectar([{ op: 'sumar', ruta: 'prueba.inexistente', valor: 1 }], causa)).toThrow(/no registrada/);
  });

  it('flags de contenido y hechos históricos', () => {
    const sim = crearSim();
    sim.inyectar(
      [
        { op: 'fijar', ruta: 'nucleo.flags.escandalo_bolsos', valor: true },
        { op: 'hecho', tipo: 'ajuste_fiscal', etiquetas: ['economia'], actores: ['pres'] },
      ],
      causa,
    );
    expect(sim.evaluate({ flag: 'escandalo_bolsos' })).toBe(true);
    expect(sim.evaluate({ historial: { tipo: 'ajuste_fiscal', actor: 'pres' } })).toBe(true);
  });

  it('agendar: la consecuencia diferida llega en el día exacto, con su cadena de causas', () => {
    const sim = crearSim();
    sim.advance(1);
    const hoy = sim.today;
    sim.inyectar([{ op: 'agendar', en_dias: 10, efectos: [{ op: 'sumar', ruta: 'prueba.nivel', valor: 7 }] }], causa);
    sim.advance(9);
    expect((sim.state.prueba as EstadoPrueba).nivel).toBe(50);
    sim.advance(1);
    expect(sim.today).toBe(hoy + 10);
    expect((sim.state.prueba as EstadoPrueba).nivel).toBe(57);
    const entrada = sim.ledger.forPath('prueba.nivel')[0]!;
    expect(entrada.causa.tipo).toBe('agendado');
    expect(entrada.causa.origen).toEqual(causa);
  });

  it('modificadores: los modelos los leen y vencen solos', () => {
    const sim = crearSim();
    sim.inyectar([{ op: 'modificador', id: 'm1', clave: 'prueba.presion', valor: 2, dias: 3 }], causa);
    sim.advance(5);
    // Aplicado el día D con dias: 3 → vale para D, D+1 y D+2 y vence al empezar D+3.
    // D ya no se simula (es el día previo al inicio), así que el modelo lo suma en D+1 y D+2.
    expect(sim.modifiers.all()).toHaveLength(0);
    expect((sim.state.prueba as EstadoPrueba).nivel).toBe(50 + 2 * 2);
    expect(() =>
      sim.inyectar([{ op: 'modificador', id: 'x', clave: 'no.registrado', valor: 1 }], causa),
    ).toThrow(/Factor no registrado/);
  });
});

describe('condiciones', () => {
  it('variables, combinaciones, referencias y fechas', () => {
    const sim = crearSim();
    sim.advance(1); // 2027-12-10
    const c: Condition = {
      todas: [
        { var: 'prueba.nivel', mayor_igual: 50, menor: 51 },
        { no: { var: 'prueba.nivel', igual: 0 } },
        { alguna: [{ flag: 'no_existe' }, { var: 'prueba.nivel', igual: { var: 'prueba.nivel' } }] },
        { fecha: { mes: 12, dia_semana: 5, desde: '2027-12-01', hasta: '2027-12-31' } },
      ],
    };
    expect(sim.evaluate(c)).toBe(true);
    expect(sim.evaluate({ fecha: { mes: [1, 2] } })).toBe(false);
  });

  it('contar sobre colecciones con rutas relativas', () => {
    const sim = crearSim();
    const cond: Condition = {
      contar: { en: 'nucleo.actores', donde: { var: '$.controlador', igual: 'ia' }, minimo: 1, maximo: 1 },
    };
    expect(sim.evaluate(cond)).toBe(true);
    expect(conditionPaths({ contar: { en: 'provincias', donde: { var: '$.alineamiento', menor: 0 } } })).toEqual([
      'provincias.*.alineamiento',
    ]);
  });

  it('historial con ventana de días', () => {
    const sim = crearSim();
    sim.advance(1);
    sim.inyectar([{ op: 'hecho', tipo: 'paro_general' }], causa);
    sim.advance(30);
    expect(sim.evaluate({ historial: { tipo: 'paro_general', ultimos_dias: 31 } })).toBe(true);
    expect(sim.evaluate({ historial: { tipo: 'paro_general', ultimos_dias: 30 } })).toBe(false);
    expect(sim.evaluate({ historial: { tipo: 'paro_general', maximo: 0, minimo: 0 } })).toBe(false);
  });
});

describe('esquemas de contenido', () => {
  it('rechaza efectos sobre variables desconocidas o de solo lectura, y factores inexistentes', () => {
    const sim = crearSim();
    const h = sim.registries.helpers;
    expect(h.efectos.safeParse([{ op: 'sumar', ruta: 'prueba.nivel', valor: 3 }]).success).toBe(true);
    const malo = h.efectos.safeParse([
      { op: 'sumar', ruta: 'prueba.nivell', valor: 3 },
      { op: 'fijar', ruta: 'prueba.bloqueada', valor: 1 },
      { op: 'modificador', id: 'a', clave: 'nada', valor: 1 },
      { op: 'agendar', en_dias: 2, efectos: [{ op: 'sumar', ruta: 'nada.x', valor: 1 }] },
    ]);
    expect(malo.success).toBe(false);
    const mensajes = malo.error!.issues.map((i) => i.message).join(' | ');
    expect(mensajes).toMatch(/prueba\.nivell/);
    expect(mensajes).toMatch(/sistema dueño/);
    expect(mensajes).toMatch(/factor no registrado/);
    expect(mensajes).toMatch(/nada\.x/);
  });

  it('rechaza condiciones que leen variables no registradas', () => {
    const sim = crearSim();
    const h = sim.registries.helpers;
    expect(h.condicion.safeParse({ var: 'prueba.nivel', mayor: 3 }).success).toBe(true);
    expect(h.condicion.safeParse({ var: 'economia.inflacion', mayor: 3 }).success).toBe(false);
    expect(h.condicion.safeParse({ var: 'prueba.nivel' }).success).toBe(false); // sin comparador
  });
});

describe('frecuencias', () => {
  const d = (s: string) => parseISO(s);
  it('mensual con día mayor al del mes corre el último día', () => {
    expect(runsOn({ tipo: 'mensual', dia: 31 }, d('2027-02-28'))).toBe(true);
    expect(runsOn({ tipo: 'mensual', dia: 'ultimo' }, d('2028-02-29'))).toBe(true);
    expect(runsOn({ tipo: 'mensual', dia: 'ultimo' }, d('2028-02-28'))).toBe(false);
  });
  it('semanal, trimestral y anual', () => {
    expect(runsOn({ tipo: 'semanal', dia_semana: 1 }, d('2027-12-13'))).toBe(true);
    expect(runsOn({ tipo: 'trimestral', dia: 15 }, d('2028-04-15'))).toBe(true);
    expect(runsOn({ tipo: 'trimestral', dia: 15 }, d('2028-05-15'))).toBe(false);
    expect(runsOn({ tipo: 'trimestral', dia: 15, mes_del_trimestre: 2 }, d('2028-05-15'))).toBe(true);
    expect(runsOn({ tipo: 'anual', mes: 3, dia: 1 }, d('2028-03-01'))).toBe(true);
    expect(formatISO(d('2028-03-01'))).toBe('2028-03-01');
  });
});
