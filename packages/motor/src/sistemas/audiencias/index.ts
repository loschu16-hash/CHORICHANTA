/**
 * The presidential agenda as other people see it (Etapa 14, D-101). Governors
 * with a grievance, the leaders of unhappy groups and the press ask to see the
 * President, each for a reason the simulation can name. The President receives
 * them (a turn of the week's agenda), promises something (a commitment with a
 * deadline), puts them off or refuses, and they remember which.
 *
 * Nobody asks without a reason, nobody asks twice in a row, and only a few
 * requests wait at a time: the agenda is a resource, not a chore.
 *
 * Signals: audiencias.pedido, audiencias.respuesta.
 */
import { fechaTexto, formatoHistoricoDisponible } from '../../core/regimen';
import { z } from 'zod';
import { type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { ProcessContext, SystemDef } from '../../core/system';
import { afinidad } from '../comun/ideologia';
import { conRol, nombreConPartido, opinionEntre, personajes, presidenteActual, usarAgenda } from '../comun/gobierno';
import type { DatosGrupos, EstadoConflictos } from '../conflictos/modelo';
import type { DatosMedios } from '../medios/modelo';
import { factorDificultad } from '../dificultad';

export const MOTIVOS = ['fondos', 'conflicto', 'entrevista'] as const;
export type MotivoAudiencia = (typeof MOTIVOS)[number];

export interface Pedido { quien: string; motivo: MotivoAudiencia; dia: Day; /** Group or outlet it is about. */ sobre: string; pospuesto: number }
export interface EstadoAudiencias {
  /** Requests waiting for an answer, and those put off until a day. */
  esperando: Pedido[];
  pospuestos: (Pedido & { vuelve: Day })[];
  /** Person → last day they asked. */
  ultimo: Record<string, Day>;
  /** What the President did with each request, newest last (for the record and the legacy). */
  respuestas: { dia: Day; quien: string; motivo: MotivoAudiencia; respuesta: string }[];
}

const textoMotivo = z.object({ titulo: z.string().min(1), objetivo: z.string().min(1), si_no: z.string().min(1), duracion: z.string().min(1) }).strict();
export const esquemaAudiencias = () =>
  z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      /** At most this many requests waiting, and this many new ones a week. */
      esperando: z.number().int().min(1).max(10),
      por_semana: z.number().int().min(0).max(10),
      /** Days after taking office before anybody asks: the first weeks belong to the new government. */
      gracia: z.number().int().min(0),
      /** Days before the same person asks again. */
      espera: z.number().int().positive(),
      /** Days to answer before the default answer applies. */
      plazo: z.number().int().positive(),
      /** A governor asks for money below this opinion of the President; a group's leader, above this unrest. */
      opinion_gobernador: z.number(),
      malestar_grupo: z.number().min(0).max(100),
      /** Weekly chance that an outlet invites the President. */
      invitacion: z.number().min(0).max(1),
      /** Relation points for each answer. */
      recibir: z.number(), escuchar: z.number(), posponer: z.number(), rechazar: z.number(),
      /** Days a promise made in a meeting gives to keep it. */
      plazo_fondos: z.number().int().positive(),
      plazo_propuesta: z.number().int().positive(),
      /** Fraction of a governor's own spending a promised ATN is worth (sistema fiscal). */
      atn_prometido: z.number().positive(),
      motivos: z.record(z.enum(MOTIVOS), textoMotivo),
    })
    .strict();
export type DatosAudiencias = z.infer<ReturnType<typeof esquemaAudiencias>>;

const CAUSA: Cause = { tipo: 'proceso', id: 'audiencias.semana' };
const datos = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosAudiencias>('audiencias.datos');
const conf = (estado: GameState) => estado.conflictos as EstadoConflictos | undefined;
const est = (estado: GameState) => estado.audiencias as EstadoAudiencias;

function urgencia(valor: number): string {
  if (valor >= 0.66) return 'alta';
  if (valor >= 0.33) return 'media';
  return 'baja';
}

/** Who would ask this week, and how urgently (0..1). */
function candidatos(ctx: ProcessContext<EstadoAudiencias>, pres: string, d: DatosAudiencias): { pedido: Omit<Pedido, 'dia' | 'pospuesto'>; urgencia: number }[] {
  const out: { pedido: Omit<Pedido, 'dia' | 'pospuesto'>; urgencia: number }[] = [];
  const libre = (id: string) => id !== pres && !(ctx.propio.ultimo[id] !== undefined && ctx.hoy - ctx.propio.ultimo[id]! < d.espera) && !ctx.propio.esperando.some((p) => p.quien === id) && !ctx.propio.pospuestos.some((p) => p.quien === id);
  for (const g of conRol(ctx.estado, 'gobernador:')) {
    if (!libre(g)) continue;
    const op = opinionEntre(ctx.estado, g, pres, ctx.hoy);
    if (op < d.opinion_gobernador) out.push({ pedido: { quien: g, motivo: 'fondos', sobre: ctx.estado.nucleo.actores[g]!.roles.find((r) => r.startsWith('gobernador:'))!.slice(11) }, urgencia: clamp((d.opinion_gobernador - op) / 60, 0, 1) });
  }
  const c = conf(ctx.estado);
  if (c) {
    for (const dirigente of conRol(ctx.estado, 'dirigente:')) {
      if (!libre(dirigente)) continue;
      const grupo = ctx.estado.nucleo.actores[dirigente]!.roles.find((r) => r.startsWith('dirigente:'))!.slice(10);
      const g = c.grupos[grupo];
      if (!g || (g.tregua !== null && g.tregua > ctx.hoy) || g.malestar < d.malestar_grupo) continue;
      out.push({ pedido: { quien: dirigente, motivo: 'conflicto', sobre: grupo }, urgencia: clamp((g.malestar - d.malestar_grupo) / (100 - d.malestar_grupo), 0, 1) });
    }
  }
  if (ctx.rngPropio.chance(d.invitacion)) {
    const periodistas = conRol(ctx.estado, 'periodista:').filter(libre).filter((x) => {
      // Nobody is invited by television before there was any.
      const m = medio(ctx, ctx.estado.nucleo.actores[x]!.roles.find((r) => r.startsWith('periodista:'))!.slice(11));
      return !m || formatoHistoricoDisponible(ctx.estado, ctx.hoy, m.formato);
    });
    if (periodistas.length > 0) {
      const p = ctx.rngPropio.pick(periodistas);
      out.push({ pedido: { quien: p, motivo: 'entrevista', sobre: ctx.estado.nucleo.actores[p]!.roles.find((r) => r.startsWith('periodista:'))!.slice(11) }, urgencia: 0.3 });
    }
  }
  // The most urgent first; ties by name, so that the same game gives the same week.
  return out.sort((a, b) => b.urgencia - a.urgencia || (a.pedido.quien < b.pedido.quien ? -1 : 1));
}

/** MARS a promised ATN is worth: a fraction of what the province spends (sistema fiscal). */
function montoAtn(estado: GameState, provincia: string, d: DatosAudiencias): number {
  const gasto = (estado.fiscal as { provincias?: Record<string, { gasto: number }> } | undefined)?.provincias?.[provincia]?.gasto ?? 0;
  return Math.max(1, Math.round(gasto * d.atn_prometido));
}

function nombreGrupo(ctx: { contenido<T>(t: string): T }, id: string): string {
  return ctx.contenido<DatosGrupos>('conflictos.grupos').grupos.find((g) => g.id === id)?.nombre ?? id;
}
function medio(ctx: { contenido<T>(t: string): T }, id: string) {
  return ctx.contenido<DatosMedios>('medios.medios').medios.find((m) => m.id === id);
}

/** The request as a paper on the President's desk. */
function decisionDe(ctx: ProcessContext<EstadoAudiencias>, pres: string, p: Pedido, urg: number): Effect {
  const d = datos(ctx);
  const t = d.motivos[p.motivo];
  const quien = nombreConPartido(ctx.estado, p.quien);
  const sobre = p.motivo === 'conflicto' ? nombreGrupo(ctx, p.sobre) : p.motivo === 'entrevista' ? (medio(ctx, p.sobre)?.nombre ?? p.sobre) : (ctx.contenido<{ jurisdicciones: { id: string; nombre: string }[] }>('provincias.jurisdicciones').jurisdicciones.find((j) => j.id === p.sobre)?.nombre ?? p.sobre);
  const relleno = (s: string) => s.replace(/\{quien\}/g, quien).replace(/\{sobre\}/g, sobre);
  const fecha = fechaTexto(ctx.estado, ctx.hoy + 2 + (ctx.hoy % 3));
  const descripcion = [
    `Quién: ${quien}.`,
    `Motivo: ${relleno(t.titulo)}.`,
    `Urgencia: ${urgencia(urg)}${p.pospuesto > 0 ? ' (ya la postergaste una vez)' : ''}.`,
    `Fecha propuesta: ${fecha}. Duración: ${t.duracion}.`,
    `Qué busca: ${relleno(t.objetivo)}.`,
    `Si no lo recibís: ${relleno(t.si_no)}.`,
  ].join(' ');
  const recuerdo = (valor: number, texto: string, dias: number): Effect => ({ op: 'relacion', de: p.quien, hacia: pres, valor: Math.round(valor * (valor < 0 ? factorDificultad(ctx.estado, 'rencor') : 1)), texto, dias });
  const responder = (respuesta: string): Effect => ({ op: 'responder_audiencia', quien: p.quien, motivo: p.motivo, respuesta });
  const senal = (respuesta: string): Effect => ({ op: 'senal', nombre: 'audiencias.respuesta', datos: { quien: p.quien, motivo: p.motivo, sobre: p.sobre, respuesta } });
  const hecho = (respuesta: string): Effect => ({ op: 'hecho', tipo: 'audiencia', etiquetas: [p.motivo, respuesta], actores: [pres, p.quien], datos: { sobre }, importancia: respuesta === 'rechazar' ? 2 : 1 });
  const cierre = (r: string) => [responder(r), senal(r), hecho(r)];

  let acordar: { texto: string; efectos: Effect[] } | null = null;
  if (p.motivo === 'fondos') {
    acordar = {
      texto: `Recibirlo y prometerle fondos para dentro de ${d.plazo_fondos} días`,
      efectos: [
        usarAgenda, recuerdo(d.recibir, 'Lo recibió y le prometió fondos', 365),
        { op: 'comprometer', autor: pres, destinatario: p.quien, tipo: 'fondos', objetivo: `Mandar ATN a ${sobre}`, plazo_dias: d.plazo_fondos, recursos: 'Aportes del Tesoro Nacional', si_incumple: 'El gobernador lo cuenta en su provincia y sus legisladores se enfrían', cumple: { accion: 'fiscal.asignar_atn', params: { provincia: p.sobre } }, params_ia: { provincia: p.sobre, monto: montoAtn(ctx.estado, p.sobre, d) }, publico: false },
      ],
    };
  } else if (p.motivo === 'conflicto') {
    acordar = {
      texto: `Recibirlo y comprometerte a hacerle una oferta en ${d.plazo_propuesta} días`,
      efectos: [
        usarAgenda, recuerdo(d.recibir, 'Lo recibió y se comprometió a una oferta', 365),
        { op: 'comprometer', autor: pres, destinatario: p.quien, testigos: [], tipo: 'oferta', objetivo: `Hacerle una oferta a ${sobre}`, plazo_dias: d.plazo_propuesta, recursos: 'Una mejora salarial o una partida del Presupuesto', si_incumple: 'Vuelven a la calle, y con más bronca', cumple: { accion: 'conflictos.negociar', params: { grupo: p.sobre } }, publico: true },
      ],
    };
  }
  const m = p.motivo === 'entrevista' ? medio(ctx, p.sobre) : undefined;
  const yo = personajes(ctx.estado)[pres];
  // An interview goes well where they think like you, and with charisma.
  const sintonia = m && yo ? 2 * (afinidad(m.linea, yo.ideologia) - 0.5) + (yo.rasgos.carisma - 50) / 50 : 0;
  const opciones = [
    ...(acordar ? [{ id: 'acordar', texto: acordar.texto, efectos: [...acordar.efectos, ...cierre('acordar')], aportes: { estabilidad: 0.3, imagen: 0.05 } }] : []),
    p.motivo === 'entrevista'
      ? { id: 'escuchar', texto: 'Aceptar la entrevista', efectos: [usarAgenda, recuerdo(d.escuchar, 'Le dio una entrevista', 200), { op: 'impacto_opinion', evento: 'entrevista', factor: clamp(sintonia, -1.5, 1.5) }, ...cierre('aceptar')], aportes: { imagen: clamp(sintonia / 2, -0.5, 0.5) } }
      : { id: 'escuchar', texto: 'Recibirlo y escucharlo, sin prometer nada', efectos: [usarAgenda, recuerdo(d.escuchar, 'Lo recibió', 200), ...cierre('escuchar')], aportes: { estabilidad: 0.15 } },
    ...(p.pospuesto === 0 ? [{ id: 'posponer', texto: 'Pasarlo para dentro de dos semanas', efectos: [recuerdo(d.posponer, 'Le postergó la reunión', 120), { op: 'posponer_audiencia', quien: p.quien, motivo: p.motivo, sobre: p.sobre, dias: 14 } as Effect, ...cierre('posponer')], aportes: {} }] : []),
    {
      id: 'rechazar', texto: p.motivo === 'entrevista' ? 'No ir' : 'No recibirlo',
      efectos: [recuerdo(d.rechazar, p.motivo === 'entrevista' ? 'Le faltó a la entrevista' : 'No lo quiso recibir', 540), ...(p.motivo === 'conflicto' ? [{ op: 'agraviar_grupo', grupo: p.sobre, puntos: 6, dias: 90 } as Effect] : []), ...cierre('rechazar')],
      aportes: { imagen: -0.05 },
    },
  ];
  return {
    op: 'decision', actor: pres, tipo: `audiencia:${p.motivo}:${p.quien}`, titulo: relleno(p.motivo === 'entrevista' ? '{sobre} te invita a una entrevista' : '{quien} pide una reunión'),
    descripcion, opciones, vence_en_dias: d.plazo, por_defecto: p.pospuesto === 0 ? 'posponer' : 'rechazar',
  };
}

function pedir(ctx: ProcessContext<EstadoAudiencias>, pres: string, nuevos: { pedido: Pedido; urgencia: number }[]): void {
  for (const { pedido, urgencia: u } of nuevos) {
    if (!personajes(ctx.estado)[pedido.quien]?.activo) continue;
    ctx.propio.esperando.push(pedido);
    ctx.propio.ultimo[pedido.quien] = ctx.hoy;
    ctx.aplicar([decisionDe(ctx, pres, pedido, u)], CAUSA);
    ctx.emitir('audiencias.pedido', { quien: pedido.quien, motivo: pedido.motivo, sobre: pedido.sobre }, CAUSA);
  }
}

export const sistemaAudiencias: SystemDef<EstadoAudiencias> = {
  id: 'audiencias',
  version: 1,
  dependeDe: ['actores', 'ejecutivo', 'conflictos', 'medios', 'compromisos', 'dificultad'],
  contenido: [{ tipo: 'audiencias.datos', archivo: 'audiencias/audiencias.yaml', esquema: esquemaAudiencias }],
  tiposEfecto: [
    {
      op: 'responder_audiencia',
      esquema: () => z.object({ op: z.literal('responder_audiencia'), quien: z.string(), motivo: z.enum(MOTIVOS), respuesta: z.string() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const s = est(rt.state);
        s.esperando = s.esperando.filter((p) => !(p.quien === e.quien && p.motivo === e.motivo));
        s.respuestas = [...s.respuestas, { dia: rt.today, quien: e.quien as string, motivo: e.motivo as MotivoAudiencia, respuesta: e.respuesta as string }].slice(-60);
      },
    },
    {
      op: 'posponer_audiencia',
      esquema: () => z.object({ op: z.literal('posponer_audiencia'), quien: z.string(), motivo: z.enum(MOTIVOS), sobre: z.string(), dias: z.number().int().positive() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        est(rt.state).pospuestos.push({ quien: e.quien as string, motivo: e.motivo as MotivoAudiencia, sobre: e.sobre as string, dia: rt.today, pospuesto: 1, vuelve: rt.today + (e.dias as number) });
      },
    },
  ],
  estadoInicial: () => ({ esperando: [], pospuestos: [], ultimo: {}, respuestas: [] }),
  procesos: [
    {
      // Put-off requests come back on their day.
      id: 'audiencias.dia',
      fase: 'eventos',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const pres = presidenteActual(ctx.estado);
        if (!pres) return;
        const s = ctx.propio;
        const pendientes = new Set(ctx.decisionesDe(pres).filter((x) => x.tipo.startsWith('audiencia:')).map((x) => x.tipo));
        s.esperando = s.esperando.filter((p) => pendientes.has(`audiencia:${p.motivo}:${p.quien}`));
        // They come back on their day if there is room on the desk; otherwise, a week later.
        const lugar = Math.max(0, datos(ctx).esperando - s.esperando.length);
        const vuelven = s.pospuestos.filter((x) => x.vuelve <= ctx.hoy).slice(0, lugar);
        s.pospuestos = s.pospuestos.filter((x) => !vuelven.includes(x)).map((x) => (x.vuelve <= ctx.hoy ? { ...x, vuelve: ctx.hoy + 7 } : x));
        pedir(ctx, pres, vuelven.map((p) => ({ pedido: { quien: p.quien, motivo: p.motivo, sobre: p.sobre, dia: ctx.hoy, pospuesto: 1 }, urgencia: 0.7 })));
      },
    },
    {
      // New requests come once a week, when the agenda is refilled.
      id: 'audiencias.semana',
      fase: 'eventos',
      frecuencia: { tipo: 'semanal', dia_semana: 1 },
      ejecutar(ctx) {
        const pres = presidenteActual(ctx.estado);
        const d = datos(ctx);
        if (!pres || ctx.hoy - ctx.estado.meta.fechaInicio < d.gracia) return;
        const cupo = Math.max(0, Math.min(Math.round(d.por_semana * factorDificultad(ctx.estado, 'presion')), d.esperando - ctx.propio.esperando.length));
        pedir(ctx, pres, candidatos(ctx, pres, d).slice(0, cupo).map((c) => ({ pedido: { ...c.pedido, dia: ctx.hoy, pospuesto: 0 }, urgencia: c.urgencia })));
      },
    },
  ],
};
