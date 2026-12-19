import { gobiernoLocalHistorico, historicoDe, poderSupremo } from '../../core/regimen';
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
import type { Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { SimContext } from '../../core/system';
import type { EstadoCongreso } from '../congreso';
import { aportesIniciativa, legislar, motivosDelInstrumento, motivosParaLegislar, ROLES_LEGISLADOR, yaPropuesta, type Camara, type MedidaPorLey } from '../congreso/legislativo';
import { decretar } from '../ejecutivo';
import type { CalibracionFiscal, EstadoFiscal } from './modelo';

const fiscal = (estado: Record<string, unknown>) => estado.fiscal as EstadoFiscal;
const pCamara = z.enum(['diputados', 'senado']).optional();

interface ParamsTributo {
  /** Rate the bill starts from, against the start of the game (D-119). */
  desde?: number | undefined;
  tributo: string;
  /** % change of the tax's yield. */
  variacion: number;
}
interface ParamsFmi {
  /** MUSD. */
  monto: number;
  instrumento: 'dnu' | 'ley';
  camara?: Camara;
}
interface ParamsRetenciones {
  alicuota: number;
  instrumento: 'decreto' | 'ley';
  camara?: Camara;
}

const fmt = (n: number) => Math.round(n).toLocaleString('es-AR');
const anioDe = (ctx: Pick<SimContext, 'hoy'>) => toYMD(ctx.hoy).y;

/** What each measure does once it is in force, by decree or by law (the law needs no exceptional act). */
const politicaRetenciones = (p: { alicuota: number }): Effect[] => [{ op: 'fijar', ruta: 'fiscal.politica.retenciones', valor: p.alicuota }];
const politicaFmi = (actor: string, p: { monto: number }, norma: string): Effect[] => [
  { op: 'desembolso_fmi', monto: p.monto },
  { op: 'modificador', id: `fiscal.fmi.${norma}`, clave: 'economia.confianza', valor: 6, dias: 365 },
  { op: 'hecho', tipo: 'acuerdo_fmi', etiquetas: ['fmi', 'deuda'], actores: [actor], datos: { monto: p.monto, norma }, importancia: 4 },
];
const politicaTributo = (p: ParamsTributo): Effect[] => [{ op: 'modificar_tributo', tributo: p.tributo, factor: 1 + p.variacion / 100 }];
/** Below this part of its starting rate there is nothing left to cut. */
const PISO_ALICUOTA = 0.05;
const movida = (estado: GameState, tributo: string) => fiscal(estado).alicuotas?.[tributo] ?? 1;
/**
 * The rate of a tax today (D-119): the real one in the present; in a historical game, an index where 100 is the day of
 * the inauguration, since today's rates say nothing about another time.
 */
export function tasaDe(ctx: Pick<SimContext, 'estado' | 'contenido'>, tributo: string, factor = 1): string {
  const t = ctx.contenido<CalibracionFiscal>('fiscal.calibracion').tributos.find((x) => x.id === tributo);
  const real = historicoDe(ctx.estado) ? undefined : t?.alicuota;
  const v = (real ?? 100) * movida(ctx.estado, tributo) * factor;
  return `${v.toLocaleString('es-AR', { maximumFractionDigits: 2 })}${real === undefined ? ' (100 = al empezar)' : ' %'}`;
}
/** A law fixes a final rate: if the tax moved while it was being voted, it still lands where it said (D-119). */
const politicaLeyTributaria = (ctx: Pick<SimContext, 'estado' | 'contenido'>, p: ParamsTributo): Effect[] => {
  const hoy = movida(ctx.estado, p.tributo);
  const meta = (p.desde ?? hoy) * (1 + p.variacion / 100);
  const cambio = p.desde !== undefined && Math.abs(p.desde / hoy - 1) > 1e-6;
  return [
    { op: 'modificar_tributo', tributo: p.tributo, factor: meta / hoy },
    ...(cambio ? [{ op: 'hecho', tipo: 'ley_con_otra_tasa', etiquetas: [p.tributo], datos: { titulo: `${nombreTributo(p.tributo)}: la tasa había cambiado mientras se votaba`, detalle: `Estaba en ${tasaDe(ctx, p.tributo)}; la ley la deja en ${tasaDe(ctx, p.tributo, meta / hoy)}.` }, importancia: 2 } as Effect] : []),
  ];
};

function tributoValido(ctx: SimContext, tributo: string): string[] {
  const t = ctx.contenido<CalibracionFiscal>('fiscal.calibracion').tributos.find((x) => x.id === tributo);
  if (!t) return [`Tributo inexistente: "${tributo}"`];
  if (t.base === 'exportaciones' || t.base === 'importaciones') return ['Los derechos de comercio exterior se fijan por alícuota (fijar retenciones)'];
  return [];
}

/** Milder versions Congress may approve instead (5C3): half of the change. */
const mitad = (n: number) => Math.round(n * 5) / 10;
const tituloRetenciones = (a: number) => `Derechos de exportación: alícuota media del ${a.toLocaleString('es-AR')} %`;
const tituloFmi = (m: number) => `Aprobación del programa con el FMI por ${fmt(m)} MUSD`;
/** Short names for the titles of bills and decrees. */
const NOMBRE_TRIBUTO: Record<string, string> = { iva: 'IVA', ganancias: 'Ganancias', debitos_creditos: 'impuesto al cheque', seguridad_social: 'aportes y contribuciones', otros: 'impuestos internos' };
const nombreTributo = (t: string) => NOMBRE_TRIBUTO[t] ?? t;
const tituloTributo = (ctx: Pick<SimContext, 'estado' | 'contenido'>, t: string, v: number) => `${v >= 0 ? 'Aumento' : 'Baja'} de ${nombreTributo(t)}: de ${tasaDe(ctx, t)} a ${tasaDe(ctx, t, 1 + v / 100)}`;

function moderarRetenciones(actual: number, p: ParamsRetenciones): { titulo: string; params: ParamsRetenciones } {
  const alicuota = mitad(actual + p.alicuota);
  return { titulo: tituloRetenciones(alicuota), params: { ...p, alicuota } };
}
/** What makes two bills the same (art. 81): the tax and the direction. Apart from the titles, which are costly to format. */
const claveRetenciones = (nueva: number, actual: number) => `fiscal.retenciones:${nueva >= actual ? 'suba' : 'baja'}`;
const claveTributo = (tributo: string, variacion: number) => `fiscal.tributo:${tributo}:${variacion >= 0 ? 'suba' : 'baja'}`;

const leyRetenciones = (ctx: SimContext, p: ParamsRetenciones) => ({
  titulo: tituloRetenciones(p.alicuota), moderada: moderarRetenciones(fiscal(ctx.estado).politica.retenciones, p), clave: claveRetenciones(p.alicuota, fiscal(ctx.estado).politica.retenciones), materias: ['tributaria', 'aduanera'],
  orientacion: p.alicuota >= fiscal(ctx.estado).politica.retenciones ? 'subir_tributo' : 'bajar_tributo', camara: p.camara,
});
const leyFmi = (p: ParamsFmi) => ({   titulo: tituloFmi(p.monto), moderada: { titulo: tituloFmi(mitad(p.monto)), params: { ...p, monto: mitad(p.monto) } }, clave: 'fiscal.acuerdo_fmi', materias: ['deuda'], orientacion: 'acuerdo_fmi', camara: p.camara });
const leyTributo = (ctx: Pick<SimContext, 'estado' | 'contenido'>, p: ParamsTributo & { camara?: Camara }) => ({
  titulo: tituloTributo(ctx, p.tributo, p.variacion), moderada: { titulo: tituloTributo(ctx, p.tributo, mitad(p.variacion)), params: { ...p, variacion: mitad(p.variacion) } },
  clave: claveTributo(p.tributo, p.variacion), materias: ['tributaria'], orientacion: p.variacion >= 0 ? 'subir_tributo' : 'bajar_tributo', camara: p.camara,
});

/** Spending decided by law (D-115): it reaches the items the President cannot touch alone. */
export interface ParamsGasto { partida: string; variacion: number }
const NOMBRE_PARTIDA: Record<string, string> = { jubilaciones: 'jubilaciones', programas_sociales: 'programas sociales', salarios: 'salarios públicos', subsidios: 'subsidios', transferencias_corrientes: 'transferencias', capital: 'obra pública' };
const tituloGasto = (p: ParamsGasto) => `${p.variacion >= 0 ? 'Aumento' : 'Recorte'} de ${NOMBRE_PARTIDA[p.partida] ?? p.partida} (${p.variacion >= 0 ? '+' : ''}${p.variacion.toLocaleString('es-AR')} %)`;
const leyGasto = (p: ParamsGasto & { camara?: Camara }) => ({
  titulo: tituloGasto(p), moderada: { titulo: tituloGasto({ ...p, variacion: mitad(p.variacion) }), params: { ...p, variacion: mitad(p.variacion) } },
  clave: `fiscal.gasto:${p.partida}:${p.variacion >= 0 ? 'suba' : 'baja'}`, materias: ['presupuestaria'], orientacion: p.variacion >= 0 ? 'subir_gasto' : 'bajar_gasto', camara: p.camara,
});
/** The item changes its monthly pace; more spending comes with the credit to pay for it until December. */
const politicaGasto = (ctx: SimContext, p: ParamsGasto): Effect[] => {
  const mas = ((fiscal(ctx.estado).gasto[p.partida] ?? 0) * p.variacion) / 100;
  const credito = Math.round(mas * (13 - toYMD(ctx.hoy).m));
  return [{ op: 'recomponer_partida', partida: p.partida, porcentaje: p.variacion }, ...(credito > 0 ? [{ op: 'modificar_creditos', tipo: 'ampliacion', hacia: p.partida, monto: credito } as Effect] : [])];
};

/** Title of a bill of this author on the same thing, still being treated. */
const pendienteDe = (ctx: Pick<SimContext, 'estado'>, autor: string, accion: string, tributo?: string): string | null =>
  Object.values((ctx.estado.congreso as EstadoCongreso | undefined)?.proyectos ?? {}).find(
    (x) => x.autor === autor && ['comision', 'orden_del_dia', 'sancionado'].includes(x.etapa) && x.partes.some((q) => q.accion === accion && (tributo === undefined || (q.params as { tributo?: string }).tributo === tributo)),
  )?.titulo ?? null;

/** Laws of this system, applied when promulgated (congreso.leyPromulgada). */
export const MEDIDAS_LEY_FISCAL: Record<string, MedidaPorLey> = {
  'fiscal.fijar_retenciones': (_ctx, p: ParamsRetenciones) => politicaRetenciones(p),
  'fiscal.acuerdo_fmi': (_ctx, p: ParamsFmi, ley) => politicaFmi(ley.autor, p, ley.ley),
  'fiscal.ley_tributaria': (ctx, p: ParamsTributo) => politicaLeyTributaria(ctx, p),
  'fiscal.ley_de_gasto': (ctx, p: ParamsGasto) => politicaGasto(ctx, p),
};

/** Limits of any cut to a discretionary item, whichever the action (content/fiscal/recortes.yaml). */
export function motivosRecorte(ctx: Pick<SimContext, 'contenido' | 'estado' | 'hoy'>, f: EstadoFiscal, partida: string, porcentaje: number): string[] {
  const c = ctx.contenido<{ maximo: number; piso: number; piso_supremo: number }>('fiscal.recortes');
  // With all the power of the State nobody sets how much may be cut at once (D-116).
  const r = poderSupremo(ctx.estado, ctx.hoy) ? { maximo: 100, piso: c.piso_supremo } : c;
  if (porcentaje > r.maximo) return [`De una vez se puede recortar hasta el ${r.maximo.toLocaleString('es-AR')} %`];
  // Rounded: repeated products leave a hair under the floor.
  if (Math.round((f.actualizaciones?.[partida] ?? 1) * (1 - porcentaje / 100) * 1e9) / 1e9 < r.piso) return [`El gasto no puede quedar por debajo del ${(r.piso * 100).toLocaleString('es-AR')} % de su referencia mediante esta medida`];
  return [];
}

export const ACCIONES_POLITICA_FISCAL: ActionDef<any>[] = [
  {
    id:'fiscal.aduana_historica',sistema:'fiscal',nombre:'Modificar los derechos de la Aduana porteña',
    descripcion:'Regulá las alícuotas medias sobre importaciones y exportaciones en el puerto de Buenos Aires. Las cifras son instrumentos del modelo económico, no porcentajes históricos exactos. Afectan ingresos del Tesoro y el precio percibido por los exportadores.',
    roles:['presidente'],
    parametros:z.object({importacion:z.number().min(0).max(60),exportacion:z.number().min(0).max(60),motivo:z.string().trim().min(5).max(800)}).strict(),
    disponible(ctx){return gobiernoLocalHistorico(ctx.estado)?[]:['No corresponde a este gobierno'];},
    ejecutar(_ctx,actor,p){return [
      {op:'fijar',ruta:'fiscal.politica.aranceles',valor:p.importacion},
      ...politicaRetenciones({alicuota:p.exportacion}),
      {op:'hecho',tipo:'aduana_historica',etiquetas:['aduana','buenos_aires'],actores:[actor.id],datos:{titulo:'Disposición aduanera porteña',importacion:p.importacion,exportacion:p.exportacion,motivo:p.motivo},importancia:4}
    ];}
  },
  {
    id: 'fiscal.reducir_gasto_discrecional',
    sistema: 'fiscal',
    nombre: 'Reducir gastos discrecionales',
    descripcion: 'Reduce el ritmo mensual de una partida discrecional, sin tocar jubilaciones, salarios obligatorios o prestaciones. Menor gasto puede reducir el déficit, pero también la demanda, la actividad y los servicios. No cancela pagos ya realizados.',
    roles: ['presidente'],
    parametros: z.object({ partida: z.enum(['subsidios','transferencias_corrientes','capital','otros']), porcentaje: z.number().min(1).max(100), motivo: z.string().trim().min(5).max(800) }).strict(),
    disponible(ctx, _actor, p: { partida: string; porcentaje: number }) {
      const f = fiscal(ctx.estado);
      if (!f.gasto[p.partida]) return ['La partida no tiene gasto programado'];
      return motivosRecorte(ctx, f, p.partida, p.porcentaje);
    },
    encuadre: () => ({ instrumento: 'decision_administrativa', materias: ['presupuestaria'] }),
    ejecutar(ctx, actor, p: { partida: string; porcentaje: number; motivo: string }) {
      const f = fiscal(ctx.estado);
      return [
        { op: 'recomponer_partida', partida: p.partida, porcentaje: -p.porcentaje },
        { op: 'hecho', tipo: 'recorte_gasto', etiquetas: [p.partida], actores: [actor.id], datos: { titulo: 'Reducción de gasto: ' + p.partida, motivo: p.motivo, porcentaje: p.porcentaje, ahorroMensualEstimado: f.gasto[p.partida]! * p.porcentaje / 100 }, importancia: 3 },
      ];
    },
  },
  {
    id: 'fiscal.fijar_retenciones',
    sistema: 'fiscal',
    nombre: 'Fijar las retenciones a las exportaciones',
    descripcion:
      'Más retenciones recaudan más y no se coparticipan, pero bajan lo que cobra el exportador y frenan las exportaciones. La Corte exige ley ("Camaronera Patagónica", 2014): por decreto es discutible o inconstitucional; por ley, el proyecto entra por Diputados (CN art. 52).',
    roles: ['presidente', ...ROLES_LEGISLADOR],
    etiquetas: ['politica_economica', 'tributaria'],
    parametros: z.object({ alicuota: z.number().min(0).max(60), instrumento: z.enum(['decreto', 'ley']).default('decreto'), camara: pCamara }).strict(),
    disponible: (ctx, actor, p: ParamsRetenciones) => [
      ...motivosDelInstrumento(actor, p.instrumento),
      ...(p.instrumento === 'ley' ? motivosParaLegislar(ctx, leyRetenciones(ctx, p), anioDe(ctx), actor) : []),
    ],
    ia: {
      // A key legislator proposes moving the rate five points toward their ideas (5C2).
      candidatos(ctx, actor) {
        const actual = fiscal(ctx.estado).politica.retenciones;
        return [Math.max(0, actual - 5), Math.min(60, actual + 5)].flatMap((alicuota) => {
          const aportes = aportesIniciativa(ctx, actor, alicuota >= actual ? 'subir_tributo' : 'bajar_tributo');
          return aportes && alicuota !== actual && !yaPropuesta(ctx, claveRetenciones(alicuota, actual)) ? [{ params: { alicuota, instrumento: 'ley' as const }, aportes }] : [];
        });
      },
    },
    encuadre: (_c, _a, p: ParamsRetenciones) => ({
      instrumento: p.instrumento, materias: ['tributaria', 'aduanera'], facultad: 'derechos_exportacion', ...(p.instrumento === 'decreto' ? { ministerio: 'economia' } : {}),
    }),
    ejecutar(ctx, actor, p: ParamsRetenciones) {
      if (p.instrumento === 'ley') return legislar(ctx, actor, 'fiscal.fijar_retenciones', p, leyRetenciones(ctx, p));
      const antes = fiscal(ctx.estado).politica.retenciones;
      return decretar(ctx, actor, 'fiscal.fijar_retenciones', p, { instrumento: 'decreto', materias: ['tributaria', 'aduanera'], facultad: 'derechos_exportacion', ministerio: 'economia' }, {
        tipo: 'decreto',
        reversion: { deshacer: politicaRetenciones({ alicuota: antes }), rehacer: politicaRetenciones(p), si: { ruta: 'fiscal.politica.retenciones', aplicada: p.alicuota, anterior: antes } },
        resumen: `Derechos de exportación: alícuota media del ${p.alicuota} % (antes ${antes} %)`,
        politica: () => politicaRetenciones(p),
      });
    },
  },
  {
    id: 'fiscal.modificar_tributo_dnu',
    sistema: 'fiscal',
    nombre: 'Modificar un impuesto por DNU',
    descripcion: 'La Constitución prohíbe los DNU en materia tributaria (art. 99 inc. 3): es inconstitucional. La vía legal es el proyecto de ley (fiscal.ley_tributaria).',
    roles: ['presidente'],
    etiquetas: ['politica_economica', 'tributaria'],
    parametros: z.object({ tributo: z.string(), variacion: z.number().min(-80).max(200) }).strict(),
    disponible: (ctx, _a, p: ParamsTributo) => tributoValido(ctx, p.tributo),
    encuadre: () => ({ instrumento: 'dnu', materias: ['tributaria'] }),
    ejecutar(ctx, actor, p: ParamsTributo) {
      return decretar(ctx, actor, 'fiscal.modificar_tributo_dnu', p, { instrumento: 'dnu', materias: ['tributaria'] }, {
        tipo: 'dnu',
        reversion: { deshacer: [{ op: 'modificar_tributo', tributo: p.tributo, factor: 1 / (1 + p.variacion / 100) }], rehacer: politicaTributo(p) },
        resumen: `${p.variacion >= 0 ? 'Aumenta' : 'Baja'} ${nombreTributo(p.tributo)}: de ${tasaDe(ctx, p.tributo)} a ${tasaDe(ctx, p.tributo, 1 + p.variacion / 100)} (${p.variacion >= 0 ? '+' : ''}${p.variacion} % de recaudación)`,
        politica: (norma) => [...politicaTributo(p), { op: 'acto_excepcional', tipo: 'dnu', peso: 1.5, norma }],
      });
    },
  },
  {
    id: 'fiscal.ley_tributaria',
    sistema: 'fiscal',
    nombre: 'Presentar un proyecto de ley tributaria',
    descripcion:
      'Sube o baja la recaudación de un impuesto por ley. Lo presenta el Ejecutivo o un diputado: la iniciativa tributaria es exclusiva de Diputados (CN art. 52). Rige cuando se promulga.',
    roles: ['presidente', ...ROLES_LEGISLADOR],
    etiquetas: ['politica_economica', 'tributaria'],
    // `desde`: the rate the bill starts from. The engine fills it in; the form never asks for it.
    parametros: z.object({ tributo: z.string(), variacion: z.number().min(-80).max(200), camara: pCamara, desde: z.number().positive().optional() }).strict(),
    disponible: (ctx, actor, p: ParamsTributo & { camara?: Camara }) => {
      const t = tributoValido(ctx, p.tributo);
      if (t.length > 0) return t;
      if (p.variacion === 0) return ['La tasa quedaría igual'];
      if (p.variacion < 0 && movida(ctx.estado, p.tributo) * (1 + p.variacion / 100) < PISO_ALICUOTA) return [`La tasa ya está en su piso (${tasaDe(ctx, p.tributo)}): no se puede recortar más`];
      const otro = pendienteDe(ctx, actor.id, 'fiscal.ley_tributaria', p.tributo);
      return otro ? [`Ya mandaste un proyecto sobre ese impuesto y sigue en trámite: ${otro}`] : motivosParaLegislar(ctx, leyTributo(ctx, p), anioDe(ctx), actor);
    },
    ia: {
      // A key deputy proposes raising or cutting a tax by 15 % of its yield, as their ideas go (5C2).
      candidatos(ctx, actor) {
        const porSentido = [-15, 15].flatMap((variacion) => {
          const aportes = aportesIniciativa(ctx, actor, variacion > 0 ? 'subir_tributo' : 'bajar_tributo');
          return aportes ? [{ variacion, aportes }] : [];
        });
        if (porSentido.length === 0) return [];
        const tributos = ctx.contenido<CalibracionFiscal>('fiscal.calibracion').tributos.filter((t) => tributoValido(ctx, t.id).length === 0);
        return tributos.flatMap((t) =>
          porSentido
            .filter(({ variacion }) => !yaPropuesta(ctx, claveTributo(t.id, variacion)))
            .map(({ variacion, aportes }) => ({ params: { tributo: t.id, variacion }, aportes })),
        );
      },
    },
    encuadre: () => ({ instrumento: 'ley', materias: ['tributaria'] }),
    ejecutar(ctx, actor, p: ParamsTributo & { camara?: Camara }) {
      const conBase = { ...p, desde: movida(ctx.estado, p.tributo) };
      return legislar(ctx, actor, 'fiscal.ley_tributaria', conBase, leyTributo(ctx, conBase));
    },
  },
  {
    id: 'fiscal.ley_de_gasto',
    sistema: 'fiscal',
    nombre: 'Cambiar por ley el gasto de una partida',
    descripcion:
      'Sube o baja el gasto mensual en jubilaciones, programas sociales, salarios públicos, obra pública, subsidios o transferencias. Las tres primeras no se pueden tocar sin una ley. Si el gasto sube, la ley amplía el crédito hasta fin de año; de dónde sale la plata lo tiene que resolver el Tesoro.',
    roles: ['presidente', ...ROLES_LEGISLADOR],
    etiquetas: ['politica_economica', 'presupuesto'],
    parametros: z.object({ partida: z.enum(['jubilaciones', 'programas_sociales', 'salarios', 'capital', 'subsidios', 'transferencias_corrientes']), variacion: z.number().min(-50).max(50).refine((x) => x !== 0, 'Tiene que cambiar algo'), camara: pCamara }).strict(),
    disponible: (ctx, actor, p: ParamsGasto & { camara?: Camara }) => {
      const f = fiscal(ctx.estado);
      if (!f.gasto[p.partida]) return ['La partida no tiene gasto programado'];
      const limite = p.variacion < 0 ? motivosRecorte(ctx, f, p.partida, -p.variacion) : [];
      return limite.length > 0 ? limite : motivosParaLegislar(ctx, leyGasto(p), anioDe(ctx), actor);
    },
    encuadre: () => ({ instrumento: 'ley', materias: ['presupuestaria'] }),
    ejecutar: (ctx, actor, p: ParamsGasto & { camara?: Camara }) => legislar(ctx, actor, 'fiscal.ley_de_gasto', p, leyGasto(p)),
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
      'Desembolso inmediato a las reservas y un voto de confianza de los mercados por un año, a cambio de más deuda con el Fondo. La Ley 27.612 exige que una ley lo apruebe expresamente: por DNU es ilegal; por ley, rige cuando se promulga.',
    roles: ['presidente'],
    etiquetas: ['politica_economica', 'deuda'],
    parametros: z.object({ monto: z.number().positive().max(100_000), instrumento: z.enum(['dnu', 'ley']), camara: pCamara }).strict(),
    disponible: (ctx, _a, p: ParamsFmi) => (p.instrumento === 'ley' ? motivosParaLegislar(ctx, leyFmi(p), anioDe(ctx)) : []),
    encuadre: (_c, _a, p: ParamsFmi) => ({ instrumento: p.instrumento, materias: ['deuda'], facultad: 'acuerdo_fmi' }),
    ejecutar(ctx, actor, p: ParamsFmi) {
      if (p.instrumento === 'ley') return legislar(ctx, actor, 'fiscal.acuerdo_fmi', p, leyFmi(p));
      return decretar(ctx, actor, 'fiscal.acuerdo_fmi', p, { instrumento: 'dnu', materias: ['deuda'], facultad: 'acuerdo_fmi' }, {
        tipo: 'dnu',
        resumen: `Programa con el FMI por ${fmt(p.monto)} MUSD`,
        politica: (norma) => [...politicaFmi(actor.id, p, norma), { op: 'acto_excepcional', tipo: 'dnu', peso: 1.5, norma }],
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
    // An item goes up in real terms from today on (an agreement with a group, 7B): the budget credit does not, so it runs out sooner.
    op: 'recomponer_partida',
    esquema: () => z.object({ op: z.literal('recomponer_partida'), partida: z.string(), porcentaje: z.number().min(-100).max(100).refine(x=>x!==0) }).strict(),
    verificar(e, rt) {
      if ((rt.state.fiscal as EstadoFiscal).gasto[e.partida as string] === undefined) throw new EffectError(`recomponer_partida: partida inexistente "${String(e.partida)}"`);
    },
    aplicar(e, _causa, rt) {
      const f = rt.state.fiscal as EstadoFiscal;
      const id = e.partida as string;
      const factor = 1 + (e.porcentaje as number) / 100;
      f.gasto[id]! *= factor;
      // Items that follow prices or the dollar are worked out every day from their base.
      f.actualizaciones = { ...f.actualizaciones, [id]: (f.actualizaciones?.[id] ?? 1) * factor };
    },
  },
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
      f.alicuotas = { ...f.alicuotas, [e.tributo as string]: (f.alicuotas?.[e.tributo as string] ?? 1) * (e.factor as number) };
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
    // A loan from the World Bank or the IDB (8D): same road as an IMF disbursement.
    op: 'desembolso_organismos',
    esquema: () => z.object({ op: z.literal('desembolso_organismos'), monto: z.number().positive() }).strict(),
    verificar(_e, rt) {
      if (!(rt.state.fiscal as EstadoFiscal).deuda?.instrumentos.some((i) => i.acreedor === 'organismos')) throw new EffectError('desembolso_organismos: no hay instrumento de los organismos');
    },
    aplicar(e, _causa, rt) {
      const deuda = (rt.state.fiscal as EstadoFiscal).deuda!;
      deuda.instrumentos.find((i) => i.acreedor === 'organismos')!.capital += e.monto as number;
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
