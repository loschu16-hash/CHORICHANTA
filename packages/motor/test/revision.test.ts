/**
 * Regression tests for the issues found in the Etapa 0 review.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Bus, EffectError, type SystemDef } from '../src';
import { crearSim, sistemaPrueba, type EstadoPrueba } from './fixtures';

const causa = { tipo: 'escenario' as const, id: 'test' };

describe('revisión de la Etapa 0', () => {
  it('una lista de efectos se aplica entera o no se aplica', () => {
    const sim = crearSim();
    expect(() =>
      sim.inyectar(
        [
          { op: 'sumar', ruta: 'prueba.nivel', valor: 20 },
          { op: 'fijar', ruta: 'prueba.bloqueada', valor: 1 }, // solo lectura desde afuera
        ],
        causa,
      ),
    ).toThrow(/sistema dueño/);
    expect((sim.state.prueba as EstadoPrueba).nivel).toBe(50);
    expect(sim.ledger.size).toBe(0);
  });

  it('los tipos de efecto propios de un sistema también se verifican antes de aplicar la lista', () => {
    const aplicados: unknown[] = [];
    const conTipo: SystemDef<EstadoPrueba> = {
      ...sistemaPrueba,
      tiposEfecto: [
        {
          op: 'abrir_expediente',
          esquema: () => z.object({ op: z.literal('abrir_expediente'), gravedad: z.number() }),
          verificar: (e) => {
            if ((e.gravedad as number) > 5) throw new EffectError('gravedad fuera de rango');
          },
          aplicar: (e) => aplicados.push(e),
        },
      ],
    };
    const sim = crearSim([conTipo]);
    expect(() =>
      sim.inyectar(
        [
          { op: 'sumar', ruta: 'prueba.nivel', valor: 10 },
          { op: 'abrir_expediente', gravedad: 9 },
        ],
        causa,
      ),
    ).toThrow('gravedad fuera de rango');
    expect((sim.state.prueba as EstadoPrueba).nivel).toBe(50);
    sim.inyectar([{ op: 'abrir_expediente', gravedad: 2 }], causa);
    expect(aplicados).toHaveLength(1);
  });

  it('mirar el juego no cambia su futuro: la evaluación de solo lectura no consume azar', () => {
    const a = crearSim();
    const b = crearSim();
    for (let i = 0; i < 50; i++) a.evaluate({ azar: 0.5 });
    a.contexto.evaluar({ azar: 0.5 });
    a.advance(100);
    b.advance(100);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });

  it('la evaluación de solo lectura es reproducible el mismo día', () => {
    const sim = crearSim();
    sim.advance(3);
    const r = Array.from({ length: 5 }, () => sim.evaluate({ azar: 0.5 }));
    expect(new Set(r).size).toBe(1);
  });

  it('si un suscriptor falla, no quedan señales colgadas para un flush posterior', () => {
    const bus = new Bus();
    const recibidas: string[] = [];
    bus.on('a', () => {
      throw new Error('falla');
    });
    bus.on('*', (s) => recibidas.push(s.nombre));
    bus.emit({ nombre: 'a', datos: null, dia: 1 });
    bus.emit({ nombre: 'b', datos: null, dia: 1 });
    expect(() => bus.flush()).toThrow('falla');
    bus.emit({ nombre: 'c', datos: null, dia: 2 });
    bus.flush();
    expect(recibidas).toEqual(['c']);
  });

  it('el historial guarda una copia de los parámetros de la acción', () => {
    const sim = crearSim();
    sim.advance(1);
    const params = { cantidad: 5 };
    sim.act('pres', 'prueba.subir', params);
    params.cantidad = 99;
    expect(sim.history.last({ tipo: 'accion' })?.datos?.parametros).toEqual({ cantidad: 5 });
  });

  it('el contexto externo no permite modificar el estado', () => {
    const sim = crearSim();
    expect('aplicar' in sim.contexto).toBe(false);
    expect('emitir' in sim.contexto).toBe(false);
    expect(sim.contexto.servicio).toBeTypeOf('function');
  });
});
