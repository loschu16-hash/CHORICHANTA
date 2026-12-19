/**
 * Sistema `presupuesto` (Etapa 4C, ECO-05, CN art. 75 inc. 8, Ley 24.156).
 *
 * - The budget law in force sets the credit of each spending item: the
 *   maximum the Treasury may pay (art. 29; the `fiscal` system applies it).
 * - The Executive must send next year's bill to Congress before September 15
 *   (art. 26): an obligation of content/constitucion/obligaciones.yaml.
 * - If no law is approved by January 1, last year's budget is extended
 *   (art. 27). Since Etapa 5A the bill goes to Congress (it starts in
 *   Diputados, art. 26) and, once promulgated, becomes the law of its year,
 *   with its credits and its debt authorization (art. 60). If it arrives
 *   after January 1, it replaces the extension from that day on.
 * - During the year, the Chief of Cabinet may restructure credits within the
 *   total, up to 5 % of it (art. 37, Ley 27.342); raising the total is up to
 *   Congress, which in practice the Executive bypasses with a DNU.
 *
 * Signals: presupuesto.prorrogado, presupuesto.proyectoPresentado, presupuesto.aprobado
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { dictaduraVigente, poderSupremo } from '../../core/regimen';
import { motivosRecorte } from '../fiscal/acciones';
import { parseISO, toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { dpow } from '../../core/dmath';
import { EffectError } from '../../core/effects';
import type { Scenario } from '../../core/state';
import type { SimContext, SystemDef } from '../../core/system';
import { alCambiarVigencia } from '../ejecutivo/vigencia';
import { alPromulgarse, legislar, motivosParaLegislar } from '../congreso/legislativo';
import { decretar } from '../ejecutivo';
import type { CalibracionFiscal, EstadoFiscal } from '../fiscal/modelo';
import type { EstadoInformacion } from '../informacion';

/** Share of the total that the Chief of Cabinet may restructure each year (Ley 24.156 art. 37, text of Ley 27.342, from 2018). */
export const TOPE_REESTRUCTURACION = 0.05;

export interface LeyPresupuesto {
  anio: number;
  origen: 'ley' | 'prorroga' | 'de_facto';
  /** The law it comes from (an extension keeps the name of the extended law). */
  norma: string;
  /** Annual credit by spending item (MARS). */
  creditos: Record<string, number>;
  /** Private dollar debt the law authorizes in the year (MUSD, art. 60). */
  autorizacionDeudaUSD: number;
}

export interface ProyectoPresupuesto {
  anio: number;
  presentado: Day;
  creditos: Record<string, number>;
  autorizacionDeudaUSD: number;
  inflacionProyectada: number;
}

export interface ModificacionPresupuestaria {
  dia: Day;
  tipo: 'reestructuracion' | 'ampliacion' | 'reversion' | 'desafectacion';
  desde: string | null;
  hacia: string;
  monto: number;
  norma: string | null;
}

export interface EstadoPresupuesto {
  vigente: LeyPresupuesto;
  proyecto: ProyectoPresupuesto | null;
  /** Law approved by Congress for a year that has not started yet (Etapa 5A), or null. */
  aprobado: LeyPresupuesto | null;
  /** Restructured this year (MARS), against the 5 % cap. */
  reestructurado: number;
  modificaciones: ModificacionPresupuestaria[];
}

export const totalCreditos = (l: Pick<LeyPresupuesto, 'creditos'>) => Object.values(l.creditos).reduce((s, v) => s + v, 0);

function esquemaEscenario() {
  const creditos = z.record(z.string(), z.number().min(0));
  return z
    .object({
      vigente: z
        .object({ anio: z.number().int(), norma: z.string().min(1), creditos, autorizacion_deuda_usd: z.number().min(0) })
        .strict(),
      /** A bill already sent by the previous government, if any. */
      proyecto: z
        .object({
          anio: z.number().int(),
          presentado: z.string(),
          creditos,
          autorizacion_deuda_usd: z.number().min(0),
          inflacion_proyectada: z.number(),
        })
        .strict()
        .optional(),
    })
    .strict();
}
type DatosPresupuesto = z.infer<ReturnType<typeof esquemaEscenario>>;

const pres = (ctx: Pick<SimContext, 'estado'>) => ctx.estado.presupuesto as EstadoPresupuesto;
const fiscal = (ctx: Pick<SimContext, 'estado'>) => ctx.estado.fiscal as EstadoFiscal | undefined;
const titular = (ctx: SimContext, rol: string) => Object.values(ctx.estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;

/** Credit still available for an item this year (MARS). */
export function creditoDisponible(estado: SimContext['estado'], partida: string): number {
  const p = estado.presupuesto as EstadoPresupuesto;
  const f = estado.fiscal as EstadoFiscal | undefined;
  return (p.vigente.creditos[partida] ?? 0) - (f?.ejecucion.pagado[partida] ?? 0);
}

interface ParamsProyecto {
  /** Projected annual inflation for next year (%). */
  inflacion_proyectada: number;
  /** Real change of spending against today's pace (%). */
  crecimiento_gasto_real?: number;
  autorizacion_deuda_usd: number;
}
interface ParamsReestructurar {
  desde: string;
  hacia: string;
  monto: number;
}
interface ParamsAmpliar {
  partida: string;
  monto: number;
}

/**
 * Credits of next year's bill: today's monthly pace of each item, carried to
 * the middle of next year with the projected inflation, times twelve.
 */
export function creditosProyectados(gastoMensual: Record<string, number>, hoy: Day, inflacionAnual: number, crecimientoReal: number): Record<string, number> {
  const mesesHastaMitad = 12 - toYMD(hoy).m + 6.5;
  const precios = dpow(1 + inflacionAnual / 100, mesesHastaMitad / 12);
  return Object.fromEntries(Object.entries(gastoMensual).map(([k, v]) => [k, v * 12 * precios * (1 + crecimientoReal / 100)]));
}

const leyPresupuesto = (anio: number) => ({
  titulo: `Presupuesto de la Administración Nacional ${anio}`, clave: `presupuesto:${anio}`, materias: ['presupuestaria'], orientacion: 'presupuesto',
});

export const ACCIONES_PRESUPUESTO: ActionDef<any>[] = [
  {
    id:'presupuesto.desafectar',sistema:'presupuesto',nombre:'Desfinanciar una partida y conservar recursos del Tesoro',
    descripcion:'Reduce créditos discrecionales no ejecutados y el ritmo de gasto. No crea dinero: el Tesoro conserva recursos al evitar pagos futuros. No afecta lo ya pagado ni permite cancelar obligaciones legales.',
    roles:['presidente'],parametros:z.object({partida:z.enum(['subsidios','transferencias_corrientes','capital','otros']),porcentaje:z.number().min(1).max(100),motivo:z.string().trim().min(5).max(800)}).strict(),
    disponible(ctx,_a,p){
      const f=fiscal(ctx);
      if(creditoDisponible(ctx.estado,p.partida)<=0||!f?.gasto[p.partida])return ['Sin crédito disponible o gasto programado'];
      return motivosRecorte(ctx,f,p.partida,p.porcentaje);
    },
    encuadre:()=>({instrumento:'decision_administrativa',materias:['presupuestaria']}),
    ejecutar(ctx,actor,p){const monto=creditoDisponible(ctx.estado,p.partida)*p.porcentaje/100;
      return [{op:'modificar_creditos',tipo:'desafectacion',hacia:p.partida,monto}, {op:'recomponer_partida',partida:p.partida,porcentaje:-p.porcentaje},{op:'hecho',tipo:'desafectacion_presupuestaria',etiquetas:[p.partida],actores:[actor.id],datos:{titulo:'Créditos desafectados para el Tesoro',partida:p.partida,monto,motivo:p.motivo},importancia:3}];}
  },
  {
    id: 'presupuesto.plan_de_facto',
    sistema: 'presupuesto',
    nombre: 'Plan administrativo de continuidad presupuestaria',
    descripcion: 'Solo en el escenario de facto. Programa los créditos del próximo año para mantener los servicios, sin aprobar una ley ni aumentar la autorización de endeudamiento. Queda registrado como una disposición sin aprobación legislativa; el Congreso podrá reemplazarla al volver.',
    roles: ['presidente'],
    parametros: z.object({ inflacion_proyectada: z.number().min(0).max(1000), crecimiento_gasto_real: z.number().min(0).max(15), motivo: z.string().trim().min(5).max(800) }).strict(),
    disponible(ctx) {
      if (!dictaduraVigente(ctx.estado,ctx.hoy)) return ['Solo durante el gobierno de facto'];
      const anio = toYMD(ctx.hoy).y + 1;
      return pres(ctx).aprobado?.anio === anio ? ['Ya hay un presupuesto programado para el próximo año'] : [];
    },
    ejecutar(ctx, actor, p: { inflacion_proyectada: number; crecimiento_gasto_real: number; motivo: string }) {
      const anio = toYMD(ctx.hoy).y + 1;
      const mensual = fiscal(ctx)?.gasto ?? Object.fromEntries(Object.entries(pres(ctx).vigente.creditos).map(([k,v]) => [k,v/12]));
      return [{ op:'plan_presupuestario_de_facto', anio, creditos: creditosProyectados(mensual,ctx.hoy,p.inflacion_proyectada,p.crecimiento_gasto_real), motivo:p.motivo, actor:actor.id }];
    },
  },
  {
    id: 'presupuesto.presentar_proyecto',
    sistema: 'presupuesto',
    nombre: 'Enviar al Congreso el proyecto de Presupuesto del año próximo',
    descripcion: 'Antes del 15 de septiembre (Ley 24.156 art. 26). Los créditos salen del gasto actual llevado a precios del año próximo con la inflación que proyecte el Gobierno.',
    roles: ['presidente'],
    etiquetas: ['presupuesto'],
    parametros: z
      .object({
        inflacion_proyectada: z.number().min(-10).max(1000),
        crecimiento_gasto_real: z.number().min(-50).max(50).optional(),
        autorizacion_deuda_usd: z.number().min(0),
      })
      .strict(),
    disponible(ctx) {
      const anio = toYMD(ctx.hoy).y + 1;
      if (pres(ctx).proyecto?.anio === anio) return [`Ya se envió el proyecto de Presupuesto ${anio}`];
      return motivosParaLegislar(ctx, leyPresupuesto(anio), anio - 1);
    },
    encuadre: () => ({ instrumento: 'ley', materias: ['presupuestaria'] }),
    ejecutar(ctx, actor, p: ParamsProyecto) {
      const anio = toYMD(ctx.hoy).y + 1;
      // Monthly pace of each item; without the Treasury, the annual credits in force divided by twelve.
      const mensual = fiscal(ctx)?.gasto ?? Object.fromEntries(Object.entries(pres(ctx).vigente.creditos).map(([k, v]) => [k, v / 12]));
      const creditos = creditosProyectados(mensual, ctx.hoy, p.inflacion_proyectada, p.crecimiento_gasto_real ?? 0);
      const proyecto: ProyectoPresupuesto = { anio, presentado: ctx.hoy, creditos, autorizacionDeudaUSD: p.autorizacion_deuda_usd, inflacionProyectada: p.inflacion_proyectada };
      return [
        { op: 'presentar_presupuesto', proyecto: proyecto as unknown as Record<string, unknown> },
        { op: 'hecho', tipo: 'proyecto_presupuesto', etiquetas: [`presupuesto_${anio}`], actores: [actor.id], datos: { anio, inflacion: p.inflacion_proyectada }, importancia: 3 },
        { op: 'senal', nombre: 'presupuesto.proyectoPresentado', datos: { anio } },
        // Etapa 5A: the bill goes to Congress (it starts in Diputados, art. 26).
        ...legislar(ctx, actor, 'presupuesto.presentar_proyecto', { ...p, anio }, leyPresupuesto(anio)),
      ];
    },
    ia: {
      // Every President sends it, in the weeks before the deadline (11D).
      candidatos(ctx, actor) {
        const { m, d } = toYMD(ctx.hoy);
        if (!actor.roles.includes('presidente') || !((m === 8 && d > 20) || (m === 9 && d <= 15))) return [];
        const ipc = (ctx.estado.informacion as EstadoInformacion | undefined)?.ultimo.ipc?.valores;
        const inflacion = ipc?.interanual ?? (dpow(1 + (ipc?.variacion ?? 2) / 100, 12) - 1) * 100;
        return [{ params: { inflacion_proyectada: Math.max(0, Math.round(inflacion * 10) / 10), autorizacion_deuda_usd: pres(ctx).vigente.autorizacionDeudaUSD }, aportes: { estabilidad: 0.9, imagen: 0.2 }, urgente: true }];
      },
    },
  },
  {
    id: 'presupuesto.reestructurar',
    sistema: 'presupuesto',
    nombre: 'Reestructurar créditos (decisión administrativa del Jefe de Gabinete)',
    descripcion: 'Pasa crédito de una partida a otra sin cambiar el total. La ley lo limita al 5 % del presupuesto por año (Ley 24.156 art. 37).',
    roles: ['presidente'],
    etiquetas: ['presupuesto'],
    parametros: z.object({ desde: z.string(), hacia: z.string(), monto: z.number().positive() }).strict(),
    disponible(ctx, _a, p: ParamsReestructurar) {
      const c = pres(ctx).vigente.creditos;
      const motivos: string[] = [];
      if (c[p.desde] === undefined) motivos.push(`Partida inexistente: "${p.desde}"`);
      if (c[p.hacia] === undefined) motivos.push(`Partida inexistente: "${p.hacia}"`);
      if (p.desde === p.hacia) motivos.push('La partida de origen y la de destino son la misma');
      if (c[p.desde] !== undefined && creditoDisponible(ctx.estado, p.desde) < p.monto) motivos.push(`A "${p.desde}" no le queda crédito suficiente`);
      if (!titular(ctx, 'jefe_gabinete') && !poderSupremo(ctx.estado, ctx.hoy)) motivos.push('No hay Jefe de Gabinete: es quien dispone las reestructuraciones');
      return motivos;
    },
    encuadre: (ctx, _a, p: ParamsReestructurar) => ({
      instrumento: 'decision_administrativa',
      materias: ['presupuestaria'],
      facultad: 'reestructuracion_presupuestaria',
      datos: { acumulado: pres(ctx).reestructurado + p.monto, total: totalCreditos(pres(ctx).vigente), tope: TOPE_REESTRUCTURACION },
    }),
    ejecutar(ctx, actor, p: ParamsReestructurar) {
      const jgm = titular(ctx, 'jefe_gabinete');
      return [
        { op: 'modificar_creditos', tipo: 'reestructuracion', desde: p.desde, hacia: p.hacia, monto: p.monto },
        { op: 'hecho', tipo: 'reestructuracion_presupuestaria', etiquetas: [p.desde, p.hacia], actores: [actor.id, ...(jgm ? [jgm] : [])], datos: { ...p }, importancia: 1 },
      ];
    },
  },
  {
    id: 'presupuesto.ampliar_por_dnu',
    sistema: 'presupuesto',
    nombre: 'Ampliar el Presupuesto por DNU',
    descripcion:
      'Sube el crédito de una partida y el total. Es facultad del Congreso (Ley 24.156 art. 37); por DNU requiere acuerdo general de ministros y su legalidad depende de la excepcionalidad (CN art. 99 inc. 3).',
    roles: ['presidente'],
    etiquetas: ['presupuesto'],
    parametros: z.object({ partida: z.string(), monto: z.number().positive() }).strict(),
    disponible: (ctx, _a, p: ParamsAmpliar) => (pres(ctx).vigente.creditos[p.partida] === undefined ? [`Partida inexistente: "${p.partida}"`] : []),
    encuadre: () => ({ instrumento: 'dnu', materias: ['presupuestaria'] }),
    ejecutar(ctx, actor, p: ParamsAmpliar) {
      return decretar(ctx, actor, 'presupuesto.ampliar_por_dnu', p, { instrumento: 'dnu', materias: ['presupuestaria'] }, {
        tipo: 'dnu',
        reversion: {
          deshacer: [{ op: 'modificar_creditos', tipo: 'reversion', hacia: p.partida, monto: p.monto, anio: pres(ctx).vigente.anio }],
          rehacer: [{ op: 'modificar_creditos', tipo: 'ampliacion', hacia: p.partida, monto: p.monto, anio: pres(ctx).vigente.anio }],
        },
        resumen: `Se amplía el crédito de ${p.partida} en ${Math.round(p.monto).toLocaleString('es-AR')} MARS`,
        politica: (norma) => [
          { op: 'modificar_creditos', tipo: 'ampliacion', hacia: p.partida, monto: p.monto, norma },
          { op: 'acto_excepcional', tipo: 'dnu', peso: 1.5, norma },
        ],
      });
    },
  },
];

const CAUSA_ANIO: Cause = { tipo: 'proceso', id: 'presupuesto.anio' };

export const sistemaPresupuesto: SystemDef<EstadoPresupuesto> = {
  id: 'presupuesto',
  version: 2,
  migraciones: {
    // Etapa 5A: a budget can be approved by law.
    1: (viejo) => ({ ...(viejo as object), aprobado: null }),
  },
  dependeDe: ['fiscal', 'ejecutivo', 'calendario', 'congreso'],
  suscripciones: {
    // The budget law (Etapa 5A): it applies to the year of the bill it approves.
    'ejecutivo.vigencia': alCambiarVigencia('presupuesto'),
    'congreso.leyPromulgada': alPromulgarse({
      'presupuesto.presentar_proyecto': (_ctx, p: { anio: number }, ley) => [{ op: 'aprobar_presupuesto', anio: p.anio, norma: ley.ley }],
    }),
  },
  esquemaEscenario: () => esquemaEscenario(),
  variables: [
    { ruta: 'presupuesto.vigente.anio', tipo: 'numero', escribible: false, descripcion: 'Año del presupuesto vigente' },
    { ruta: 'presupuesto.vigente.origen', tipo: 'texto', escribible: false, descripcion: '"ley" o "prorroga" (Ley 24.156 art. 27)' },
    { ruta: 'presupuesto.vigente.creditos.*', tipo: 'numero', escribible: false, unidad: 'MARS', descripcion: 'Crédito anual de cada partida' },
    { ruta: 'presupuesto.reestructurado', tipo: 'numero', escribible: false, unidad: 'MARS', descripcion: 'Reestructurado en el año (tope del 5 %)' },
  ],
  acciones: ACCIONES_PRESUPUESTO,

  tiposEfecto: [
    {
      op:'plan_presupuestario_de_facto',
      esquema:()=>z.object({op:z.literal('plan_presupuestario_de_facto'),anio:z.number().int(),creditos:z.record(z.string(),z.number().nonnegative()),motivo:z.string(),actor:z.string()}).strict(),
      verificar(e,rt) {
        const p=rt.state.presupuesto as EstadoPresupuesto;
        if (!dictaduraVigente(rt.state,rt.today) || e.anio!==toYMD(rt.today).y+1 || p.aprobado?.anio===e.anio) throw new EffectError('Plan de facto no disponible');
        const c=e.creditos as Record<string,number>;
        if (Object.keys(p.vigente.creditos).some(k=>!Number.isFinite(c[k]) || c[k]!<0)) throw new EffectError('Créditos incompletos');
      },
      aplicar(e,causa,rt) {
        const p=rt.state.presupuesto as EstadoPresupuesto;
        const anio=e.anio as number;
        p.aprobado={anio, origen:'de_facto', norma:'Plan administrativo de facto '+anio, creditos:{...(e.creditos as Record<string,number>)}, autorizacionDeudaUSD:p.vigente.autorizacionDeudaUSD};
        rt.history.add({id:rt.nextId('hecho'),dia:rt.today,tipo:'plan_presupuestario_de_facto',etiquetas:[String(anio)],actores:[String(e.actor)],datos:{titulo:p.aprobado.norma,motivo:e.motivo},importancia:4,causa});
      },
    },
    {
      // The bill becomes law: next year's budget, or this year's one if it replaces an extension.
      op: 'aprobar_presupuesto',
      esquema: () => z.object({ op: z.literal('aprobar_presupuesto'), anio: z.number().int(), norma: z.string().min(1) }).strict(),
      verificar(e, rt) {
        const p = rt.state.presupuesto as EstadoPresupuesto;
        if (p.proyecto?.anio !== e.anio) throw new EffectError(`aprobar_presupuesto: no hay proyecto para ${String(e.anio)}`);
        if ((e.anio as number) < toYMD(rt.today).y) throw new EffectError(`aprobar_presupuesto: el año ${String(e.anio)} ya terminó`);
      },
      aplicar(e, causa, rt) {
        const p = rt.state.presupuesto as EstadoPresupuesto;
        const proy = p.proyecto!;
        const ley: LeyPresupuesto = {
          anio: proy.anio, origen: 'ley', norma: e.norma as string, creditos: { ...proy.creditos }, autorizacionDeudaUSD: proy.autorizacionDeudaUSD,
        };
        p.proyecto = null;
        if (proy.anio === toYMD(rt.today).y) p.vigente = ley;
        else p.aprobado = ley;
        rt.history.add({
          id: rt.nextId('hecho'), dia: rt.today, tipo: 'presupuesto_aprobado', etiquetas: [`presupuesto_${proy.anio}`], actores: [],
          datos: { anio: proy.anio, norma: ley.norma, rigeDesdeHoy: proy.anio === toYMD(rt.today).y }, importancia: 4, causa,
        });
        rt.bus.emit({ nombre: 'presupuesto.aprobado', datos: { anio: proy.anio, norma: ley.norma }, dia: rt.today, causa });
      },
    },
    {
      op: 'presentar_presupuesto',
      esquema: () => z.object({ op: z.literal('presentar_presupuesto'), proyecto: z.record(z.string(), z.unknown()) }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const p = e.proyecto as unknown as ProyectoPresupuesto;
        (rt.state.presupuesto as EstadoPresupuesto).proyecto = { ...p, creditos: { ...p.creditos } };
      },
    },
    {
      op: 'modificar_creditos',
      esquema: () =>
        z
          .object({
            op: z.literal('modificar_creditos'),
            /** `reversion`: an increase taken down by a court or Congress; what was already spent stays spent. */
            tipo: z.enum(['reestructuracion', 'ampliacion', 'reversion','desafectacion']),
            /** Budget year it belongs to: it has no effect on another year's. */
            anio: z.number().int().optional(),
            desde: z.string().optional(),
            hacia: z.string(),
            monto: z.number().positive(),
            norma: z.string().optional(),
          })
          .strict(),
      verificar(e, rt) {
        const c = (rt.state.presupuesto as EstadoPresupuesto).vigente.creditos;
        if (e.anio !== undefined && e.anio !== (rt.state.presupuesto as EstadoPresupuesto).vigente.anio) throw new EffectError('modificar_creditos: ese presupuesto ya terminó');
        if (c[e.hacia as string] === undefined) throw new EffectError(`modificar_creditos: partida inexistente "${String(e.hacia)}"`);
        if(e.tipo==='desafectacion'&&creditoDisponible(rt.state,e.hacia as string)<(e.monto as number))throw new EffectError('No se puede reducir crédito ya ejecutado');
        if (e.tipo === 'reestructuracion') {
          if (!e.desde || c[e.desde as string] === undefined) throw new EffectError('modificar_creditos: falta la partida de origen');
          // What was already paid cannot be taken away from an item.
          if (creditoDisponible(rt.state, e.desde as string) < (e.monto as number)) throw new EffectError('modificar_creditos: a la partida de origen no le queda ese crédito');
        }
      },
      aplicar(e, _causa, rt) {
        const p = rt.state.presupuesto as EstadoPresupuesto;
        const baja = e.tipo === 'reversion'||e.tipo==='desafectacion';
        const monto = baja ? -Math.min(e.monto as number, Math.max(0, creditoDisponible(rt.state, e.hacia as string))) : (e.monto as number);
        if (e.tipo === 'reestructuracion') {
          p.vigente.creditos[e.desde as string]! -= monto;
          p.reestructurado += monto;
        }
        p.vigente.creditos[e.hacia as string]! += monto;
        p.modificaciones.push({
          dia: rt.today, tipo: e.tipo as ModificacionPresupuestaria['tipo'], desde: (e.desde as string) ?? null, hacia: e.hacia as string, monto,
          norma: (e.norma as string) ?? null,
        });
      },
    },
  ],

  estadoInicial({ escenario, contenido }) {
    // A save made before Etapa 4C stores its scenario without budget data: take it from the current content.
    const actual = (contenido['nucleo.escenarios'] as Scenario[] | undefined)?.find((s) => s.id === escenario.id);
    const d = (escenario.datos.presupuesto ?? actual?.datos.presupuesto) as DatosPresupuesto | undefined;
    if (!d) throw new Error('El escenario no tiene presupuesto (presupuesto.yaml)');
    const partidas = (contenido['fiscal.calibracion'] as CalibracionFiscal).partidas.map((p) => p.id);
    for (const c of [d.vigente.creditos, d.proyecto?.creditos ?? {}]) {
      for (const k of Object.keys(c)) if (!partidas.includes(k)) throw new Error(`presupuesto.yaml: partida inexistente "${k}"`);
    }
    for (const k of partidas) if (d.vigente.creditos[k] === undefined) throw new Error(`presupuesto.yaml: falta el crédito de "${k}"`);
    return {
      vigente: { anio: d.vigente.anio, origen: 'ley', norma: d.vigente.norma, creditos: { ...d.vigente.creditos }, autorizacionDeudaUSD: d.vigente.autorizacion_deuda_usd },
      proyecto: d.proyecto
        ? {
            anio: d.proyecto.anio,
            presentado: parseISO(d.proyecto.presentado),
            creditos: { ...d.proyecto.creditos },
            autorizacionDeudaUSD: d.proyecto.autorizacion_deuda_usd,
            inflacionProyectada: d.proyecto.inflacion_proyectada,
          }
        : null,
      aprobado: null,
      reestructurado: 0,
      modificaciones: [],
    };
  },

  procesos: [
    {
      // Before the Treasury, on the first day of a year without an approved law: last year's budget is
      // extended (art. 27). Checked daily so that a game loaded in the middle of a year catches up too.
      id: 'presupuesto.anio',
      fase: 'calendario',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const p = ctx.propio;
        const anio = toYMD(ctx.hoy).y;
        if (p.vigente.anio >= anio) return;
        // A budget law approved by Congress for this year (Etapa 5A) comes into force.
        if (p.aprobado?.anio === anio && p.aprobado.origen === 'de_facto' && !dictaduraVigente(ctx.estado,ctx.hoy)) p.aprobado=null;
        if (p.aprobado?.anio === anio) {
          p.vigente = p.aprobado;
          p.aprobado = null;
          p.reestructurado = 0;
          ctx.aplicar([{ op: 'hecho', tipo: 'presupuesto_vigente', etiquetas: [`presupuesto_${anio}`], datos: { anio, norma: p.vigente.norma }, importancia: 3 }], CAUSA_ANIO);
          return;
        }
        // Without a law, the budget is extended.
        const proyecto = p.proyecto?.anio === anio ? p.proyecto : null;
        p.vigente = { ...p.vigente, anio, origen: 'prorroga', creditos: { ...p.vigente.creditos } };
        // Art. 27: the Executive includes the credits needed for the continuity of services, at today's pace
        // carried to mid-year with the last published monthly inflation. The rest keeps its nominal credit.
        const f = fiscal(ctx);
        const ipc = (ctx.estado.informacion as { ultimo?: Record<string, { valores: Record<string, number> } | null> } | undefined)?.ultimo?.ipc?.valores.variacion ?? 0;
        if (f) {
          for (const partida of ctx.contenido<CalibracionFiscal>('fiscal.calibracion').partidas) {
            if (!partida.continuidad) continue;
            const necesario = (f.gasto[partida.id] ?? 0) * 12 * dpow(1 + ipc / 100, 6.5);
            p.vigente.creditos[partida.id] = Math.max(p.vigente.creditos[partida.id] ?? 0, necesario);
          }
        }
        p.reestructurado = 0;
        // The bill for this year stays: Congress may still pass it, and then it replaces the extension (Etapa 5A).
        ctx.aplicar(
          [{ op: 'hecho', tipo: 'presupuesto_prorrogado', etiquetas: [`presupuesto_${anio}`], datos: { anio, norma: p.vigente.norma, habiaProyecto: !!proyecto }, importancia: 3 }],
          CAUSA_ANIO,
        );
        ctx.emitir('presupuesto.prorrogado', { anio, norma: p.vigente.norma }, CAUSA_ANIO);
      },
    },
  ],
};
