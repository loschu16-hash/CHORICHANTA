/**
 * The State that has to carry it out (Etapa 14, D-101). A promulgated law is
 * not a result: some apply themselves, others need the Executive to regulate
 * them (CN art. 99 inc. 2) and an administration to carry them out, which
 * takes months and depends on who runs the area, whether the post is vacant
 * and how able the State is. A law nobody regulates is noticed, and so is one
 * that finally works.
 *
 * Stages: aprobada → reglamentada → en_ejecucion → implementada (or suspendida
 * / derogada, if a court or Congress takes it down).
 *
 * ⚠ For ChatGPT's economic engine (coordination): `avanceDe(estado, ley)` gives
 * 0..1 for each law, so that a law's economic effects could grow as it is
 * carried out. Today those effects still apply on the day of promulgation.
 *
 * Signals: gestion.reglamentada, gestion.implementada, gestion.sin_reglamentar.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { SignalHandler, SystemDef } from '../../core/system';
import { personajes, presidenteActual } from '../comun/gobierno';
import type { EstadoEjecutivo } from '../ejecutivo';

export const ETAPAS_GESTION = ['aprobada', 'reglamentada', 'en_ejecucion', 'implementada', 'suspendida', 'derogada'] as const;
export type EtapaGestion = (typeof ETAPAS_GESTION)[number];

export interface Politica {
  /** "Ley 27.900 — Baja de IVA". */
  id: string;
  ley: string;
  titulo: string;
  accion: string;
  autor: string;
  area: string;
  etapa: EtapaGestion;
  /** 0..100. */
  avance: number;
  promulgada: Day;
  reglamentada: Day | null;
  implementada: Day | null;
  /** Already reproached for not being regulated. */
  reclamada: boolean;
}
export interface EstadoGestion { politicas: Politica[] }

const requisito = z.object({ area: z.string(), reglamentar: z.boolean(), meses: z.number().positive().max(60) }).strict();
export const esquemaGestion = () =>
  z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      /** Days the Executive usually has to regulate a law before it is reproached. */
      plazo_reglamentar: z.number().int().positive(),
      /** Base capacity of each area (0..1); the minister's competence and a vacancy move it. */
      capacidad: z.record(z.string(), z.number().min(0).max(1)),
      vacante: z.number().min(0).max(1),
      /** What each kind of law needs; the rest apply themselves (operativas). */
      requisitos: z.record(z.string(), requisito),
      /** Implemented laws kept in the register. */
      archivo: z.number().int().positive(),
    })
    .strict();
export type DatosGestion = z.infer<ReturnType<typeof esquemaGestion>>;

const CAUSA: Cause = { tipo: 'proceso', id: 'gestion.mes' };
const datos = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosGestion>('gestion.datos');
const est = (estado: GameState) => estado.gestion as EstadoGestion;

export const politicasDe = (estado: GameState): Politica[] => (estado.gestion as EstadoGestion | undefined)?.politicas ?? [];
/** 0..1: how far a law has been carried out (1 for those that apply themselves). */
export const avanceDe = (estado: GameState, ley: string): number => {
  const p = politicasDe(estado).find((x) => x.ley === ley);
  return p ? (p.etapa === 'implementada' ? 1 : p.avance / 100) : 1;
};

/** 0..1: what the area can do this month. */
export function capacidad(estado: GameState, area: string, d: DatosGestion): number {
  const base = d.capacidad[area] ?? d.capacidad.general ?? 0.5;
  const m = (estado.ejecutivo as EstadoEjecutivo | undefined)?.ministerios[area];
  const titular = m?.titular ? personajes(estado)[m.titular] : undefined;
  if (m && !titular) return clamp(base * d.vacante, 0, 1);
  const competencia = titular ? titular.rasgos.competencia : 50;
  return clamp(base * (0.5 + competencia / 100), 0, 1);
}

const alPromulgar: SignalHandler = (s, ctx) => {
  const ley = s.datos as { proyecto: string; titulo: string; accion: string; ley: string; autor: string };
  const r = datos(ctx).requisitos[ley.accion];
  if (!r) return;
  ctx.aplicar([{ op: 'registrar_politica', politica: { id: `${ley.ley}:${ley.accion}`, ley: ley.ley, titulo: ley.titulo, accion: ley.accion, autor: ley.autor, area: r.area, etapa: r.reglamentar ? 'aprobada' : 'en_ejecucion', avance: 0, promulgada: ctx.hoy, reglamentada: r.reglamentar ? null : ctx.hoy, implementada: null, reclamada: false } satisfies Politica }], { tipo: 'senal', id: 'congreso.leyPromulgada' });
};

const pendientes = (estado: GameState) => politicasDe(estado).filter((p) => p.etapa === 'aprobada');

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'gestion.reglamentar',
    sistema: 'gestion',
    nombre: 'Reglamentar una ley',
    descripcion: 'El decreto reglamentario dice cómo se aplica una ley, sin alterar su espíritu (CN art. 99 inc. 2). Sin reglamento, muchas leyes no se pueden aplicar.',
    roles: ['presidente'],
    etiquetas: ['gestion', 'decreto'],
    parametros: z.object({ politica: z.string() }).strict(),
    disponible(ctx, _actor, p: { politica: string }) {
      return pendientes(ctx.estado).some((x) => x.id === p.politica) ? [] : ['Esa ley no espera reglamentación'];
    },
    ejecutar(ctx, _actor, p: { politica: string }) {
      const x = pendientes(ctx.estado).find((y) => y.id === p.politica)!;
      return [
        { op: 'avanzar_politica', id: x.id, etapa: 'en_ejecucion' },
        { op: 'hecho', tipo: 'ley_reglamentada', etiquetas: [x.accion], actores: [], datos: { ley: x.ley, titulo: x.titulo }, importancia: 2 },
        { op: 'senal', nombre: 'gestion.reglamentada', datos: { ley: x.ley, titulo: x.titulo } },
      ];
    },
    ia: {
      // A President run by the computer regulates what is waiting, the oldest first.
      candidatos: (ctx) => pendientes(ctx.estado).slice(0, 2).map((x) => ({ params: { politica: x.id }, aportes: { estabilidad: 0.3, imagen: 0.1 } })),
    },
  },
];

export const sistemaGestion: SystemDef<EstadoGestion> = {
  id: 'gestion',
  version: 1,
  dependeDe: ['congreso', 'ejecutivo', 'actores'],
  contenido: [{ tipo: 'gestion.datos', archivo: 'gestion/gestion.yaml', esquema: esquemaGestion }],
  acciones: ACCIONES,
  suscripciones: { 'congreso.leyPromulgada': alPromulgar },
  tiposEfecto: [
    {
      op: 'registrar_politica',
      esquema: () => z.object({ op: z.literal('registrar_politica'), politica: z.record(z.string(), z.unknown()) }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const s = est(rt.state);
        const p = e.politica as unknown as Politica;
        if (!s.politicas.some((x) => x.id === p.id)) s.politicas.push(p);
      },
    },
    {
      op: 'avanzar_politica',
      esquema: () => z.object({ op: z.literal('avanzar_politica'), id: z.string(), etapa: z.enum(ETAPAS_GESTION), avance: z.number().min(0).max(100).optional(), reclamada: z.boolean().optional() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const p = est(rt.state).politicas.find((x) => x.id === e.id);
        if (!p) return;
        if (e.etapa === 'en_ejecucion' && p.etapa === 'aprobada') p.reglamentada = rt.today;
        if (e.etapa === 'implementada' && p.implementada === null) p.implementada = rt.today;
        p.etapa = e.etapa as EtapaGestion;
        if (e.avance !== undefined) p.avance = e.avance as number;
        if (e.reclamada !== undefined) p.reclamada = e.reclamada as boolean;
      },
    },
  ],
  estadoInicial: () => ({ politicas: [] }),
  procesos: [
    {
      id: 'gestion.mes',
      fase: 'cierre',
      frecuencia: { tipo: 'mensual', dia: 1 },
      ejecutar(ctx) {
        const d = datos(ctx);
        const pres = presidenteActual(ctx.estado);
        for (const p of [...ctx.propio.politicas]) {
          if (p.etapa === 'aprobada' && !p.reclamada && ctx.hoy - p.promulgada > d.plazo_reglamentar) {
            const efectos: Effect[] = [
              { op: 'avanzar_politica', id: p.id, etapa: 'aprobada', reclamada: true },
              { op: 'impacto_opinion', evento: 'ley_sin_reglamentar' },
              { op: 'hecho', tipo: 'ley_sin_reglamentar', etiquetas: [p.accion], actores: pres ? [pres] : [], datos: { ley: p.ley, titulo: p.titulo }, importancia: 2 },
              { op: 'senal', nombre: 'gestion.sin_reglamentar', datos: { ley: p.ley, titulo: p.titulo, autor: p.autor } },
            ];
            // Whoever wrote it, if it was not the President, takes it personally.
            if (pres && p.autor !== pres && personajes(ctx.estado)[p.autor]) efectos.push({ op: 'relacion', de: p.autor, hacia: pres, valor: -10, texto: `No reglamenta su ley: ${p.titulo}`, dias: 365 });
            ctx.aplicar(efectos, CAUSA);
            continue;
          }
          if (p.etapa !== 'en_ejecucion') continue;
          const r = d.requisitos[p.accion];
          const avance = clamp(p.avance + (100 / (r?.meses ?? 6)) * capacidad(ctx.estado, p.area, d) * 2, 0, 100);
          if (avance < 100) {
            ctx.aplicar([{ op: 'avanzar_politica', id: p.id, etapa: 'en_ejecucion', avance }], CAUSA);
            continue;
          }
          ctx.aplicar([
            { op: 'avanzar_politica', id: p.id, etapa: 'implementada', avance: 100 },
            ...(pres ? [{ op: 'impacto_opinion', evento: 'ley_implementada' } as Effect] : []),
            { op: 'hecho', tipo: 'ley_implementada', etiquetas: [p.accion], actores: pres ? [pres] : [], datos: { ley: p.ley, titulo: p.titulo }, importancia: 2 },
            { op: 'senal', nombre: 'gestion.implementada', datos: { ley: p.ley, titulo: p.titulo } },
          ], CAUSA);
        }
        const s = ctx.propio;
        const hechas = s.politicas.filter((p) => p.etapa === 'implementada');
        if (hechas.length > d.archivo) {
          const fuera = new Set(hechas.slice(0, hechas.length - d.archivo).map((p) => p.id));
          s.politicas = s.politicas.filter((p) => !fuera.has(p.id));
        }
      },
    },
  ],
};
