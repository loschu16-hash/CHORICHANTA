/**
 * Fiscal and debt policy (Etapa 4D, D-035). Each action declares its legal
 * framing; the checks of the `constitucion` system judge it:
 * - export taxes by decree (CN arts. 4, 75 inc. 1; "Camaronera Patagónica", 2014);
 * - taxes by DNU (CN art. 99 inc. 3: forbidden in tax matters);
 * - money printing for the Treasury (Carta Orgánica of the BCRA reformed by Ley 27.833);
 * - an IMF program without a law (Ley 27.612 art. 2).
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { toYMD } from '../../core/calendar';
import { EffectError, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import { decretar } from '../ejecutivo';
import type { CalibracionFiscal, EstadoFiscal } from './modelo';

const fiscal = (estado: Record<string, unknown>) => estado.fiscal as EstadoFiscal;
const CONGRESO_PENDIENTE = 'El Congreso todavía no trata proyectos de ley (llega en la Etapa 5)';

interface ParamsTributo {
  tributo: string;
  /** % change of the tax's yield. */
  variacion: number;
}
interface ParamsFmi {
  /** MUSD. */
  monto: number;
  instrumento: 'dnu' | 'ley';
}

export const ACCIONES_POLITICA_FISCAL: ActionDef<any>[] = [
  {
    id: 'fiscal.fijar_retenciones',
    sistema: 'fiscal',
    nombre: 'Fijar las retenciones a las exportaciones por decreto',
    descripcion:
      'Más retenciones recaudan más y no se coparticipan, pero bajan lo que cobra el exportador y frenan las exportaciones. La Corte exige ley ("Camaronera Patagónica", 2014).',
    roles: ['presidente'],
    etiquetas: ['politica_economica', 'tributaria'],
    parametros: z.object({ alicuota: z.number().min(0).max(60) }).strict(),
    encuadre: () => ({ instrumento: 'decreto', materias: ['tributaria', 'aduanera'], facultad: 'derechos_exportacion', ministerio: 'economia' }),
    ejecutar(ctx, actor, p: { alicuota: number }) {
      const antes = fiscal(ctx.estado).politica.retenciones;
      return decretar(ctx, actor, 'fiscal.fijar_retenciones', p, { instrumento: 'decreto', materias: ['tributaria', 'aduanera'], facultad: 'derechos_exportacion', ministerio: 'economia' }, {
        tipo: 'decreto',
        resumen: `Derechos de exportación: alícuota media del ${p.alicuota} % (antes ${antes} %)`,
        politica: () => [{ op: 'fijar', ruta: 'fiscal.politica.retenciones', valor: p.alicuota }],
      });
    },
  },
  {
    id: 'fiscal.modificar_tributo_dnu',
    sistema: 'fiscal',
    nombre: 'Modificar un impuesto por DNU',
    descripcion: 'La Constitución prohíbe los DNU en materia tributaria (art. 99 inc. 3): sin Congreso, es la única vía, y es inconstitucional.',
    roles: ['presidente'],
    etiquetas: ['politica_economica', 'tributaria'],
    parametros: z.object({ tributo: z.string(), variacion: z.number().min(-80).max(200) }).strict(),
    disponible(ctx, _a, p: ParamsTributo) {
      const t = ctx.contenido<CalibracionFiscal>('fiscal.calibracion').tributos.find((x) => x.id === p.tributo);
      if (!t) return [`Tributo inexistente: "${p.tributo}"`];
      if (t.base === 'exportaciones' || t.base === 'importaciones') return ['Los derechos de comercio exterior se fijan por alícuota (fijar retenciones)'];
      return [];
    },
    encuadre: () => ({ instrumento: 'dnu', materias: ['tributaria'] }),
    ejecutar(ctx, actor, p: ParamsTributo) {
      return decretar(ctx, actor, 'fiscal.modificar_tributo_dnu', p, { instrumento: 'dnu', materias: ['tributaria'] }, {
        tipo: 'dnu',
        resumen: `${p.variacion >= 0 ? 'Aumenta' : 'Baja'} ${p.tributo} (${p.variacion >= 0 ? '+' : ''}${p.variacion} % de recaudación)`,
        politica: (norma) => [
          { op: 'modificar_tributo', tributo: p.tributo, factor: 1 + p.variacion / 100 },
          { op: 'acto_excepcional', tipo: 'dnu', peso: 1.5, norma },
        ],
      });
    },
  },
  {
    id: 'fiscal.financiar_con_emision',
    sistema: 'fiscal',
    nombre: 'Pedir al BCRA que financie el déficit con emisión',
    descripcion: 'Fracción del déficit que se cubre con pesos nuevos. La Carta Orgánica reformada por la Ley 27.833 se lo prohíbe al BCRA.',
    roles: ['presidente'],
    etiquetas: ['politica_economica', 'monetaria'],
    parametros: z.object({ fraccion: z.number().min(0).max(1) }).strict(),
    encuadre: (_c, _a, p: { fraccion: number }) => ({
      instrumento: 'decision_administrativa', materias: ['monetaria', 'presupuestaria'], facultad: 'financiamiento_bcra', datos: { fraccion: p.fraccion },
    }),
    ejecutar: (_ctx, actor, p: { fraccion: number }) => [
      { op: 'fijar', ruta: 'fiscal.politica.financiamientoBcra', valor: p.fraccion },
      { op: 'hecho', tipo: 'financiamiento_monetario', etiquetas: ['emision'], actores: [actor.id], datos: { fraccion: p.fraccion }, importancia: p.fraccion > 0 ? 3 : 1 },
    ],
  },
  {
    id: 'fiscal.acuerdo_fmi',
    sistema: 'fiscal',
    nombre: 'Firmar un programa con el FMI',
    descripcion:
      'Desembolso inmediato a las reservas y un voto de confianza de los mercados por un año, a cambio de más deuda con el Fondo. La Ley 27.612 exige que una ley lo apruebe expresamente.',
    roles: ['presidente'],
    etiquetas: ['politica_economica', 'deuda'],
    parametros: z.object({ monto: z.number().positive().max(100_000), instrumento: z.enum(['dnu', 'ley']) }).strict(),
    disponible: (_c, _a, p: ParamsFmi) => (p.instrumento === 'ley' ? [CONGRESO_PENDIENTE] : []),
    encuadre: (_c, _a, p: ParamsFmi) => ({ instrumento: p.instrumento, materias: ['deuda'], facultad: 'acuerdo_fmi' }),
    ejecutar(ctx, actor, p: ParamsFmi) {
      // Only the DNU path exists until Congress passes laws (Etapa 5); `disponible` blocks 'ley'.
      if (p.instrumento !== 'dnu') throw new Error('fiscal.acuerdo_fmi: el programa por ley llega con el Congreso (Etapa 5)');
      return decretar(ctx, actor, 'fiscal.acuerdo_fmi', p, { instrumento: p.instrumento, materias: ['deuda'], facultad: 'acuerdo_fmi' }, {
        tipo: 'dnu',
        resumen: `Programa con el FMI por ${Math.round(p.monto).toLocaleString('es-AR')} MUSD`,
        politica: (norma) => [
          { op: 'desembolso_fmi', monto: p.monto },
          { op: 'modificador', id: `fiscal.fmi.${norma}`, clave: 'economia.confianza', valor: 6, dias: 365 },
          { op: 'acto_excepcional', tipo: 'dnu', peso: 1.5, norma },
          { op: 'hecho', tipo: 'acuerdo_fmi', etiquetas: ['fmi', 'deuda'], actores: [actor.id], datos: { monto: p.monto, norma }, importancia: 4 },
        ],
      });
    },
  },
  {
    id: 'fiscal.reestructurar_deuda',
    sistema: 'fiscal',
    nombre: 'Reestructurar la deuda en default',
    descripcion: 'Canje con quita a los acreedores privados y más plazo para todos. Sale del default y recupera parte de la confianza; la quita grande cuesta reputación.',
    roles: ['presidente'],
    etiquetas: ['politica_economica', 'deuda'],
    parametros: z.object({ quita: z.number().min(0).max(70) }).strict(),
    disponible: (ctx) => (fiscal(ctx.estado).deuda?.instrumentos.some((i) => i.estado === 'default') ? [] : ['No hay deuda en default']),
    encuadre: () => ({ instrumento: 'decreto', materias: ['deuda'], ministerio: 'economia' }),
    ejecutar(ctx, actor, p: { quita: number }) {
      const enDefault = fiscal(ctx.estado).deuda!.instrumentos.filter((i) => i.estado === 'default');
      return decretar(ctx, actor, 'fiscal.reestructurar_deuda', p, { instrumento: 'decreto', materias: ['deuda'], ministerio: 'economia' }, {
        tipo: 'decreto',
        resumen: `Reestructuración de la deuda en default con una quita del ${p.quita} % a los privados`,
        politica: () => [
          { op: 'reestructurar_deuda', quita: p.quita },
          // The default's blow to confidence ends; a big haircut leaves a smaller, lasting one.
          ...enDefault.map((i) => ({ op: 'quitar_modificador', id: `fiscal.default.${i.id}` })),
          ...(p.quita > 0 ? [{ op: 'modificador', id: `fiscal.quita.${ctx.hoy}`, clave: 'economia.confianza', valor: -p.quita / 5, dias: 730 }] : []),
          { op: 'hecho', tipo: 'reestructuracion_deuda', etiquetas: ['deuda'], actores: [actor.id], datos: { quita: p.quita, instrumentos: enDefault.map((i) => i.id) }, importancia: 5 },
        ],
      });
    },
  },
];

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };

export const TIPOS_EFECTO_POLITICA_FISCAL: TipoEfecto[] = [
  {
    op: 'modificar_tributo',
    esquema: () => z.object({ op: z.literal('modificar_tributo'), tributo: z.string(), factor: z.number().positive() }).strict(),
    verificar(e, rt) {
      if ((rt.state.fiscal as EstadoFiscal).base.recaudacion[e.tributo as string] === undefined) {
        throw new EffectError(`modificar_tributo: tributo sin recaudación base "${String(e.tributo)}"`);
      }
    },
    aplicar(e, _causa, rt) {
      const f = rt.state.fiscal as EstadoFiscal;
      f.base.recaudacion[e.tributo as string]! *= e.factor as number;
    },
  },
  {
    // An IMF disbursement: more debt with the Fund, more dollars in the reserves (passed on the next fiscal day).
    op: 'desembolso_fmi',
    esquema: () => z.object({ op: z.literal('desembolso_fmi'), monto: z.number().positive() }).strict(),
    verificar(_e, rt) {
      if (!(rt.state.fiscal as EstadoFiscal).deuda?.instrumentos.some((i) => i.acreedor === 'fmi')) throw new EffectError('desembolso_fmi: no hay instrumento del FMI');
    },
    aplicar(e, _causa, rt) {
      const deuda = (rt.state.fiscal as EstadoFiscal).deuda!;
      const fmi = deuda.instrumentos.find((i) => i.acreedor === 'fmi')!;
      fmi.capital += e.monto as number;
      // A new program repays over ten years from now.
      fmi.vence = Math.max(fmi.vence, toYMD(rt.today).y + 10);
      deuda.desembolsosPendientesUSD += e.monto as number;
    },
  },
  {
    op: 'reestructurar_deuda',
    esquema: () => z.object({ op: z.literal('reestructurar_deuda'), quita: z.number().min(0).max(70) }).strict(),
    verificar(_e, rt) {
      if (!(rt.state.fiscal as EstadoFiscal).deuda?.instrumentos.some((i) => i.estado === 'default')) throw new EffectError('reestructurar_deuda: no hay deuda en default');
    },
    aplicar(e, _causa, rt) {
      const anio = toYMD(rt.today).y;
      for (const i of (rt.state.fiscal as EstadoFiscal).deuda!.instrumentos) {
        if (i.estado !== 'default') continue;
        // Arrears are capitalized; private creditors take the haircut; everyone gets fifteen more years.
        const quita = i.acreedor === 'privados' ? (e.quita as number) / 100 : 0;
        i.capital = (i.capital + i.atrasos) * (1 - quita);
        i.atrasos = 0;
        i.interesDevengado = 0;
        i.estado = 'normal';
        i.vence = Math.max(i.vence, anio + 15);
      }
    },
  },
];
