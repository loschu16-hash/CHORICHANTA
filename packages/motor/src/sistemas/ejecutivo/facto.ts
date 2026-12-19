/**
 * Governing without a Congress (D-111): while there is none, the President signs norms with the force of law.
 * They use the same path as a promulgated law, so each system applies its own measure. Three things are told
 * apart: what is signed, under which authority of that date, and whether it is carried out.
 */
import { z } from 'zod';
import type { ActionDef, Encuadre, LegalityCheck } from '../../core/actions';
import type { Actor } from '../../core/actors';
import { parseISO, toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { EffectError, type Effect } from '../../core/effects';
import { EFECTOS_REFORMA, EFECTOS_REFORMA_IDS, type EfectoReforma } from '../../core/constitucion-vigente';
import { anioHistorico, diaHistorico, dictaduraVigente, gobiernoLocalHistorico, historicoDe, poderSupremo } from '../../core/regimen';
import type { GameState } from '../../core/state';
import type { ProcessContext, ProcessDef, SimContext, SystemDef } from '../../core/system';
import type { EstadoEconomia } from '../economia';
import type { EstadoFiscal } from '../fiscal';
import { opinionEntre, presidenteActual } from '../provincias/dinamica';
import type { EstadoEjecutivo, Norma } from './modelo';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const esquemaFacto = () =>
  z
    .object({
      estado: z.literal('a_verificar'),
      marcos: z
        .array(
          z
            .object({
              id: z.string(), desde: fecha, ambitos: z.array(z.string()).optional(), norma: z.string().min(1), nombre: z.string().min(1), autoridad: z.string().min(1), nota: z.string().min(1),
              limites: z.array(z.object({ materias: z.array(z.string()).min(1), motivo: z.string().min(1) }).strict()),
            })
            .strict(),
        )
        .min(1),
      cumplimiento: z
        .object({
          apoyo_minimo: z.number().min(0).max(100), opinion_gobernador: z.number().min(-100).max(100), gobernadores: z.number().min(0).max(1), materias_provinciales: z.array(z.string()),
          fondos_minimos: z.number().min(0), materias_con_pago: z.array(z.string()), peso_legitimidad: z.number().min(0),
        })
        .strict(),
    })
    .strict();
export type DatosFacto = z.infer<ReturnType<typeof esquemaFacto>>;
export type MarcoDeFacto = DatosFacto['marcos'][number];
type Leer = Pick<SimContext, 'estado' | 'hoy' | 'contenido'>;

const ej = (estado: GameState) => estado.ejecutivo as EstadoEjecutivo;
const datos = (ctx: Pick<SimContext, 'contenido'>) => ctx.contenido<DatosFacto>('ejecutivo.facto');

/** What the President signs under today, when there is no Congress. Null under a constitutional government. */
export function marcoDeFacto(ctx: Leer): MarcoDeFacto | null {
  if (!dictaduraVigente(ctx.estado, ctx.hoy)) return null;
  const hoy = diaHistorico(ctx.estado, ctx.hoy);
  const ambito = historicoDe(ctx.estado)?.ambito ?? 'nacional';
  return datos(ctx).marcos.filter((m) => parseISO(m.desde) <= hoy && (m.ambitos ? m.ambitos.includes(ambito) : ambito !== 'buenos_aires' && ambito !== 'estado_buenos_aires' && ambito !== 'confederacion')).at(-1) ?? null;
}

/** Stands in for the constitutional checks while there is no Congress: it names who authorizes and who limits. */
export const CONTROL_DE_FACTO: Omit<LegalityCheck, 'dueno'> = {
  id: 'ejecutivo.marco_de_facto',
  regimen: 'facto',
  aplica: (a, p, actor, ctx) => actor.roles.includes('presidente') && !!a.encuadre && a.encuadre(ctx, actor, p as never).instrumento !== 'acto_politico' && !!marcoDeFacto(ctx),
  evaluar(a, p, actor, ctx) {
    const m = marcoDeFacto(ctx)!;
    const { materias } = a.encuadre!(ctx, actor, p as never);
    if (poderSupremo(ctx.estado, ctx.hoy)) {
      return { nivel: 'legal', fuentes: [m.nombre], motivo: `${m.autoridad} ${gobiernoLocalHistorico(ctx.estado) ? 'En Buenos Aires, ninguna' : 'Ninguna'} otra autoridad puede frenarlo, anularlo ni demorarlo.` };
    }
    const limite = m.limites.find((l) => l.materias.some((x) => materias.includes(x)));
    return limite
      ? { nivel: 'gris', fuentes: [m.nombre], motivo: limite.motivo }
      : { nivel: 'legal', fuentes: [m.nombre], motivo: `${m.autoridad} ${m.nota}` };
  },
};

// ---------------------------------------------------------------- what a norm does

export interface MedidaDictada {
  accion: string;
  params: unknown;
  titulo: string;
  materias: string[];
  /** The same measure with what puts things back as they were, or null if it cannot be undone. */
  inversa: unknown;
  /** It enters through the owner of the measure (`ley`) or as an act of the President (`acto`). */
  via: 'ley' | 'acto';
}

/** What would leave things as they are today. Worked out when signing, like the reversal of a decree. */
function inversaDe(estado: GameState, accion: string, params: unknown): unknown {
  const p = (params ?? {}) as Record<string, unknown>;
  const f = estado.fiscal as EstadoFiscal;
  switch (accion) {
    case 'fiscal.fijar_retenciones': return { ...p, alicuota: f.politica.retenciones };
    case 'fiscal.ley_de_gasto':
    case 'fiscal.ley_tributaria': return { ...p, desde: undefined, variacion: (100 / (1 + Number(p.variacion) / 100) - 100) };
    case 'justicia.ley_corte': return { ...p, miembros: (estado.justicia as { miembros: number }).miembros };
    default: return null;
  }
}

/** What two norms would both be deciding: the later one replaces the earlier. */
const asunto = (m: Pick<MedidaDictada, 'accion' | 'params'>) => {
  const p = m.params as { tributo?: string; partida?: string };
  return m.accion === 'fiscal.ley_tributaria' ? `${m.accion}:${String(p.tributo)}` : m.accion === 'fiscal.ley_de_gasto' ? `${m.accion}:${String(p.partida)}` : m.accion;
};

/** Why a signed norm is not carried out today; null if it is. */
export function resistencia(ctx: Leer, materias: readonly string[]): string | null {
  const k = datos(ctx).cumplimiento;
  const toca = (xs: readonly string[]) => materias.some((m) => xs.includes(m));
  if (toca(k.materias_con_pago) && (ctx.estado.economia as EstadoEconomia).externo.reservas < k.fondos_minimos) return 'No hay fondos: obliga a pagar y al Tesoro no le alcanza.';
  // Nobody disobeys who holds all the power: only an empty Treasury stops what was signed (D-116).
  if (poderSupremo(ctx.estado, ctx.hoy)) return null;
  if (toca(k.materias_provinciales)) {
    const pres = presidenteActual(ctx.estado);
    const gobernadores = Object.values(ctx.estado.nucleo.actores).filter((a) => a.roles.some((r) => r.startsWith('gobernador:')));
    const acompanan = gobernadores.filter((a) => pres && opinionEntre(ctx.estado, a.id, pres, ctx.hoy) >= k.opinion_gobernador).length;
    if (gobernadores.length > 0 && acompanan / gobernadores.length < k.gobernadores) return `Las provincias no la aplican: acompañan ${acompanan} de ${gobernadores.length} gobernadores.`;
  }
  const g = ej(ctx.estado).gobernabilidad.total;
  // On the first day governability has not been worked out yet.
  if (g > 0 && g < k.apoyo_minimo) return `El gobierno perdió apoyo (gobernabilidad ${Math.round(g)} de 100): la administración no la ejecuta.`;
  return null;
}

/** The signals that make each system apply its measure, as with a promulgated law. */
function aplicarMedidas(n: Norma, medidas: readonly MedidaDictada[]): Effect[] {
  return medidas.map((m) =>
    m.via === 'ley'
      ? { op: 'senal', nombre: 'congreso.leyPromulgada', datos: { proyecto: n.id, titulo: m.titulo, accion: m.accion, params: m.params, ley: n.titulo, autor: n.firmante } }
      : { op: 'senal', nombre: 'ejecutivo.dictada', datos: { norma: n.id, accion: m.accion, params: m.params, autor: n.firmante } },
  );
}

export interface PorDictar {
  titulo: string;
  texto?: string;
  medidas: Omit<MedidaDictada, 'inversa'>[];
  reemplaza?: string;
  accion: string;
}

/** Effects of signing a norm with the force of law. */
export function dictarLey(ctx: SimContext, actor: Actor, d: PorDictar): Effect[] {
  const marco = marcoDeFacto(ctx)!;
  const anio = toYMD(ctx.hoy).y;
  const numero = (ej(ctx.estado).contador[String(anio)] ?? 0) + 1;
  const materias = [...new Set(d.medidas.flatMap((m) => m.materias))];
  const traba = d.medidas.length > 0 ? resistencia(ctx, materias) : null;
  const medidas: MedidaDictada[] = d.medidas.map((m) => ({ ...m, inversa: inversaDe(ctx.estado, m.accion, m.params) }));
  const norma: Norma = {
    id: `decreto_ley-${anio}-${numero}`, titulo: `${marco.norma} ${numero}/${anioHistorico(ctx.estado, ctx.hoy)}`, tipo: 'decreto_ley', numero, anio, dia: ctx.hoy, medida: d.accion, resumen: d.titulo, firmante: actor.id,
    refrendos: [], negativas: [], vacantes: [], eficaz: true, vigente: true, suspendida: false, reversion: null, legalidad: 'sin_evaluar',
    marco: marco.id, medidas, ...(d.texto ? { texto: d.texto } : {}), aplicada: d.medidas.length > 0 && traba === null, traba, ...(d.reemplaza ? { reemplaza: d.reemplaza } : {}),
  };
  const vieja = d.reemplaza ? ej(ctx.estado).normas.find((n) => n.id === d.reemplaza) : undefined;
  return [
    ...(vieja ? derogar(ctx.estado, vieja, norma.titulo, medidas) : []),
    { op: 'registrar_norma', norma },
    { op: 'acto_excepcional', tipo: 'norma_de_facto', peso: datos(ctx).cumplimiento.peso_legitimidad, norma: norma.id },
    ...(norma.aplicada ? aplicarMedidas(norma, medidas) : []),
  ];
}

/** Repeals a norm with the force of law, and puts back what it changed if nothing later decided the same thing. */
function derogar(estado: GameState, n: Norma, por: string | null, nuevas: readonly MedidaDictada[] = []): Effect[] {
  const despues = ej(estado).normas.filter((x) => x.id !== n.id && x.vigente && x.aplicada && x.dia >= n.dia && ej(estado).normas.indexOf(x) > ej(estado).normas.indexOf(n)).flatMap((x) => x.medidas ?? []);
  const pisadas = new Set([...despues, ...nuevas].map(asunto));
  const vuelven = n.aplicada ? (n.medidas ?? []).filter((m) => m.inversa !== null && !pisadas.has(asunto(m))).map((m) => ({ ...m, params: m.inversa, titulo: `Deja sin efecto: ${m.titulo}` })) : [];
  const quedan = n.aplicada ? (n.medidas ?? []).filter((m) => m.inversa === null).map((m) => m.titulo) : [];
  return [
    { op: 'cambiar_vigencia', norma: n.id, cambio: 'derogada' },
    { op: 'cerrar_norma', norma: n.id, por },
    { op: 'hecho', tipo: 'decreto', etiquetas: [n.tipo, 'derogacion'], actores: [n.firmante], datos: { norma: n.id, titulo: `Derogación: ${n.titulo}`, resumen: quedan.length ? `${n.resumen}. No se puede deshacer: ${quedan.join('; ')}` : n.resumen }, importancia: 3 },
    ...aplicarMedidas(n, vuelven),
  ];
}

/** What the measures of a norm would do, checked one by one against the same rules as if they were presented alone. */
function armar(ctx: SimContext, actor: Actor, partes: { accion: string; params: unknown }[]): { medidas: Omit<MedidaDictada, 'inversa'>[]; motivos: string[] } {
  const medidas: Omit<MedidaDictada, 'inversa'>[] = [];
  const motivos: string[] = [];
  for (const { accion, params } of partes) {
    const def = accion.startsWith('congreso.') || accion === DICTAR || accion === DEROGAR ? undefined : ctx.acciones().find((a) => a.id === accion);
    const leidos = def?.parametros?.safeParse(params ?? {});
    if (!def || !leidos?.success) { motivos.push(`${def?.nombre ?? accion}: faltan datos o no se puede incluir`); continue; }
    const pv = ctx.previsualizar(actor.id, accion, params);
    if (pv.estado !== 'disponible') { motivos.push(...pv.motivos.map((m) => `${def.nombre}: ${m}`)); continue; }
    const encuadre: Encuadre = def.encuadre?.(ctx, actor, leidos.data) ?? { instrumento: 'acto_politico', materias: [] };
    const ley = encuadre.instrumento === 'ley' ? (def.ejecutar(ctx, actor, leidos.data).find((e) => e.op === 'registrar_norma') as { norma?: Norma } | undefined)?.norma?.medidas?.[0] : undefined;
    if (encuadre.instrumento === 'ley' && !ley) { motivos.push(`${def.nombre}: esa medida va en una norma propia`); continue; }
    medidas.push(ley ? { accion: ley.accion, params: ley.params, titulo: ley.titulo, materias: ley.materias, via: 'ley' } : { accion, params: JSON.parse(JSON.stringify(leidos.data)) as unknown, titulo: def.nombre, materias: encuadre.materias, via: 'acto' });
  }
  if (new Set(medidas.map((m) => JSON.stringify([m.accion, m.params]))).size !== medidas.length) motivos.push('Hay medidas repetidas');
  return { medidas, motivos };
}

const DICTAR = 'ejecutivo.dictar_norma';
const DEROGAR = 'ejecutivo.derogar_norma';
type ParamsDictar = { titulo: string; texto: string; partes?: { accion: string; params: unknown }[]; reemplaza?: string };

export const ACCIONES_FACTO: ActionDef<any>[] = [
  {
    id: DICTAR,
    sistema: 'ejecutivo',
    nombre: 'Redactar una norma con fuerza de ley',
    descripcion: 'Solo mientras no hay Congreso. El texto queda en el historial tal como lo escribís; lo que cambia el país son las medidas que elijas. Sin medidas, la norma es una declaración. También sirve para reemplazar una anterior.',
    roles: ['presidente'],
    etiquetas: ['norma_de_facto'],
    parametros: z.object({ titulo: z.string().trim().min(3).max(90), texto: z.string().trim().min(10).max(4000), partes: z.array(z.object({ accion: z.string(), params: z.unknown() }).strict()).max(6).optional(), reemplaza: z.string().optional() }).strict(),
    disponible(ctx, actor, p: ParamsDictar) {
      if (!marcoDeFacto(ctx)) return ['Hay un Congreso en funciones: las leyes pasan por las Cámaras'];
      const vieja = p.reemplaza ? ej(ctx.estado).normas.find((n) => n.id === p.reemplaza) : undefined;
      if (p.reemplaza && !(vieja?.tipo === 'decreto_ley' && vieja.vigente)) return ['Esa norma no está vigente'];
      return armar(ctx, actor, p.partes ?? []).motivos;
    },
    encuadre: (ctx, actor, p: ParamsDictar) => ({ instrumento: 'decreto', materias: [...new Set(armar(ctx, actor, p.partes ?? []).medidas.flatMap((m) => m.materias))] }),
    ejecutar: (ctx, actor, p: ParamsDictar) => dictarLey(ctx, actor, { titulo: p.titulo, texto: p.texto, medidas: armar(ctx, actor, p.partes ?? []).medidas, accion: DICTAR, ...(p.reemplaza ? { reemplaza: p.reemplaza } : {}) }),
  },
  {
    id: DEROGAR,
    sistema: 'ejecutivo',
    nombre: 'Derogar un decreto o una norma propia',
    descripcion: 'Deja de regir y, si se puede, las cosas vuelven a como estaban. Lo que no se puede deshacer, como una empresa ya pagada, queda. Una norma con fuerza de ley de un gobierno de facto solo la derogás vos mientras no haya Congreso.',
    roles: ['presidente'],
    parametros: z.object({ norma: z.string(), motivo: z.string().trim().min(5).max(800) }).strict(),
    disponible(ctx, _a, p: { norma: string }) {
      const n = ej(ctx.estado).normas.find((x) => x.id === p.norma);
      if (!n) return ['Esa norma no existe'];
      if (!n.vigente) return ['Esa norma ya no rige'];
      return n.tipo === 'decreto_ley' && !marcoDeFacto(ctx) ? ['Tiene fuerza de ley: con el Congreso en funciones, la deroga otra ley'] : [];
    },
    encuadre: () => ({ instrumento: 'decreto', materias: ['administrativa'] }),
    ejecutar(ctx, actor, p: { norma: string; motivo: string }) {
      const n = ej(ctx.estado).normas.find((x) => x.id === p.norma)!;
      const motivo: Effect = { op: 'hecho', tipo: 'decreto', etiquetas: ['fundamento'], actores: [actor.id], datos: { titulo: `Fundamento de la derogación de ${n.titulo}`, motivo: p.motivo }, importancia: 2 };
      return n.tipo === 'decreto_ley' ? [...derogar(ctx.estado, n, null), motivo] : [{ op: 'cambiar_vigencia', norma: n.id, cambio: 'derogada' }, { op: 'hecho', tipo: 'decreto', etiquetas: [n.tipo, 'derogacion'], actores: [actor.id], datos: { norma: n.id, titulo: `Derogación: ${n.titulo}`, resumen: n.resumen }, importancia: 3 }, motivo];
    },
  },
];

type ParamsActa = { articulo: number; texto: string; motivo: string; efecto?: EfectoReforma };
/** Constituent power (D-116): the Constitution changes the day the act is signed, with no Convention. */
ACCIONES_FACTO.push({
  id: 'ejecutivo.acta_institucional',
  sistema: 'ejecutivo',
  nombre: 'Cambiar la Constitución por un acta institucional',
  descripcion:
    'Con el poder supremo no hacen falta dos tercios ni Convención: el artículo queda cambiado el día que lo firmás. El texto se guarda tal cual; si además elegís una consecuencia, esa regla cambia en la simulación. Cuando vuelva el Congreso, otra reforma la puede cambiar.',
  roles: ['presidente'],
  etiquetas: ['norma_de_facto'],
  parametros: z.object({ articulo: z.number().int().min(1).max(129), texto: z.string().trim().min(20).max(4000), motivo: z.string().trim().min(5).max(1000), efecto: z.enum(EFECTOS_REFORMA_IDS).optional() }).strict(),
  disponible(ctx, _a, p: ParamsActa) {
    if (!poderSupremo(ctx.estado, ctx.hoy)) return ['Con instituciones en funciones, la Constitución solo la cambia una Convención'];
    if (historicoDe(ctx.estado) && diaHistorico(ctx.estado, ctx.hoy) < parseISO('1853-05-01')) return ['Todavía no hay una Constitución nacional escrita para cambiar'];
    return p.efecto && EFECTOS_REFORMA[p.efecto].articulo !== p.articulo ? ['La consecuencia elegida no corresponde a ese artículo'] : [];
  },
  encuadre: () => ({ instrumento: 'decreto', materias: ['reforma_constitucional'] }),
  ejecutar(ctx, actor, p: ParamsActa) {
    const peso = datos(ctx).cumplimiento.peso_legitimidad;
    return [
      { op: 'dictar_reforma', articulo: p.articulo, texto: p.texto, motivo: p.motivo, ...(p.efecto ? { efecto: p.efecto } : {}) },
      { op: 'acto_excepcional', tipo: 'acta_institucional', peso: peso * 4 },
      { op: 'hecho', tipo: 'acta_institucional', etiquetas: [`articulo_${p.articulo}`], actores: [actor.id], datos: { titulo: `Acta institucional: cambia el artículo ${p.articulo}`, motivo: p.motivo, efecto: p.efecto ? EFECTOS_REFORMA[p.efecto].nombre : 'Sin efecto implementado en la simulación' }, importancia: 5 },
      { op: 'senal', nombre: 'modos.regimen', datos: { texto: `Un acta institucional cambió el artículo ${p.articulo} de la Constitución${p.efecto ? `: ${EFECTOS_REFORMA[p.efecto].nombre.toLowerCase()}` : ''}.` } },
    ];
  },
});

export const EFECTOS_FACTO: NonNullable<SystemDef<EstadoEjecutivo>['tiposEfecto']> = [
  {
    // How a norm ended: repealed, or replaced by another.
    op: 'cerrar_norma',
    esquema: () => z.object({ op: z.literal('cerrar_norma'), norma: z.string(), por: z.string().nullable() }).strict(),
    verificar(e, rt) {
      if (!ej(rt.state).normas.some((n) => n.id === e.norma)) throw new EffectError(`cerrar_norma: norma inexistente "${String(e.norma)}"`);
    },
    aplicar(e, _causa, rt) {
      const n = ej(rt.state).normas.find((x) => x.id === e.norma)!;
      n.fin = { dia: rt.today, por: (e.por as string | null) ?? null };
      n.traba = null;
    },
  },
];

/** The acts of a norm that are not laws go through the same action the President would take on its own. */
export function alDictarse(s: { datos?: unknown; causa?: Cause }, ctx: SimContext): void {
  const d = s.datos as { norma: string; accion: string; params: unknown; autor: string };
  const r = ctx.actuar(d.autor, d.accion, d.params, { aceptarRiesgo: true });
  if (r.estado !== 'ejecutada') ctx.aplicar([{ op: 'hecho', tipo: 'ley_sin_efecto', etiquetas: [d.norma], datos: { motivo: r.estado === 'requiere_confirmacion' ? 'No se confirmó' : r.motivos.join('. ') }, importancia: 3 }], { tipo: 'senal', id: 'ejecutivo.dictada', ...(s.causa ? { origen: s.causa } : {}) });
}

/** Every week, what was signed and nobody carried out is tried again: support, money or the provinces may have changed. */
export const PROCESO_CUMPLIMIENTO: ProcessDef<EstadoEjecutivo> = {
  id: 'ejecutivo.cumplimiento',
  fase: 'instituciones',
  frecuencia: { tipo: 'semanal', dia_semana: 2 },
  ejecutar(ctx: ProcessContext<EstadoEjecutivo>) {
    const causa: Cause = { tipo: 'proceso', id: 'ejecutivo.cumplimiento' };
    for (const n of ctx.propio.normas) {
      if (n.tipo !== 'decreto_ley' || !n.vigente || n.aplicada !== false || !n.medidas?.length) continue;
      const traba = resistencia(ctx, [...new Set(n.medidas.flatMap((m) => m.materias))]);
      if (traba) { n.traba = traba; continue; }
      n.aplicada = true;
      n.traba = null;
      ctx.aplicar([{ op: 'hecho', tipo: 'decreto', etiquetas: [n.tipo, 'cumplimiento'], actores: [n.firmante], datos: { norma: n.id, titulo: `Se empieza a cumplir: ${n.titulo}`, resumen: n.resumen }, importancia: 2 }, ...aplicarMedidas(n, n.medidas)], causa);
    }
  },
};

export const sinCongreso = (ctx: { estado: GameState; hoy: Day }): boolean => dictaduraVigente(ctx.estado, ctx.hoy);
