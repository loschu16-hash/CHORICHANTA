/**
 * Data and state of the events (Etapa 9A, D-070, D-071). An event is content: a
 * condition on the simulation, a cast taken from it, and options whose effects
 * are the same any system uses.
 */
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import type { Condition } from '../../core/conditions';
import type { Effect } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';

/** Where a condition written with `$.` looks, when choosing people or provinces. */
const PERSONAS = 'actores.personajes';
const JURISDICCIONES = 'provincias.jurisdicciones';

export interface Papel {
  /** Roles that fit: 'ministro:*', 'gobernador:*', 'vicepresidente'... */
  rol: string[];
  campo?: 'gobierno' | 'oposicion' | undefined;
  donde?: Condition | undefined;
  /** At random, or whoever has the most or the least of something ('rasgos.ego'). */
  elige?: 'azar' | { mas: string } | { menos: string } | undefined;
}
export interface Continuacion { evento: string; en_dias: [number, number]; azar?: number | undefined }
export interface OpcionEvento { id: string; texto: string; efectos: Effect[]; aportes: Record<string, number>; sigue?: Continuacion[] | undefined }
export interface Evento {
  id: string;
  titulo: string;
  texto: string;
  /** Why it happens now (CON-04): the player reads it. */
  porque: string;
  /** How often a year while the condition holds; without it, it only comes as the continuation of another. */
  por_anio?: number | undefined;
  condicion?: Condition | undefined;
  /** Only in historical games, and in these years; the rest of the events belong to the present (D-113). */
  historia?: { desde?: number | undefined; hasta?: number | undefined } | undefined;
  enfriamiento: number;
  maximo?: number | undefined;
  reparto: Record<string, Papel>;
  provincia?: { en?: string[] | undefined; donde?: Condition | undefined } | undefined;
  /** Only if the player holds one of these offices (12B); `{jugador}` is them and, if they govern, `{provincia}` is theirs. */
  jugador?: string[] | undefined;
  /** Who decides: the President or someone of the cast. */
  decide: string;
  efectos: Effect[];
  sigue?: Continuacion[] | undefined;
  opciones: OpcionEvento[];
  por_defecto?: string | undefined;
  vence: number;
  noticia?: { valencia: number; interes: number; a_favor?: string[] | undefined; neutra: string[]; en_contra?: string[] | undefined } | undefined;
}

const MARCADOR = /\{([a-z0-9_]+)(\.cargo)?\}/g;
const FIJOS = ['presidente'];

/** Every `{name}` used anywhere inside a value. */
export function marcadores(x: unknown): string[] {
  if (typeof x === 'string') return [...x.matchAll(MARCADOR)].map((m) => m[1]!);
  if (Array.isArray(x)) return x.flatMap(marcadores);
  return x !== null && typeof x === 'object' ? Object.values(x).flatMap(marcadores) : [];
}

/** A condition about an item of a collection: checked as if it counted over it. */
const sobreCon = (h: SchemaHelpers) => (coleccion: string) =>
    z.unknown().superRefine((donde, ctx) => {
      const r = h.condicion.safeParse({ contar: { en: coleccion, donde, minimo: 1 } });
      if (!r.success) for (const i of r.error.issues) ctx.addIssue({ code: 'custom', message: i.message });
    }) as z.ZodType<Condition>;

export const esquemaPapel = (h: SchemaHelpers) =>
  z
    .object({
      rol: z.array(z.string().min(1)).min(1), campo: z.enum(['gobierno', 'oposicion']).optional(), donde: sobreCon(h)(PERSONAS).optional(),
      elige: z.union([z.literal('azar'), z.object({ mas: z.string() }).strict(), z.object({ menos: z.string() }).strict()]).optional(),
    })
    .strict();

export function esquemaEventos(h: SchemaHelpers) {
  const sobre = sobreCon(h);
  const papel = esquemaPapel(h);
  const sigue = z.array(z.object({ evento: h.id, en_dias: z.tuple([z.number().int().min(1), z.number().int().min(1)]), azar: z.number().min(0).max(1).optional() }).strict()).min(1);
  const opcion = z.object({ id: h.id, texto: z.string().min(1), efectos: h.efectos.default([]), aportes: z.record(z.string(), z.number().min(-1).max(1)), sigue: sigue.optional() }).strict();
  const titulares = z.array(z.string().min(1)).min(1);
  const evento = z
    .object({
      historia: z.object({ desde: z.number().int().optional(), hasta: z.number().int().optional() }).strict().optional(),
      id: h.id, titulo: z.string().min(1), texto: z.string().min(1), porque: z.string().min(1),
      por_anio: z.number().gt(0).max(365).optional(), condicion: h.condicion.optional(), enfriamiento: z.number().int().min(0).default(365), maximo: z.number().int().min(1).optional(),
      reparto: z.record(h.id, papel).default({}), provincia: z.object({ en: z.array(h.id).min(1).optional(), donde: sobre(JURISDICCIONES).optional() }).strict().optional(),
      jugador: z.array(z.string().min(1)).min(1).optional(),
      decide: z.string().default('presidente'), efectos: h.efectos.default([]), sigue: sigue.optional(), opciones: z.array(opcion).default([]), por_defecto: z.string().optional(), vence: z.number().int().min(1).default(7),
      noticia: z.object({ valencia: z.number().min(-1).max(1), interes: z.number().int().min(1).max(5), a_favor: titulares.optional(), neutra: titulares, en_contra: titulares.optional() }).strict().optional(),
    })
    .strict()
    .superRefine((e, ctx) => {
      const mal = (message: string) => ctx.addIssue({ code: 'custom', message: `${e.id}: ${message}` });
      // EVT-02: nothing happens out of the blue.
      if (e.por_anio !== undefined && !e.condicion && !e.provincia?.donde && !Object.values(e.reparto).some((p) => p.donde)) mal('un acontecimiento necesita una condición de la simulación');
      if (e.opciones.length === 1) mal('una sola opción no es una decisión');
      if (e.opciones.length > 0 && !e.opciones.some((o) => o.id === e.por_defecto)) mal('falta la opción por defecto');
      if (new Set(e.opciones.map((o) => o.id)).size !== e.opciones.length) mal('opciones repetidas');
      const conocidos = new Set([...FIJOS, ...Object.keys(e.reparto), ...(e.provincia ? ['provincia', 'gobernador'] : []), ...(e.jugador ? ['jugador'] : []), ...(e.jugador?.every((r) => r.startsWith('gobernador:')) ? ['provincia', 'gobernador'] : [])]);
      for (const m of new Set(marcadores(e))) if (!conocidos.has(m)) mal(`"{${m}}" no está en el reparto`);
      if (!conocidos.has(e.decide) || e.decide === 'provincia') mal(`no se sabe quién es "${e.decide}"`);
    });
  return z.array(evento).superRefine((lista, ctx) => {
    const ids = new Set(lista.map((e) => e.id));
    if (ids.size !== lista.length) ctx.addIssue({ code: 'custom', message: 'hay acontecimientos con el mismo id' });
    const siguen = lista.flatMap((e) => [...(e.sigue ?? []), ...e.opciones.flatMap((o) => o.sigue ?? [])].map((s) => s.evento));
    for (const s of siguen) if (!ids.has(s)) ctx.addIssue({ code: 'custom', message: `continúa en un acontecimiento inexistente: "${s}"` });
    for (const e of lista) if (e.por_anio === undefined && !siguen.includes(e.id)) ctx.addIssue({ code: 'custom', message: `${e.id}: sin frecuencia ni antecedente, no puede ocurrir nunca` });
  });
}

/** Who is who in an event: names in the content → ids of the game. */
export type Reparto = Record<string, string>;
export interface Pendiente { evento: string; dia: Day; reparto: Reparto }
export interface EstadoEventos {
  /** Last day something happened: events keep some distance from each other. */
  ultimo: Day | null;
  cuenta: Record<string, { veces: number; ultima: Day }>;
  /** What previous events left on its way. */
  pendientes: Pendiente[];
  /** Games started since D-113: a historical one has the events of its time. */
  epoca?: boolean;
}

/** Texts a person reads show names; everything else in an effect needs ids. */
const DE_LECTURA = new Set(['texto', 'titulo', 'descripcion', 'motivo_texto']);
export function completarCon<T>(x: T, ids: (k: string, cargo: boolean) => string, nombres: (k: string, cargo: boolean) => string): T {
  const recorrer = (v: unknown, leer: boolean): unknown => {
    if (typeof v === 'string') return v.replace(MARCADOR, (_, k: string, cargo?: string) => (leer ? nombres : ids)(k, !!cargo));
    if (Array.isArray(v)) return v.map((y) => recorrer(y, leer));
    if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, y]) => [k, recorrer(y, leer || DE_LECTURA.has(k))]));
    return v;
  };
  return recorrer(x, false) as T;
}
