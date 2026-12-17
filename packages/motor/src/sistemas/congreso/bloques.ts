/**
 * Blocs that split and come back together (Etapa 5C5, D-047). A faction at odds
 * with its party's leader can form its own bloc: the party stays one, but in
 * Congress those seats follow the faction's leader and ideas, and no longer
 * count as part of the party's political camp.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { clamp } from '../../core/dmath';
import { applyEffects, EffectError, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { SignalHandler } from '../../core/system';
import type { EstadoActores } from '../actores/modelo';
import type { Ideologia } from '../comun/ideologia';
import { aliados, type EstadoPartidos } from '../partidos';
import { faccionQueDesafia, opinionDe, ROLES_DIRIGENTE } from '../partidos/dinamica';
import { calcularResumen, type Banca, type Bloque, type EstadoCongreso } from './index';

const cong = (estado: GameState) => estado.congreso as EstadoCongreso;
const part = (estado: GameState) => estado.partidos as EstadoPartidos;
const personajes = (estado: GameState) => (estado.actores as EstadoActores).personajes;

/** Who leads a bloc and which ideas it votes with: its party's, or its faction's if it split. */
export function conduccion(estado: GameState, b: Bloque): { ideologia: Ideologia; lider: string } | null {
  const partido = part(estado).partidos[b.partido];
  if (!partido) return null;
  const f = b.faccion ? partido.facciones[b.faccion] : undefined;
  return f?.lider ? { ideologia: f.ideologia, lider: f.lider } : { ideologia: partido.ideologia, lider: partido.lider };
}

/** Whether a bloc belongs to a character's political camp: their party and its allies, except the blocs that split from them. */
export function enSuCampo(estado: GameState, b: Bloque, personaje: string | null): boolean {
  const p = personaje ? personajes(estado)[personaje] : undefined;
  if (!p?.partido) return false;
  return b.faccion ? p.faccion === b.faccion : aliados(part(estado), p.partido).includes(b.partido);
}

/** Whether a bloc shares an interbloc with the author's own: allies in Congress, not in the Government (D-093). */
export function conAcuerdo(estado: GameState, b: Bloque, autor: string): boolean {
  const est = cong(estado);
  return b.interbloque !== null && Object.values(est.bloques).some((x) => x.interbloque === b.interbloque && enSuCampo(estado, x, autor));
}

/** The seats a faction takes when it splits: its key legislators, and as many of the others as its internal weight gives. */
export function repartoDeFaccion(todas: Banca[], partido: string, peso: number, esSuya: (titular: string) => boolean): string[] {
  const out: string[] = [];
  for (const camara of ['diputados', 'senado'] as const) {
    const bancas = todas.filter((b) => b.camara === camara && b.bloque === partido).sort((a, b) => a.id.localeCompare(b.id));
    const claves = bancas.filter((b) => b.titular && esSuya(b.titular));
    const anonimas = bancas.filter((b) => !b.titular);
    const n = clamp(Math.round(peso * bancas.length) - claves.length, 0, anonimas.length);
    // Spread evenly over the districts (seats are ordered by district), not all from the same one.
    for (let i = 0; i < n; i++) claves.push(anonimas[Math.floor((i * anonimas.length) / n)]!);
    out.push(...claves.map((b) => b.id));
  }
  return out;
}

export const bancasDeFaccion = (estado: GameState, partido: string, faccion: string): string[] =>
  repartoDeFaccion(Object.values(cong(estado).bancas), partido, part(estado).partidos[partido]!.facciones[faccion]!.peso, (id) => personajes(estado)[id]?.faccion === faccion);

const bloqueDisidente = (estado: GameState, faccion: string) => Object.values(cong(estado).bloques).find((b) => b.faccion === faccion);

export const ACCIONES_BLOQUES: ActionDef<any>[] = [
  {
    id: 'congreso.romper_bloque',
    sistema: 'congreso',
    nombre: 'Romper el bloque y formar uno propio',
    descripcion: 'El jefe de una facción se lleva a sus legisladores a un bloque aparte. Siguen en el partido, pero votan según su conducción.',
    roles: ROLES_DIRIGENTE,
    etiquetas: ['congreso', 'partidos'],
    parametros: z.object({}).strict(),
    disponible(ctx, actor) {
      const d = faccionQueDesafia(ctx.estado, actor.id);
      if (!d) return ['Solo puede hacerlo el jefe de una facción que no conduce el partido'];
      if (actor.roles.includes('presidente')) return ['El presidente no puede romper el bloque de su propio partido'];
      if (bloqueDisidente(ctx.estado, d.faccion.id)) return ['Su facción ya tiene bloque propio'];
      return bancasDeFaccion(ctx.estado, d.partido.id, d.faccion.id).length === 0 ? ['Su facción no tiene legisladores'] : [];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['congreso'] }),
    ejecutar(ctx, actor) {
      const d = faccionQueDesafia(ctx.estado, actor.id)!;
      return [{ op: 'romper_bloque', partido: d.partido.id, faccion: d.faccion.id }];
    },
    ia: {
      candidatos(ctx, actor) {
        const d = faccionQueDesafia(ctx.estado, actor.id);
        // With an internal election called, the fight is settled there.
        if (!d || d.partido.interna) return [];
        const op = opinionDe(ctx.estado, actor.id, d.partido.lider, ctx.hoy);
        if (op > -15) return [];
        return [{ params: {}, aportes: { liderazgo_partido: clamp(-op / 50, 0, 1), ideologia: clamp(-op / 100, 0, 1), estabilidad: -0.5, reeleccion: -0.1 } }];
      },
    },
  },
  {
    id: 'congreso.reunificar_bloque',
    sistema: 'congreso',
    nombre: 'Volver al bloque del partido',
    descripcion: 'El jefe del bloque disidente ofrece volver. Decide el líder del partido.',
    roles: ROLES_DIRIGENTE,
    etiquetas: ['congreso', 'partidos'],
    parametros: z.object({}).strict(),
    disponible(ctx, actor) {
      const d = faccionQueDesafia(ctx.estado, actor.id);
      if (!d || !bloqueDisidente(ctx.estado, d.faccion.id)) return ['Su facción no tiene un bloque aparte'];
      return ctx.estado.nucleo.decisiones.some((x) => x.tipo === `reunificar:${d.faccion.id}`) ? ['Ya hay un ofrecimiento pendiente'] : [];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['congreso'] }),
    ejecutar(ctx, actor) {
      const d = faccionQueDesafia(ctx.estado, actor.id)!;
      const op = opinionDe(ctx.estado, d.partido.lider, actor.id, ctx.hoy) / 100;
      return [
        {
          op: 'decision',
          actor: d.partido.lider,
          tipo: `reunificar:${d.faccion.id}`,
          titulo: `${d.faccion.nombre} ofrece volver al bloque`,
          opciones: [
            {
              id: 'aceptar', texto: 'Reunificar el bloque', efectos: [{ op: 'reunificar_bloque', faccion: d.faccion.id }],
              aportes: { liderazgo_partido: 0.6, estabilidad: 0.3, reeleccion: 0.5 * op },
            },
            { id: 'rechazar', texto: 'Que sigan afuera', efectos: [], aportes: { liderazgo_partido: -0.2 } },
          ],
          vence_en_dias: 10,
          por_defecto: 'rechazar',
        },
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        const d = faccionQueDesafia(ctx.estado, actor.id);
        if (!d || opinionDe(ctx.estado, actor.id, d.partido.lider, ctx.hoy) < 0) return [];
        return [{ params: {}, aportes: { liderazgo_partido: 0.4, estabilidad: 0.4, reeleccion: 0.2 } }];
      },
    },
  },
];

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };

function reunir(estado: GameState, faccion: string): Bloque | null {
  const est = cong(estado);
  const bloque = bloqueDisidente(estado, faccion);
  if (!bloque) return null;
  for (const b of Object.values(est.bancas)) if (b.bloque === bloque.id) b.bloque = bloque.partido;
  delete est.bloques[bloque.id];
  est.resumen = calcularResumen(est);
  return bloque;
}

export const TIPOS_EFECTO_BLOQUES: TipoEfecto[] = [
  {
    op: 'romper_bloque',
    esquema: () => z.object({ op: z.literal('romper_bloque'), partido: z.string(), faccion: z.string() }).strict(),
    verificar(e, rt) {
      if (!part(rt.state).partidos[e.partido as string]?.facciones[e.faccion as string]) throw new EffectError(`romper_bloque: facción inexistente "${String(e.faccion)}"`);
      if (bloqueDisidente(rt.state, e.faccion as string)) throw new EffectError(`romper_bloque: "${String(e.faccion)}" ya tiene bloque propio`);
    },
    aplicar(e, causa, rt) {
      const est = cong(rt.state);
      const partido = part(rt.state).partidos[e.partido as string]!;
      const f = partido.facciones[e.faccion as string]!;
      const ids = bancasDeFaccion(rt.state, partido.id, f.id);
      est.bloques[f.id] = { id: f.id, nombre: `Bloque ${f.nombre}`, partido: partido.id, interbloque: null, faccion: f.id };
      for (const id of ids) est.bancas[id]!.bloque = f.id;
      est.resumen = calcularResumen(est);
      const n = { diputados: 0, senado: 0 };
      for (const id of ids) n[est.bancas[id]!.camara]++;
      if (f.lider && f.lider !== partido.lider) {
        applyEffects(rt, [{ op: 'relacion', de: partido.lider, hacia: f.lider, valor: -30, texto: 'Rompió el bloque', dias: 730 }], causa, 'congreso');
      }
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'ruptura_bloque', etiquetas: [partido.id, f.id], actores: f.lider ? [f.lider, partido.lider] : [partido.lider],
        datos: { partido: partido.id, bloque: f.nombre, ...n }, importancia: 4, causa,
      });
      rt.bus.emit({ nombre: 'congreso.rupturaBloque', datos: { partido: partido.id, nombrePartido: partido.nombre, bloque: f.nombre, ...n }, dia: rt.today, causa });
    },
  },
  {
    op: 'reunificar_bloque',
    esquema: () => z.object({ op: z.literal('reunificar_bloque'), faccion: z.string() }).strict(),
    verificar() {},
    aplicar(e, causa, rt) {
      const bloque = reunir(rt.state, e.faccion as string);
      if (!bloque) return; // it had already come back
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'reunificacion_bloque', etiquetas: [bloque.partido, bloque.id], actores: [], datos: { bloque: bloque.nombre }, importancia: 3, causa });
      rt.bus.emit({ nombre: 'congreso.reunificacionBloque', datos: { partido: bloque.partido, bloque: bloque.nombre }, dia: rt.today, causa });
    },
  },
];

/** The party the President belongs to and its allies, as they are today. */
export const alCambiarElOficialismo: SignalHandler = (_s, ctx) => {
  const est = cong(ctx.estado);
  const pres = Object.values(ctx.estado.nucleo.actores).find((a) => a.roles.includes('presidente'))?.id;
  const partido = pres ? personajes(ctx.estado)[pres]?.partido : null;
  est.oficialismo = partido ? [...aliados(part(ctx.estado), partido)] : [];
  est.resumen = calcularResumen(est);
};

/** A dissident who wins the party's leadership brings their bloc back: now they lead the whole. */
export const alResolverInterna: SignalHandler = (s, ctx) => {
  const d = s.datos as { ganador: string; cambio: boolean };
  const faccion = personajes(ctx.estado)[d.ganador]?.faccion;
  if (d.cambio && faccion && bloqueDisidente(ctx.estado, faccion)) {
    ctx.aplicar([{ op: 'reunificar_bloque', faccion }], { tipo: 'senal', id: 'partidos.internaResuelta', ...(s.causa ? { origen: s.causa } : {}) });
  }
};
