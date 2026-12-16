/**
 * Internal life of the parties (Etapa 5C5, PAR-01, D-047): cohesion that follows
 * how the factions get on with the leader, internal elections for the party's
 * leadership, and coalitions that break or grow. ⚠ Weights to be calibrated.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Actor } from '../../core/actors';
import type { Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { applyEffects, EffectError, type Effect, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessDef } from '../../core/system';
import { opinion, type EstadoActores } from '../actores/modelo';
import { afinidad, EJES } from '../comun/ideologia';
import { aliados, type EstadoPartidos, type Faccion, type Partido } from './index';

/** ⚠ A calibrar (D-047). */
export const VIDA_INTERNA = {
  /** Points of cohesion for each point of the factions' average opinion of the leader. */
  pesoOpinion: 0.3,
  /** Fraction of the distance to its target that cohesion moves each month. */
  inercia: 0.1,
  diasCampana: 60,
  /** Days between two internal elections of a party (⚠ each party's charter sets it). */
  diasEntreInternas: 730,
  /** Share of a faction that follows its own leader, when the leader is a candidate. */
  lealtad: 0.9,
  ruido: 0.04,
  /** How far the party's line moves towards the winning faction's. */
  giroIdeologico: 0.3,
  /** Internal weight the winning faction gains. */
  pesoGanado: 0.1,
  costoCohesion: 10,
} as const;

const part = (estado: GameState) => estado.partidos as EstadoPartidos;
const personajes = (estado: GameState) => (estado.actores as EstadoActores).personajes;

/** What a character thinks of another, with today's coalitions. */
export function opinionDe(estado: GameState, de: string, hacia: string, hoy: Day): number {
  if (de === hacia) return 100;
  const ps = personajes(estado);
  if (!ps[de] || !ps[hacia]) return 0;
  return opinion(estado.actores as EstadoActores, de, hacia, hoy, (p) => part(estado).partidos[p]?.coalicion ?? null);
}

/** The faction a character leads without leading the party, if any. */
export function faccionQueDesafia(estado: GameState, actor: string): { partido: Partido; faccion: Faccion } | null {
  for (const partido of Object.values(part(estado)?.partidos ?? {})) {
    const faccion = Object.values(partido.facciones).find((f) => f.lider === actor);
    if (faccion) return partido.lider === actor ? null : { partido, faccion };
  }
  return null;
}

/**
 * Share of the party that would vote for the challenger (0..1). Each faction
 * weighs what it weighs inside the party: the candidates' own factions follow
 * them; the others lean to whom their leader likes more, or to the closest
 * ideas if nobody leads them. Being better known helps.
 */
export function apoyoInterno(estado: GameState, partido: Partido, retador: string, hoy: Day): number {
  const ps = personajes(estado);
  const [a, b] = [ps[retador], ps[partido.lider]];
  if (!a || !b) return a ? 1 : 0;
  let total = 0;
  for (const f of Object.values(partido.facciones)) {
    let x: number;
    if (f.id === a.faccion && f.id !== b.faccion) x = VIDA_INTERNA.lealtad;
    else if (f.id === b.faccion && f.id !== a.faccion) x = 1 - VIDA_INTERNA.lealtad;
    else if (f.lider && ps[f.lider]) x = 0.5 + (opinionDe(estado, f.lider, retador, hoy) - opinionDe(estado, f.lider, partido.lider, hoy)) / 200;
    else x = 0.5 + 2 * (afinidad(f.ideologia, a.ideologia) - afinidad(f.ideologia, b.ideologia));
    total += f.peso * clamp(x, 0, 1);
  }
  return clamp(total + (a.notoriedad - b.notoriedad) / 400, 0, 1);
}

/** Where a party's cohesion tends to: its own character plus how its factions' leaders get on with the party's leader. */
export function cohesionObjetivo(estado: GameState, p: Partido, hoy: Day): number {
  const otras = Object.values(p.facciones).filter((f) => f.lider && f.lider !== p.lider && personajes(estado)[f.lider]);
  const clima = otras.reduce((s, f) => s + f.peso * opinionDe(estado, f.lider!, p.lider, hoy), 0);
  return clamp(p.cohesionBase + VIDA_INTERNA.pesoOpinion * clima, 0, 100);
}

const CAUSA_COHESION: Cause = { tipo: 'proceso', id: 'partidos.cohesion' };
const CAUSA_INTERNAS: Cause = { tipo: 'proceso', id: 'partidos.internas' };

export const PROCESOS_PARTIDOS: ProcessDef<EstadoPartidos>[] = [
  {
    id: 'partidos.cohesion',
    fase: 'instituciones',
    frecuencia: { tipo: 'mensual', dia: 1 },
    ejecutar(ctx) {
      for (const p of Object.values(ctx.propio.partidos)) {
        p.cohesion = Math.round((p.cohesion + VIDA_INTERNA.inercia * (cohesionObjetivo(ctx.estado, p, ctx.hoy) - p.cohesion)) * 10) / 10;
      }
      ctx.emitir('partidos.cohesion', {}, CAUSA_COHESION);
    },
  },
  {
    id: 'partidos.internas',
    fase: 'instituciones',
    frecuencia: { tipo: 'diaria' },
    ejecutar(ctx) {
      for (const p of Object.values(ctx.propio.partidos)) {
        if (!p.interna || ctx.hoy < p.interna.fecha) continue;
        const apoyo = clamp(apoyoInterno(ctx.estado, p, p.interna.retador, ctx.hoy) + ctx.rngPropio.normal(0, VIDA_INTERNA.ruido), 0, 1);
        ctx.aplicar([{ op: 'resolver_interna', partido: p.id, apoyo }], CAUSA_INTERNAS);
      }
    },
  },
];

// ---------------------------------------------------------------- actions

/** Any character can be a faction's leader, whatever office they hold. */
export const ROLES_DIRIGENTE = ['presidente', 'vicepresidente', 'jefe_gabinete', 'presidente_diputados', 'presidente_provisional_senado', 'ministro:*', 'gobernador:*', 'diputado:*', 'senador:*', 'lider:*'];

const partidoQueLidera = (estado: GameState, actor: Pick<Actor, 'id'>) => Object.values(part(estado)?.partidos ?? {}).find((p) => p.lider === actor.id) ?? null;
/** −1..1, as when offering a ministry: 0 at the distance between parties that can still understand each other. */
const cercania = (a: Partido, b: Partido) => clamp((afinidad(a.ideologia, b.ideologia) - 0.75) * 4, -1, 1);

export const ACCIONES_PARTIDOS: ActionDef<any>[] = [
  {
    id: 'partidos.disputar_conduccion',
    sistema: 'partidos',
    nombre: 'Disputar la conducción del partido en una interna',
    descripcion: 'El jefe de una facción desafía al líder del partido. A los 60 días votan los afiliados. Si gana, cambia la conducción y el partido gira hacia sus ideas.',
    roles: ROLES_DIRIGENTE,
    etiquetas: ['partidos'],
    parametros: z.object({}).strict(),
    disponible(ctx, actor) {
      const d = faccionQueDesafia(ctx.estado, actor.id);
      if (!d) return ['Solo puede hacerlo el jefe de una facción que no conduce el partido'];
      if (d.partido.interna) return ['Ya hay una interna convocada'];
      const ultima = d.partido.ultimaInterna;
      return ultima !== null && ctx.hoy < ultima + VIDA_INTERNA.diasEntreInternas ? ['El partido votó a sus autoridades hace menos de dos años'] : [];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['partidos'] }),
    ejecutar: (ctx, actor) => [{ op: 'convocar_interna', partido: faccionQueDesafia(ctx.estado, actor.id)!.partido.id, retador: actor.id, fecha: ctx.hoy + VIDA_INTERNA.diasCampana }],
    ia: {
      candidatos(ctx, actor) {
        const d = faccionQueDesafia(ctx.estado, actor.id);
        if (!d) return [];
        // Nobody calls an election they expect to lose badly.
        const ventaja = apoyoInterno(ctx.estado, d.partido, actor.id, ctx.hoy) - 0.5;
        if (ventaja < -0.05) return [];
        return [{ params: {}, aportes: { liderazgo_partido: clamp(0.3 + 3 * ventaja, 0, 1), ascenso: 0.3, estabilidad: -0.4, imagen: 0.1 } }];
      },
    },
  },
  {
    id: 'partidos.salir_de_coalicion',
    sistema: 'partidos',
    nombre: 'Romper con la coalición',
    descripcion: 'El líder de un partido lo saca de su coalición. Si integraba el oficialismo, el Gobierno pierde esos votos como propios.',
    roles: ['lider:*'],
    etiquetas: ['partidos'],
    parametros: z.object({}).strict(),
    disponible(ctx, actor) {
      const p = partidoQueLidera(ctx.estado, actor);
      return p?.coalicion ? [] : ['Su partido no integra ninguna coalición'];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['partidos'] }),
    ejecutar: (ctx, actor) => [{ op: 'salir_coalicion', partido: partidoQueLidera(ctx.estado, actor)!.id }],
    ia: {
      candidatos(ctx, actor) {
        const p = partidoQueLidera(ctx.estado, actor);
        if (!p?.coalicion) return [];
        const otros = aliados(part(ctx.estado), p.id).filter((x) => x !== p.id).map((x) => part(ctx.estado).partidos[x]!.lider);
        const clima = otros.reduce((s, x) => s + opinionDe(ctx.estado, actor.id, x, ctx.hoy), 0) / Math.max(1, otros.length);
        if (clima > -15) return [];
        return [{ params: {}, aportes: { ideologia: clamp(-clima / 60, 0, 1), liderazgo_partido: 0.2, reeleccion: -0.1, estabilidad: -0.4, imagen: 0.2 } }];
      },
    },
  },
  {
    id: 'partidos.invitar_a_coalicion',
    sistema: 'partidos',
    nombre: 'Invitar a otro partido a la coalición',
    descripcion: 'El líder del otro partido decide según sus ideas, su relación con quien invita y lo que gana. Un aliado vota como parte del mismo campo político.',
    roles: ['lider:*'],
    etiquetas: ['partidos', 'negociacion'],
    parametros: z.object({ partido: z.string() }).strict(),
    disponible(ctx, actor, p: { partido: string }) {
      const mio = partidoQueLidera(ctx.estado, actor);
      const otro = part(ctx.estado).partidos[p.partido];
      if (!mio) return ['Solo el líder de un partido puede invitar a otro'];
      if (!otro || otro.id === mio.id) return [`Partido inexistente o propio: "${p.partido}"`];
      const motivos: string[] = [];
      if (otro.coalicion) motivos.push(`${otro.nombre} ya integra una coalición`);
      if (ctx.estado.nucleo.decisiones.some((d) => d.tipo === `coalicion:${mio.id}:${otro.id}`)) motivos.push('Ya hay una invitación pendiente');
      return motivos;
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['partidos'] }),
    ejecutar(ctx, actor, p: { partido: string }) {
      const mio = partidoQueLidera(ctx.estado, actor)!;
      const otro = part(ctx.estado).partidos[p.partido]!;
      const cerca = cercania(otro, mio);
      const gobierna = Object.values(ctx.estado.nucleo.actores).some((a) => a.roles.includes('presidente') && personajes(ctx.estado)[a.id]?.partido === mio.id);
      return [
        {
          op: 'decision',
          actor: otro.lider,
          tipo: `coalicion:${mio.id}:${otro.id}`,
          titulo: `${mio.nombre} invita a ${otro.nombre} a formar una coalición`,
          opciones: [
            {
              id: 'aceptar',
              texto: 'Sumarse',
              efectos: [{ op: 'unir_coalicion', partido: otro.id, con: mio.id }],
              aportes: { ideologia: cerca, reeleccion: 0.5 * (opinionDe(ctx.estado, otro.lider, actor.id, ctx.hoy) / 100), ascenso: gobierna ? 0.3 : 0, liderazgo_partido: -0.3 },
            },
            { id: 'rechazar', texto: 'Seguir por separado', efectos: [], aportes: { ideologia: -cerca } },
          ],
          vence_en_dias: 10,
          por_defecto: 'rechazar',
        },
      ];
    },
  },
];

// ---------------------------------------------------------------- effects

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };

export const TIPOS_EFECTO_PARTIDOS: TipoEfecto[] = [
  {
    op: 'convocar_interna',
    esquema: () => z.object({ op: z.literal('convocar_interna'), partido: z.string(), retador: z.string(), fecha: z.number().int() }).strict(),
    verificar(e, rt) {
      const p = part(rt.state).partidos[e.partido as string];
      if (!p || p.interna) throw new EffectError(`convocar_interna: "${String(e.partido)}" no existe o ya tiene una interna convocada`);
    },
    aplicar(e, causa, rt) {
      const p = part(rt.state).partidos[e.partido as string]!;
      p.interna = { retador: e.retador as string, fecha: e.fecha as number };
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'interna_convocada', etiquetas: [p.id], actores: [p.interna.retador, p.lider], datos: { partido: p.id }, importancia: 3, causa,
      });
      rt.bus.emit({ nombre: 'partidos.interna', datos: { partido: p.id, retador: p.interna.retador, lider: p.lider, fecha: p.interna.fecha }, dia: rt.today, causa });
    },
  },
  {
    op: 'resolver_interna',
    esquema: () => z.object({ op: z.literal('resolver_interna'), partido: z.string(), apoyo: z.number().min(0).max(1) }).strict(),
    verificar(e, rt) {
      if (!part(rt.state).partidos[e.partido as string]?.interna) throw new EffectError(`resolver_interna: no hay una interna en "${String(e.partido)}"`);
    },
    aplicar(e, causa, rt) {
      const p = part(rt.state).partidos[e.partido as string]!;
      const ps = personajes(rt.state);
      const { retador } = p.interna!;
      const anterior = p.lider;
      const apoyo = e.apoyo as number;
      p.interna = null;
      p.ultimaInterna = rt.today;
      // A challenger who left politics or the party is no longer a candidate.
      const compite = !!ps[retador]?.activo && ps[retador]!.partido === p.id;
      const gana = compite && apoyo > 0.5;
      const ganador = gana ? retador : anterior;
      const perdedor = gana ? anterior : retador;
      const efectos: Effect[] = [];
      const propia = ps[ganador]?.faccion ? p.facciones[ps[ganador]!.faccion!] : undefined;
      if (gana) {
        p.lider = retador;
        efectos.push({ op: 'roles', actor: anterior, quitar: [`lider:${p.id}`] }, { op: 'roles', actor: retador, agregar: [`lider:${p.id}`] });
        if (propia) for (const eje of EJES) p.ideologia[eje] = Math.round(p.ideologia[eje] + VIDA_INTERNA.giroIdeologico * (propia.ideologia[eje] - p.ideologia[eje]));
      }
      if (propia) {
        const resto = 1 - propia.peso;
        const nuevo = Math.min(1, propia.peso + Math.min(VIDA_INTERNA.pesoGanado, resto / 2));
        for (const f of Object.values(p.facciones)) if (f !== propia && resto > 0) f.peso = (f.peso / resto) * (1 - nuevo);
        propia.peso = nuevo;
      }
      p.cohesion = clamp(p.cohesion - VIDA_INTERNA.costoCohesion, 0, 100);
      if (compite) efectos.push({ op: 'relacion', de: perdedor, hacia: ganador, valor: -20, texto: 'Le ganó la interna', dias: 730 });
      applyEffects(rt, efectos, causa, 'partidos');
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'interna_resuelta', etiquetas: [p.id, gana ? 'cambia_conduccion' : 'conduccion_ratificada'], actores: [ganador, perdedor],
        datos: { partido: p.id, ganador, porcentaje: Math.round((gana ? apoyo : 1 - apoyo) * 1000) / 10 }, importancia: gana ? 4 : 3, causa,
      });
      rt.bus.emit({ nombre: 'partidos.internaResuelta', datos: { partido: p.id, ganador, perdedor, cambio: gana, porcentaje: Math.round((gana ? apoyo : 1 - apoyo) * 1000) / 10 }, dia: rt.today, causa });
    },
  },
  {
    op: 'salir_coalicion',
    esquema: () => z.object({ op: z.literal('salir_coalicion'), partido: z.string() }).strict(),
    verificar(e, rt) {
      if (!part(rt.state).partidos[e.partido as string]?.coalicion) throw new EffectError(`salir_coalicion: "${String(e.partido)}" no integra una coalición`);
    },
    aplicar(e, causa, rt) {
      const est = part(rt.state);
      const p = est.partidos[e.partido as string]!;
      const c = est.coaliciones[p.coalicion!]!;
      c.partidos = c.partidos.filter((x) => x !== p.id);
      p.coalicion = null;
      const efectos: Effect[] = c.partidos.map((x) => ({ op: 'relacion', de: est.partidos[x]!.lider, hacia: p.lider, valor: -30, texto: 'Rompió la coalición', dias: 730 }));
      // A coalition of one is not a coalition.
      if (c.partidos.length < 2) {
        for (const x of c.partidos) est.partidos[x]!.coalicion = null;
        delete est.coaliciones[c.id];
      }
      applyEffects(rt, efectos, causa, 'partidos');
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'ruptura_coalicion', etiquetas: [p.id, c.id], actores: [p.lider], datos: { partido: p.id, coalicion: c.nombre }, importancia: 4, causa });
      rt.bus.emit({ nombre: 'partidos.coalicion', datos: { partido: p.id, coalicion: c.nombre, cambio: 'sale' }, dia: rt.today, causa });
    },
  },
  {
    op: 'unir_coalicion',
    esquema: () => z.object({ op: z.literal('unir_coalicion'), partido: z.string(), con: z.string() }).strict(),
    verificar(e, rt) {
      const est = part(rt.state);
      if (!est.partidos[e.partido as string] || !est.partidos[e.con as string]) throw new EffectError('unir_coalicion: partido inexistente');
      if (est.partidos[e.partido as string]!.coalicion) throw new EffectError(`unir_coalicion: "${String(e.partido)}" ya integra una coalición`);
    },
    aplicar(e, causa, rt) {
      const est = part(rt.state);
      const p = est.partidos[e.partido as string]!;
      const con = est.partidos[e.con as string]!;
      if (!con.coalicion) {
        const id = rt.nextId('coalicion');
        est.coaliciones[id] = { id, nombre: `Frente ${con.sigla}–${p.sigla}`, partidos: [con.id] };
        con.coalicion = id;
      }
      const c = est.coaliciones[con.coalicion]!;
      c.partidos.push(p.id);
      p.coalicion = c.id;
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'nueva_coalicion', etiquetas: [p.id, c.id], actores: [p.lider, con.lider], datos: { partido: p.id, coalicion: c.nombre }, importancia: 4, causa });
      rt.bus.emit({ nombre: 'partidos.coalicion', datos: { partido: p.id, coalicion: c.nombre, cambio: 'entra' }, dia: rt.today, causa });
    },
  },
];
