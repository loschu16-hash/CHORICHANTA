import { anioHistorico, historicoDe } from '../../core/regimen';
/**
 * Sistema `eventos` (Etapa 9A, D-070, D-071; EVT-01 to EVT-03). Every day it looks
 * at what the simulation is like and, now and then, something happens because of
 * it. What was decided before comes back: options leave continuations on their
 * way, with the same people, and the history remembers each answer.
 *
 * Signal: eventos.ocurre.
 */
import { z } from 'zod';
import type { Cause } from '../../core/cause';
import { EffectError, type Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { ContentBundle, ProcessContext, SimContext, SystemDef } from '../../core/system';
import type { EstadoActores, Personaje } from '../actores';
import type { EstadoEjecutivo } from '../ejecutivo';
import { aliados, type EstadoPartidos } from '../partidos';
import type { EstadoProvincias, ServicioProvincias } from '../provincias';
import { hasRole } from '../../core/actors';
import { presidenteActual } from '../provincias/dinamica';
import { completarCon, esquemaEventos, type Continuacion, type EstadoEventos, type Evento, type Papel, type Pendiente, type Reparto } from './modelo';

/** ⚠ a calibrar: days between two unrelated events, and how many can wait for the President's answer. */
const RITMO = { separacion: 12, esperando: 3 };

const ev = (estado: GameState) => estado.eventos as EstadoEventos;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const roles = (estado: GameState, id: string) => estado.nucleo.actores[id]?.roles ?? [];
const gobiernos = (estado: GameState) => (estado.provincias as EstadoProvincias).jurisdicciones;
type Ctx = ProcessContext<EstadoEventos>;
const catalogo = (ctx: Pick<SimContext, 'contenido'>) => ctx.contenido<Evento[]>('eventos.catalogo');
const causaDe = (id: string): Cause => ({ tipo: 'proceso', id: `eventos.${id}` });

// ---------------------------------------------------------------- who and where

const calza = (patron: string, rol: string) => (patron.endsWith(':*') ? rol.startsWith(patron.slice(0, -1)) : rol === patron);
const cargoPara = (estado: GameState, p: Papel, id: string) => roles(estado, id).find((r) => p.rol.some((x) => calza(x, r)));

/** Active characters who fit a part. */
export function candidatosPara(ctx: SimContext, p: Papel, usados: string[], pres: string): Personaje[] {
  const { estado } = ctx;
  const suyo = per(estado)[pres]?.partido;
  const campo = suyo ? aliados(estado.partidos as EstadoPartidos, suyo) : [];
  return Object.values(per(estado)).filter((x) => {
    if (!x.activo || usados.includes(x.id) || !cargoPara(estado, p, x.id)) return false;
    if (p.campo && campo.includes(x.partido ?? '') !== (p.campo === 'gobierno')) return false;
    return !p.donde || ctx.evaluar(p.donde, x);
  });
}
const leer = (x: Personaje, ruta: string): number => Number(ruta.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], x) ?? 0);
function elegir(ctx: Ctx, p: Papel, lista: Personaje[]): Personaje | undefined {
  const { elige = 'azar' } = p;
  if (lista.length === 0) return undefined;
  if (elige === 'azar') return ctx.rngPropio.pick(lista);
  const [ruta, signo] = 'mas' in elige ? [elige.mas, -1] : [elige.menos, 1];
  return [...lista].sort((a, b) => signo * (leer(a, ruta) - leer(b, ruta)) || a.id.localeCompare(b.id))[0];
}

/** The player, if they hold one of these offices. */
const jugadorDe = (estado: GameState, roles: string[]) => Object.values(estado.nucleo.actores).find((a) => a.controlador === 'jugador' && roles.some((r) => hasRole(a, r)));

/** Gives a face to every part, or null if nobody fits: then it does not happen. */
function repartir(ctx: Ctx, e: Evento, heredado: Reparto = {}): Reparto | null {
  const pres = presidenteActual(ctx.estado);
  if (!pres) return null;
  const r: Reparto = { presidente: pres };
  if (e.jugador) {
    const yo = jugadorDe(ctx.estado, e.jugador);
    if (!yo) return null;
    r.jugador = yo.id;
    const provincia = yo.roles.find((x) => x.startsWith('gobernador:'))?.slice('gobernador:'.length);
    if (provincia) Object.assign(r, { provincia, gobernador: yo.id });
  }
  if (e.provincia) {
    const { en, donde } = e.provincia;
    const posibles = Object.entries(gobiernos(ctx.estado)).filter(([id, j]) => j.gobernador && j.gobernador !== pres && (!en || en.includes(id)) && (!donde || ctx.evaluar(donde, j))).map(([id]) => id);
    const provincia = heredado.provincia && gobiernos(ctx.estado)[heredado.provincia]?.gobernador ? heredado.provincia : posibles.length > 0 ? ctx.rngPropio.pick(posibles) : undefined;
    if (!provincia) return null;
    Object.assign(r, { provincia, gobernador: gobiernos(ctx.estado)[provincia]!.gobernador! });
  }
  for (const [nombre, papel] of Object.entries(e.reparto)) {
    // A story goes on with the same people, if they are still around in that kind of office.
    const antes = heredado[nombre];
    const sigue = antes !== undefined && per(ctx.estado)[antes]?.activo && cargoPara(ctx.estado, papel, antes);
    const x = sigue ? antes : heredado[nombre] !== undefined ? undefined : elegir(ctx, papel, candidatosPara(ctx, papel, Object.values(r), pres))?.id;
    if (!x) return null;
    r[nombre] = x;
  }
  return r;
}

const NOMBRES_DE_CARGO: Record<string, string> = { presidente: 'la Presidencia', vicepresidente: 'la Vicepresidencia', jefe_gabinete: 'la Jefatura de Gabinete', presidente_diputados: 'la presidencia de Diputados', presidente_provisional_senado: 'la presidencia provisional del Senado' };
function nombreDeCargo(ctx: SimContext, cargo: string): string {
  const [tipo, donde = ''] = cargo.split(':') as [string, string?];
  if (tipo === 'ministro') return (ctx.estado.ejecutivo as EstadoEjecutivo).ministerios[donde]?.nombre ?? 'un ministerio';
  if (tipo === 'gobernador') return `la gobernación de ${ctx.servicio<ServicioProvincias>('provincias').get(donde).nombre}`;
  return NOMBRES_DE_CARGO[tipo] ?? (tipo === 'diputado' ? 'Diputados' : tipo === 'senador' ? 'el Senado' : cargo);
}

/** The event with its people and places written in. */
function escribir<T>(ctx: SimContext, e: Evento, r: Reparto, x: T): T {
  const cargo = (k: string) => (k === 'presidente' ? 'presidente' : k === 'gobernador' && r.provincia ? `gobernador:${r.provincia}` : (e.reparto[k] && cargoPara(ctx.estado, e.reparto[k]!, r[k]!)) || '');
  const nombre = (k: string) => (k === 'provincia' ? ctx.servicio<ServicioProvincias>('provincias').get(r.provincia!).nombre : per(ctx.estado)[r[k]!]?.nombre ?? r[k]!);
  return completarCon(x, (k, c) => (c ? cargo(k) : r[k]!), (k, c) => (c ? nombreDeCargo(ctx, cargo(k)) : nombre(k)));
}
/** For texts outside an effect. */
const leerTexto = (ctx: SimContext, e: Evento, r: Reparto, texto: string) => escribir(ctx, e, r, { texto }).texto;

// ---------------------------------------------------------------- it happens

/** The luck of what comes next is drawn now, so that the answer only has to write it down. */
const continuar = (ctx: Ctx, sigue: Continuacion[] | undefined, reparto: Reparto): Pendiente[] =>
  (sigue ?? []).filter((s) => s.azar === undefined || ctx.rngPropio.chance(s.azar)).map((s) => ({ evento: s.evento, dia: ctx.rngPropio.int(s.en_dias[0], s.en_dias[1]), reparto }));

function ocurrir(ctx: Ctx, e: Evento, reparto: Reparto): boolean {
  const causa = causaDe(e.id);
  const t = (x: string) => leerTexto(ctx, e, reparto, x);
  const titulo = t(e.titulo);
  const efectos: Effect[] = [
    { op: 'hecho', tipo: 'acontecimiento', etiquetas: [e.id, ...(reparto.provincia ? [reparto.provincia] : [])], actores: [...new Set(Object.entries(reparto).filter(([k]) => k !== 'provincia').map(([, v]) => v))], datos: { titulo }, importancia: e.noticia?.interes ?? 2 },
    ...escribir(ctx, e, reparto, e.efectos),
    ...continuar(ctx, e.sigue, reparto).map((p) => ({ op: 'continuar_evento', ...p })),
  ];
  if (e.opciones.length > 0) {
    efectos.push({
      op: 'decision', actor: reparto[e.decide]!, tipo: `evento:${e.id}`, titulo, descripcion: `${t(e.texto)}\n\nPor qué pasa: ${t(e.porque)}`,
      opciones: e.opciones.map((o) => ({
        id: o.id, texto: t(o.texto), aportes: o.aportes,
        efectos: [
          { op: 'hecho', tipo: 'respuesta_a_un_acontecimiento', etiquetas: [e.id, `${e.id}:${o.id}`], actores: [reparto[e.decide]!], datos: { titulo, opcion: t(o.texto) }, importancia: 1 },
          ...escribir(ctx, e, reparto, o.efectos),
          ...continuar(ctx, o.sigue, reparto).map((p) => ({ op: 'continuar_evento', ...p })),
        ],
      })),
      vence_en_dias: e.vence, por_defecto: e.por_defecto!,
    });
  }
  try {
    ctx.aplicar(efectos, causa);
  } catch (err) {
    // The world is not quite as the content expected (an office that no longer exists): it does not happen.
    if (!(err instanceof EffectError)) throw err;
    return false;
  }
  const c = ctx.propio.cuenta[e.id];
  ctx.propio.cuenta[e.id] = { veces: (c?.veces ?? 0) + 1, ultima: ctx.hoy };
  const n = e.noticia;
  ctx.emitir('eventos.ocurre', {
    evento: e.id, titulo, texto: t(e.texto), decide: e.opciones.length > 0 ? reparto[e.decide] : null,
    noticia: n ? { valencia: n.valencia, interes: n.interes, titulares: { a_favor: (n.a_favor ?? n.neutra).map(t), neutra: n.neutra.map(t), en_contra: (n.en_contra ?? n.neutra).map(t) } } : null,
  }, causa);
  return true;
}

const puede = (ctx: Ctx, e: Evento): boolean => {
  const c = ctx.propio.cuenta[e.id];
  if (c && (ctx.hoy - c.ultima < e.enfriamiento || (e.maximo !== undefined && c.veces >= e.maximo))) return false;
  return !e.condicion || ctx.evaluar(e.condicion);
};

function dia(ctx: Ctx): void {
  const s = ctx.propio;
  const historica = !!historicoDe(ctx.estado);
  if (historica && !s.epoca) return;
  const anio = anioHistorico(ctx.estado, ctx.hoy);
  const lista = catalogo(ctx).filter((e) => (historica ? !!e.historia && anio >= (e.historia.desde ?? -Infinity) && anio <= (e.historia.hasta ?? Infinity) : !e.historia));
  // What was left on its way comes whatever else is going on.
  const llegan = s.pendientes.filter((p) => p.dia <= ctx.hoy);
  if (llegan.length > 0) s.pendientes = s.pendientes.filter((p) => p.dia > ctx.hoy);
  for (const p of llegan) {
    const e = lista.find((x) => x.id === p.evento);
    const reparto = e && (!e.condicion || ctx.evaluar(e.condicion)) ? repartir(ctx, e, p.reparto) : null;
    if (e && reparto) ocurrir(ctx, e, reparto);
  }

  const pres = presidenteActual(ctx.estado);
  // The player's own events do not wait for the President's, nor touch their dice.
  const propios = lista.filter((e) => e.jugador && e.por_anio !== undefined && jugadorDe(ctx.estado, e.jugador));
  if (propios.length > 0) {
    const dados = ctx.rng('eventos.jugador');
    for (const e of propios) {
      if (!dados.chance(e.por_anio! / 365) || !puede(ctx, e)) continue;
      const reparto = repartir(ctx, e);
      if (reparto && ocurrir(ctx, e, reparto)) break;
    }
  }
  const tocan = lista.filter((e) => !e.jugador && e.por_anio !== undefined && ctx.rngPropio.chance(e.por_anio / 365));
  if (!pres || (s.ultimo !== null && ctx.hoy - s.ultimo < RITMO.separacion)) return;
  if (ctx.decisionesDe(pres).filter((d) => d.tipo.startsWith('evento:')).length >= RITMO.esperando) return;
  for (const e of tocan) {
    const reparto = puede(ctx, e) ? repartir(ctx, e) : null;
    if (reparto && ocurrir(ctx, e, reparto)) {
      s.ultimo = ctx.hoy;
      return;
    }
  }
}

export const sistemaEventos: SystemDef<EstadoEventos> = {
  id: 'eventos',
  version: 1,
  dependeDe: ['actores', 'partidos', 'provincias', 'ejecutivo', 'economia', 'fiscal', 'sectores', 'congreso', 'constitucion', 'justicia', 'sociedad', 'conflictos', 'carrera', 'campania', 'exterior', 'calendario', 'diplomacia', 'encuestas', 'poblacion', 'informacion', 'presupuesto'],
  contenido: [{ tipo: 'eventos.catalogo', archivo: 'eventos/', esquema: esquemaEventos }],
  tiposEfecto: [
    {
      op: 'continuar_evento',
      esquema: () => z.object({ op: z.literal('continuar_evento'), evento: z.string(), dia: z.number().int().min(1), reparto: z.record(z.string(), z.string()) }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        ev(rt.state).pendientes.push({ evento: e.evento as string, dia: rt.today + (e.dia as number), reparto: { ...(e.reparto as Reparto) } });
      },
    },
  ],
  suscripciones: {
    // `agendar` with `evento`: any system or content can leave one for later.
    'agenda.evento': (s, ctx) => {
      ev(ctx.estado).pendientes.push({ evento: (s.datos as { evento: string }).evento, dia: ctx.hoy, reparto: {} });
    },
  },
  estadoInicial: (_: { contenido: ContentBundle }) => ({ ultimo: null, cuenta: {}, pendientes: [], epoca: true }),
  procesos: [{ id: 'eventos.dia', fase: 'eventos', frecuencia: { tipo: 'diaria' }, ejecutar: dia }],
};

export * from './modelo';
