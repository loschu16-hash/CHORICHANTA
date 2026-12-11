import { describe, expect, it } from 'vitest';
import { formatISO, type SystemDef } from '../src';
import { crearSim, sistemaPrueba, type EstadoPrueba } from './fixtures';

const causa = { tipo: 'escenario' as const, id: 'test' };

describe('simulación: tiempo', () => {
  it('arranca el día anterior a la fecha de inicio; el primer paso simula la fecha de inicio', () => {
    const sim = crearSim();
    expect(formatISO(sim.today + 1)).toBe('2027-12-10');
    sim.advance(1);
    expect(formatISO(sim.today)).toBe('2027-12-10');
    expect((sim.state.prueba as EstadoPrueba).contador).toBe(1);
  });

  it('los procesos corren ordenados por fase, no por orden de declaración', () => {
    const sim = crearSim();
    sim.advance(2);
    expect((sim.state.prueba as EstadoPrueba).registro).toEqual(['calendario', 'economia', 'calendario', 'economia']);
  });

  it('las dependencias entre sistemas se validan', () => {
    const huerfano: SystemDef<object> = { id: 'huerfano', version: 1, dependeDe: ['inexistente'], estadoInicial: () => ({}) };
    expect(() => crearSim([huerfano])).toThrow(/depende de "inexistente"/);
    const fuera: SystemDef<object> = {
      id: 'fuera',
      version: 1,
      variables: [{ ruta: 'otro.x', tipo: 'numero', escribible: true }],
      estadoInicial: () => ({}),
    };
    expect(() => crearSim([fuera])).toThrow(/fuera de su porción/);
  });
});

describe('simulación: acciones (circuito único jugador/IA)', () => {
  it('ejecuta una acción legal, la registra en la memoria y agenda su consecuencia', () => {
    const sim = crearSim();
    sim.advance(1);
    const r = sim.act('pres', 'prueba.subir', { cantidad: 20 });
    expect(r.estado).toBe('ejecutada');
    if (r.estado === 'ejecutada') expect(r.veredicto.nivel).toBe('sin_evaluar');
    expect((sim.state.prueba as EstadoPrueba).nivel).toBe(70);
    expect(sim.history.last({ tipo: 'accion', actor: 'pres' })?.etiquetas).toContain('prueba.subir');
    sim.advance(3);
    expect((sim.state.prueba as EstadoPrueba).nivel).toBe(60); // −10 agendado a los 3 días
  });

  it('no se puede actuar antes del primer día de la partida (sí previsualizar)', () => {
    const sim = crearSim();
    expect(sim.act('pres', 'prueba.subir', { cantidad: 1 })).toEqual({
      estado: 'imposible',
      motivos: ['La partida empieza el 10/12/2027: avanzá al primer día para actuar'],
    });
    expect(sim.preview('pres', 'prueba.subir', { cantidad: 1 }).estado).toBe('disponible');
    sim.advance(1);
    expect(sim.act('pres', 'prueba.subir', { cantidad: 1 }).estado).toBe('ejecutada');
  });

  it('rechaza actores sin rol, parámetros inválidos y acciones no disponibles', () => {
    const sim = crearSim();
    sim.advance(1);
    expect(sim.act('gob_cba', 'prueba.subir', { cantidad: 1 }).estado).toBe('imposible');
    expect(sim.act('nadie', 'prueba.subir', { cantidad: 1 }).estado).toBe('imposible');
    expect(sim.act('pres', 'prueba.subir', { cantidad: -1 }).estado).toBe('no_disponible');
    sim.inyectar([{ op: 'fijar', ruta: 'prueba.nivel', valor: 100 }], causa);
    const r = sim.act('pres', 'prueba.subir', { cantidad: 1 });
    expect(r).toEqual({ estado: 'no_disponible', motivos: ['El nivel ya está al máximo'] });
  });

  it('los roles con comodín funcionan (gobernador:*)', () => {
    const sim = crearSim();
    sim.advance(1);
    expect(sim.act('gob_cba', 'prueba.gestion_provincial').estado).toBe('ejecutada');
  });

  it('lo inconstitucional no se bloquea: pide aceptar el riesgo y queda registrado', () => {
    const sim = crearSim();
    sim.advance(1);
    const señales: string[] = [];
    sim.observe('nucleo.*', (s) => señales.push(s.nombre));
    const primero = sim.act('pres', 'prueba.decreto_dudoso');
    expect(primero.estado).toBe('requiere_confirmacion');
    expect((sim.state.prueba as EstadoPrueba).bloqueada).toBe(0);

    const segundo = sim.act('pres', 'prueba.decreto_dudoso', {}, { aceptarRiesgo: true });
    expect(segundo.estado).toBe('ejecutada');
    if (segundo.estado === 'ejecutada') {
      expect(segundo.veredicto.nivel).toBe('inconstitucional');
      expect(segundo.veredicto.hallazgos[0]?.fuentes).toEqual(['CN-099-3']);
    }
    // La acción escribe una variable de solo lectura de su propio sistema: está permitido.
    expect((sim.state.prueba as EstadoPrueba).bloqueada).toBe(1);
    expect(señales).toContain('nucleo.accionIrregular');
    expect(sim.history.last({ etiqueta: 'legalidad:inconstitucional' })).toBeDefined();
  });
});

describe('simulación: decisiones pendientes', () => {
  const decision = (vence?: number) => ({
    op: 'decision' as const,
    actor: 'pres',
    tipo: 'paro_general',
    titulo: 'La central obrera anuncia un paro general',
    opciones: [
      { id: 'negociar', texto: 'Negociar', efectos: [{ op: 'sumar' as const, ruta: 'prueba.nivel', valor: 5 }] },
      { id: 'ignorar', texto: 'Ignorar', efectos: [{ op: 'sumar' as const, ruta: 'prueba.nivel', valor: -5 }] },
    ],
    por_defecto: 'ignorar',
    ...(vence ? { vence_en_dias: vence } : {}),
  });

  it('una decisión nueva del jugador pausa el avance', () => {
    const sim = crearSim();
    sim.advance(1);
    sim.inyectar([{ op: 'agendar', en_dias: 4, efectos: [decision(3)] }], causa);
    const r = sim.advance(30);
    expect(r.motivo).toBe('decision');
    expect(r.dias).toBe(4);
    expect(sim.decide(r.decisiones[0]!.id, 'negociar', 'gob_cba')).toEqual({ ok: false, motivo: 'Esa decisión corresponde a otro actor' });
    expect(sim.decide(r.decisiones[0]!.id, 'negociar', 'pres')).toEqual({ ok: true });
    expect((sim.state.prueba as EstadoPrueba).nivel).toBe(55);
    expect(sim.history.last({ tipo: 'decision' })?.datos).toMatchObject({ opcion: 'negociar' });
  });

  it('no decidir también es decidir: al vencer se aplica la opción por defecto', () => {
    const sim = crearSim();
    sim.advance(1);
    sim.inyectar([decision(3)], causa);
    const r = sim.advance(10);
    expect(r.motivo).toBe('completado'); // la decisión es de hoy: no frena días futuros
    expect(sim.decisions.all()).toHaveLength(0);
    expect((sim.state.prueba as EstadoPrueba).nivel).toBe(45);
    expect(sim.history.last({ tipo: 'decision', etiqueta: 'vencida' })).toBeDefined();
  });
});

describe('simulación: determinismo', () => {
  it('misma semilla → misma partida; otra semilla → otra partida', () => {
    const a = crearSim([sistemaPrueba], 's1');
    const b = crearSim([sistemaPrueba], 's1');
    const c = crearSim([sistemaPrueba], 's2');
    a.advance(200);
    b.advance(200);
    c.advance(200);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect((a.state.prueba as EstadoPrueba).aleatorios).not.toEqual((c.state.prueba as EstadoPrueba).aleatorios);
  });
});
