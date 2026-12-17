/**
 * Sistema `palabra` (Etapa 9B, D-072, D-073; HUM-01): what is said. Speeches put
 * together from what is true today, promises that are measured a year later,
 * questions after a press conference, and the phrases of each kind of politician.
 *
 * Signals: palabra.discurso, palabra.promesa, palabra.frase.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import type { Condition } from '../../core/conditions';
import { clamp } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import { getPath } from '../../core/paths';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SimContext, SystemDef } from '../../core/system';
import type { EstadoActores, Rasgos } from '../actores';
import { candidatosPara, esquemaPapel, type Papel } from '../eventos';
import { presidenteActual } from '../provincias/dinamica';

export const TONOS = ['sincero', 'triunfalista', 'epico', 'tecnico'] as const;
export type Tono = (typeof TONOS)[number];

/** What must happen for a promise to be kept. */
type Medida = { var: string; baja: number } | { var: string; sube: number } | { var: string; al_menos: number } | { sin_hecho: string };
export interface DatosPalabra {
  discurso: { descanso: number; cansancio: number; sincero: { base: number; con_problemas: number }; triunfalista: { animo: number }; epico: { carisma: number }; tecnico: { competencia: number; base: number }; promesa: number };
  promesas: { plazo: number; opciones: { id: string; texto: string; corta: string; mide: Medida }[] };
  aperturas: Record<Tono, string[]>;
  diagnosticos: { condicion: Condition; textos: string[] }[];
  cierres: Record<Tono, string[]>;
  preguntas: { id: string; condicion: Condition; texto: string }[];
  respuestas: { concreta: string; evasiva: string; pelea: string };
  conferencia: { competencia: number; evasiva: number; pelea: number; enojo: number };
  frases_cada: number;
  frases: { id: string; quien: Papel; condicion?: Condition | undefined; textos: string[] }[];
}

export function esquemaPalabra(h: SchemaHelpers) {
  const textos = z.array(z.string().min(1)).min(1);
  const porTono = z.object({ sincero: textos, triunfalista: textos, epico: textos, tecnico: textos }).strict();
  const n = z.number();
  const legible = z.string().refine((v) => h.condicion.safeParse({ var: v, mayor: 0 }).success, 'variable no registrada');
  const parte = z.number().gt(0).max(1);
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      discurso: z
        .object({
          descanso: n.int().min(1), cansancio: n.min(0), sincero: z.object({ base: n, con_problemas: n }).strict(), triunfalista: z.object({ animo: n }).strict(), epico: z.object({ carisma: n }).strict(),
          tecnico: z.object({ competencia: n, base: n }).strict(), promesa: n,
        })
        .strict(),
      promesas: z
        .object({
          plazo: n.int().min(30),
          opciones: z.array(
            z
              .object({
                id: h.id, texto: z.string().min(1), corta: z.string().min(1),
                mide: z.union([z.object({ var: legible, baja: parte }).strict(), z.object({ var: legible, sube: n.gt(0) }).strict(), z.object({ var: legible, al_menos: n }).strict(), z.object({ sin_hecho: h.id }).strict()]),
              })
              .strict(),
          ).min(1),
        })
        .strict(),
      aperturas: porTono,
      diagnosticos: z.array(z.object({ condicion: h.condicion, textos }).strict()).min(1),
      cierres: porTono,
      preguntas: z.array(z.object({ id: h.id, condicion: h.condicion, texto: z.string().min(1) }).strict()).min(1),
      respuestas: z.object({ concreta: z.string(), evasiva: z.string(), pelea: z.string() }).strict(),
      conferencia: z.object({ competencia: n, evasiva: n, pelea: n, enojo: n }).strict(),
      frases_cada: n.gt(0),
      frases: z.array(z.object({ id: h.id, quien: esquemaPapel(h), condicion: h.condicion.optional(), textos }).strict()),
    })
    .strict()
    .refine((d) => d.diagnosticos.some((x) => 'siempre' in x.condicion) && d.preguntas.some((x) => 'siempre' in x.condicion), 'hace falta un diagnóstico y una pregunta que sirvan siempre');
}

export interface Discurso { dia: Day; quien: string; tono: Tono; texto: string; promesa: string | null; ocasion: string }
export interface Promesa { id: string; quien: string; dia: Day; vence: Day; base: number | null }
export interface Frase { dia: Day; quien: string; id: string; texto: string }
export interface EstadoPalabra {
  discursos: Discurso[];
  promesas: Promesa[];
  frases: Frase[];
}

const pal = (estado: GameState) => estado.palabra as EstadoPalabra;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const datosDe = (ctx: Pick<SimContext, 'contenido'>) => ctx.contenido<DatosPalabra>('palabra.datos');
const CAUSA: Cause = { tipo: 'proceso', id: 'palabra.dia' };
const num = (estado: GameState, ruta: string) => Number(getPath(estado, ruta) ?? 0);
const ar = (x: number, d = 1) => x.toLocaleString('es-AR', { maximumFractionDigits: d });

/** Figures a speech or a question can quote: the ones people know. */
function cifras(estado: GameState): Record<string, string> {
  const p = presidenteActual(estado);
  return {
    inflacion: ar(num(estado, 'economia.precios.inflacionMensual')), pobreza: ar(num(estado, 'economia.social.pobreza'), 0), dolar: `$${ar(num(estado, 'economia.cambio.oficial'), 0)}`,
    reservas: ar(num(estado, 'economia.externo.reservas'), 0), aprobacion: ar(Number((estado.encuestas as { percibida?: number | null } | undefined)?.percibida ?? 50), 0), presidente: (p && per(estado)[p]?.nombre) || 'el presidente',
  };
}
const decir = (estado: GameState, texto: string) => {
  const c = cifras(estado);
  return texto.replace(/\{(\w+)\}/g, (t, k: string) => c[k] ?? t);
};

// ---------------------------------------------------------------- speeches

/** −1..1: whether people are in the mood to hear that everything is fine. */
const animo = (estado: GameState) => clamp((num(estado, 'sociedad.popularidad') - 47) / 20, -1, 1);

/** What a speech is worth: each tone suits a person and a moment. */
export function valorDelDiscurso(d: DatosPalabra['discurso'], tono: Tono, rasgos: Pick<Rasgos, 'carisma' | 'competencia'>, humor: number, recientes: number, promete: boolean): number {
  const propio = {
    // Saying things as they are pays when they are bad.
    sincero: d.sincero.base + d.sincero.con_problemas * Math.max(0, -humor),
    // Celebrating in a bad moment is an insult.
    triunfalista: d.triunfalista.animo * humor,
    epico: (d.epico.carisma * (rasgos.carisma - 50)) / 50,
    tecnico: d.tecnico.base + (d.tecnico.competencia * (rasgos.competencia - 50)) / 50,
  }[tono];
  return clamp(propio + (promete ? d.promesa : 0) - d.cansancio * recientes, -2, 2);
}

function redactar(ctx: SimContext, tono: Tono, promesa: string | null): string {
  const d = datosDe(ctx);
  const rng = ctx.rng('palabra');
  // Nobody opens or closes twice in a row with the same line, if there is another one.
  const dichos = pal(ctx.estado).discursos.slice(-4).map((x) => x.texto);
  const nuevo = (textos: string[]): string => {
    const libres = textos.filter((t) => !dichos.some((x) => x.includes(decir(ctx.estado, t))));
    return rng.pick(libres.length > 0 ? libres : textos);
  };
  // The two truest things of the day: those with a condition of their own go first.
  const ciertos = d.diagnosticos.filter((x) => ctx.evaluar(x.condicion));
  const propios = ciertos.filter((x) => !('siempre' in x.condicion));
  const uno = propios.length > 0 ? rng.pick(propios) : rng.pick(ciertos);
  const otros = ciertos.filter((x) => x !== uno);
  const partes = [nuevo(d.aperturas[tono]), nuevo(uno.textos), ...(otros.length > 0 ? [nuevo(rng.pick(otros).textos)] : []), ...(promesa ? [d.promesas.opciones.find((x) => x.id === promesa)!.texto] : []), nuevo(d.cierres[tono])];
  return decir(ctx.estado, partes.join(' '));
}

const recientes = (ctx: SimContext, quien: string) => pal(ctx.estado).discursos.filter((x) => x.quien === quien && ctx.hoy - x.dia < 90).length;

interface ParamsDiscurso { tono: Tono; promesa: string | null }
const opcionDe = (ctx: Pick<SimContext, 'contenido'>, id: string) => datosDe(ctx).promesas.opciones.find((x) => x.id === id);

/** A President who likes to talk picks the tone that suits them best today. */
function mejorTono(ctx: SimContext, quien: string): { tono: Tono; valor: number } {
  const r = per(ctx.estado)[quien]!.rasgos;
  return TONOS.map((tono) => ({ tono, valor: valorDelDiscurso(datosDe(ctx).discurso, tono, r, animo(ctx.estado), recientes(ctx, quien), false) })).sort((a, b) => b.valor - a.valor)[0]!;
}

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'palabra.discurso',
    sistema: 'palabra',
    nombre: 'Dar un discurso',
    descripcion:
      'Elegís el tono: sincero (rinde cuando las cosas van mal), triunfalista (solo si la gente está contenta), épico (para los que tienen carisma) o técnico (para los que saben). Podés sumar una promesa: hoy ayuda, y en un año se mide.',
    roles: ['presidente'],
    etiquetas: ['comunicacion'],
    parametros: z.object({ tono: z.enum(TONOS), promesa: z.string().nullable().default(null) }).strict(),
    disponible(ctx, actor, p: ParamsDiscurso) {
      const s = pal(ctx.estado);
      const motivos: string[] = [];
      const ultimo = s.discursos.filter((x) => x.quien === actor.id).at(-1);
      if (ultimo && ctx.hoy - ultimo.dia < datosDe(ctx).discurso.descanso) motivos.push('Hablaste hace poco: dejá que te extrañen');
      if (p.promesa !== null && !opcionDe(ctx, p.promesa)) motivos.push(`No existe la promesa "${p.promesa}" (hay: ${datosDe(ctx).promesas.opciones.map((x) => x.id).join(', ')})`);
      if (p.promesa !== null && s.promesas.some((x) => x.id === p.promesa && x.quien === actor.id)) motivos.push('Eso ya lo prometiste, y todavía no venció');
      return motivos;
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['comunicacion'] }),
    ejecutar(ctx, actor, p: ParamsDiscurso) {
      const factor = valorDelDiscurso(datosDe(ctx).discurso, p.tono, per(ctx.estado)[actor.id]!.rasgos, animo(ctx.estado), recientes(ctx, actor.id), p.promesa !== null);
      return pronunciar(ctx, actor.id, p.tono, p.promesa, 'discurso', [{ op: 'impacto_opinion', evento: 'discurso', factor }]);
    },
    ia: {
      candidatos(ctx, actor) {
        if (!actor.roles.includes('presidente') || !per(ctx.estado)[actor.id] || recientes(ctx, actor.id) > 1) return [];
        const { tono, valor } = mejorTono(ctx, actor.id);
        if (valor <= 0.2) return [];
        const pendientes = pal(ctx.estado).promesas.filter((x) => x.quien === actor.id);
        const libre = pendientes.length < 2 ? datosDe(ctx).promesas.opciones.filter((o) => !pendientes.some((x) => x.id === o.id)) : [];
        // An honest one only promises now and then; the others, whenever they can.
        return [
          { params: { tono, promesa: null }, aportes: { imagen: 0.3 * valor } },
          ...libre.map((o) => ({ params: { tono, promesa: o.id }, aportes: { imagen: 0.3 * valor + 0.1, estabilidad: (-0.25 * per(ctx.estado)[actor.id]!.rasgos.honestidad) / 100 } })),
        ];
      },
    },
  },
];

function pronunciar(ctx: SimContext, quien: string, tono: Tono, promesa: string | null, ocasion: string, efectos: Effect[]): Effect[] {
  const texto = redactar(ctx, tono, promesa);
  const o = promesa ? opcionDe(ctx, promesa)! : null;
  return [
    { op: 'registrar_discurso', quien, tono, texto, promesa, ocasion, ...(o ? { vence_en: datosDe(ctx).promesas.plazo, base: 'var' in o.mide ? num(ctx.estado, o.mide.var) : null } : {}) },
    ...efectos,
    { op: 'hecho', tipo: 'discurso', etiquetas: [tono, ocasion, ...(promesa ? [`promesa:${promesa}`] : [])], actores: [quien], datos: { texto }, importancia: 2 },
    { op: 'senal', nombre: 'palabra.discurso', datos: { quien, tono, texto, promesa: o?.corta ?? null, ocasion } },
  ];
}

// ---------------------------------------------------------------- promises

/** Whether a promise was kept, measured on the day it is due. */
export function cumplida(mide: Medida, base: number | null, hoy: number, hechos: number): boolean {
  if ('sin_hecho' in mide) return hechos === 0;
  if ('al_menos' in mide) return hoy >= mide.al_menos;
  return 'baja' in mide ? hoy <= (base ?? 0) * (1 - mide.baja) : hoy >= (base ?? 0) * (1 + mide.sube);
}

/** Puts on record something promised elsewhere (in the campaign), measured from today. */
export function promesaDe(ctx: SimContext, quien: string, promesa: string): Effect {
  const { mide } = opcionDe(ctx, promesa)!;
  return { op: 'registrar_promesa', quien, promesa, vence_en: datosDe(ctx).promesas.plazo, base: 'var' in mide ? num(ctx.estado, mide.var) : null };
}

function promesasDeHoy(ctx: ProcessContext<EstadoPalabra>): void {
  const s = ctx.propio;
  const vencen = s.promesas.filter((p) => p.vence <= ctx.hoy);
  if (vencen.length === 0) return;
  s.promesas = s.promesas.filter((p) => p.vence > ctx.hoy);
  for (const p of vencen) {
    const o = opcionDe(ctx, p.id);
    // Whoever is no longer President is not asked for it.
    if (!o || presidenteActual(ctx.estado) !== p.quien) continue;
    const hechos = 'sin_hecho' in o.mide ? ctx.historial.count({ tipo: o.mide.sin_hecho, desde: p.dia + 1 }) : 0;
    const bien = cumplida(o.mide, p.base, 'var' in o.mide ? num(ctx.estado, o.mide.var) : 0, hechos);
    ctx.aplicar(
      [
        { op: 'impacto_opinion', evento: bien ? 'promesa_cumplida' : 'promesa_incumplida' },
        { op: 'hecho', tipo: bien ? 'promesa_cumplida' : 'promesa_incumplida', etiquetas: [p.id], actores: [p.quien], datos: { promesa: o.corta }, importancia: 3 },
      ],
      CAUSA,
    );
    ctx.emitir('palabra.promesa', { quien: p.quien, promesa: o.corta, cumplida: bien }, CAUSA);
  }
}

// ---------------------------------------------------------------- press conferences

/** After a press conference someone asks a real question. The speech before Congress also gets its text. */
const alHacerAlgo: SignalHandler = (s, ctx) => {
  const { accion, actor } = s.datos as { accion: string; actor: string };
  if (!per(ctx.estado)[actor]) return;
  const causa: Cause = { tipo: 'senal', id: 'nucleo.accionEjecutada', ...(s.causa ? { origen: s.causa } : {}) };
  if (accion === 'ejecutivo.discurso_apertura') {
    // What it does is the business of that action: here it only gets words.
    ctx.aplicar(pronunciar(ctx, actor, mejorTono(ctx, actor).tono, null, 'apertura', []), causa);
    return;
  }
  if (accion !== 'medios.conferencia_de_prensa') return;
  const d = datosDe(ctx);
  const rng = ctx.rng('palabra');
  const periodistas = Object.values(ctx.estado.nucleo.actores).filter((a) => per(ctx.estado)[a.id]?.activo && a.roles.some((r) => r.startsWith('periodista:')));
  if (periodistas.length === 0) return;
  const periodista = rng.pick(periodistas).id;
  const ciertas = d.preguntas.filter((x) => ctx.evaluar(x.condicion));
  const propias = ciertas.filter((x) => !('siempre' in x.condicion));
  const pregunta = rng.pick(propias.length > 0 ? propias : ciertas);
  const r = per(ctx.estado)[actor]!.rasgos;
  const k = d.conferencia;
  const impacto = (factor: number): Effect => ({ op: 'impacto_opinion', evento: 'conferencia', factor: clamp(factor, -2, 2) });
  const hecho = (id: string): Effect => ({ op: 'hecho', tipo: 'respuesta_en_conferencia', etiquetas: [pregunta.id, id], actores: [actor, periodista], importancia: 1 });
  ctx.aplicar(
    [{
      op: 'decision', actor, tipo: `pregunta:${pregunta.id}`, titulo: `Pregunta de ${per(ctx.estado)[periodista]!.nombre}: "${decir(ctx.estado, pregunta.texto)}"`,
      opciones: [
        { id: 'concreta', texto: d.respuestas.concreta, efectos: [hecho('concreta'), impacto((k.competencia * (r.competencia - 50)) / 25), { op: 'relacion', de: periodista, hacia: actor, valor: 8, texto: 'Le contestó de verdad', dias: 200 }], aportes: { imagen: clamp((r.competencia - 50) / 60, -0.5, 0.6), estabilidad: 0.1 } },
        { id: 'evasiva', texto: d.respuestas.evasiva, efectos: [hecho('evasiva'), impacto(k.evasiva)], aportes: { estabilidad: 0.15 } },
        { id: 'pelea', texto: d.respuestas.pelea, efectos: [hecho('pelea'), impacto((k.pelea * (r.carisma - 55)) / 25), { op: 'relacion', de: periodista, hacia: actor, valor: k.enojo, texto: 'Se peleó en vivo', dias: 500 }], aportes: { imagen: clamp((r.carisma - 60) / 60, -0.4, 0.5), estabilidad: -0.3, liderazgo_partido: 0.1 } },
      ],
      // More than a week: an AI President thinks once a week.
      vence_en_dias: 8, por_defecto: 'evasiva',
    }],
    causa,
  );
};

// ---------------------------------------------------------------- phrases

function fraseDelDia(ctx: ProcessContext<EstadoPalabra>): void {
  const d = datosDe(ctx);
  const pres = presidenteActual(ctx.estado);
  if (!pres || d.frases.length === 0 || !ctx.rngPropio.chance(1 / d.frases_cada)) return;
  const dichas = new Set(ctx.propio.frases.map((f) => f.texto));
  const posibles = d.frases.flatMap((f) => {
    const textos = f.textos.filter((t) => !dichas.has(t));
    if (textos.length === 0 || (f.condicion && !ctx.evaluar(f.condicion))) return [];
    const quienes = candidatosPara(ctx, f.quien, [pres], pres);
    return quienes.length > 0 ? [{ f, textos, quienes }] : [];
  });
  if (posibles.length === 0) return;
  const { f, textos, quienes } = ctx.rngPropio.pick(posibles);
  const quien = ctx.rngPropio.pick(quienes).id;
  const texto = decir(ctx.estado, ctx.rngPropio.pick(textos));
  // Nobody repeats a phrase until a good while later.
  ctx.propio.frases = [...ctx.propio.frases, { dia: ctx.hoy, quien, id: f.id, texto }].slice(-36);
  ctx.aplicar([{ op: 'hecho', tipo: 'frase', etiquetas: [f.id], actores: [quien], datos: { texto }, importancia: 1 }, { op: 'sumar', ruta: `actores.personajes.${quien}.notoriedad`, valor: 1 }], CAUSA);
  ctx.emitir('palabra.frase', { quien, texto }, CAUSA);
}

export const sistemaPalabra: SystemDef<EstadoPalabra> = {
  id: 'palabra',
  version: 1,
  dependeDe: ['eventos', 'actores', 'economia', 'fiscal', 'sociedad', 'encuestas', 'conflictos', 'provincias'],
  contenido: [{ tipo: 'palabra.datos', archivo: 'palabra/palabra.yaml', esquema: esquemaPalabra }],
  acciones: ACCIONES,
  suscripciones: { 'nucleo.accionEjecutada': alHacerAlgo },
  tiposEfecto: [
    {
      op: 'registrar_promesa',
      esquema: () => z.object({ op: z.literal('registrar_promesa'), quien: z.string(), promesa: z.string(), vence_en: z.number().int(), base: z.number().nullable() }).strict(),
      verificar() {},
      aplicar: (e, _causa, rt) => void pal(rt.state).promesas.push({ id: e.promesa as string, quien: e.quien as string, dia: rt.today, vence: rt.today + (e.vence_en as number), base: e.base as number | null }),
    },
    {
      op: 'registrar_discurso',
      esquema: () =>
        z
          .object({
            op: z.literal('registrar_discurso'), quien: z.string(), tono: z.enum(TONOS), texto: z.string(), promesa: z.string().nullable(), ocasion: z.string(), vence_en: z.number().int().optional(), base: z.number().nullable().optional(),
          })
          .strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const s = pal(rt.state);
        const quien = e.quien as string;
        s.discursos = [...s.discursos, { dia: rt.today, quien, tono: e.tono as Tono, texto: e.texto as string, promesa: e.promesa as string | null, ocasion: e.ocasion as string }].slice(-20);
        if (e.promesa) s.promesas.push({ id: e.promesa as string, quien, dia: rt.today, vence: rt.today + (e.vence_en as number), base: (e.base as number | null | undefined) ?? null });
      },
    },
  ],
  estadoInicial: () => ({ discursos: [], promesas: [], frases: [] }),
  procesos: [
    {
      id: 'palabra.dia',
      fase: 'eventos',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        promesasDeHoy(ctx);
        fraseDelDia(ctx);
      },
    },
  ],
};
