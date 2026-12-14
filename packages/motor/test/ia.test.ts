/**
 * The utility AI acts through the same pipeline as the player (D-007, D-023).
 * The actions here are TEST fixtures, not game mechanics.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  Simulation, sistemasDelJuego, utilidad, type EstadoActores, type Personaje, type SimulationConfig, type SystemDef,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

/** A test system with one legal and one unconstitutional action that governors may take. */
const sistemaGestion: SystemDef<{ pedidos: string[]; atajos: string[] }> = {
  id: 'gestion_prueba',
  version: 1,
  estadoInicial: () => ({ pedidos: [], atajos: [] }),
  acciones: [
    {
      id: 'gestion_prueba.pedir_fondos',
      sistema: 'gestion_prueba',
      nombre: 'Pedir fondos a la Nación',
      roles: ['gobernador:*'],
      parametros: z.object({}),
      ejecutar: (ctx, actor) => {
        (ctx.estado.gestion_prueba as { pedidos: string[] }).pedidos.push(actor.id);
        return [];
      },
      ia: { candidatos: () => [{ params: {}, aportes: { fondos_provincia: 0.6 } }] },
    },
    {
      id: 'gestion_prueba.atajo',
      sistema: 'gestion_prueba',
      nombre: 'Atajo ilegal',
      roles: ['gobernador:*'],
      ejecutar: (ctx, actor) => {
        (ctx.estado.gestion_prueba as { atajos: string[] }).atajos.push(actor.id);
        return [];
      },
      ia: { candidatos: () => [{ params: {}, aportes: { enriquecimiento: 0.7 } }] },
    },
  ],
  controlesLegalidad: [
    {
      id: 'gestion_prueba.control',
      aplica: (a) => a.id === 'gestion_prueba.atajo',
      evaluar: () => ({ nivel: 'inconstitucional', fuentes: ['TEST'], motivo: 'prueba' }),
    },
  ],
};

let config: SimulationConfig;
beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  config = { sistemas: [...sistemasDelJuego(), sistemaGestion], contenido: carga.bundle };
});

describe('IA de utilidad', () => {
  it('la utilidad pondera objetivos, castiga el riesgo legal según la honestidad y agrega ruido según la impulsividad', () => {
    const base = { rasgos: { honestidad: 90, pragmatismo: 100 }, objetivos: { fondos_provincia: 1 } } as unknown as Personaje;
    expect(utilidad(base, { fondos_provincia: 0.5 }, 0, 0)).toBe(0.5);
    expect(utilidad(base, { fondos_provincia: 0.5 }, 1, 0)).toBeCloseTo(-0.4);
    expect(utilidad(base, { fondos_provincia: 0.5 }, 0, 3)).toBe(0.5); // 100 % pragmático: sin ruido
  });

  it('en una semana cada gobernador piensa una vez y actúa por el circuito común; el jugador no', () => {
    const sim = Simulation.create(config, { escenario: 'asuncion_2027' });
    sim.advance(7);
    const g = sim.state.gestion_prueba as { pedidos: string[]; atajos: string[] };
    const p = (sim.state.actores as EstadoActores).personajes;
    // Los caudillos (fondos_provincia alto) piden fondos.
    expect(g.pedidos.some((id) => p[id]!.objetivos.fondos_provincia >= 0.9)).toBe(true);
    expect(g.pedidos.every((id) => p[id]!.cargos.some((c) => c.startsWith('gobernador:')))).toBe(true);
    expect(new Set(g.pedidos).size).toBe(g.pedidos.length); // una vez por semana
    // Cada acción quedó registrada como la de un jugador, con su actor.
    expect(sim.history.count({ tipo: 'accion', etiqueta: 'gestion_prueba.pedir_fondos' })).toBe(g.pedidos.length);
    // Quien tomó el atajo inconstitucional lo hizo aceptando el riesgo, y quedó marcado.
    for (const id of g.atajos) expect(p[id]!.rasgos.honestidad).toBeLessThan(60);
    expect(sim.history.count({ etiqueta: 'legalidad:inconstitucional' })).toBe(g.atajos.length);
    // El presidente (jugador) nunca es movido por la IA.
    expect(sim.history.count({ tipo: 'accion', actor: 'martin_echeverry' })).toBe(0);
  });

  it('un personaje IA resuelve sus decisiones pendientes según sus objetivos', () => {
    const sim = Simulation.create(config, { escenario: 'asuncion_2027' });
    sim.advance(1);
    sim.inyectar(
      [
        {
          op: 'decision',
          actor: 'anselmo_benitez',
          tipo: 'oferta_nacion',
          titulo: 'La Nación ofrece obras a cambio de apoyo en el Senado',
          opciones: [
            { id: 'aceptar', texto: 'Aceptar', efectos: [], aportes: { fondos_provincia: 0.9, reeleccion: 0.4 } },
            { id: 'rechazar', texto: 'Rechazar', efectos: [], aportes: { ideologia: 0.3 } },
          ],
          vence_en_dias: 30,
          por_defecto: 'rechazar',
        },
      ],
      { tipo: 'escenario', id: 'test' },
    );
    sim.advance(7);
    expect(sim.decisions.forActor('anselmo_benitez')).toHaveLength(0);
    expect(sim.history.last({ tipo: 'decision', actor: 'anselmo_benitez' })?.datos).toMatchObject({ opcion: 'aceptar' });
  });
});
