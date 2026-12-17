/**
 * Provincial autonomy (FED-03, FED-05): federal intervention as state, the
 * governors' own actions (taken by their AI through the common pipeline) and
 * an alignment that follows the governor's relationship with the president.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Actor } from '../../core/actors';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { applyEffects, EffectError, type Effect, type EffectTypeDef, type RolesEffect } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessDef, SimContext } from '../../core/system';
import { opinion, type EstadoActores } from '../actores/modelo';
import type { EstadoPartidos } from '../partidos';
import type { EstadoProvincias } from './index';

export const provinciaDeGobernador = (actor: Actor): string | undefined =>
  actor.roles.find((r) => r.startsWith('gobernador:'))?.split(':')[1];

export function presidenteActual(estado: GameState): string | null {
  return Object.values(estado.nucleo.actores).find((a) => a.roles.includes('presidente'))?.id ?? null;
}

export function opinionEntre(estado: GameState, de: string, hacia: string, hoy: number): number {
  const actores = estado.actores as EstadoActores;
  if (!actores.personajes[de] || !actores.personajes[hacia]) return 0;
  const partidos = estado.partidos as EstadoPartidos | undefined;
  return opinion(actores, de, hacia, hoy, (p) => partidos?.partidos[p]?.coalicion ?? null);
}

const prov = (estado: GameState) => estado.provincias as EstadoProvincias;

/** Offices only one person can hold and that cannot be combined with governing a province. */
const CARGO_EXCLUSIVO = /^(presidente|vicepresidente|gobernador:.+|interventor:.+|jefe_gabinete|ministro:.+)$/;

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };

export const TIPOS_EFECTO_PROVINCIAS: TipoEfecto[] = [
  {
    // CN art. 6: the federal government takes over the province's government.
    op: 'intervenir_provincia',
    esquema: () => z.object({ op: z.literal('intervenir_provincia'), provincia: z.string(), interventor: z.string(), norma: z.string() }).strict(),
    verificar(e, rt) {
      const j = prov(rt.state).jurisdicciones[e.provincia as string];
      if (!j) throw new EffectError(`intervenir_provincia: jurisdicción inexistente "${String(e.provincia)}"`);
      if (j.intervencion) throw new EffectError(`intervenir_provincia: ${String(e.provincia)} ya está intervenida`);
      if (!rt.state.nucleo.actores[e.interventor as string]) throw new EffectError(`intervenir_provincia: interventor inexistente "${String(e.interventor)}"`);
    },
    aplicar(e, causa, rt) {
      const id = e.provincia as string;
      const j = prov(rt.state).jurisdicciones[id]!;
      const desplazado = j.gobernador;
      j.intervencion = {
        interventor: e.interventor as string,
        desde: rt.today,
        norma: e.norma as string,
        gobernadorDesplazado: desplazado,
        partidoDesplazado: j.partido,
        alineamientoPrevio: j.alineamiento,
      };
      j.gobernador = null;
      j.alineamiento = 100;
      const roles: RolesEffect[] = [{ op: 'roles', actor: e.interventor as string, agregar: [`interventor:${id}`] }];
      if (desplazado && rt.state.nucleo.actores[desplazado]?.roles.includes(`gobernador:${id}`)) {
        roles.push({ op: 'roles', actor: desplazado, quitar: [`gobernador:${id}`] });
      }
      applyEffects(rt, roles, causa, 'provincias');
    },
  },
  {
    // Whoever was elected, or the deputy governor, takes office (7D). An intervention ends when the new authorities do.
    op: 'asumir_gobernacion',
    esquema: () => z.object({ op: z.literal('asumir_gobernacion'), provincia: z.string(), personaje: z.string(), partido: z.string().nullable() }).strict(),
    verificar(e, rt) {
      if (!prov(rt.state).jurisdicciones[e.provincia as string]) throw new EffectError(`asumir_gobernacion: jurisdicción inexistente "${String(e.provincia)}"`);
      if (!rt.state.nucleo.actores[e.personaje as string]) throw new EffectError(`asumir_gobernacion: personaje inexistente "${String(e.personaje)}"`);
    },
    aplicar(e, causa, rt) {
      const id = e.provincia as string;
      const nuevo = e.personaje as string;
      const j = prov(rt.state).jurisdicciones[id]!;
      const anterior = j.gobernador;
      const interventor = j.intervencion?.interventor;
      const rol = `gobernador:${id}`;
      const efectos: Effect[] = [];
      if (interventor && rt.state.nucleo.actores[interventor]?.roles.includes(`interventor:${id}`)) efectos.push({ op: 'roles', actor: interventor, quitar: [`interventor:${id}`] });
      if (anterior !== nuevo) {
        if (anterior && rt.state.nucleo.actores[anterior]?.roles.includes(rol)) efectos.push({ op: 'roles', actor: anterior, quitar: [rol] });
        // A governor cannot keep a seat in Congress (CN art. 73).
        const deja = rt.state.nucleo.actores[nuevo]!.roles.filter((r) => /^(diputado|senador):/.test(r) || r === 'presidente_diputados' || r === 'presidente_provisional_senado');
        efectos.push({ op: 'roles', actor: nuevo, agregar: [rol], quitar: deja });
        if (deja.length > 0) efectos.push({ op: 'senal', nombre: 'ejecutivo.dejoLaBanca', datos: { personaje: nuevo } });
      }
      const pres = presidenteActual(rt.state);
      j.gobernador = nuevo;
      j.partido = e.partido as string | null;
      j.intervencion = null;
      if (anterior !== nuevo && pres) j.alineamiento = clamp(Math.round(opinionEntre(rt.state, nuevo, pres, rt.today)), -100, 100);
      applyEffects(rt, [...efectos, { op: 'hecho', tipo: 'asume_gobernador', etiquetas: [id], actores: [nuevo, ...(anterior && anterior !== nuevo ? [anterior] : [])], datos: { partido: e.partido }, importancia: 3 }], causa, 'provincias');
    },
  },
  {
    // End of the intervention: the displaced authorities are restored.
    op: 'restituir_provincia',
    esquema: () => z.object({ op: z.literal('restituir_provincia'), provincia: z.string() }).strict(),
    verificar(e, rt) {
      const j = prov(rt.state).jurisdicciones[e.provincia as string];
      if (!j?.intervencion) throw new EffectError(`restituir_provincia: ${String(e.provincia)} no está intervenida`);
    },
    aplicar(e, causa, rt) {
      const id = e.provincia as string;
      const j = prov(rt.state).jurisdicciones[id]!;
      const iv = j.intervencion!;
      const efectos: RolesEffect[] = [];
      if (rt.state.nucleo.actores[iv.interventor]?.roles.includes(`interventor:${id}`)) {
        efectos.push({ op: 'roles', actor: iv.interventor, quitar: [`interventor:${id}`] });
      }
      const desplazado = iv.gobernadorDesplazado ? rt.state.nucleo.actores[iv.gobernadorDesplazado] : undefined;
      // Someone who took another exclusive office meanwhile cannot also govern the province.
      const ocupado = desplazado?.roles.some((r) => CARGO_EXCLUSIVO.test(r)) ?? false;
      if (desplazado && !ocupado) {
        efectos.push({ op: 'roles', actor: desplazado.id, agregar: [`gobernador:${id}`] });
        j.gobernador = desplazado.id;
        j.partido = iv.partidoDesplazado;
      } else {
        j.gobernador = null;
        j.partido = null;
        rt.history.add({
          id: rt.nextId('hecho'),
          dia: rt.today,
          tipo: 'provincia_sin_gobernador',
          etiquetas: [id],
          actores: desplazado ? [desplazado.id] : [],
          datos: { motivo: desplazado ? 'el gobernador desplazado ocupa otro cargo' : 'no hay gobernador desplazado para restituir' },
          importancia: 3,
          causa,
        });
      }
      j.alineamiento = clamp(iv.alineamientoPrevio - 20, -100, 100);
      j.intervencion = null;
      applyEffects(rt, efectos, causa, 'provincias');
    },
  },
];

/** Public gestures (complaint or support) share one cooldown: a governor does not flip-flop every week. */
function noRepetido(ctx: SimContext, actor: Actor, dias: number): string[] {
  return ctx.historial.count({ tipo: 'accion', etiqueta: 'gesto_provincial', actor: actor.id, desde: ctx.hoy - dias + 1 }) > 0
    ? [`Ya hizo un gesto público en los últimos ${dias} días`]
    : [];
}

export const DIAS_ENTRE_GESTOS = 45;

export const ACCIONES_GOBERNADORES: ActionDef<Record<string, never>>[] = [
  {
    id: 'provincias.reclamo_publico',
    sistema: 'provincias',
    nombre: 'Reclamo público a la Nación',
    descripcion: 'El gobernador sale a reclamar fondos y obras ante los medios. Presiona, pero tensa la relación.',
    roles: ['gobernador:*'],
    etiquetas: ['gesto_provincial'],
    parametros: z.object({}).strict() as unknown as z.ZodType<Record<string, never>>,
    disponible: (ctx, actor) => [
      ...(presidenteActual(ctx.estado) ? [] : ['No hay presidente en funciones']),
      ...noRepetido(ctx, actor, DIAS_ENTRE_GESTOS),
    ],
    ejecutar(ctx, actor) {
      const p = provinciaDeGobernador(actor) as string;
      const pres = presidenteActual(ctx.estado) as string;
      return [
        { op: 'sumar', ruta: `provincias.jurisdicciones.${p}.alineamiento`, valor: -8 },
        { op: 'relacion', de: actor.id, hacia: pres, valor: -10, texto: 'Tuvo que salir a reclamar públicamente', dias: 120 },
        { op: 'relacion', de: pres, hacia: actor.id, valor: -5, texto: 'Lo criticó en los medios', dias: 120 },
        { op: 'hecho', tipo: 'reclamo_provincial', etiquetas: [p], actores: [actor.id, pres], importancia: 2 },
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        const pres = presidenteActual(ctx.estado);
        if (!pres) return [];
        const op = opinionEntre(ctx.estado, actor.id, pres, ctx.hoy);
        // Only an annoyed governor considers going public against the Nation.
        if (op >= 0) return [];
        // A province in financial imbalance (sistema fiscal, Etapa 4B) has more to gain from pressing for funds.
        const p = provinciaDeGobernador(actor) as string;
        const fiscal = ctx.estado.fiscal as { provincias?: Record<string, { desequilibrio: boolean }> } | undefined;
        const urgencia = fiscal?.provincias?.[p]?.desequilibrio ? 0.3 : 0;
        return [{ params: {}, aportes: { fondos_provincia: 0.3 + urgencia, imagen: 0.3, estabilidad: -0.3, ideologia: op < -15 ? 0.3 : 0 } }];
      },
    },
  },
  {
    id: 'provincias.gesto_de_apoyo',
    sistema: 'provincias',
    nombre: 'Gesto de apoyo al Gobierno nacional',
    descripcion: 'El gobernador acompaña públicamente una medida o una foto con el presidente, esperando reciprocidad.',
    roles: ['gobernador:*'],
    etiquetas: ['gesto_provincial'],
    parametros: z.object({}).strict() as unknown as z.ZodType<Record<string, never>>,
    disponible: (ctx, actor) => [
      ...(presidenteActual(ctx.estado) ? [] : ['No hay presidente en funciones']),
      ...noRepetido(ctx, actor, DIAS_ENTRE_GESTOS),
    ],
    ejecutar(ctx, actor) {
      const p = provinciaDeGobernador(actor) as string;
      const pres = presidenteActual(ctx.estado) as string;
      return [
        { op: 'sumar', ruta: `provincias.jurisdicciones.${p}.alineamiento`, valor: 6 },
        { op: 'relacion', de: pres, hacia: actor.id, valor: 10, texto: 'Lo acompañó públicamente', dias: 120 },
        { op: 'hecho', tipo: 'apoyo_provincial', etiquetas: [p], actores: [actor.id, pres], importancia: 1 },
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        const pres = presidenteActual(ctx.estado);
        if (!pres) return [];
        const op = opinionEntre(ctx.estado, actor.id, pres, ctx.hoy);
        // Only a governor on good terms considers a public gesture of support.
        if (op <= 5) return [];
        return [{ params: {}, aportes: { fondos_provincia: 0.3, estabilidad: 0.3, imagen: -0.1 } }];
      },
    },
  },
];

const CAUSA_ALINEAMIENTO: Cause = { tipo: 'proceso', id: 'provincias.alineamiento' };
/** Monthly share of the gap between alignment and the governor's opinion of the president that closes. */
export const DERIVA_ALINEAMIENTO = 0.15;

export const PROCESOS_PROVINCIAS: ProcessDef<EstadoProvincias>[] = [
  {
    // Alignment follows the governor's relationship with the president (monthly).
    id: 'provincias.alineamiento',
    fase: 'provincias',
    frecuencia: { tipo: 'mensual', dia: 1 },
    ejecutar(ctx) {
      const pres = presidenteActual(ctx.estado);
      if (!pres) return;
      for (const [id, j] of Object.entries(ctx.propio.jurisdicciones)) {
        if (j.intervencion || !j.gobernador) continue;
        const objetivo = opinionEntre(ctx.estado, j.gobernador, pres, ctx.hoy);
        const antes = j.alineamiento;
        j.alineamiento = clamp(Math.round(antes + DERIVA_ALINEAMIENTO * (objetivo - antes)), -100, 100);
        if (j.alineamiento !== antes) ctx.emitir('provincias.alineamiento', { provincia: id, antes, despues: j.alineamiento }, CAUSA_ALINEAMIENTO);
      }
    },
  },
];
