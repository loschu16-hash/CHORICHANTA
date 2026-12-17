/**
 * Treaties (Etapa 8C, D-066, D-067). They are negotiated month by month, signed
 * by the President (CN art. 99 inc. 11) and approved or rejected, never amended,
 * by Congress (art. 75 inc. 22). Those that hand over powers need an absolute
 * majority of each chamber and, outside Latin America, two steps 120 days apart
 * (inc. 24).
 *
 * Signal: diplomacia.tratado.
 */
import { z } from 'zod';
import type { ActionDef, Encuadre } from '../../core/actions';
import type { Actor } from '../../core/actors';
import { toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp, dpow } from '../../core/dmath';
import { EffectError, type Effect, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SimContext } from '../../core/system';
import type { EstadoActores } from '../actores';
import { afinidadOrientacion, legislar, motivosParaLegislar, yaPropuesta, type Legislar, type MedidaPorLey } from '../congreso';
import { congresoSesionando } from '../constitucion';
import { decretar } from '../ejecutivo';
import { esquemaIdeologiaParcial } from '../comun/ideologia';
import type { EstadoExterior } from '../exterior';
import type { EstadoDiplomacia } from './modelo';
import { comercioConSanciones, type DatosMultilateral } from './multilateral';

export function esquemaTratados(h: { id: z.ZodType<string> }) {
  const puntos = z.record(h.id, z.number());
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      fuentes: z.record(z.string(), z.string()),
      negociacion: z.object({ simultaneas: z.number().int().min(1), base: z.number().min(0), competencia: z.number().min(0), sin_canciller: z.number().min(0), ruido: z.number().min(0) }).strict(),
      desgravacion_anios: z.number().gt(0),
      dias_entre_pasos: z.number().int().min(0),
      denuncia: z.object({ relacion: z.number() }).strict(),
      ruptura_mercosur: puntos,
      tratados: z
        .array(
          z
            .object({
              id: h.id, nombre: z.string().min(1), con: z.array(h.id).min(1), clase: z.enum(['comun', 'integracion_latina', 'integracion_otros']),
              estado_inicial: z.enum(['vigente', 'firmado', 'negociando', 'ninguno']).default('ninguno'), avance_inicial: z.number().min(0).max(100).default(0), meses: z.number().gt(0), relacion_minima: z.number(),
              orientacion: esquemaIdeologiaParcial, exportaciones: puntos.default({}), importaciones: z.number(), factores: z.record(z.string(), z.number()).default({}),
              relacion: z.number(), rompe_mercosur: z.boolean().default(false), enoja: puntos.default({}), soberania: z.boolean().default(false),
            })
            .strict(),
        )
        .min(1),
    })
    .strict();
}
export type DatosTratados = z.infer<ReturnType<typeof esquemaTratados>>;
export type Tratado = DatosTratados['tratados'][number];

/** `acordado`: the text is ready to sign. `declarado`: first step of art. 75 inc. 24 done. */
export type EtapaTratado = 'ninguno' | 'negociando' | 'acordado' | 'firmado' | 'declarado' | 'vigente';
export interface EstadoTratado {
  etapa: EtapaTratado;
  /** 0..100 while it is being negotiated. */
  avance: number;
  desde: Day;
}
export interface ComercioPorTratados {
  /** What each partner buys from us, and everything we buy, against the start (1 = unchanged). */
  exportaciones: Record<string, number>;
  importaciones: number;
}

type ConContenido = { contenido<T>(t: string): T };
const dip = (estado: GameState) => estado.diplomacia as EstadoDiplomacia;
const ext = (estado: GameState) => (estado.exterior as EstadoExterior).entidades;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const datosDe = (ctx: ConContenido) => ctx.contenido<DatosTratados>('diplomacia.tratados');
const tratadoDe = (ctx: ConContenido, id: string) => datosDe(ctx).tratados.find((t) => t.id === id);
const estadoDe = (estado: GameState, id: string) => dip(estado).tratados[id]!;
const mover = (entidad: string, valor: number): Effect => ({ op: 'sumar', ruta: `exterior.entidades.${entidad}.relacion`, valor });
const pasar = (tratado: string, etapa: EtapaTratado): Effect => ({ op: 'tratado_pasa_a', tratado, etapa });
const CAUSA: Cause = { tipo: 'proceso', id: 'diplomacia.tratados' };

export const tratadosIniciales = (d: DatosTratados, hoy: Day): Record<string, EstadoTratado> =>
  Object.fromEntries(d.tratados.map((t) => [t.id, { etapa: t.estado_inicial, avance: t.estado_inicial === 'ninguno' ? 0 : t.estado_inicial === 'negociando' ? t.avance_inicial : 100, desde: hoy }]));

// ---------------------------------------------------------------- what they do

/** 0..1: how much of a treaty already applies. Those in force at the start are part of the starting economy. */
export function vigencia(d: DatosTratados, t: Tratado, e: EstadoTratado, hoy: Day, inicio: Day): number {
  if (e.etapa !== 'vigente') return 0;
  return t.estado_inicial === 'vigente' && e.desde === inicio ? 1 : clamp((hoy - e.desde) / (365 * d.desgravacion_anios), 0, 1);
}

export function comercioPorTratados(d: DatosTratados, estados: Record<string, EstadoTratado>, hoy: Day, inicio: Day): ComercioPorTratados {
  const out: ComercioPorTratados = { exportaciones: {}, importaciones: 1 };
  for (const t of d.tratados) {
    const v = estados[t.id] ? vigencia(d, t, estados[t.id]!, hoy, inicio) : 0;
    // Against the start: leaving a treaty that was in force loses what it gave.
    const contra = (x: number) => (1 + v * x) / (t.estado_inicial === 'vigente' ? 1 + x : 1);
    for (const [socio, x] of Object.entries(t.exportaciones)) out.exportaciones[socio] = (out.exportaciones[socio] ?? 1) * contra(x);
    out.importaciones *= contra(t.importaciones);
  }
  return out;
}

/** Points the treaties in force add to the relation with a country. */
export const relacionPorTratados = (d: DatosTratados, estados: Record<string, EstadoTratado>, entidad: string): number =>
  d.tratados.reduce((t, x) => t + (x.con.includes(entidad) && estados[x.id]?.etapa === 'vigente' ? x.relacion : 0), 0);

const relacionMedia = (estado: GameState, t: Tratado) => t.con.reduce((s, id) => s + ext(estado)[id]!.relacion, 0) / t.con.length;

/** Share of the negotiation done in a month, chance aside. */
export function avanceMensual(d: DatosTratados, t: Tratado, relacion: number, competencia: number | null): number {
  const k = d.negociacion;
  return Math.max(0, (100 / t.meses) * (k.base + relacion / 100 + (k.competencia * (competencia ?? 0)) / 100) * (competencia === null ? k.sin_canciller : 1));
}

const entraEnVigor = (t: Tratado): Effect[] => [
  pasar(t.id, 'vigente'), ...Object.entries(t.factores).map(([clave, valor]): Effect => ({ op: 'modificador', id: `diplomacia.tratado.${t.id}.${clave}`, clave, valor })),
];
const dejaDeRegir = (t: Tratado): Effect[] => [
  pasar(t.id, 'ninguno'), ...(t.estado_inicial === 'vigente' ? [] : Object.keys(t.factores).map((clave): Effect => ({ op: 'quitar_modificador', id: `diplomacia.tratado.${t.id}.${clave}` }))),
];

// ---------------------------------------------------------------- bills

const APROBAR = 'diplomacia.enviar_tratado';
const DENUNCIAR = 'diplomacia.denunciar_tratado';
type Paso = 'aprobar' | 'declarar';
/** Step that comes next in Congress for a signed treaty. */
const pasoDe = (t: Tratado, e: EstadoTratado): Paso => (t.clase === 'integracion_otros' && e.etapa === 'firmado' ? 'declarar' : 'aprobar');
const claveAprobar = (t: Tratado, paso: Paso) => `${APROBAR}:${t.id}:${paso}`;
const MATERIA = { aprobar: 'integracion', declarar: 'integracion_declaracion' } as const;

const leyTratado = (t: Tratado, paso: Paso): Legislar => ({
  titulo: paso === 'declarar' ? `Declara conveniente aprobar: ${t.nombre}` : `Aprobación: ${t.nombre}`, clave: claveAprobar(t, paso),
  materias: ['tratado', ...(t.clase === 'comun' ? [] : [MATERIA[paso]])], orientacion: t.orientacion,
});
/** To leave: whoever liked the treaty votes against. */
const leyDenuncia = (t: Tratado): Legislar => ({
  titulo: `Denuncia: ${t.nombre}`, clave: `${DENUNCIAR}:${t.id}`, materias: ['tratado', ...(t.clase === 'comun' ? [] : [MATERIA.aprobar])],
  orientacion: Object.fromEntries(Object.entries(t.orientacion).map(([k, v]) => [k, -(v as number)])),
});

const efectosDenuncia = (ctx: ConContenido, t: Tratado): Effect[] => [...dejaDeRegir(t), ...t.con.map((id) => mover(id, datosDe(ctx).denuncia.relacion * dpow(t.con.length, -0.5)))];
const aviso = (t: Tratado, evento: string): Effect[] => [
  { op: 'hecho', tipo: `tratado_${evento}`, etiquetas: [t.id, ...t.con], datos: { nombre: t.nombre }, importancia: 4 }, { op: 'senal', nombre: 'diplomacia.tratado', datos: { tratado: t.id, nombre: t.nombre, evento } },
];

export const MEDIDAS_LEY_TRATADOS: Record<string, MedidaPorLey> = {
  [APROBAR]: (ctx, p: { tratado: string; paso: Paso }) => {
    const t = tratadoDe(ctx, p.tratado)!;
    // It may have been denounced, or approved by another bill, while Congress made up its mind.
    if (!['firmado', 'declarado'].includes(estadoDe(ctx.estado, t.id).etapa)) throw new EffectError('el tratado ya no está pendiente');
    return p.paso === 'declarar' ? [pasar(t.id, 'declarado'), ...aviso(t, 'declarado')] : [...entraEnVigor(t), ...aviso(t, 'vigente')];
  },
  [DENUNCIAR]: (ctx, p: { tratado: string }) => {
    const t = tratadoDe(ctx, p.tratado)!;
    if (estadoDe(ctx.estado, t.id).etapa !== 'vigente') throw new EffectError('el tratado ya no rige');
    return [...efectosDenuncia(ctx, t), ...aviso(t, 'denunciado')];
  },
};

// ---------------------------------------------------------------- actions

interface ParamsTratado { tratado: string }
const pTratado = z.object({ tratado: z.string() }).strict();
const acto = (): Encuadre => ({ instrumento: 'acto_politico', materias: ['exterior'] });
const conTratado = (ctx: SimContext, id: string, f: (t: Tratado, e: EstadoTratado) => string[]): string[] => {
  const t = tratadoDe(ctx, id);
  return t ? f(t, estadoDe(ctx.estado, id)) : [`Tratado inexistente: "${id}"`];
};

function motivosNegociar(ctx: SimContext, id: string): string[] {
  return conTratado(ctx, id, (t, e) => {
    if (e.etapa !== 'ninguno') return [e.etapa === 'vigente' ? 'Ya está vigente' : 'Ya está en marcha'];
    const enojado = t.con.find((x) => ext(ctx.estado)[x]!.relacion < t.relacion_minima);
    if (enojado) return [`${ext(ctx.estado)[enojado]!.conduccion.nombre} no quiere sentarse a negociar: la relación no alcanza`];
    if (t.con.some((x) => (dip(ctx.estado).conflictos[x]?.nivel ?? 0) >= 2)) return ['Primero hay que bajar el conflicto abierto con ese país'];
    const k = datosDe(ctx).negociacion.simultaneas;
    return Object.values(dip(ctx.estado).tratados).filter((x) => x.etapa === 'negociando').length >= k ? [`La Cancillería no puede llevar más de ${k} negociaciones a la vez`] : [];
  });
}

const motivosEnviar = (ctx: SimContext, actor: Actor, id: string) =>
  conTratado(ctx, id, (t, e) => {
    if (e.etapa !== 'firmado' && e.etapa !== 'declarado') return [e.etapa === 'vigente' ? 'Ya está vigente' : 'Todavía no está firmado'];
    const falta = e.desde + datosDe(ctx).dias_entre_pasos - ctx.hoy;
    if (e.etapa === 'declarado' && falta > 0) return [`Tienen que pasar 120 días desde la declaración: faltan ${falta} (CN art. 75 inc. 24)`];
    return motivosParaLegislar(ctx, leyTratado(t, pasoDe(t, e)), toYMD(ctx.hoy).y, actor);
  });

/** −1..1: what the President thinks of a treaty: their ideas and, for the one about the islands, how it looks. */
const gusto = (ctx: SimContext, actor: string, t: Tratado) => {
  const p = per(ctx.estado)[actor];
  return p ? clamp(afinidadOrientacion(p.ideologia, t.orientacion), -1, 1) - (t.soberania ? 0.3 : 0) - (t.rompe_mercosur ? 0.15 : 0) : 0;
};
const esPresidente = (a: Actor) => a.roles.includes('presidente');
type ParamsDenuncia = ParamsTratado & { instrumento: 'decreto' | 'ley' };
const ENCUADRE_DENUNCIA = (t: Tratado | undefined): Encuadre => ({ instrumento: 'decreto', materias: ['exterior'], facultad: 'denuncia_de_tratado', datos: { integracion: !!t && t.clase !== 'comun' } });

export const ACCIONES_TRATADOS: ActionDef<any>[] = [
  {
    id: 'diplomacia.negociar_tratado',
    sistema: 'diplomacia',
    nombre: 'Negociar un tratado',
    descripcion: 'La Cancillería trabaja el texto durante meses: avanza más rápido con buena relación y un canciller competente.',
    roles: ['presidente'],
    etiquetas: ['exterior'],
    parametros: pTratado,
    disponible: (ctx, _a, p: ParamsTratado) => motivosNegociar(ctx, p.tratado),
    encuadre: acto,
    ejecutar: (ctx, _a, p: ParamsTratado) => [pasar(p.tratado, 'negociando'), ...aviso(tratadoDe(ctx, p.tratado)!, 'negociando')],
    ia: {
      candidatos: (ctx, actor) =>
        !esPresidente(actor) ? [] : datosDe(ctx).tratados
          .filter((t) => motivosNegociar(ctx, t.id).length === 0)
          .map((t) => ({ t, g: gusto(ctx, actor.id, t) }))
          .filter((x) => x.g > 0.1)
          .map(({ t, g }) => ({ params: { tratado: t.id }, aportes: { ideologia: g, imagen: 0.15 } })),
    },
  },
  {
    id: 'diplomacia.abandonar_negociacion',
    sistema: 'diplomacia',
    nombre: 'Abandonar la negociación de un tratado',
    descripcion: 'Libera a la Cancillería y cae un poco mal del otro lado. Sirve también para un texto acordado o firmado que no se quiere llevar al Congreso.',
    roles: ['presidente'],
    etiquetas: ['exterior'],
    parametros: pTratado,
    disponible: (ctx, _a, p: ParamsTratado) =>
      conTratado(ctx, p.tratado, (t, e) => {
        if (!['negociando', 'acordado', 'firmado', 'declarado'].includes(e.etapa)) return ['No hay nada que abandonar'];
        return yaPropuesta(ctx, claveAprobar(t, pasoDe(t, e))) ? ['El Congreso lo está tratando'] : [];
      }),
    encuadre: acto,
    ejecutar: (ctx, _a, p: ParamsTratado) => {
      const t = tratadoDe(ctx, p.tratado)!;
      const firmado = ['firmado', 'declarado'].includes(estadoDe(ctx.estado, t.id).etapa);
      return [pasar(t.id, 'ninguno'), ...t.con.map((id) => mover(id, firmado ? -6 : -2)), ...aviso(t, 'abandonado')];
    },
  },
  {
    id: 'diplomacia.firmar_tratado',
    sistema: 'diplomacia',
    nombre: 'Firmar un tratado',
    descripcion: 'El presidente concluye y firma los tratados (CN art. 99 inc. 11). No rigen hasta que el Congreso los aprueba.',
    roles: ['presidente'],
    etiquetas: ['exterior'],
    parametros: pTratado,
    disponible: (ctx, _a, p: ParamsTratado) => conTratado(ctx, p.tratado, (_t, e) => (e.etapa === 'acordado' ? [] : ['No hay un texto acordado para firmar'])),
    encuadre: acto,
    ejecutar(ctx, _a, p: ParamsTratado) {
      const t = tratadoDe(ctx, p.tratado)!;
      return [
        pasar(t.id, 'firmado'), ...t.con.map((id) => mover(id, 3)), { op: 'impacto_opinion', evento: 'firma_de_tratado', factor: 1 },
        ...(t.soberania ? [{ op: 'impacto_opinion', evento: 'cedio_ante_otro_pais', factor: 2 }] : []),
        ...(t.rompe_mercosur ? Object.entries(datosDe(ctx).ruptura_mercosur).map(([id, v]) => mover(id, v)) : []),
        ...Object.entries(t.enoja).map(([id, v]) => mover(id, v)),
        ...aviso(t, 'firmado'),
      ];
    },
    ia: {
      candidatos: (ctx, actor) =>
        !esPresidente(actor) ? [] : datosDe(ctx).tratados.filter((t) => estadoDe(ctx.estado, t.id).etapa === 'acordado').map((t) => ({ params: { tratado: t.id }, aportes: { ideologia: gusto(ctx, actor.id, t), imagen: 0.4 } })),
    },
  },
  {
    id: APROBAR,
    sistema: 'diplomacia',
    nombre: 'Enviar un tratado al Congreso',
    descripcion:
      'El Congreso lo aprueba o lo desecha, sin cambiarle nada (CN art. 75 inc. 22). Si cede poderes a un organismo hace falta la mayoría absoluta de cada Cámara y, si no es con países latinoamericanos, dos votaciones separadas por 120 días (inc. 24).',
    roles: ['presidente'],
    etiquetas: ['exterior', 'congreso'],
    parametros: pTratado,
    disponible: (ctx, actor, p: ParamsTratado) => motivosEnviar(ctx, actor, p.tratado),
    encuadre: () => ({ instrumento: 'ley', materias: ['tratado'] }),
    ejecutar(ctx, actor, p: ParamsTratado) {
      const t = tratadoDe(ctx, p.tratado)!;
      const paso = pasoDe(t, estadoDe(ctx.estado, t.id));
      return legislar(ctx, actor, APROBAR, { tratado: t.id, paso }, leyTratado(t, paso));
    },
    ia: {
      candidatos: (ctx, actor) =>
        !esPresidente(actor) || !congresoSesionando(ctx) ? [] : datosDe(ctx).tratados
          .filter((t) => motivosEnviar(ctx, actor, t.id).length === 0 && gusto(ctx, actor.id, t) > 0)
          .map((t) => ({ params: { tratado: t.id }, aportes: { ideologia: gusto(ctx, actor.id, t), imagen: 0.2, estabilidad: 0.1 } })),
    },
  },
  {
    id: DENUNCIAR,
    sistema: 'diplomacia',
    nombre: 'Denunciar un tratado',
    descripcion:
      'La Argentina se va de un tratado vigente: pierde lo que daba y la relación se resiente. Si cedía poderes a un organismo, hace falta una ley con la mayoría absoluta de cada Cámara (CN art. 75 inc. 24); con los demás, hacerlo por decreto es la costumbre, pero se discute.',
    roles: ['presidente'],
    etiquetas: ['exterior', 'congreso'],
    parametros: z.object({ tratado: z.string(), instrumento: z.enum(['decreto', 'ley']).default('decreto') }).strict(),
    disponible: (ctx, actor, p: ParamsDenuncia) =>
      conTratado(ctx, p.tratado, (t, e) => (e.etapa !== 'vigente' ? ['Ese tratado no está vigente'] : p.instrumento === 'ley' ? motivosParaLegislar(ctx, leyDenuncia(t), toYMD(ctx.hoy).y, actor) : [])),
    encuadre: (ctx, _a, p: ParamsDenuncia) => (p.instrumento === 'ley' ? { instrumento: 'ley', materias: ['tratado'] } : ENCUADRE_DENUNCIA(tratadoDe(ctx, p.tratado))),
    ejecutar(ctx, actor, p: ParamsDenuncia) {
      const t = tratadoDe(ctx, p.tratado)!;
      if (p.instrumento === 'ley') return legislar(ctx, actor, DENUNCIAR, { tratado: t.id }, leyDenuncia(t));
      return decretar(ctx, actor, DENUNCIAR, p, ENCUADRE_DENUNCIA(t), {
        tipo: 'decreto', resumen: `Denuncia del ${t.nombre}`,
        // If a court takes the decree down, the treaty applies again (and its schedule starts over ⚠).
        reversion: { deshacer: t.estado_inicial === 'vigente' ? [pasar(t.id, 'vigente')] : entraEnVigor(t), rehacer: dejaDeRegir(t) },
        politica: () => [...efectosDenuncia(ctx, t), ...aviso(t, 'denunciado')],
      });
    },
    ia: {
      // Only someone whose ideas are far from it, and even then it is a fight to think over.
      candidatos: (ctx, actor) =>
        !esPresidente(actor) ? [] : datosDe(ctx).tratados
          .filter((t) => estadoDe(ctx.estado, t.id).etapa === 'vigente' && gusto(ctx, actor.id, t) < -0.5)
          .map((t) => ({ t, instrumento: t.clase === 'comun' ? ('decreto' as const) : ('ley' as const) }))
          .filter(({ t, instrumento }) => instrumento === 'decreto' || motivosParaLegislar(ctx, leyDenuncia(t), toYMD(ctx.hoy).y, actor).length === 0)
          .map(({ t, instrumento }) => ({ params: { tratado: t.id, instrumento }, aportes: { ideologia: -gusto(ctx, actor.id, t), estabilidad: -0.4 } })),
    },
  },
];

// ---------------------------------------------------------------- effects, signals and the passing of time

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };
export const TIPOS_EFECTO_TRATADOS: TipoEfecto[] = [
  {
    op: 'tratado_pasa_a',
    esquema: () => z.object({ op: z.literal('tratado_pasa_a'), tratado: z.string(), etapa: z.enum(['ninguno', 'negociando', 'acordado', 'firmado', 'declarado', 'vigente']) }).strict(),
    verificar(e, rt) {
      if (!dip(rt.state).tratados[e.tratado as string]) throw new EffectError(`tratado_pasa_a: tratado inexistente "${String(e.tratado)}"`);
    },
    aplicar(e, _causa, rt) {
      const etapa = e.etapa as EtapaTratado;
      dip(rt.state).tratados[e.tratado as string] = { etapa, avance: etapa === 'ninguno' || etapa === 'negociando' ? 0 : 100, desde: rt.today };
    },
  },
];

/** A new President may not want what the last one negotiated: nothing signed is lost, but talks stop. Those that were already under way when the game began belong to the State, not to a President. */
export const alAsumirOtroConTratados: SignalHandler = (s, ctx) => {
  if (!(s.datos as { cambia: boolean }).cambia) return;
  const causa: Cause = { tipo: 'senal', id: 'ejecutivo.asuncion', ...(s.causa ? { origen: s.causa } : {}) };
  const heredados = datosDe(ctx).tratados.filter((t) => t.estado_inicial === 'negociando').map((t) => t.id);
  ctx.aplicar(Object.entries(dip(ctx.estado).tratados).filter(([id, e]) => !heredados.includes(id) && (e.etapa === 'negociando' || e.etapa === 'acordado')).map(([id]) => pasar(id, 'ninguno')), causa);
};

export function mesDeNegociaciones(ctx: ProcessContext<EstadoDiplomacia>): void {
  const d = datosDe(ctx);
  const canciller = Object.values(ctx.estado.nucleo.actores).find((a) => a.roles.includes('ministro:relaciones_exteriores'))?.id;
  const competencia = canciller ? per(ctx.estado)[canciller]?.rasgos.competencia ?? null : null;
  for (const t of d.tratados) {
    const e = ctx.propio.tratados[t.id]!;
    if (e.etapa !== 'negociando') continue;
    // With an open dispute, nobody gives an inch.
    const frenado = t.con.some((id) => ctx.propio.conflictos[id]);
    const ruido = Math.max(0, 1 + d.negociacion.ruido * ctx.rngPropio.normal());
    e.avance += frenado ? 0 : avanceMensual(d, t, relacionMedia(ctx.estado, t), competencia) * ruido;
    if (e.avance >= 100) ctx.aplicar([pasar(t.id, 'acordado'), ...aviso(t, 'acordado')], CAUSA);
  }
}

/** Fills in the treaties a save from before Etapa 8C does not have, and what they do to trade today. */
export function comercioDelDia(ctx: ProcessContext<EstadoDiplomacia>): void {
  const d = datosDe(ctx);
  const s = ctx.propio;
  const inicio = ctx.estado.meta.fechaInicio;
  for (const [id, e] of Object.entries(tratadosIniciales(d, inicio))) s.tratados[id] ??= e;
  const base = (ctx.estado.sectores as { base: { socios: { importaciones: Record<string, number> } } }).base.socios.importaciones;
  s.comercio = comercioConSanciones(ctx.contenido<DatosMultilateral>('diplomacia.multilateral'), comercioPorTratados(d, s.tratados, ctx.hoy, inicio), s.sanciones, s.medidas, (pais) => base[pais] ?? 0.01);
}
