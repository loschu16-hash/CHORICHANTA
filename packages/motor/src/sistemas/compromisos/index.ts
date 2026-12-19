/**
 * Promises and agreements (Etapa 14, D-101): a register of what each politician
 * committed to, to whom, by when, and whether it was kept. A commitment is kept
 * by doing something concrete (an action with these parameters) before the
 * deadline; otherwise it is broken, and whoever was promised remembers it. A
 * record of broken promises makes every new promise worth less.
 *
 * Public promises from speeches (sistema `palabra`) are registered here too,
 * with the verdict `palabra` gives when they fall due.
 *
 * Signals: compromisos.cumplido, compromisos.incumplido, compromisos.renegociado.
 */
import { z } from 'zod';
import { type Day } from '../../core/calendar';
import { fechaTexto } from '../../core/regimen';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { ActionDef } from '../../core/actions';
import type { SignalHandler, SystemDef } from '../../core/system';
import { factorDificultad } from '../dificultad';
import { nombreDe, personajes, usarAgenda, agendaLibre } from '../comun/gobierno';

export const ESTADOS_COMPROMISO = ['pendiente', 'en_ejecucion', 'cumplido', 'incumplido', 'renegociado'] as const;
export type EstadoDeCompromiso = (typeof ESTADOS_COMPROMISO)[number];

/** What keeps a commitment: doing this action (with these parameters, if given). */
export interface Cumplimiento { accion: string; params?: Record<string, string | number | boolean> }

export interface Compromiso {
  id: string;
  dia: Day;
  autor: string;
  /** An actor id, or a group of people described in words ("los jubilados"). */
  destinatario: string;
  /** Who besides the destinatario takes it badly if it is broken. */
  testigos: string[];
  tipo: string;
  objetivo: string;
  plazo: Day;
  estado: EstadoDeCompromiso;
  recursos: string;
  siIncumple: string;
  cumple: Cumplimiento | null;
  /** hacer: kept by doing it before the deadline. no_hacer: broken by doing it, kept if the deadline passes. */
  modo: 'hacer' | 'no_hacer';
  /** Full parameters with which a character run by the computer keeps it (an honest one does, near the deadline). */
  paramsIa: Record<string, unknown> | null;
  /** Made in public: breaking it costs opinion, not only relations. */
  publico: boolean;
  renegociaciones: number;
  cierre: Day | null;
}
export interface Historial { cumplidos: number; incumplidos: number }
export interface EstadoCompromisos {
  lista: Compromiso[];
  historial: Record<string, Historial>;
  contador: number;
}

export const esquemaCompromisos = () =>
  z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      /** Relation points lost by whoever was promised, and by the witnesses (fraction). */
      enojo: z.number().min(0).max(100),
      testigos: z.number().min(0).max(1),
      /** Relation points won when it is kept. */
      gratitud: z.number().min(0).max(100),
      /** How long the grudge or the thanks last, in days. */
      memoria: z.number().int().positive(),
      /** A renegotiation stretches the deadline by this fraction of the original term, once. */
      prorroga: z.number().min(0).max(2),
    })
    .strict();
export type DatosCompromisos = z.infer<ReturnType<typeof esquemaCompromisos>>;

/** Closed commitments kept in the register. */
const ARCHIVO = 80;
const CAUSA: Cause = { tipo: 'proceso', id: 'compromisos.dia' };
const datos = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosCompromisos>('compromisos.datos');
const est = (estado: GameState) => estado.compromisos as EstadoCompromisos;

/** 0..100: Laplace's rule over the record, so that a newcomer starts at 50. */
export function credibilidad(estado: GameState, actor: string): number {
  const h = (estado.compromisos as EstadoCompromisos | undefined)?.historial[actor];
  if (!h) return 50;
  return Math.round((100 * (h.cumplidos + 1)) / (h.cumplidos + h.incumplidos + 2));
}

export const abiertos = (estado: GameState, actor?: string): Compromiso[] =>
  ((estado.compromisos as EstadoCompromisos | undefined)?.lista ?? []).filter((c) => (c.estado === 'pendiente' || c.estado === 'en_ejecucion' || c.estado === 'renegociado') && (!actor || c.autor === actor));

export function coincide(c: Cumplimiento, accion: string, params: unknown): boolean {
  if (c.accion !== accion) return false;
  const p = (params ?? {}) as Record<string, unknown>;
  return Object.entries(c.params ?? {}).every(([k, v]) => p[k] === v);
}

const parametrosDeComprometer = z
  .object({
    op: z.literal('comprometer'),
    autor: z.string(),
    destinatario: z.string(),
    testigos: z.array(z.string()).default([]),
    tipo: z.string(),
    objetivo: z.string().min(1),
    plazo_dias: z.number().int().positive(),
    recursos: z.string().default(''),
    si_incumple: z.string().default(''),
    cumple: z.object({ accion: z.string(), params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional() }).strict().nullable().default(null),
    publico: z.boolean().default(false),
    modo: z.enum(['hacer', 'no_hacer']).default('hacer'),
    params_ia: z.record(z.string(), z.unknown()).nullable().default(null),
  })
  .strict();

function cerrar(rt: { state: GameState; today: Day }, c: Compromiso, estado: 'cumplido' | 'incumplido', archivo: number): void {
  c.estado = estado;
  c.cierre = rt.today;
  const s = est(rt.state);
  const h = (s.historial[c.autor] ??= { cumplidos: 0, incumplidos: 0 });
  if (estado === 'cumplido') h.cumplidos++;
  else h.incumplidos++;
  const cerrados = s.lista.filter((x) => x.cierre !== null);
  if (cerrados.length > archivo) {
    const fuera = new Set(cerrados.slice(0, cerrados.length - archivo).map((x) => x.id));
    s.lista = s.lista.filter((x) => !fuera.has(x.id));
  }
}

function consecuencias(estado: GameState, c: Compromiso, d: DatosCompromisos, cumplido: boolean): Effect[] {
  const efectos: Effect[] = [];
  const quienes = [c.destinatario, ...c.testigos].filter((x) => personajes(estado)[x] && x !== c.autor);
  for (const [i, q] of quienes.entries()) {
    const peso = i === 0 && q === c.destinatario ? 1 : d.testigos;
    const valor = Math.round((cumplido ? d.gratitud : -d.enojo * factorDificultad(estado, 'rencor')) * peso);
    if (valor !== 0) efectos.push({ op: 'relacion', de: q, hacia: c.autor, valor, texto: `${cumplido ? 'Cumplió' : 'No cumplió'}: ${c.objetivo}`, dias: d.memoria });
  }
  if (c.publico) {
    // The more broken promises behind, the less a new one is forgiven (−3..−6 points, sociedad).
    const h = est(estado).historial[c.autor] ?? { cumplidos: 0, incumplidos: 0 };
    efectos.push({ op: 'impacto_opinion', evento: cumplido ? 'promesa_cumplida' : 'promesa_incumplida', factor: cumplido ? 1 : clamp(1 + 0.25 * h.incumplidos, 1, 2) });
  }
  efectos.push({ op: 'hecho', tipo: cumplido ? 'compromiso_cumplido' : 'compromiso_incumplido', etiquetas: [c.tipo], actores: [c.autor, ...(personajes(estado)[c.destinatario] ? [c.destinatario] : [])], datos: { objetivo: c.objetivo, plazo: fechaTexto(estado, c.plazo) }, importancia: c.publico ? 3 : 2 });
  return efectos;
}

/** Whoever does what they promised keeps it on the spot. */
const alActuar: SignalHandler = (s, ctx) => {
  const { accion, actor, parametros } = s.datos as { accion: string; actor: string; parametros?: unknown };
  const d = datos(ctx);
  for (const c of abiertos(ctx.estado, actor)) {
    if (!c.cumple || !coincide(c.cumple, accion, parametros)) continue;
    const cumplido = (c.modo ?? 'hacer') === 'hacer';
    ctx.aplicar([{ op: 'cerrar_compromiso', id: c.id, resultado: cumplido ? 'cumplido' : 'incumplido' }, ...consecuencias(ctx.estado, c, d, cumplido)], { tipo: 'senal', id: 'nucleo.accionEjecutada', ...(s.causa ? { origen: s.causa } : {}) });
    ctx.emitir(cumplido ? 'compromisos.cumplido' : 'compromisos.incumplido', { id: c.id, autor: c.autor, destinatario: c.destinatario, objetivo: c.objetivo, nombre: nombreDe(ctx.estado, c.autor) });
  }
};

/** Promises made in a speech are measured by `palabra` when they fall due: here they are registered and closed. */
const alPrometer: SignalHandler = (s, ctx) => {
  const { accion, actor, parametros } = s.datos as { accion: string; actor: string; parametros?: { promesa?: string | null } };
  if (accion !== 'palabra.discurso' || !parametros?.promesa) return;
  const opciones = ctx.contenido<{ promesas: { plazo: number; opciones: { id: string; texto: string; corta: string }[] } }>('palabra.datos').promesas;
  const o = opciones.opciones.find((x) => x.id === parametros.promesa);
  if (!o) return;
  ctx.aplicar([{ op: 'comprometer', autor: actor, destinatario: 'la gente', tipo: `promesa:${o.id}`, objetivo: o.corta, plazo_dias: opciones.plazo, recursos: 'Las medidas que hagan falta para mover ese número', si_incumple: 'La gente lo recuerda en las encuestas y en las urnas', cumple: null, publico: false }], { tipo: 'senal', id: 'nucleo.accionEjecutada' });
};
const alVencerPromesa: SignalHandler = (s, ctx) => {
  const { quien, promesa, cumplida } = s.datos as { quien: string; promesa: string; cumplida: boolean };
  const c = abiertos(ctx.estado, quien).find((x) => x.tipo.startsWith('promesa:') && x.objetivo === promesa);
  // Its opinion effects are those of `palabra`: here only the record and the memory of the party.
  if (c) ctx.aplicar([{ op: 'cerrar_compromiso', id: c.id, resultado: cumplida ? 'cumplido' : 'incumplido' }], { tipo: 'senal', id: 'palabra.promesa' });
};

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'compromisos.renegociar',
    sistema: 'compromisos',
    nombre: 'Renegociar un compromiso',
    descripcion: 'Pedir más tiempo para cumplir algo que prometiste. Usa un turno de agenda, se puede una sola vez, y al otro no le gusta, aunque le gusta menos que le fallen.',
    roles: ['presidente', 'gobernador:*'],
    etiquetas: ['compromisos'],
    parametros: z.object({ compromiso: z.string() }).strict(),
    disponible(ctx, actor, p: { compromiso: string }) {
      const c = abiertos(ctx.estado, actor.id).find((x) => x.id === p.compromiso);
      if (!c) return ['No tenés un compromiso abierto con ese número'];
      if (c.renegociaciones > 0) return ['Ese compromiso ya se renegoció una vez'];
      if (actor.roles.includes('presidente') && agendaLibre(ctx.estado) <= 0) return ['No quedan turnos en la agenda presidencial de esta semana'];
      return [];
    },
    ejecutar(ctx, actor, p: { compromiso: string }) {
      const c = abiertos(ctx.estado, actor.id).find((x) => x.id === p.compromiso)!;
      const extra = Math.max(15, Math.round((c.plazo - c.dia) * datos(ctx).prorroga));
      return [
        ...(actor.roles.includes('presidente') ? [usarAgenda] : []),
        { op: 'renegociar_compromiso', id: c.id, dias: extra },
        ...(personajes(ctx.estado)[c.destinatario] ? [{ op: 'relacion', de: c.destinatario, hacia: actor.id, valor: -Math.round(datos(ctx).enojo / 4), texto: `Pidió más tiempo para: ${c.objetivo}`, dias: 180 } as Effect] : []),
        { op: 'senal', nombre: 'compromisos.renegociado', datos: { id: c.id, autor: actor.id, destinatario: c.destinatario, objetivo: c.objetivo, dias: extra } },
      ];
    },
  },
];

export const sistemaCompromisos: SystemDef<EstadoCompromisos> = {
  id: 'compromisos',
  version: 1,
  dependeDe: ['actores', 'palabra'],
  contenido: [{ tipo: 'compromisos.datos', archivo: 'compromisos/compromisos.yaml', esquema: esquemaCompromisos }],
  acciones: ACCIONES,
  suscripciones: {
    'nucleo.accionEjecutada': (s, ctx) => {
      alPrometer(s, ctx);
      alActuar(s, ctx);
    },
    'palabra.promesa': alVencerPromesa,
  },
  tiposEfecto: [
    {
      op: 'comprometer',
      esquema: () => parametrosDeComprometer,
      verificar() {},
      aplicar(e, _causa, rt) {
        const p = parametrosDeComprometer.parse(e);
        const s = est(rt.state);
        s.contador++;
        s.lista.push({
          id: `C-${s.contador}`, dia: rt.today, autor: p.autor, destinatario: p.destinatario, testigos: p.testigos, tipo: p.tipo, objetivo: p.objetivo, plazo: rt.today + p.plazo_dias,
          estado: p.cumple ? 'en_ejecucion' : 'pendiente', recursos: p.recursos, siIncumple: p.si_incumple, cumple: p.cumple, modo: p.modo, paramsIa: p.params_ia, publico: p.publico, renegociaciones: 0, cierre: null,
        });
      },
    },
    {
      op: 'cerrar_compromiso',
      esquema: () => z.object({ op: z.literal('cerrar_compromiso'), id: z.string(), resultado: z.enum(['cumplido', 'incumplido']) }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const c = est(rt.state).lista.find((x) => x.id === e.id);
        if (c && c.cierre === null) cerrar(rt, c, e.resultado as 'cumplido' | 'incumplido', ARCHIVO);
      },
    },
    {
      op: 'renegociar_compromiso',
      esquema: () => z.object({ op: z.literal('renegociar_compromiso'), id: z.string(), dias: z.number().int().positive() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const c = est(rt.state).lista.find((x) => x.id === e.id);
        if (!c || c.cierre !== null) return;
        c.plazo += e.dias as number;
        c.renegociaciones++;
        c.estado = 'renegociado';
      },
    },
  ],
  estadoInicial: () => ({ lista: [], historial: {}, contador: 0 }),
  procesos: [
    {
      id: 'compromisos.dia',
      fase: 'cierre',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const d = datos(ctx);
        // Characters run by the computer keep what they promised as honestly as they are, a couple of weeks before the deadline.
        for (const c of abiertos(ctx.estado)) {
          if (c.modo !== 'hacer' || !c.cumple || !c.paramsIa || c.plazo - ctx.hoy !== 14 || ctx.estado.nucleo.actores[c.autor]?.controlador !== 'ia') continue;
          const honestidad = personajes(ctx.estado)[c.autor]?.rasgos.honestidad ?? 50;
          if (ctx.rngPropio.chance(clamp(0.2 + honestidad / 100, 0, 0.95))) ctx.actuar(c.autor, c.cumple.accion, c.paramsIa, { aceptarRiesgo: true });
        }
        for (const c of abiertos(ctx.estado)) {
          // Speech promises are judged by `palabra`, a day before or after: only those with a concrete act fall here.
          if (c.plazo > ctx.hoy || c.tipo.startsWith('promesa:')) continue;
          const cumplido = c.modo === 'no_hacer';
          ctx.aplicar([{ op: 'cerrar_compromiso', id: c.id, resultado: cumplido ? 'cumplido' : 'incumplido' }, ...consecuencias(ctx.estado, c, d, cumplido)], CAUSA);
          ctx.emitir(cumplido ? 'compromisos.cumplido' : 'compromisos.incumplido', { id: c.id, autor: c.autor, destinatario: c.destinatario, objetivo: c.objetivo, nombre: nombreDe(ctx.estado, c.autor) }, CAUSA);
        }
        // Speech promises that `palabra` forgot (a save from before it existed): closed quietly after a month.
        for (const c of abiertos(ctx.estado)) if (c.tipo.startsWith('promesa:') && c.plazo + 30 < ctx.hoy) ctx.aplicar([{ op: 'cerrar_compromiso', id: c.id, resultado: 'incumplido' }], CAUSA);
      },
    },
  ],
};
