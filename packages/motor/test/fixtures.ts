/**
 * Test-only systems. They exercise the engine; they are NOT game mechanics.
 */
import { z } from 'zod';
import { Simulation, type Scenario, type SystemDef } from '../src';

export interface EstadoPrueba {
  contador: number;
  nivel: number;
  bloqueada: number;
  aleatorios: number[];
  registro: string[];
}

export const sistemaPrueba: SystemDef<EstadoPrueba> = {
  id: 'prueba',
  version: 1,
  variables: [
    { ruta: 'prueba.nivel', tipo: 'numero', escribible: true, min: 0, max: 100 },
    { ruta: 'prueba.bloqueada', tipo: 'numero', escribible: false },
    { ruta: 'prueba.contador', tipo: 'numero', escribible: false },
  ],
  factores: [{ clave: 'prueba.presion', descripcion: 'Presión de prueba' }],
  estadoInicial: () => ({ contador: 0, nivel: 50, bloqueada: 0, aleatorios: [], registro: [] }),
  procesos: [
    {
      id: 'prueba.diario',
      fase: 'economia',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const yo = ctx.propio;
        yo.contador += 1;
        yo.aleatorios.push(ctx.rngPropio.int(0, 1000));
        if (yo.aleatorios.length > 5) yo.aleatorios.shift();
        yo.nivel = Math.max(0, Math.min(100, yo.nivel + ctx.modificadores.total('prueba.presion')));
        yo.registro.push('economia');
        if (yo.registro.length > 6) yo.registro.splice(0, yo.registro.length - 6);
      },
    },
    {
      id: 'prueba.temprano',
      fase: 'calendario',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        ctx.propio.registro.push('calendario');
      },
    },
  ],
  acciones: [
    {
      id: 'prueba.subir',
      sistema: 'prueba',
      nombre: 'Subir el nivel',
      roles: ['presidente'],
      parametros: z.object({ cantidad: z.number().positive() }),
      disponible: (ctx) => ((ctx.estado.prueba as EstadoPrueba).nivel >= 100 ? ['El nivel ya está al máximo'] : []),
      ejecutar: (_ctx, _actor, p) => [
        { op: 'sumar', ruta: 'prueba.nivel', valor: p.cantidad },
        { op: 'agendar', en_dias: 3, efectos: [{ op: 'sumar', ruta: 'prueba.nivel', valor: -p.cantidad / 2 }] },
      ],
    },
    {
      id: 'prueba.decreto_dudoso',
      sistema: 'prueba',
      nombre: 'Decreto dudoso',
      roles: ['presidente'],
      ejecutar: () => [{ op: 'fijar', ruta: 'prueba.bloqueada', valor: 1 }],
    },
    {
      id: 'prueba.gestion_provincial',
      sistema: 'prueba',
      nombre: 'Gestión provincial',
      roles: ['gobernador:*'],
      ejecutar: () => [{ op: 'sumar', ruta: 'prueba.nivel', valor: 1 }],
    },
  ],
  controlesLegalidad: [
    {
      id: 'prueba.control_dnu',
      aplica: (accion) => accion.id === 'prueba.decreto_dudoso',
      evaluar: () => ({ nivel: 'inconstitucional', fuentes: ['CN-099-3'], motivo: 'Materia vedada para un DNU' }),
    },
  ],
};

export const escenarioPrueba: Scenario = {
  id: 'prueba',
  nombre: 'Escenario de prueba',
  fecha_inicio: '2027-12-10',
  parametros: {},
  actores: [
    { id: 'pres', nombre: 'Presidencia', tipo: 'institucion', roles: ['presidente'], controlador: 'jugador' },
    { id: 'gob_cba', nombre: 'Gobernación de Córdoba', tipo: 'institucion', roles: ['gobernador:cordoba'], controlador: 'ia' },
  ],
  datos: {},
};

export function crearSim(sistemas: SystemDef<any>[] = [sistemaPrueba], semilla = 'semilla-prueba'): Simulation {
  return Simulation.create({ sistemas, contenido: { 'nucleo.escenarios': [escenarioPrueba] } }, { escenario: 'prueba', semilla });
}
