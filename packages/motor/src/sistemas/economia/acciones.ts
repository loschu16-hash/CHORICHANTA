/**
 * Monetary and exchange-rate policy (Etapa 4D, D-035).
 *
 * The BCRA is autarchic (Ley 24.144 art. 4: it takes no orders from the
 * Executive). Its authorities become characters in a later stage; until then
 * these actions stand for what the Government agrees with a Board that goes
 * along (⚠ explicit assumption). They change the policy instruments; what
 * follows (inflation, gap, reserves, activity) comes out of the model.
 */
import { z } from 'zod';
import type { ActionDef, Encuadre } from '../../core/actions';
import { EffectError, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { EstadoEconomia } from './modelo';

const encuadreMonetario = (materia: 'monetaria' | 'cambiaria'): Encuadre => ({
  instrumento: 'decision_administrativa',
  materias: [materia],
  facultad: 'politica_monetaria',
});

/** ⚠ a calibrar: part of the initial reserves below which an AI President devalues, how much, and how many days they wait before doing it again. */
const DEVALUACION_IA = { reservas: 0.5, porcentaje: 20, espera: 180 };

const eco = (estado: Record<string, unknown>) => estado.economia as EstadoEconomia;

export const ACCIONES_ECONOMIA: ActionDef<any>[] = [
  {
    id: 'economia.fijar_tasa',
    sistema: 'economia',
    nombre: 'Acordar con el BCRA la tasa de política monetaria',
    descripcion: 'Una tasa real más alta frena la demanda y la brecha y atrae capitales; una baja reactiva, pero presiona sobre el dólar y los precios. Las letras del Tesoro siguen a esta tasa.',
    roles: ['presidente'],
    etiquetas: ['politica_economica'],
    parametros: z.object({ tna: z.number().min(0).max(1000) }).strict(),
    encuadre: () => encuadreMonetario('monetaria'),
    ejecutar: (ctx, actor, p: { tna: number }) => [
      { op: 'fijar', ruta: 'economia.politica.tasaPolitica', valor: p.tna },
      { op: 'hecho', tipo: 'politica_monetaria', etiquetas: ['tasa'], actores: [actor.id], datos: { antes: eco(ctx.estado).politica.tasaPolitica, despues: p.tna } },
    ],
  },
  {
    id: 'economia.fijar_crawl',
    sistema: 'economia',
    nombre: 'Acordar con el BCRA el ritmo de devaluación del dólar oficial',
    descripcion: 'Más lento ancla precios pero atrasa el tipo de cambio; más rápido gana competitividad hasta que la inflación la alcanza.',
    roles: ['presidente'],
    etiquetas: ['politica_economica'],
    parametros: z.object({ mensual: z.number().min(-5).max(50) }).strict(),
    encuadre: () => encuadreMonetario('cambiaria'),
    ejecutar: (ctx, actor, p: { mensual: number }) => [
      { op: 'fijar', ruta: 'economia.politica.crawlMensual', valor: p.mensual },
      { op: 'hecho', tipo: 'politica_cambiaria', etiquetas: ['crawl'], actores: [actor.id], datos: { antes: eco(ctx.estado).politica.crawlMensual, despues: p.mensual } },
    ],
  },
  {
    id: 'economia.devaluar',
    sistema: 'economia',
    nombre: 'Devaluar el dólar oficial de un salto',
    descripcion: 'Achica la brecha y abarata las exportaciones de inmediato; el traslado a precios llega en las semanas siguientes y licúa salarios.',
    roles: ['presidente'],
    etiquetas: ['politica_economica'],
    parametros: z.object({ porcentaje: z.number().positive().max(300) }).strict(),
    ia: {
      // Nobody devalues for pleasure: only when the dollars run out, and then they wait to see what happens.
      candidatos(ctx) {
        const e = eco(ctx.estado);
        const quedan = e.externo.reservas / e.base.reservas;
        const ultima = ctx.historial.last({ tipo: 'devaluacion' });
        if (quedan > DEVALUACION_IA.reservas || (ultima && ctx.hoy - ultima.dia < DEVALUACION_IA.espera)) return [];
        const apuro = 1 - quedan / DEVALUACION_IA.reservas;
        return [{ params: { porcentaje: DEVALUACION_IA.porcentaje }, aportes: { reeleccion: 0.6 + apuro, estabilidad: 0.6 + apuro, imagen: -0.3 } }];
      },
    },
    encuadre: () => encuadreMonetario('cambiaria'),
    ejecutar: (ctx, actor, p: { porcentaje: number }) => [
      { op: 'devaluar', porcentaje: p.porcentaje },
      { op: 'hecho', tipo: 'devaluacion', etiquetas: ['dolar'], actores: [actor.id], datos: { porcentaje: p.porcentaje, oficialAntes: eco(ctx.estado).cambio.oficial }, importancia: 4 },
    ],
  },
  {
    id: 'economia.cepo',
    sistema: 'economia',
    nombre: 'Poner o levantar el cepo cambiario',
    descripcion: 'Con cepo, la brecha es más alta, las importaciones se frenan y se acumula demanda de dólares reprimida. Sin cepo, la brecha se cierra, pero esa demanda sale en los meses siguientes.',
    roles: ['presidente'],
    etiquetas: ['politica_economica'],
    parametros: z.object({ activo: z.boolean() }).strict(),
    disponible: (ctx, _a, p: { activo: boolean }) => (eco(ctx.estado).politica.cepo === p.activo ? [p.activo ? 'El cepo ya está vigente' : 'No hay cepo'] : []),
    encuadre: () => encuadreMonetario('cambiaria'),
    ejecutar: (ctx, actor, p: { activo: boolean }) => [
      { op: 'fijar', ruta: 'economia.politica.cepo', valor: p.activo },
      {
        op: 'hecho', tipo: p.activo ? 'cepo_impuesto' : 'cepo_levantado', etiquetas: ['cepo', 'dolar'], actores: [actor.id],
        datos: { demandaReprimida: eco(ctx.estado).externo.demandaReprimida }, importancia: 4,
      },
    ],
  },
];

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };

export const TIPOS_EFECTO_ECONOMIA: TipoEfecto[] = [
  {
    // A general wage agreement (7B): everybody earns more from today, and those who set prices take note.
    op: 'acuerdo_salarial',
    esquema: () => z.object({ op: z.literal('acuerdo_salarial'), porcentaje: z.number().positive().max(100), expectativa: z.number().min(0).max(20) }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      const s = rt.state.economia as EstadoEconomia;
      s.trabajo.salarioNominal *= 1 + (e.porcentaje as number) / 100;
      s.trabajo.salarioReal = (s.trabajo.salarioNominal / s.precios.nivel) * 100;
      s.precios.expectativa += e.expectativa as number;
    },
  },
  {
    // A one-off jump of the official rate. The parallel rate does not move at once: the gap narrows.
    op: 'devaluar',
    esquema: () => z.object({ op: z.literal('devaluar'), porcentaje: z.number().positive().max(300) }).strict(),
    verificar(e) {
      if (!((e.porcentaje as number) > 0)) throw new EffectError('devaluar: el porcentaje debe ser positivo');
    },
    aplicar(e, _causa, rt) {
      const c = (rt.state.economia as EstadoEconomia).cambio;
      const factor = 1 + (e.porcentaje as number) / 100;
      c.oficial *= factor;
      c.brecha = Math.max(0, (c.paralelo / c.oficial - 1) * 100);
      c.paralelo = c.oficial * (1 + c.brecha / 100);
    },
  },
];
