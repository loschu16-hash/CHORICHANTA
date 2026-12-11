/**
 * Sistema `sectores` (Etapa 4E, ECO-04): productive sectors, banks, trade by
 * partner and strategic companies. It reads the economy and the foreign
 * relations; the economy reads back credit, dollar deposits and the partner
 * factor (yesterday's values), and the Treasury reads the regional factors.
 *
 * Signals: sectores.corridaBancaria { accion: 'inicia' | 'termina' }, sectores.expropiacion
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Cause } from '../../core/cause';
import { EffectError } from '../../core/effects';
import type { Scenario } from '../../core/state';
import type { ContentBundle, SimContext, SystemDef } from '../../core/system';
import { decretar } from '../ejecutivo';
import type { Calibracion } from '../economia/calibracion';
import { estadoInicialEconomia, type DatosEconomia, type EstadoEconomia } from '../economia/modelo';
import type { EstadoExterior } from '../exterior';
import {
  esquemaCalibracionSectores, esquemaEscenarioSectores, estadoInicialSectores, pasoDiarioSectores,
  type CalibracionSectores, type DatosSectores, type EstadoSectores,
} from './modelo';

const relacionesDe = (estado: Record<string, unknown>): Record<string, number> =>
  Object.fromEntries(Object.entries((estado.exterior as EstadoExterior | undefined)?.entidades ?? {}).map(([k, v]) => [k, v.relacion]));

const sec = (ctx: Pick<SimContext, 'estado'>) => ctx.estado.sectores as EstadoSectores;

interface ParamsExpropiar {
  empresa: string;
  instrumento: 'decreto' | 'ley';
}

/** Confidence lost by expropriating (points), and the relation lost with the shareholder's country. */
export const COSTO_EXPROPIACION = { confianza: 10, dias: 730, relacion: -25 } as const;

export const ACCIONES_SECTORES: ActionDef<any>[] = [
  {
    id: 'sectores.expropiar',
    sistema: 'sectores',
    nombre: 'Expropiar una empresa',
    descripcion:
      'La utilidad pública la califica una ley y la indemnización es previa (CN art. 17). Por decreto es inconstitucional. Asusta a los inversores y, si el dueño es extranjero, enfría la relación con su país.',
    roles: ['presidente'],
    etiquetas: ['politica_economica', 'expropiacion'],
    parametros: z.object({ empresa: z.string(), instrumento: z.enum(['decreto', 'ley']) }).strict(),
    disponible(ctx, _a, p: ParamsExpropiar) {
      const e = sec(ctx).empresas[p.empresa];
      if (!e) return [`Empresa inexistente: "${p.empresa}"`];
      if (e.estatizada !== null) return ['La empresa ya es del Estado'];
      if (p.instrumento === 'ley') return ['El Congreso todavía no trata proyectos de ley (llega en la Etapa 5)'];
      return [];
    },
    encuadre: (_c, _a, p: ParamsExpropiar) => ({ instrumento: p.instrumento, materias: ['expropiacion'], ministerio: 'economia' }),
    ejecutar(ctx, actor, p: ParamsExpropiar) {
      // Only the decree path exists until Congress passes laws (Etapa 5); `disponible` blocks 'ley'.
      if (p.instrumento !== 'decreto') throw new Error('sectores.expropiar: la expropiación por ley llega con el Congreso (Etapa 5)');
      const e = sec(ctx).empresas[p.empresa]!;
      return decretar(ctx, actor, 'sectores.expropiar', p, { instrumento: 'decreto', materias: ['expropiacion'], ministerio: 'economia' }, {
        tipo: 'decreto',
        resumen: `Se declara de utilidad pública y sujeta a expropiación ${e.nombre}`,
        politica: (norma) => [
          { op: 'estatizar_empresa', empresa: e.id },
          { op: 'modificador', id: `sectores.expropiacion.${e.id}`, clave: 'economia.confianza', valor: -COSTO_EXPROPIACION.confianza, dias: COSTO_EXPROPIACION.dias },
          ...(e.pais ? [{ op: 'sumar', ruta: `exterior.entidades.${e.pais}.relacion`, valor: COSTO_EXPROPIACION.relacion }] : []),
          {
            op: 'hecho', tipo: 'expropiacion', etiquetas: [e.id, e.sector, e.provincia], actores: [actor.id],
            datos: { empresa: e.nombre, valor: e.valor, pais: e.pais, norma, indemnizacion: false }, importancia: 5,
          },
          { op: 'senal', nombre: 'sectores.expropiacion', datos: { empresa: e.id, pais: e.pais } },
        ],
      });
    },
  },
];

function datosEscenario(escenario: Scenario, contenido: ContentBundle): { sectores?: DatosSectores; economia?: DatosEconomia } {
  const actual = (contenido['nucleo.escenarios'] as Scenario[] | undefined)?.find((s) => s.id === escenario.id);
  return {
    sectores: (escenario.datos.sectores ?? actual?.datos.sectores) as DatosSectores | undefined,
    economia: (escenario.datos.economia ?? actual?.datos.economia) as DatosEconomia | undefined,
  };
}

const CAUSA: Cause = { tipo: 'proceso', id: 'sectores.dia' };

export const sistemaSectores: SystemDef<EstadoSectores> = {
  id: 'sectores',
  version: 1,
  dependeDe: ['economia', 'exterior', 'provincias', 'ejecutivo'],
  contenido: [{ tipo: 'sectores.calibracion', archivo: 'sectores/calibracion.yaml', esquema: esquemaCalibracionSectores }],
  esquemaEscenario: (h) => esquemaEscenarioSectores(h),
  variables: [
    { ruta: 'sectores.indices.*', tipo: 'numero', escribible: false, descripcion: 'Actividad de cada sector (base 100)' },
    { ruta: 'sectores.empleo.*', tipo: 'numero', escribible: false, descripcion: 'Empleo de cada sector (base 100)' },
    { ruta: 'sectores.bancos.*', tipo: 'libre', escribible: false, descripcion: 'Depósitos, crédito y corrida bancaria' },
    { ruta: 'sectores.empresas.*.estatizada', tipo: 'libre', escribible: false, descripcion: 'Día de la estatización, o null' },
  ],
  acciones: ACCIONES_SECTORES,

  tiposEfecto: [
    {
      op: 'estatizar_empresa',
      esquema: () => z.object({ op: z.literal('estatizar_empresa'), empresa: z.string() }).strict(),
      verificar(e, rt) {
        const emp = (rt.state.sectores as EstadoSectores).empresas[e.empresa as string];
        if (!emp) throw new EffectError(`estatizar_empresa: empresa inexistente "${String(e.empresa)}"`);
        if (emp.estatizada !== null) throw new EffectError('estatizar_empresa: ya es del Estado');
      },
      aplicar(e, _causa, rt) {
        const emp = (rt.state.sectores as EstadoSectores).empresas[e.empresa as string]!;
        emp.estatizada = rt.today;
        emp.accionista = 'estado';
      },
    },
  ],

  estadoInicial({ escenario, contenido }) {
    const d = datosEscenario(escenario, contenido);
    if (!d.sectores || !d.economia) throw new Error('El escenario no tiene datos de sectores (sectores.yaml)');
    const cal = contenido['sectores.calibracion'] as CalibracionSectores;
    const sin = { cosechaGruesa: false, cosechaFina: false, invierno: false, paritarias: false };
    const eco = estadoInicialEconomia(d.economia, contenido['economia.calibracion'] as Calibracion, sin);
    const relaciones = Object.fromEntries(
      Object.entries((escenario.datos.exterior as { entidades?: Record<string, { relacion: number }> } | undefined)?.entidades ?? {}).map(([k, v]) => [k, v.relacion]),
    );
    return estadoInicialSectores(d.sectores, cal, eco, relaciones);
  },

  procesos: [
    {
      // After the economy (and with the Treasury): banks, sectors, regions and trade by partner.
      id: 'sectores.dia',
      fase: 'provincias',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const eventos = pasoDiarioSectores(ctx.propio, ctx.contenido<CalibracionSectores>('sectores.calibracion'), ctx.estado.economia as EstadoEconomia, relacionesDe(ctx.estado));
        for (const ev of eventos) {
          const inicia = ev.tipo === 'corrida_inicia';
          if (inicia) {
            ctx.aplicar([{ op: 'hecho', tipo: 'corrida_bancaria', etiquetas: ['bancos', 'dolar'], datos: { depositosUSD: ctx.propio.bancos.depositosUSD }, importancia: 4 }], CAUSA);
          }
          ctx.emitir('sectores.corridaBancaria', { accion: inicia ? 'inicia' : 'termina', depositosUSD: ctx.propio.bancos.depositosUSD }, CAUSA);
        }
      },
    },
  ],
};

export * from './modelo';
