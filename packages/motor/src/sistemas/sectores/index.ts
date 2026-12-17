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
import { EffectError, type Effect } from '../../core/effects';
import type { Scenario } from '../../core/state';
import type { ContentBundle, SimContext, SystemDef } from '../../core/system';
import { toYMD } from '../../core/calendar';
import { alPromulgarse, aportesIniciativa, legislar, motivosDelInstrumento, motivosParaLegislar, ROLES_LEGISLADOR, yaPropuesta, type Camara, type MedidaPorLey } from '../congreso/legislativo';
import { decretar } from '../ejecutivo';
import { alCambiarVigencia } from '../ejecutivo/vigencia';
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
  camara?: Camara;
}

/** Confidence lost by expropriating (points), and the relation lost with the shareholder's country. */
export const COSTO_EXPROPIACION = { confianza: 10, dias: 730, relacion: -25 } as const;

const leyExpropiacion = (nombre: string, p: ParamsExpropiar) => ({
  titulo: `Se declara de utilidad pública y sujeta a expropiación ${nombre}`,
  clave: `sectores.expropiar:${p.empresa}`,
  materias: ['expropiacion'],
  orientacion: 'expropiacion',
  camara: p.camara,
});

/** The expropriation itself, by decree or by law. The compensation (CN art. 17) is agreed or litigated from that day on (`justicia/patrimonial.ts`). */
function politicaExpropiacion(ctx: Pick<SimContext, 'estado'>, actor: string, empresa: string, norma: string): Effect[] {
  const e = sec(ctx).empresas[empresa];
  if (!e) return [];
  return [
    { op: 'estatizar_empresa', empresa: e.id },
    { op: 'modificador', id: `sectores.expropiacion.${e.id}`, clave: 'economia.confianza', valor: -COSTO_EXPROPIACION.confianza, dias: COSTO_EXPROPIACION.dias },
    ...(e.pais ? [{ op: 'sumar', ruta: `exterior.entidades.${e.pais}.relacion`, valor: COSTO_EXPROPIACION.relacion }] : []),
    {
      op: 'hecho', tipo: 'expropiacion', etiquetas: [e.id, e.sector, e.provincia], actores: [actor],
      datos: { empresa: e.nombre, valor: e.valor, pais: e.pais, norma, indemnizacion: false }, importancia: 5,
    },
    { op: 'senal', nombre: 'sectores.expropiacion', datos: { empresa: e.id, pais: e.pais } },
  ];
}

export const ACCIONES_SECTORES: ActionDef<any>[] = [
  {
    id: 'sectores.expropiar',
    sistema: 'sectores',
    nombre: 'Expropiar una empresa',
    descripcion:
      'La utilidad pública la califica una ley y la indemnización es previa (CN art. 17). Por decreto es inconstitucional; por ley, rige cuando se promulga. Asusta a los inversores y, si el dueño es extranjero, enfría la relación con su país.',
    roles: ['presidente', ...ROLES_LEGISLADOR],
    etiquetas: ['politica_economica', 'expropiacion'],
    parametros: z.object({ empresa: z.string(), instrumento: z.enum(['decreto', 'ley']), camara: z.enum(['diputados', 'senado']).optional() }).strict(),
    disponible(ctx, actor, p: ParamsExpropiar) {
      const e = sec(ctx).empresas[p.empresa];
      if (!e) return [`Empresa inexistente: "${p.empresa}"`];
      if (e.estatizada !== null) return ['La empresa ya es del Estado'];
      const instrumento = motivosDelInstrumento(actor, p.instrumento);
      if (instrumento.length > 0) return instrumento;
      return p.instrumento === 'ley' ? motivosParaLegislar(ctx, leyExpropiacion(e.nombre, p), toYMD(ctx.hoy).y, actor) : [];
    },
    ia: {
      // A key legislator whose ideas favour the State proposes expropriating a private company (5C2).
      candidatos(ctx, actor) {
        const aportes = aportesIniciativa(ctx, actor, 'expropiacion');
        if (!aportes) return [];
        return Object.values(sec(ctx).empresas)
          .filter((e) => e.estatizada === null && !yaPropuesta(ctx, `sectores.expropiar:${e.id}`))
          .map((e) => ({ params: { empresa: e.id, instrumento: 'ley' as const }, aportes }));
      },
    },
    encuadre: (_c, _a, p: ParamsExpropiar) => ({ instrumento: p.instrumento, materias: ['expropiacion'], ...(p.instrumento === 'decreto' ? { ministerio: 'economia' } : {}) }),
    ejecutar(ctx, actor, p: ParamsExpropiar) {
      const e = sec(ctx).empresas[p.empresa]!;
      if (p.instrumento === 'ley') return legislar(ctx, actor, 'sectores.expropiar', p, leyExpropiacion(e.nombre, p));
      return decretar(ctx, actor, 'sectores.expropiar', p, { instrumento: 'decreto', materias: ['expropiacion'], ministerio: 'economia' }, {
        tipo: 'decreto',
        reversion: {
          deshacer: [
            { op: 'devolver_empresa', empresa: e.id, accionista: e.accionista },
            { op: 'quitar_modificador', id: `sectores.expropiacion.${e.id}` },
            ...(e.pais ? [{ op: 'sumar' as const, ruta: `exterior.entidades.${e.pais}.relacion`, valor: -COSTO_EXPROPIACION.relacion / 2 }] : []),
          ],
          rehacer: [{ op: 'estatizar_empresa', empresa: e.id }],
        },
        resumen: `Se declara de utilidad pública y sujeta a expropiación ${e.nombre}`,
        politica: (norma) => politicaExpropiacion(ctx, actor.id, p.empresa, norma),
      });
    },
  },
];

/** Laws of this system (Etapa 5A). If the company was already taken over, the law has no effect. */
const MEDIDAS_LEY_SECTORES: Record<string, MedidaPorLey> = {
  'sectores.expropiar': (ctx, p: ParamsExpropiar, ley) => {
    if (sec(ctx).empresas[p.empresa]?.estatizada !== null) throw new EffectError(`${p.empresa} ya es del Estado`);
    return politicaExpropiacion(ctx, ley.autor, p.empresa, ley.ley);
  },
};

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
  suscripciones: { 'congreso.leyPromulgada': alPromulgarse(MEDIDAS_LEY_SECTORES), 'ejecutivo.vigencia': alCambiarVigencia('sectores') },

  tiposEfecto: [
    {
      op: 'devolver_empresa',
      esquema: () => z.object({ op: z.literal('devolver_empresa'), empresa: z.string(), accionista: z.string() }).strict(),
      verificar(e, rt) {
        const emp = (rt.state.sectores as EstadoSectores).empresas[e.empresa as string];
        if (emp?.estatizada == null) throw new EffectError(`devolver_empresa: "${String(e.empresa)}" no es del Estado`);
        // Its owners were already paid for it: whatever happens to the decree, it is the State's.
        if (emp.indemnizada) throw new EffectError(`devolver_empresa: "${String(e.empresa)}" ya se pagó`);
      },
      aplicar(e, _causa, rt) {
        const emp = (rt.state.sectores as EstadoSectores).empresas[e.empresa as string]!;
        emp.estatizada = null;
        emp.accionista = e.accionista as typeof emp.accionista;
      },
    },
    {
      op: 'marcar_indemnizada',
      esquema: () => z.object({ op: z.literal('marcar_indemnizada'), empresa: z.string() }).strict(),
      verificar(e, rt) {
        if ((rt.state.sectores as EstadoSectores).empresas[e.empresa as string]?.estatizada == null) throw new EffectError(`marcar_indemnizada: "${String(e.empresa)}" no es del Estado`);
      },
      aplicar(e, _causa, rt) {
        (rt.state.sectores as EstadoSectores).empresas[e.empresa as string]!.indemnizada = true;
      },
    },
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
        const eventos = pasoDiarioSectores(ctx.propio, ctx.contenido<CalibracionSectores>('sectores.calibracion'), ctx.estado.economia as EstadoEconomia, relacionesDe(ctx.estado), (ctx.estado.exterior as EstadoExterior | undefined)?.mundo?.economias, (ctx.estado.diplomacia as { comercio?: { exportaciones: Record<string, number> } } | undefined)?.comercio?.exportaciones);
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
