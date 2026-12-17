/**
 * Congress's control of the Executive (Etapa 5D, D-048): summoning ministers
 * (CN art. 71), the motion of censure that removes the Chief of Cabinet (art.
 * 101) and impeachment (arts. 53, 59 and 60). Each one is a motion that goes
 * through the chambers like a bill; what is voted is against the official.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Actor } from '../../core/actors';
import type { Cause } from '../../core/cause';
import type { Day } from '../../core/calendar';
import { clamp } from '../../core/dmath';
import { EffectError, type Effect, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, SimContext } from '../../core/system';
import type { EstadoActores } from '../actores/modelo';
import type { Ideologia } from '../comun/ideologia';
import type { EstadoConstitucion } from '../constitucion/modelo';
import { opinionEntre } from '../provincias/dinamica';
import type { EstadoCongreso } from './index';
import {
  camaraDeLegislador, comisionDeGiro, otraCamara, ROLES_LEGISLADOR, type CalibracionCongreso, type Camara, type ClaseMocion, type Mocion, type Proyecto, type Votacion,
} from './legislativo';

const cong = (estado: GameState) => estado.congreso as EstadoCongreso;
const calDe = (ctx: Pick<SimContext, 'contenido'>) => ctx.contenido<CalibracionCongreso>('congreso.calibracion');
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
const nombre = (estado: GameState, id: string) => (estado.actores as EstadoActores).personajes[id]?.nombre ?? id;

const MINISTERIAL = /^(jefe_gabinete|ministro:.+)$/;
/** The office for which an official answers to Congress, or null. Justices of the Supreme Court can only be impeached (CN arts. 53 and 110). */
export function cargoResponsable(actor: Pick<Actor, 'roles'> | undefined): string | null {
  return actor?.roles.find((r) => r === 'presidente' || r === 'vicepresidente' || r === 'juez_corte' || MINISTERIAL.test(r)) ?? null;
}

/**
 * 0..1: how much there is against an official. Ministers answer for their own
 * acts and, in part, for the President's, which they countersign (CN art. 102).
 */
export function gravedad(estado: GameState, actor: string, hoy: Day): number {
  const propia = actosEnContra(estado, actor, hoy);
  const pres = titular(estado, 'presidente');
  const ministro = MINISTERIAL.test(cargoResponsable(estado.nucleo.actores[actor]) ?? '');
  return ministro && pres ? Math.max(propia, 0.75 * actosEnContra(estado, pres, hoy)) : propia;
}

/** Illegal acts of the last year, weighed by seriousness. ⚠ 24 points (two unconstitutional acts) are the most. */
function actosEnContra(estado: GameState, actor: string, hoy: Day): number {
  const peso = { gris: 1, ilegal: 6, inconstitucional: 12 } as const;
  const c = estado.constitucion as EstadoConstitucion | undefined;
  const actos = (c?.violaciones ?? []).filter((v) => v.actor === actor && hoy - v.dia < 365).reduce((s, v) => s + peso[v.nivel], 0);
  const desaires = cong(estado).desaires.filter((d) => d.personaje === actor && hoy - d.dia < 365).length * 4;
  return clamp((actos + desaires) / 24 + antecedentes(estado, actor), 0, 1);
}

/** 0..1: what the criminal courts have against them (6C). Read from the state: `justicia` depends on this system. */
function antecedentes(estado: GameState, actor: string): number {
  const penales = (estado.justicia as { penales?: Record<string, { imputado: string; etapa: string; delito: string; procesado: Day | null; fallos: unknown[] }> } | undefined)?.penales ?? {};
  let peor = 0;
  for (const c of Object.values(penales)) {
    if (c.imputado !== actor || c.etapa === 'cerrada') continue;
    peor = Math.max(peor, (c.etapa === 'firme' ? 1 : c.fallos.length > 0 ? 0.7 : c.procesado !== null ? 0.35 : 0) * (c.delito === 'corrupcion' ? 1 : 0.6));
  }
  return peor;
}

/** What moves a vote against an official besides liking them or not: the reasons, which weigh more for those who value institutions, and prudence. */
export function motivosDeVoto(estado: GameState, cal: CalibracionCongreso, m: Mocion, ideologia: Ideologia, hoy: Day): number {
  const r = cal.responsabilidad;
  return r.causas * gravedad(estado, m.objetivo, hoy) * ((100 + ideologia.institucional) / 200) - r.prudencia[m.clase];
}

/** Opinion about who is in question: the official and, if it is a minister, also the President they answer to. */
export function opinionSobreElCuestionado(estado: GameState, de: string, p: Proyecto, hoy: Day): number {
  const op = (x: string) => (de === x ? 100 : opinionEntre(estado, de, x, hoy));
  const { objetivo } = p.mocion!;
  return objetivo === p.autor ? op(p.autor) : (op(objetivo) + op(p.autor)) / 2;
}

const TITULOS: Record<ClaseMocion, (n: string) => string> = {
  interpelacion: (n) => `Interpelación a ${n}`,
  censura: (n) => `Moción de censura contra ${n}`,
  juicio_politico: (n) => `Juicio político a ${n}`,
  desafuero: (n) => `Desafuero de ${n}`,
};

// ---------------------------------------------------------------- course of a motion

const CAUSA: Cause = { tipo: 'proceso', id: 'congreso.sesiones' };

/** Whether the official still holds the office: otherwise there is nothing left to vote. */
export const sigueEnElCargo = (estado: GameState, m: Mocion) => !!estado.nucleo.actores[m.objetivo]?.roles.includes(m.cargo);

export function archivarMocion(ctx: ProcessContext<EstadoCongreso>, p: Proyecto): void {
  p.etapa = 'resuelto';
  ctx.aplicar([{ op: 'hecho', tipo: 'mocion_abstracta', etiquetas: [p.id, p.mocion!.clase], actores: [p.mocion!.objetivo], datos: { proyecto: p.id }, importancia: 2 }], CAUSA);
}

/** What follows from a vote of the chamber on a motion. */
export function despuesDeMocion(ctx: ProcessContext<EstadoCongreso>, p: Proyecto, v: Votacion, datos: Record<string, unknown>): void {
  const m = p.mocion!;
  const cal = calDe(ctx);
  const hecho = (tipo: string, importancia: 3 | 4 | 5): Effect => ({ op: 'hecho', tipo, etiquetas: [p.id, m.clase, v.camara], actores: [m.objetivo], datos, importancia });
  const fin = (aprobado: boolean, efectos: Effect[]) => {
    p.etapa = aprobado ? 'resuelto' : 'desechado';
    if (!aprobado) p.desechadoEn = ctx.hoy; // a day, not a year: motions are not bills (art. 81)
    ctx.aplicar(efectos, CAUSA);
  };
  const seguir = (camara: Camara, dias: number, efecto: Effect) => {
    p.camara = camara;
    p.etapa = 'orden_del_dia';
    p.revisar = ctx.hoy + dias;
    ctx.aplicar([efecto], CAUSA);
  };
  const avisar = () => ctx.emitir('congreso.mocion', { proyecto: p.id, clase: m.clase, fase: m.fase, camara: v.camara, aprobado: v.aprobado, objetivo: m.objetivo, si: v.si, no: v.no }, CAUSA);

  if (!v.aprobado) {
    avisar();
    fin(false, [hecho('mocion_rechazada', m.objetivo === p.autor ? 4 : 3)]);
    return;
  }
  if (m.clase === 'interpelacion') {
    avisar();
    fin(true, [hecho('interpelacion_aprobada', 3), citacion(ctx, m, v.camara)]);
    return;
  }
  if (m.clase === 'censura') {
    if (m.fase === 'interpelacion') {
      // CN art. 101: the chamber that questioned the Chief of Cabinet treats the motion itself first.
      avisar();
      m.fase = 'remocion';
      seguir(v.camara, cal.responsabilidad.dias_entre_votaciones, hecho('censura_en_tratamiento', 4));
      return;
    }
    avisar();
    m.camaras.push(v.camara);
    if (m.camaras.length < 2) seguir(otraCamara(v.camara), cal.responsabilidad.dias_entre_votaciones, hecho('censura_media_sancion', 4));
    else fin(true, [hecho('censura_aprobada', 5), { op: 'dejar_cargo', cargo: m.cargo, motivo: 'censura' }]);
    return;
  }
  avisar();
  if (m.clase === 'desafuero') {
    // CN art. 70: the chamber hands them over to the judge; the next on the list takes the seat.
    const deja = ctx.estado.nucleo.actores[m.objetivo]!.roles.filter((r) => /^(diputado|senador):/.test(r) || r === 'presidente_provisional_senado' || r === 'presidente_diputados');
    fin(true, [hecho('desafuero', 5), { op: 'roles', actor: m.objetivo, quitar: deja }, { op: 'senal', nombre: 'ejecutivo.dejoLaBanca', datos: { personaje: m.objetivo } }]);
    return;
  }
  if (v.camara === 'diputados') {
    m.fase = 'juicio';
    seguir('senado', cal.tramite.dias_estudio, hecho('acusacion_juicio_politico', 5));
    return;
  }
  const ejecutivo = m.cargo === 'presidente' || m.cargo === 'vicepresidente';
  fin(true, [hecho('destitucion', 5), ...(ejecutivo ? [] : m.cargo === 'juez_corte' ? [{ op: 'cesar_juez', personaje: m.objetivo, motivo: 'destitucion' } as Effect] : [{ op: 'dejar_cargo', cargo: m.cargo, motivo: 'destitucion' } as Effect])]);
  if (ejecutivo) ctx.emitir('ejecutivo.vacancia', { cargo: m.cargo, motivo: 'destitucion' }, CAUSA);
}

/** CN art. 71: the minister is called to the chamber. Going is uncomfortable; not going is a slight to Congress. */
function citacion(ctx: SimContext, m: Mocion, camara: Camara): Effect {
  const donde = camara === 'diputados' ? 'Diputados' : 'el Senado';
  const hecho = (tipo: string): Effect => ({ op: 'hecho', tipo, etiquetas: [camara], actores: [m.objetivo], importancia: 3 });
  return {
    op: 'decision',
    actor: m.objetivo,
    tipo: `interpelacion:${ctx.hoy}`,
    titulo: `${donde} te cita para dar explicaciones (CN art. 71)`,
    opciones: [
      { id: 'concurrir', texto: 'Ir y responder', efectos: [hecho('interpelacion_realizada'), { op: 'sumar', ruta: `actores.personajes.${m.objetivo}.notoriedad`, valor: 3 }], aportes: { estabilidad: 0.5, imagen: 0.1, reeleccion: 0.2 } },
      {
        id: 'faltar', texto: 'No ir',
        efectos: [hecho('desaire_al_congreso'), { op: 'registrar_desaire', personaje: m.objetivo }, { op: 'acto_excepcional', tipo: 'desaire_al_congreso', peso: 4 }],
        aportes: { estabilidad: -0.3, imagen: -0.1, liderazgo_partido: 0.1 },
      },
    ],
    vence_en_dias: 7,
    por_defecto: 'faltar',
  };
}

// ---------------------------------------------------------------- actions

interface ParamsMocion {
  funcionario: string;
}
const pFuncionario = z.object({ funcionario: z.string() }).strict();

/** ⚠ Not a rule: a motion that failed is not tried again at once. */
const DIAS_PARA_REPETIR = 180;

function motivosMocion(ctx: SimContext, actor: Actor, clase: ClaseMocion, objetivo: string | null): string[] {
  const cargo = objetivo ? cargoResponsable(ctx.estado.nucleo.actores[objetivo]) : null;
  if (!objetivo || !cargo) return ['No tiene un cargo por el que responda ante el Congreso'];
  if (clase === 'interpelacion' && !MINISTERIAL.test(cargo)) return ['Solo se puede hacer venir a los ministros y al Jefe de Gabinete (CN-071)'];
  if (clase === 'juicio_politico' && camaraDeLegislador(actor) !== 'diputados') return ['Solo la Cámara de Diputados puede acusar (CN-053)'];
  for (const p of Object.values(cong(ctx.estado).proyectos)) {
    if (p.mocion?.clase !== clase || p.mocion.objetivo !== objetivo) continue;
    if (p.etapa === 'comision' || p.etapa === 'orden_del_dia') return [`Ya hay una moción igual en trámite (${p.id})`];
    if (p.etapa === 'desechado' && ctx.hoy - p.desechadoEn! < DIAS_PARA_REPETIR) return ['Una moción igual fue rechazada hace menos de seis meses'];
  }
  return [];
}

/** Share of a chamber's seats whose bloc would vote for the motion; injected by tramite.ts, which knows how blocs vote. */
export type EstimarApoyo = (ctx: SimContext, p: Proyecto, camara: Camara) => number;

const armar = (ctx: SimContext, actor: Actor, clase: ClaseMocion, objetivo: string): Proyecto => {
  const cal = calDe(ctx);
  const camara = camaraDeLegislador(actor)!;
  const aComision = clase === 'juicio_politico';
  return {
    id: '', titulo: TITULOS[clase](nombre(ctx.estado, objetivo)), clave: `mocion:${clase}:${objetivo}`, accion: `congreso.${clase}`, partes: [], original: null, redaccion: null,
    // The President answers politically for the Government, whoever the official is; a justice, only for themselves.
    autor: cargoResponsable(ctx.estado.nucleo.actores[objetivo]) === 'juez_corte' ? objetivo : titular(ctx.estado, 'presidente') ?? objetivo, materias: aComision ? ['juicio_politico'] : [],
    mayoria: clase === 'interpelacion' ? 'simple' : clase === 'censura' ? 'absoluta_total' : 'dos_tercios',
    origen: camara, camara, etapa: aComision ? 'comision' : 'orden_del_dia', comision: aComision ? comisionDeGiro(cal, 'diputados', ['juicio_politico']) : '',
    presentado: ctx.hoy, revisar: ctx.hoy + (aComision ? cal.tramite.dias_estudio : 1), plazoPromulgacion: null, desechadoEn: null, ley: null, votaciones: [], votosAnunciados: {},
    tipo: 'mocion', vetado: false, insistencia: false, sobreTablas: null, control: null, compromisos: {}, oposiciones: {},
    mocion: {
      clase, objetivo, cargo: cargoResponsable(ctx.estado.nucleo.actores[objetivo])!, impulsor: actor.id, fase: clase === 'juicio_politico' ? 'acusacion' : 'interpelacion', camaras: [],
    },
  };
};

/**
 * What AI legislators expect of a motion is the same for all of them on a given day: worked out once. It is only a
 * shortcut (never saved): the AI thinks inside the day's process, so a loaded game works out the same figures.
 */
const esperado = new WeakMap<GameState, { hoy: Day; apoyos: Map<string, number> }>();

export function accionesDeControl(estimar: EstimarApoyo): ActionDef<any>[] {
  const apoyoEsperado = (ctx: SimContext, p: Proyecto): number => {
    let c = esperado.get(ctx.estado);
    if (!c || c.hoy !== ctx.hoy) esperado.set(ctx.estado, (c = { hoy: ctx.hoy, apoyos: new Map() }));
    const clave = `${p.clave}:${p.camara}`;
    let v = c.apoyos.get(clave);
    if (v === undefined) c.apoyos.set(clave, (v = estimar(ctx, p, p.camara)));
    return v;
  };
  /** An AI legislator presses a motion when they dislike the Government, there are reasons and it has a chance. */
  const candidato = (ctx: SimContext, actor: Actor, clase: ClaseMocion, objetivo: string, piso: number) => {
    const pers = (ctx.estado.actores as EstadoActores).personajes[actor.id];
    const pres = titular(ctx.estado, 'presidente');
    if (!pers || !pres || !camaraDeLegislador(actor) || calDe(ctx).iniciativa.proyectos_por_anio === 0) return null;
    // The cheapest reasons to give up go first: this runs for every legislator and minister.
    const rechazo = -opinionEntre(ctx.estado, actor.id, pres, ctx.hoy) / 100;
    if (rechazo <= 0) return null;
    const causas = gravedad(ctx.estado, objetivo, ctx.hoy);
    if ((clase !== 'interpelacion' && causas === 0) || motivosMocion(ctx, actor, clase, objetivo).length > 0) return null;
    const p = armar(ctx, actor, clase, objetivo);
    if (apoyoEsperado(ctx, p) < piso) return null;
    return { aportes: { ideologia: clamp(rechazo + 0.5 * causas, 0, 1), imagen: 0.2, liderazgo_partido: 0.2, estabilidad: clase === 'interpelacion' ? -0.1 : -0.5 } };
  };
  const presentar = (ctx: SimContext, actor: Actor, clase: ClaseMocion, objetivo: string): Effect[] => [{ op: 'abrir_mocion', proyecto: armar(ctx, actor, clase, objetivo) }];
  const encuadre = () => ({ instrumento: 'acto_politico' as const, materias: ['congreso'] });

  return [
    {
      id: 'congreso.interpelacion',
      sistema: 'congreso',
      nombre: 'Pedir la interpelación de un ministro',
      descripcion: 'La Cámara lo hace venir para que dé explicaciones (CN art. 71). Se vota por mayoría simple (⚠ reglamentos). Si falta, la legitimidad del Gobierno lo paga.',
      roles: ROLES_LEGISLADOR,
      etiquetas: ['congreso', 'control'],
      parametros: pFuncionario,
      disponible: (ctx, actor, p: ParamsMocion) => motivosMocion(ctx, actor, 'interpelacion', p.funcionario),
      encuadre,
      ejecutar: (ctx, actor, p: ParamsMocion) => presentar(ctx, actor, 'interpelacion', p.funcionario),
      ia: {
        candidatos(ctx, actor) {
          if (!camaraDeLegislador(actor)) return [];
          // One at a time: the floor has other things to do.
          if (Object.values(cong(ctx.estado).proyectos).some((p) => p.mocion?.clase === 'interpelacion' && ctx.hoy - p.presentado < 90)) return [];
          return Object.values(ctx.estado.nucleo.actores).flatMap((a) => {
            if (!MINISTERIAL.test(cargoResponsable(a) ?? '')) return [];
            const c = candidato(ctx, actor, 'interpelacion', a.id, 0.5);
            return c ? [{ params: { funcionario: a.id }, ...c }] : [];
          });
        },
      },
    },
    {
      id: 'congreso.censura',
      sistema: 'congreso',
      nombre: 'Presentar una moción de censura contra el Jefe de Gabinete',
      descripcion:
        'Primero la Cámara lo interpela por mayoría absoluta del total de sus miembros. Después, para removerlo, hace falta la mayoría absoluta de los miembros de cada una de las Cámaras (CN art. 101).',
      roles: ROLES_LEGISLADOR,
      etiquetas: ['congreso', 'control'],
      parametros: z.object({}).strict(),
      disponible: (ctx, actor) => (titular(ctx.estado, 'jefe_gabinete') ? motivosMocion(ctx, actor, 'censura', titular(ctx.estado, 'jefe_gabinete')) : ['No hay Jefe de Gabinete']),
      encuadre,
      ejecutar: (ctx, actor) => presentar(ctx, actor, 'censura', titular(ctx.estado, 'jefe_gabinete')!),
      ia: {
        candidatos(ctx, actor) {
          const jefe = titular(ctx.estado, 'jefe_gabinete');
          const c = jefe ? candidato(ctx, actor, 'censura', jefe, 0.5) : null;
          return c ? [{ params: {}, ...c }] : [];
        },
      },
    },
    {
      id: 'congreso.juicio_politico',
      sistema: 'congreso',
      nombre: 'Pedir el juicio político de un funcionario',
      descripcion:
        'Por mal desempeño o delito. Diputados acusa con dos tercios de los presentes y el Senado destituye con dos tercios de los presentes (CN arts. 53, 59 y 60). Alcanza al presidente, al vicepresidente, al Jefe de Gabinete, a los ministros y a los jueces de la Corte.',
      roles: ['diputado:*'],
      etiquetas: ['congreso', 'control'],
      parametros: pFuncionario,
      disponible: (ctx, actor, p: ParamsMocion) => motivosMocion(ctx, actor, 'juicio_politico', p.funcionario),
      encuadre,
      ejecutar: (ctx, actor, p: ParamsMocion) => presentar(ctx, actor, 'juicio_politico', p.funcionario),
      ia: {
        candidatos(ctx, actor) {
          const pres = titular(ctx.estado, 'presidente');
          const c = pres ? candidato(ctx, actor, 'juicio_politico', pres, 0.5) : null;
          return c ? [{ params: { funcionario: pres! }, ...c }] : [];
        },
      },
    },
  ];
}

// ---------------------------------------------------------------- effects

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };

export const TIPOS_EFECTO_CONTROL: TipoEfecto[] = [
  {
    /** A court asks a chamber to hand over one of its members (CN art. 70). Ley 25.320 art. 2: sixty days in committee, and 180 to vote. */
    op: 'pedir_desafuero',
    esquema: () => z.object({ op: z.literal('pedir_desafuero'), personaje: z.string() }).strict(),
    verificar(e, rt) {
      const a = rt.state.nucleo.actores[e.personaje as string];
      if (!a || !camaraDeLegislador(a)) throw new EffectError('pedir_desafuero: no es legislador');
    },
    aplicar(e, causa, rt) {
      const objetivo = e.personaje as string;
      const clave = `mocion:desafuero:${objetivo}`;
      if (Object.values(cong(rt.state).proyectos).some((p) => p.clave === clave && (p.etapa === 'comision' || p.etapa === 'orden_del_dia'))) return;
      const actor = rt.state.nucleo.actores[objetivo]!;
      const camara = camaraDeLegislador(actor)!;
      const id = rt.nextId('MO');
      cong(rt.state).proyectos[id] = {
        id, titulo: TITULOS.desafuero(nombre(rt.state, objetivo)), clave, accion: 'justicia.desafuero', partes: [], original: null, redaccion: null, autor: objetivo, materias: [],
        mayoria: 'dos_tercios', origen: camara, camara, etapa: 'orden_del_dia', comision: '', presentado: rt.today, revisar: rt.today + 60, plazoPromulgacion: null, desechadoEn: null, ley: null,
        votaciones: [], votosAnunciados: {}, tipo: 'mocion', vetado: false, insistencia: false, sobreTablas: null, control: null, compromisos: {}, oposiciones: {},
        mocion: { clase: 'desafuero', objetivo, cargo: actor.roles.find((r) => /^(diputado|senador):/.test(r))!, impulsor: 'la Justicia', fase: 'acusacion', camaras: [] },
      };
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'mocion_presentada', etiquetas: [id, 'desafuero'], actores: [objetivo], datos: { proyecto: id }, importancia: 4, causa });
      rt.bus.emit({ nombre: 'congreso.proyectoPresentado', datos: { proyecto: id, accion: 'justicia.desafuero' }, dia: rt.today, causa });
    },
  },
  {
    op: 'abrir_mocion',
    esquema: () => z.object({ op: z.literal('abrir_mocion'), proyecto: z.record(z.string(), z.unknown()) }).strict(),
    verificar(e, rt) {
      const m = (e.proyecto as unknown as Proyecto).mocion;
      if (!m || !rt.state.nucleo.actores[m.objetivo]?.roles.includes(m.cargo)) throw new EffectError('abrir_mocion: el funcionario no tiene ese cargo');
    },
    aplicar(e, causa, rt) {
      const p = structuredClone(e.proyecto) as unknown as Proyecto;
      p.id = rt.nextId('MO');
      cong(rt.state).proyectos[p.id] = p;
      const m = p.mocion!;
      rt.history.add({
        id: rt.nextId('hecho'), dia: rt.today, tipo: 'mocion_presentada', etiquetas: [p.id, m.clase], actores: [m.impulsor, m.objetivo], datos: { proyecto: p.id, titulo: p.titulo },
        importancia: m.clase === 'interpelacion' ? 2 : 4, causa,
      });
      rt.bus.emit({ nombre: 'congreso.proyectoPresentado', datos: { proyecto: p.id, accion: p.accion }, dia: rt.today, causa });
    },
  },
  {
    op: 'registrar_desaire',
    esquema: () => z.object({ op: z.literal('registrar_desaire'), personaje: z.string() }).strict(),
    verificar() {},
    aplicar(e, _c, rt) {
      cong(rt.state).desaires.push({ personaje: e.personaje as string, dia: rt.today });
    },
  },
];
