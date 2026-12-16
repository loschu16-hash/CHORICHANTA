/**
 * The revenue-sharing agreement (Etapa 5C4, CN art. 75 inc. 2, D-046): a new
 * regime needs agreements between the Nation and the provinces, a law that
 * starts in the Senate with the absolute majority of all members of both
 * chambers, and the approval of the provinces. Until then Ley 23.548 rules.
 * State and effects live here; the President's actions, in `ejecutivo/convenio.ts`.
 */
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { EffectError, type Effect, type EffectRuntime, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { SignalHandler, SimContext } from '../../core/system';
import type { Proyecto } from '../congreso/legislativo';
import { participaciones, type DatosCoparticipacion, type EstadoFiscal } from './modelo';

/** Distribution in force when it is not the one of Ley 23.548. */
export interface RegimenCoparticipacion {
  /** % of the mass for the Nation; the provinces get what is left after the art. 3 c) and d) shares. */
  nacion: number;
  /** % of the provinces' part for each one. */
  secundaria: Record<string, number>;
}

export interface Convenio extends RegimenCoparticipacion {
  id: string;
  convocado: Day;
  etapa: 'firma' | 'congreso' | 'adhesion';
  /** Answers of the provinces: to the agreement first; to the law once it is promulgated. */
  respuestas: Record<string, 'si' | 'no'>;
  proyecto: string | null;
  ley: string | null;
}

const fiscal = (estado: Record<string, unknown>) => estado.fiscal as EstadoFiscal;

/** The regime's data with a new distribution on top. */
export function conRegimen(base: DatosCoparticipacion, r: RegimenCoparticipacion | null): DatosCoparticipacion {
  if (!r) return base;
  const { recupero_nivel_relativo: c, fondo_atn: d } = base.primaria;
  return { ...base, primaria: { ...base.primaria, nacion: r.nacion, provincias: 100 - c - d - r.nacion }, secundaria: r.secundaria };
}

/** Revenue-sharing rules in force today. */
export const coparticipacionVigente = (ctx: Pick<SimContext, 'estado' | 'contenido'>): DatosCoparticipacion =>
  conRegimen(ctx.contenido<DatosCoparticipacion>('fiscal.coparticipacion'), fiscal(ctx.estado)?.regimen ?? null);

/** The provinces' part, moved `peso` % of the way from the current coefficients to each one's share of the population. */
export function repartoPorPoblacion(actual: Record<string, number>, poblacion: Record<string, number>, peso: number): Record<string, number> {
  const ids = Object.keys(actual);
  const total = ids.reduce((s, id) => s + (poblacion[id] ?? 0), 0);
  return Object.fromEntries(ids.map((id) => [id, (actual[id]! * (100 - peso)) / 100 + (peso * (poblacion[id] ?? 0)) / total]));
}

/** What each jurisdiction gains or loses with a new regime, as a fraction of what it gets today (0.1 = 10 % more). */
export function variaciones(ctx: Pick<SimContext, 'estado' | 'contenido'>, r: RegimenCoparticipacion): Record<string, number> {
  const base = coparticipacionVigente(ctx);
  const antes = participaciones(base);
  const despues = participaciones(conRegimen(base, r));
  return Object.fromEntries(Object.keys(antes).map((id) => [id, despues[id]! / antes[id]! - 1]));
}

/** The 23 provinces that must approve it. The City of Buenos Aires shares the money, but the Constitution asks for the provinces' approval. */
export const provinciasQueAprueban = (f: EstadoFiscal): string[] => Object.keys(f.provincias).filter((id) => id !== 'caba');

function entrarEnVigorSiCorresponde(rt: EffectRuntime, causa: Cause): void {
  const f = fiscal(rt.state);
  const c = f.convenio!;
  if (c.etapa !== 'adhesion' || !provinciasQueAprueban(f).every((id) => c.respuestas[id] === 'si')) return;
  f.regimen = { nacion: c.nacion, secundaria: { ...c.secundaria } };
  f.convenio = null;
  rt.history.add({
    id: rt.nextId('hecho'), dia: rt.today, tipo: 'coparticipacion_nueva', etiquetas: [c.id], actores: [], datos: { ley: c.ley, nacion: c.nacion }, importancia: 5, causa,
  });
  rt.bus.emit({ nombre: 'fiscal.coparticipacionNueva', datos: { ley: c.ley, nacion: c.nacion }, dia: rt.today, causa });
}

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };

export const TIPOS_EFECTO_CONVENIO: TipoEfecto[] = [
  {
    op: 'abrir_convenio',
    esquema: () =>
      z.object({ op: z.literal('abrir_convenio'), id: z.string(), nacion: z.number(), secundaria: z.record(z.string(), z.number()), ausentes: z.array(z.string()) }).strict(),
    verificar(_e, rt) {
      const c = fiscal(rt.state).convenio;
      // A promulgated law that some province never approves does not stop a new agreement from replacing it.
      if (c?.etapa === 'congreso') throw new EffectError('abrir_convenio: hay una ley-convenio en el Congreso');
    },
    aplicar(e, _causa, rt) {
      fiscal(rt.state).convenio = {
        id: e.id as string, nacion: e.nacion as number, secundaria: { ...(e.secundaria as Record<string, number>) }, convocado: rt.today, etapa: 'firma',
        respuestas: Object.fromEntries((e.ausentes as string[]).map((p) => [p, 'no'])), proyecto: null, ley: null,
      };
    },
  },
  {
    op: 'responder_convenio',
    esquema: () => z.object({ op: z.literal('responder_convenio'), convenio: z.string(), provincia: z.string(), respuesta: z.enum(['si', 'no']) }).strict(),
    verificar() {},
    aplicar(e, causa, rt) {
      const c = fiscal(rt.state).convenio;
      // An answer to an agreement that was replaced, or that comes once Congress is voting, no longer counts.
      if (!c || c.id !== e.convenio || c.etapa === 'congreso') return;
      const provincia = e.provincia as string;
      c.respuestas[provincia] = e.respuesta as 'si' | 'no';
      rt.bus.emit({ nombre: 'fiscal.respuestaConvenio', datos: { provincia, respuesta: e.respuesta, etapa: c.etapa }, dia: rt.today, causa });
      entrarEnVigorSiCorresponde(rt, causa);
    },
  },
  {
    op: 'avanzar_convenio',
    esquema: () => z.object({ op: z.literal('avanzar_convenio'), proyecto: z.string().optional(), ley: z.string().optional(), fracaso: z.boolean().optional() }).strict(),
    verificar(e, rt) {
      const c = fiscal(rt.state).convenio;
      if (!c || (e.ley && c.etapa !== 'congreso')) throw new EffectError('avanzar_convenio: no hay un acuerdo federal que corresponda a esa ley');
    },
    aplicar(e, causa, rt) {
      const f = fiscal(rt.state);
      const c = f.convenio!;
      if (e.fracaso) {
        f.convenio = null;
      } else if (e.proyecto) {
        c.etapa = 'congreso';
        c.proyecto = e.proyecto as string;
      } else if (e.ley) {
        // The governors who signed the agreement have their province approve the law; the others are asked again.
        c.etapa = 'adhesion';
        c.ley = e.ley as string;
        c.respuestas = Object.fromEntries(Object.entries(c.respuestas).filter(([, r]) => r === 'si'));
        entrarEnVigorSiCorresponde(rt, causa);
      }
    },
  },
];

export const ACCION_LEY_CONVENIO = 'ejecutivo.enviar_ley_convenio';

/** The agreement reaches Congress: the governors who signed commit their legislators; those who refused turn theirs against it. */
export const alPresentarConvenio: SignalHandler = (s, ctx) => {
  const d = s.datos as { proyecto: string; accion: string };
  const c = fiscal(ctx.estado).convenio;
  if (d.accion !== ACCION_LEY_CONVENIO || !c) return;
  const jur = (ctx.estado.provincias as { jurisdicciones: Record<string, { gobernador: string | null }> }).jurisdicciones;
  const efectos: Effect[] = [{ op: 'avanzar_convenio', proyecto: d.proyecto }];
  for (const [provincia, r] of Object.entries(c.respuestas)) {
    const personaje = jur[provincia]?.gobernador;
    if (personaje) efectos.push({ op: r === 'si' ? 'comprometer_apoyo' : 'oponerse_proyecto', proyecto: d.proyecto, personaje, provincia });
  }
  ctx.aplicar(efectos, { tipo: 'senal', id: 'congreso.proyectoPresentado', ...(s.causa ? { origen: s.causa } : {}) });
};

/** A rejected law-agreement ends the process: the provinces' signatures were for that text. */
export const alVotarConvenio: SignalHandler = (s, ctx) => {
  const d = s.datos as { proyecto: string };
  const c = fiscal(ctx.estado).convenio;
  if (!c || c.proyecto !== d.proyecto) return;
  const p = (ctx.estado.congreso as { proyectos: Record<string, Proyecto> }).proyectos[d.proyecto];
  if (p?.etapa !== 'desechado') return;
  ctx.aplicar([{ op: 'avanzar_convenio', fracaso: true }], { tipo: 'senal', id: 'congreso.votacion', ...(s.causa ? { origen: s.causa } : {}) });
};
