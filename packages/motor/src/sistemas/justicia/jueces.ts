/**
 * Who the judges are (Etapa 6B, D-051). Supreme Court: the President proposes,
 * the Senate gives its agreement by two thirds (CN art. 99 inc. 4), or they are
 * appointed in commission during the recess (inc. 19); they hold office until
 * 75 and only leave earlier by impeachment (arts. 53, 59, 110). Federal courts:
 * the Consejo de la Magistratura sends binding shortlists (art. 114).
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Actor } from '../../core/actors';
import { addMonths, fromYMD, toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { EffectError, type Effect, type EffectTypeDef } from '../../core/effects';
import { poderSupremo } from '../../core/regimen';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SimContext } from '../../core/system';
import { incorporarFaltantes, type EstadoActores, type Personaje } from '../actores';
import { afinidad } from '../comun/ideologia';
import { apoyoAlAcuerdo, type EstadoCongreso } from '../congreso';
import { legislar, motivosParaLegislar, ROLES_LEGISLADOR, type Camara, type MedidaPorLey } from '../congreso/legislativo';
import { congresoSesionando } from '../constitucion/controles';
import { decretar, type EstadoEjecutivo } from '../ejecutivo';
import { opinionEntre } from '../provincias/dinamica';
import type { CalibracionJusticia, EstadoJusticia } from './modelo';

export const ROL_JUEZ = 'juez_corte';
export const ROL_PRESIDENTE_CORTE = 'presidente_corte';
/** A lawyer of standing whom a President can propose for the Supreme Court (CN art. 111). */
export const ROL_JURISTA = 'jurista';
export const EDAD_LIMITE = 75;

const jus = (estado: GameState) => estado.justicia as EstadoJusticia;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const calDe = (ctx: Pick<SimContext, 'contenido'>) => ctx.contenido<CalibracionJusticia>('justicia.calibracion');
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
const roles = (estado: GameState, id: string) => estado.nucleo.actores[id]?.roles ?? [];

/** Justices of the Supreme Court today. */
export const corte = (estado: GameState): string[] => Object.values(estado.nucleo.actores).filter((a) => a.roles.includes(ROL_JUEZ) && per(estado)[a.id]?.activo).map((a) => a.id).sort();
export const vacantes = (estado: GameState): number => Math.max(0, jus(estado).miembros - corte(estado).length);
/**
 * Votes to decide: the absolute majority of the members. When a law shrinks the
 * Court, nobody is removed: until the vacancies occur, the majority is counted
 * on those who remain (Ley 26.183 art. 3: seven or six justices, four votes).
 */
export const mayoriaCorte = (estado: GameState): number => Math.floor(Math.max(jus(estado).miembros, corte(estado).length) / 2) + 1;

/** Turning 75 ends the appointment unless a new one is agreed, for five years (CN art. 99 inc. 4). ⚠ Only the year of birth is known: 1 July. */
export const cumple75 = (p: Personaje): Day => fromYMD(p.nacimiento + EDAD_LIMITE, 7, 1);
/** Last day in office, and why. */
export function finDelMandato(estado: GameState, juez: string): Day {
  const m = jus(estado).mandatos[juez];
  return m?.hasta ?? cumple75(per(estado)[juez]!);
}
/** CN art. 99 inc. 19: an appointment in commission expires at the end of the next ordinary session period (30 November). */
export function finDeLaProximaLegislatura(hoy: Day): Day {
  const { y, m } = toYMD(hoy);
  return fromYMD(m < 3 ? y : y + 1, 11, 30);
}

// ---------------------------------------------------------------- proposals

const CLAVE_JUEZ = 'acuerdo:corte:';
const CLAVE_TRIBUNALES = 'acuerdo:tribunales';
const acuerdos = (estado: GameState, clave: string) => Object.values((estado.congreso as EstadoCongreso).proyectos).filter((p) => p.tipo === 'acuerdo' && p.clave.startsWith(clave));
const pendientes = (estado: GameState, clave: string) => acuerdos(estado, clave).filter((p) => p.etapa === 'orden_del_dia');
/** ⚠ Within the last year before turning 75, or in commission, a sitting justice can be proposed to stay. */
const puedeRenovar = (estado: GameState, hoy: Day, id: string) => !!jus(estado).mandatos[id]?.norma || finDelMandato(estado, id) - hoy <= 365;

export function motivosPropuesta(ctx: SimContext, id: string): string[] {
  const { estado } = ctx;
  const p = per(estado)[id];
  const esJuez = roles(estado, id).includes(ROL_JUEZ);
  if (!p?.activo || (!esJuez && !roles(estado, id).includes(ROL_JURISTA))) return ['No es jurista: la Corte exige ser abogado con ocho años de ejercicio (CN-111)'];
  if (pendientes(estado, CLAVE_JUEZ + id).length > 0) return ['El Senado ya tiene su pliego'];
  if (esJuez && !puedeRenovar(estado, ctx.hoy, id)) return ['Ya integra la Corte y su cargo no está por vencer (CN-110)'];
  const nuevos = pendientes(estado, CLAVE_JUEZ).filter((x) => !roles(estado, x.clave.slice(CLAVE_JUEZ.length)).includes(ROL_JUEZ)).length;
  if (!esJuez && vacantes(estado) <= nuevos) return [vacantes(estado) === 0 ? 'La Corte no tiene vacantes' : 'Ya hay un pliego en el Senado para cada vacante'];
  const ultimo = acuerdos(estado, CLAVE_JUEZ + id).filter((x) => x.desechadoEn !== null).at(-1);
  // ⚠ Not a rule: keeps the Senate from voting the same name every month.
  return ultimo && ctx.hoy - ultimo.desechadoEn! < calDe(ctx).corte.dias_para_insistir ? ['El Senado rechazó su pliego hace poco'] : [];
}

/** What the Senate votes: the candidate's ideas. Institutional weight counts for everyone, so it is left out of the comparison. */
const pliego = (ctx: SimContext, id: string, autor: string) => {
  const p = per(ctx.estado)[id]!;
  const { institucional: _, ...ideas } = p.ideologia;
  return {
    titulo: roles(ctx.estado, id).includes(ROL_JUEZ) ? `Acuerdo para que ${p.nombre} siga en la Corte Suprema` : `Acuerdo para designar a ${p.nombre} en la Corte Suprema`,
    clave: CLAVE_JUEZ + id, mayoria: 'dos_tercios' as const, orientacion: ideas, autor,
  };
};

const pJuez = z.object({ personaje: z.string() }).strict();
const pLey = z.object({ miembros: z.number().int().min(5).max(15), camara: z.enum(['diputados', 'senado']).optional() }).strict();
type ParamsLey = { miembros: number; camara?: Camara | undefined };

const leyCorte = (ctx: Pick<SimContext, 'estado'>, p: ParamsLey) => ({
  titulo: `Corte Suprema de ${p.miembros} miembros`, clave: 'justicia.ley_corte', materias: ['justicia'],
  orientacion: p.miembros > jus(ctx.estado).miembros ? 'ampliar_corte' : 'reducir_corte', camara: p.camara,
});
export const MEDIDAS_LEY_JUSTICIA: Record<string, MedidaPorLey> = { 'justicia.ley_corte': (_ctx, p: ParamsLey) => [{ op: 'fijar_corte', miembros: p.miembros }] };

/** How much the President likes a candidate: ideas and what they think of each other. */
function gusto(ctx: SimContext, actor: Actor, id: string): number {
  const [yo, p] = [per(ctx.estado)[actor.id], per(ctx.estado)[id]!];
  return yo ? clamp((afinidad(p.ideologia, yo.ideologia) - 0.6) * 2 + opinionEntre(ctx.estado, id, actor.id, ctx.hoy) / 200, -1, 1) : 0;
}
const candidatos = (estado: GameState) => Object.values(estado.nucleo.actores).filter((a) => a.roles.includes(ROL_JURISTA)).map((a) => a.id);

export const ACCIONES_JUECES: ActionDef<any>[] = [
  {
    id: 'justicia.proponer_juez',
    sistema: 'justicia',
    nombre: 'Proponer un juez de la Corte Suprema',
    descripcion:
      'Se publican sus antecedentes y el pliego va al Senado, que da el acuerdo con dos tercios de los presentes (CN art. 99 inc. 4). También sirve para mantener a un juez que cumple 75 años o que está en comisión.',
    roles: ['presidente'],
    etiquetas: ['justicia'],
    parametros: pJuez,
    disponible: (ctx, _a, p: z.infer<typeof pJuez>) => motivosPropuesta(ctx, p.personaje),
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['justicia'] }),
    ejecutar: (ctx, actor, p: z.infer<typeof pJuez>) => [{ op: 'abrir_acuerdo', ...pliego(ctx, p.personaje, actor.id), en_dias: calDe(ctx).corte.dias_publicacion }],
    ia: {
      candidatos(ctx, actor) {
        if (!roles(ctx.estado, actor.id).includes('presidente')) return [];
        const nombres = [...(vacantes(ctx.estado) > 0 ? candidatos(ctx.estado) : []), ...corte(ctx.estado).filter((id) => puedeRenovar(ctx.estado, ctx.hoy, id))];
        return nombres
          .filter((id) => motivosPropuesta(ctx, id).length === 0)
          .map((id) => ({ id, apoyo: apoyoAlAcuerdo(ctx, pliego(ctx, id, actor.id)) }))
          // Nobody sends a name that is sure to lose.
          .filter((x) => x.apoyo >= 0.5)
          .map((x) => ({
          params: { personaje: x.id },
          // Keeping a justice means giving up naming one's own.
          aportes: { ideologia: gusto(ctx, actor, x.id) - (roles(ctx.estado, x.id).includes(ROL_JUEZ) ? 0.4 : 0), estabilidad: clamp(3 * (x.apoyo - 0.5), 0, 1), imagen: 0.2 },
        }));
      },
    },
  },
  {
    id: 'justicia.designar_en_comision',
    sistema: 'justicia',
    nombre: 'Designar un juez de la Corte en comisión',
    descripcion:
      'Durante el receso, el presidente puede llenar por decreto las vacantes que necesitan acuerdo del Senado; vence al final del próximo período de sesiones (CN art. 99 inc. 19). Con el Congreso sesionando es inconstitucional, y discutible si la vacante ya existía.',
    roles: ['presidente'],
    etiquetas: ['justicia'],
    parametros: pJuez,
    disponible(ctx, _a, p: z.infer<typeof pJuez>) {
      if (roles(ctx.estado, p.personaje).includes(ROL_JUEZ)) return ['Ya integra la Corte'];
      if (!per(ctx.estado)[p.personaje]?.activo || !roles(ctx.estado, p.personaje).includes(ROL_JURISTA)) return ['No es jurista: la Corte exige ser abogado con ocho años de ejercicio (CN-111)'];
      return vacantes(ctx.estado) === 0 ? ['La Corte no tiene vacantes'] : [];
    },
    encuadre: (ctx) => ({ instrumento: 'decreto', materias: ['justicia'], facultad: 'juez_en_comision', datos: { vacanteEnReceso: jus(ctx.estado).vacanteEnReceso } }),
    ejecutar(ctx, actor, p: z.infer<typeof pJuez>) {
      const hasta = finDeLaProximaLegislatura(ctx.hoy);
      const nombrar = (norma: string | null): Effect => ({ op: 'nombrar_juez', personaje: p.personaje, hasta, norma, autor: actor.id });
      return decretar(ctx, actor, 'justicia.designar_en_comision', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        resumen: `Se designa en comisión a ${per(ctx.estado)[p.personaje]!.nombre} en la Corte Suprema`,
        // Undone by `alCambiarLaComision`, which knows whether they still sit by virtue of this decree.
        reversion: { deshacer: [], rehacer: [nombrar(null)] },
        politica: (norma) => [nombrar(norma), { op: 'acto_excepcional', tipo: 'juez_en_comision', peso: 3, norma }],
      });
    },
  },
  {
    id: 'justicia.nombrar_juez',
    sistema: 'justicia',
    nombre: 'Nombrar un juez de la Corte por decreto',
    descripcion: 'Con el poder supremo no hay Senado que dé el acuerdo: asume el día que lo firmás. Si la Corte no tiene lugar, primero removés a alguien o cambiás el número de jueces. Deja el cargo cuando vuelven las instituciones.',
    roles: ['presidente'],
    etiquetas: ['justicia'],
    parametros: pJuez,
    disponible(ctx, _a, p: z.infer<typeof pJuez>) {
      if (!poderSupremo(ctx.estado, ctx.hoy)) return ['Hace falta el acuerdo del Senado'];
      if (roles(ctx.estado, p.personaje).includes(ROL_JUEZ)) return ['Ya integra la Corte'];
      if (!per(ctx.estado)[p.personaje]?.activo || !roles(ctx.estado, p.personaje).includes(ROL_JURISTA)) return ['No es jurista'];
      return vacantes(ctx.estado) === 0 ? ['La Corte no tiene vacantes: removés a alguien o cambiás el número de jueces'] : [];
    },
    encuadre: () => ({ instrumento: 'decreto', materias: ['justicia'] }),
    ejecutar(ctx, actor, p: z.infer<typeof pJuez>) {
      return decretar(ctx, actor, 'justicia.nombrar_juez', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        resumen: `Se nombra a ${per(ctx.estado)[p.personaje]!.nombre} en la Corte Suprema`,
        politica: (norma) => [{ op: 'nombrar_juez', personaje: p.personaje, hasta: null, norma: null, autor: actor.id }, { op: 'marcar_juez_de_facto', personaje: p.personaje }, { op: 'acto_excepcional', tipo: 'juez_de_facto', peso: 3, norma }],
      });
    },
  },
  {
    id: 'justicia.remover_juez',
    sistema: 'justicia',
    nombre: 'Remover un juez de la Corte por decreto',
    descripcion: 'Sin juicio político: deja el cargo el día que lo firmás. La Justicia pierde independencia, y eso se recuerda cuando vuelven las instituciones.',
    roles: ['presidente'],
    etiquetas: ['justicia'],
    parametros: z.object({ personaje: z.string(), motivo: z.string().trim().min(5).max(800) }).strict(),
    disponible(ctx, _a, p: { personaje: string }) {
      if (!poderSupremo(ctx.estado, ctx.hoy)) return ['A un juez de la Corte solo lo remueve el juicio político'];
      return roles(ctx.estado, p.personaje).includes(ROL_JUEZ) ? [] : ['No integra la Corte'];
    },
    encuadre: () => ({ instrumento: 'decreto', materias: ['justicia'] }),
    ejecutar(ctx, actor, p: { personaje: string; motivo: string }) {
      const nombre = per(ctx.estado)[p.personaje]!.nombre;
      return decretar(ctx, actor, 'justicia.remover_juez', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        resumen: `Se remueve a ${nombre} de la Corte Suprema`,
        politica: (norma) => [
          { op: 'cesar_juez', personaje: p.personaje, motivo: 'destitucion' },
          { op: 'acto_excepcional', tipo: 'juez_removido', peso: 5, norma },
          { op: 'relacion', de: p.personaje, hacia: actor.id, valor: -70, texto: 'Lo echó de la Corte por decreto', dias: 3650 },
          { op: 'hecho', tipo: 'juez_removido', etiquetas: ['de_facto'], actores: [p.personaje, actor.id], datos: { titulo: `Removió a ${nombre} de la Corte`, motivo: p.motivo }, importancia: 4 },
        ],
      });
    },
  },
  {
    id: 'justicia.retirar_pliego',
    sistema: 'justicia',
    nombre: 'Retirar un pliego del Senado',
    descripcion: 'El presidente retira un pedido de acuerdo que el Senado todavía no votó, para mandar otro nombre. No cuenta como un rechazo.',
    roles: ['presidente'],
    etiquetas: ['justicia'],
    parametros: z.object({ proyecto: z.string() }).strict(),
    disponible: (ctx, _a, p: { proyecto: string }) => (pendientes(ctx.estado, 'acuerdo:').some((x) => x.id === p.proyecto) ? [] : ['El Senado no tiene ese pliego']),
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['justicia'] }),
    ejecutar: (_ctx, _a, p: { proyecto: string }) => [{ op: 'retirar_acuerdo', proyecto: p.proyecto }],
    ia: {
      // A request the Senate will not even sit to vote (no quorum) keeps the post waiting: after half a year in session, they give up.
      candidatos: (ctx, actor) =>
        !roles(ctx.estado, actor.id).includes('presidente') ? [] : pendientes(ctx.estado, 'acuerdo:').filter((x) => ctx.hoy - x.presentado > 270).map((x) => ({ params: { proyecto: x.id }, aportes: { estabilidad: 0.5, imagen: 0.2 } })),
    },
  },
  {
    id: 'justicia.ley_corte',
    sistema: 'justicia',
    nombre: 'Cambiar por ley el número de jueces de la Corte',
    descripcion: 'La Constitución no fija el número: hoy son cinco (Ley 26.183). Si se amplía, hay vacantes para cubrir; si se reduce, nadie se va: los lugares se pierden a medida que quedan vacantes.',
    roles: ['presidente', ...ROLES_LEGISLADOR],
    etiquetas: ['justicia', 'congreso'],
    parametros: pLey,
    disponible: (ctx, actor, p: ParamsLey) => (p.miembros === jus(ctx.estado).miembros ? ['La Corte ya tiene ese número de miembros'] : motivosParaLegislar(ctx, leyCorte(ctx, p), toYMD(ctx.hoy).y, actor)),
    encuadre: () => ({ instrumento: 'ley', materias: ['justicia'] }),
    ejecutar: (ctx, actor, p: ParamsLey) => legislar(ctx, actor, 'justicia.ley_corte', p, leyCorte(ctx, p)),
  },
];

// ---------------------------------------------------------------- effects

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };

export const TIPOS_EFECTO_JUECES: TipoEfecto[] = [
  {
    /** `hasta`: null until 75. `norma`: the decree, if appointed in commission. */
    op: 'nombrar_juez',
    esquema: () => z.object({ op: z.literal('nombrar_juez'), personaje: z.string(), hasta: z.number().int().nullable(), norma: z.string().nullable(), autor: z.string() }).strict(),
    verificar(e, rt) {
      const id = e.personaje as string;
      const r = roles(rt.state, id);
      if (!r.includes(ROL_JUEZ) && !r.includes(ROL_JURISTA)) throw new EffectError(`nombrar_juez: "${id}" no es jurista`);
      if (!r.includes(ROL_JUEZ) && vacantes(rt.state) === 0) throw new EffectError('nombrar_juez: la Corte no tiene vacantes');
    },
    aplicar(e, causa, rt) {
      const id = e.personaje as string;
      const j = jus(rt.state);
      const nuevo = !roles(rt.state, id).includes(ROL_JUEZ);
      if (e.hasta === null) delete j.mandatos[id];
      else j.mandatos[id] = { hasta: e.hasta as number, norma: e.norma as string | null };
      if (nuevo) {
        const a = rt.state.nucleo.actores[id]!;
        a.roles = [...a.roles.filter((x) => x !== ROL_JURISTA), ROL_JUEZ];
        rt.bus.emit({ nombre: 'nucleo.rolesCambiados', datos: { actor: id, agregados: [ROL_JUEZ], quitados: [ROL_JURISTA] }, dia: rt.today, causa });
      }
      const datos = { personaje: id, evento: !nuevo ? 'continua' : e.norma ? 'en_comision' : 'asume', hasta: e.hasta };
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'juez_corte', etiquetas: [datos.evento], actores: [id, e.autor as string], datos, importancia: 4, causa });
      rt.bus.emit({ nombre: 'justicia.juez', datos, dia: rt.today, causa });
    },
  },
  {
    /** Appointed without the Senate by whoever held all the power (D-116): leaves when the institutions return. */
    op: 'marcar_juez_de_facto',
    esquema: () => z.object({ op: z.literal('marcar_juez_de_facto'), personaje: z.string() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      (jus(rt.state).deFacto ??= []).push(e.personaje as string);
    },
  },
  {
    op: 'cesar_juez',
    esquema: () => z.object({ op: z.literal('cesar_juez'), personaje: z.string(), motivo: z.enum(['edad', 'fin_de_comision', 'rechazo', 'fallo', 'destitucion']) }).strict(),
    verificar(e, rt) {
      if (!roles(rt.state, e.personaje as string).includes(ROL_JUEZ)) throw new EffectError(`cesar_juez: "${String(e.personaje)}" no integra la Corte`);
    },
    aplicar(e, causa, rt) {
      const id = e.personaje as string;
      const j = jus(rt.state);
      delete j.mandatos[id];
      const a = rt.state.nucleo.actores[id]!;
      const quitados: string[] = a.roles.filter((r) => r === ROL_JUEZ || r === ROL_PRESIDENTE_CORTE);
      // Someone who served in commission goes back to their practice; who retires or is removed does not return.
      const agregados = e.motivo === 'edad' || e.motivo === 'destitucion' ? [] : [ROL_JURISTA];
      a.roles = [...a.roles.filter((r) => !quitados.includes(r)), ...agregados];
      rt.bus.emit({ nombre: 'nucleo.rolesCambiados', datos: { actor: id, agregados, quitados }, dia: rt.today, causa });
      // CN art. 99 inc. 19 speaks of vacancies that occur during the recess. Ending an appointment in commission does not
      // make a new one: otherwise the same person could be appointed again every recess.
      if (e.motivo !== 'fallo') j.vacanteEnReceso = (e.motivo === 'edad' || e.motivo === 'destitucion') && !congresoSesionando({ estado: rt.state, hoy: rt.today });
      const datos = { personaje: id, evento: 'cesa', motivo: e.motivo };
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'juez_corte', etiquetas: ['cesa', e.motivo as string], actores: [id], datos, importancia: 4, causa });
      rt.bus.emit({ nombre: 'justicia.juez', datos, dia: rt.today, causa });
    },
  },
  {
    op: 'fijar_corte',
    esquema: () => z.object({ op: z.literal('fijar_corte'), miembros: z.number().int().min(5).max(15) }).strict(),
    verificar() {},
    aplicar(e, causa, rt) {
      const j = jus(rt.state);
      const antes = j.miembros;
      j.miembros = e.miembros as number;
      if (j.miembros > antes) j.vacanteEnReceso = false;
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'corte_cambia_de_numero', etiquetas: [], actores: [], datos: { antes, ahora: j.miembros }, importancia: 4, causa });
    },
  },
  {
    /** The President picked from a shortlist: the group of federal judges awaits the Senate. */
    op: 'elegir_terna',
    esquema: () => z.object({ op: z.literal('elegir_terna'), cercania: z.number().min(0).max(1).nullable(), presidente: z.string() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      jus(rt.state).tribunales.propuesta = e.cercania === null ? null : { cercania: e.cercania as number, presidente: e.presidente as string };
    },
  },
];

// ---------------------------------------------------------------- course

const CAUSA: Cause = { tipo: 'proceso', id: 'justicia.jueces' };

/** A court or Congress acted on the decree that appointed someone in commission. If the Senate already agreed, it no longer matters. */
export const alCambiarLaComision: SignalHandler = (s, ctx) => {
  const d = s.datos as { norma: string; medida: string; cambio: string };
  if (d.medida !== 'justicia.designar_en_comision') return;
  const causa: Cause = { tipo: 'senal', id: 'ejecutivo.vigencia', ...(s.causa ? { origen: s.causa } : {}) };
  if (d.cambio !== 'restablecida') {
    const id = Object.entries(jus(ctx.estado).mandatos).find(([, m]) => m.norma === d.norma)?.[0];
    if (id) ctx.aplicar([{ op: 'cesar_juez', personaje: id, motivo: 'fallo' }], causa);
    return;
  }
  const orden = (ctx.estado.ejecutivo as EstadoEjecutivo).normas.find((n) => n.id === d.norma)?.reversion?.rehacer[0] as { op: 'nombrar_juez'; personaje: string; hasta: Day } | undefined;
  // The term may have run out, or the post may have been filled, while the decree was suspended.
  if (orden && orden.hasta >= ctx.hoy && roles(ctx.estado, orden.personaje).includes(ROL_JURISTA) && vacantes(ctx.estado) > 0) ctx.aplicar([{ ...orden, norma: d.norma }], causa);
};

/** The institutions are back (D-116): the judges nobody agreed to leave their seats. */
export const alVolverLasInstituciones: SignalHandler = (s, ctx) => {
  const suyos = (jus(ctx.estado).deFacto ?? []).filter((id) => roles(ctx.estado, id).includes(ROL_JUEZ));
  if (suyos.length) ctx.aplicar(suyos.map((id) => ({ op: 'cesar_juez', personaje: id, motivo: 'fin_de_comision' })), { tipo: 'senal', id: 'modos.retorno', ...(s.causa ? { origen: s.causa } : {}) });
};

/** A new President withdraws what the previous one asked for. */
export const alAsumirOtro: SignalHandler = (s, ctx) => {
  if (!(s.datos as { cambia: boolean }).cambia) return;
  const causa: Cause = { tipo: 'senal', id: 'ejecutivo.asuncion', ...(s.causa ? { origen: s.causa } : {}) };
  ctx.aplicar(pendientes(ctx.estado, 'acuerdo:').map((p) => ({ op: 'retirar_acuerdo', proyecto: p.id })), causa);
};

/** The Senate voted an agreement, or the President withdrew the request. */
export const alVotarAcuerdo: SignalHandler = (s, ctx) => {
  const d = s.datos as { clave: string; aprobado: boolean; autor: string; retirado?: boolean };
  const j = jus(ctx.estado);
  const causa: Cause = { tipo: 'senal', id: 'congreso.acuerdo', ...(s.causa ? { origen: s.causa } : {}) };
  if (d.clave === CLAVE_TRIBUNALES) {
    const { propuesta } = j.tribunales;
    j.tribunales.propuesta = null;
    if (!d.aprobado || !propuesta) return;
    const lote = Math.min(calDe(ctx).consejo.lote, j.tribunales.vacancia);
    j.tribunales.vacancia -= lote;
    j.tribunales.cercanos[propuesta.presidente] = (j.tribunales.cercanos[propuesta.presidente] ?? 0) + lote * propuesta.cercania;
    return;
  }
  if (!d.clave.startsWith(CLAVE_JUEZ) || d.retirado) return;
  const id = d.clave.slice(CLAVE_JUEZ.length);
  const p = per(ctx.estado)[id];
  if (!p) return;
  const enComision = !!j.mandatos[id]?.norma;
  if (!d.aprobado) {
    // ⚠ The Senate's rejection ends an appointment in commission (disputed; it is what happened in 2025).
    if (enComision) ctx.aplicar([{ op: 'cesar_juez', personaje: id, motivo: 'rechazo' }], causa);
    return;
  }
  // From 75 on, each appointment is for five years; a sitting justice asks for it in the year before.
  const mayor = ctx.hoy >= cumple75(p) || (!enComision && roles(ctx.estado, id).includes(ROL_JUEZ));
  try {
    ctx.aplicar(
      [
        { op: 'nombrar_juez', personaje: id, hasta: mayor ? addMonths(Math.max(ctx.hoy, cumple75(p)), 60) : null, norma: null, autor: d.autor },
        ...(per(ctx.estado)[d.autor] ? [{ op: 'relacion' as const, de: id, hacia: d.autor, valor: calDe(ctx).corte.gratitud, texto: 'Lo propuso para la Corte', dias: 4 * 365 }] : []),
      ],
      causa,
    );
  } catch (err) {
    if (!(err instanceof EffectError)) throw err; // the vacancy was filled or disappeared meanwhile
    ctx.aplicar([{ op: 'hecho', tipo: 'acuerdo_sin_vacante', etiquetas: [], actores: [id], datos: { motivo: err.message }, importancia: 3 }], causa);
  }
};

/** Saves from before the justices and jurists existed: today's content fills them in, once. */
export function completarPersonajes(ctx: ProcessContext<EstadoJusticia>): void {
  if (ctx.propio.completo) return;
  ctx.propio.completo = true;
  const hayCorte = corte(ctx.estado).length > 0;
  incorporarFaltantes(ctx, CAUSA, (cargos) => cargos.includes(ROL_JURISTA) || (!hayCorte && cargos.includes(ROL_JUEZ)));
}

/** Retirements at 75, the end of appointments in commission, and who presides over the Court. */
export function mandatosDeLaCorte(ctx: ProcessContext<EstadoJusticia>): void {
  for (const id of corte(ctx.estado)) {
    if (ctx.hoy <= finDelMandato(ctx.estado, id)) continue;
    ctx.aplicar([{ op: 'cesar_juez', personaje: id, motivo: ctx.propio.mandatos[id]?.norma ? 'fin_de_comision' : 'edad' }], CAUSA);
  }
  const jueces = corte(ctx.estado);
  if (jueces.length === 0 || titular(ctx.estado, ROL_PRESIDENTE_CORTE)) return;
  // ⚠ The justices choose who presides among themselves: here, the one the others think best of.
  const estima = (id: string) => jueces.reduce((s, x) => s + (x === id ? 0 : opinionEntre(ctx.estado, x, id, ctx.hoy)), 0);
  const elegido = jueces.map((id) => ({ id, e: estima(id) })).sort((a, b) => b.e - a.e || a.id.localeCompare(b.id))[0]!.id;
  ctx.aplicar([{ op: 'roles', actor: elegido, agregar: [ROL_PRESIDENTE_CORTE] }, { op: 'hecho', tipo: 'juez_corte', etiquetas: ['preside'], actores: [elegido], importancia: 3 }], CAUSA);
  ctx.emitir('justicia.juez', { personaje: elegido, evento: 'preside' }, CAUSA);
}

/** Seats of the President's party and allies among the legislators, 0..1: the political weight in the Consejo (8 of its 20 members). */
function pesoOficial(estado: GameState, presidente: string): number {
  const { bancas } = estado.congreso as EstadoCongreso;
  const partidos = (estado.partidos as { partidos: Record<string, { coalicion: string | null }> }).partidos;
  const mio = per(estado)[presidente]?.partido;
  if (!mio) return 0;
  const coalicion = partidos[mio]?.coalicion;
  const todas = Object.values(bancas);
  return todas.length === 0 ? 0 : todas.filter((b) => b.partido === mio || (!!coalicion && partidos[b.partido]?.coalicion === coalicion)).length / todas.length;
}

/** Federal courts: vacancies grow on their own, and the Consejo de la Magistratura sends shortlists to fill them. */
export function consejoDeLaMagistratura(ctx: ProcessContext<EstadoJusticia>): void {
  const cal = calDe(ctx).consejo;
  const t = ctx.propio.tribunales;
  t.vacancia = Math.min(1, t.vacancia + (cal.bajas_por_anio * (1 - t.vacancia)) / 365);
  if (ctx.hoy < t.proximaTerna) return;
  t.proximaTerna = ctx.hoy + cal.dias_entre_ternas;
  const pres = titular(ctx.estado, 'presidente');
  const tipo = 'terna_tribunales';
  if (!pres || t.vacancia < cal.lote || t.propuesta || ctx.decisionesDe(pres).some((d) => d.tipo === tipo)) return;
  // The shortlist needs two thirds of the Consejo: the closer name is as close as the Government's weight there allows.
  const cercano = clamp(cal.politizacion * pesoOficial(ctx.estado, pres), 0, 1);
  const opcion = (id: string, texto: string, cercania: number, aportes: Record<string, number>) => ({
    id, texto, aportes,
    efectos: [
      { op: 'elegir_terna', cercania, presidente: pres },
      {
        op: 'abrir_acuerdo', titulo: 'Acuerdo para designar jueces federales', clave: CLAVE_TRIBUNALES, mayoria: 'simple', autor: pres, en_dias: 1,
        // The closer to the Government, the more it bothers those who value institutions.
        orientacion: { institucional: Math.round(60 - 120 * cercania) },
      },
    ] as Effect[],
  });
  ctx.aplicar(
    [
      {
        op: 'decision', actor: pres, tipo, titulo: 'El Consejo de la Magistratura te manda ternas para juzgados federales (CN art. 114)',
        opciones: [
          opcion('independientes', 'Elegir a los de mejor concurso', 0, { imagen: 0.3, estabilidad: 0.2 }),
          opcion('carrera', 'Elegir a gente de la carrera judicial, sin enemigos', cercano / 3, { estabilidad: 0.3 }),
          opcion('cercanos', 'Elegir a los más cercanos al Gobierno', cercano, { liderazgo_partido: 0.3, enriquecimiento: 0.4, estabilidad: 0.1, imagen: -0.2 }),
          { id: 'demorar', texto: 'Dejar las ternas en un cajón', efectos: [{ op: 'elegir_terna', cercania: null, presidente: pres }], aportes: {} },
        ],
        vence_en_dias: 30, por_defecto: 'demorar',
      },
    ],
    CAUSA,
  );
}

/** Empty courts make cases last longer. */
export const demoraJudicial = (estado: GameState, cal: CalibracionJusticia): number => Math.max(0.5, 1 + cal.consejo.demora * (jus(estado).tribunales.vacancia - cal.consejo.vacancia_inicial));
/** −100..100: what a federal judge taken at random thinks of someone: those they named lean their way. */
export function favorDeLosTribunales(estado: GameState, de: string): number {
  const t = jus(estado).tribunales;
  return (100 * (t.cercanos[de] ?? 0)) / Math.max(0.1, 1 - t.vacancia);
}
