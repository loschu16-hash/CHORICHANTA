/**
 * Formation and sanction of laws (Etapa 5A, CN arts. 52, 57, 64, 77–82,
 * D-038 and D-039). Pure functions for the procedural rules (majorities,
 * chamber of origin, committee composition, a seat's vote) plus the helpers
 * other systems use to send a measure to Congress (`legislar`) and to apply it
 * once it is promulgated (`alPromulgarse`).
 */
import { z } from 'zod';
import type { Actor } from '../../core/actors';
import { toYMD, type Day } from '../../core/calendar';
import type { EstadoActores } from '../actores/modelo';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { EffectError, type Effect } from '../../core/effects';
import type { SignalHandler, SimContext } from '../../core/system';
import { EJES, type Ideologia } from '../comun/ideologia';
import { dictarLey, marcoDeFacto, sinCongreso } from '../ejecutivo/facto';
import { dhondt } from '../comun/electoral';

export type Camara = 'diputados' | 'senado';
export type Voto = 'si' | 'no' | 'abstencion';
/**
 * `simple`: absolute majority of the votes cast (⚠ reglamentos); `absoluta_total`: of all members (CN arts. 75 inc. 2–3, 77);
 * `absoluta_presentes`: of the members present, abstentions included (Ley 26.122 art. 23);
 * `dos_tercios`: two thirds of the votes (CN art. 83; sobre tablas ⚠ reglamentos).
 */
export type Mayoria = 'simple' | 'absoluta_total' | 'absoluta_presentes' | 'dos_tercios' | 'dos_tercios_total';
/** `resuelto`: a decree's control ended (ratified or repealed, see `Control.resultado`). */
export type EtapaProyecto = 'comision' | 'orden_del_dia' | 'sancionado' | 'promulgado' | 'desechado' | 'resuelto';

export function esquemaCalibracionCongreso() {
  const peso = z.number();
  const orientacion = z.object(Object.fromEntries(EJES.map((e) => [e, z.number().min(-100).max(100).optional()]))).strict();
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      tramite: z
        .object({
          dias_estudio: z.number().int().min(1),
          dias_reconsiderar: z.number().int().min(1),
          dias_observaciones: z.number().int().min(0),
          dia_sesion: z.object({ diputados: z.number().int().min(0).max(6), senado: z.number().int().min(0).max(6) }).strict(),
          proyectos_por_sesion: z.number().int().min(1),
          abstenciones_cuentan: z.boolean(),
        })
        .strict(),
      comisiones: z
        .array(
          z
            .object({
              id: z.string().min(1),
              camara: z.enum(['diputados', 'senado']),
              nombre: z.string().min(1),
              miembros: z.number().int().min(3),
              materias: z.array(z.string()),
            })
            .strict(),
        )
        .min(2),
      consentimiento: z.object({ cortesia: z.number() }).strict(),
      acuerdo: z.object({ corte: z.number(), tribunales: z.number(), embajadas: z.number() }).strict(),
      responsabilidad: z
        .object({
          causas: z.number().min(0),
          prudencia: z.object({ interpelacion: z.number(), censura: z.number(), juicio_politico: z.number(), desafuero: z.number() }).strict(),
          dias_entre_votaciones: z.number().int().min(1),
          aceptar_renuncia: z.number(),
        })
        .strict(),
      enmiendas: z.object({ intensidad_moderada: z.number().min(0).max(1) }).strict(),
      iniciativa: z.object({ proyectos_por_anio: z.number().int().min(0) }).strict(),
      bicameral: z.object({ miembros_por_camara: z.number().int().min(1), dias_habiles_dictamen: z.number().int().min(1) }).strict(),
      control: z.object({ base: orientacion, medidas: z.record(z.string(), z.string()) }).strict(),
      voto: z
        .object({
          ideologia: peso,
          autor: peso,
          oficialismo: peso,
          interbloque: peso,
          gobernador: peso,
          compromiso: peso,
          /** What an unusually popular President adds to their own bills (7A). */
          popularidad: peso,
          umbral_apoyo: z.number().min(0),
          umbral_quorum: z.number().max(1),
          dispersion: z.number().min(0),
          banda_abstencion: z.number().min(0),
          ausentismo: z.number().min(0).max(0.5),
        })
        .strict(),
      orientaciones: z.record(z.string(), orientacion),
    })
    .strict()
    .superRefine((c, ctx) => {
      for (const [medida, o] of Object.entries(c.control.medidas)) {
        if (!c.orientaciones[o]) ctx.addIssue({ code: 'custom', message: `control.medidas.${medida}: no existe la orientación "${o}"` });
      }
      for (const cam of ['diputados', 'senado'] as const) {
        if (!c.comisiones.some((x) => x.camara === cam)) ctx.addIssue({ code: 'custom', message: `no hay comisiones de ${cam}` });
      }
    });
}
export type CalibracionCongreso = z.infer<ReturnType<typeof esquemaCalibracionCongreso>>;

/** Tally of a vote, in committee or on the floor. */
export interface Votacion {
  dia: Day;
  camara: Camara;
  /** `bicameral`: Comisión Bicameral Permanente (its `camara` is the bill's, meaningless); `sobre_tablas`: the motion to skip committee. */
  instancia: 'comision' | 'recinto' | 'sobre_tablas' | 'insistencia' | 'bicameral' | 'redaccion';
  /** The text voted had changes from the chamber's committee (5C3). */
  enmendado?: boolean;
  /** Seats counted for the quorum when the vote was called (floor only). */
  presentesQuorum: number;
  quorum: boolean;
  si: number;
  no: number;
  abstenciones: number;
  ausentes: number;
  /** Affirmative votes needed. */
  requerido: number;
  aprobado: boolean;
  /** Per bloc: [si, no, abstenciones, ausentes]. */
  porBloque: Record<string, [number, number, number, number]>;
  /** Nominal votes of the key legislators (characters). */
  nominales: Record<string, Voto | 'ausente'>;
  /** Who broke a tie (CN art. 57 in the Senate), if anyone. */
  desempate: string | null;
}

/** One measure inside a bill (5C3): most bills have one; an omnibus bill, several with normative autonomy (CN art. 80). */
export interface Parte {
  titulo: string;
  /** What makes two measures "the same" (art. 81, duplicates). */
  clave: string;
  /** Action whose measure the law enacts, and its parameters. */
  accion: string;
  params: unknown;
  materias: string[];
  orientacion: Partial<Ideologia>;
  /** 1 = as presented; less = moderated by an amendment: it weighs less ideologically. */
  intensidad: number;
  /** Milder version a chamber may approve instead, or null if it has none (or it was already moderated). */
  moderada: { titulo: string; params: unknown } | null;
}

export interface Proyecto {
  id: string;
  fundamentacion?: string;
  objecionesVeto?: string;
  titulo: string;
  /** What makes two bills "the same" for the one-year bar of art. 81. */
  clave: string;
  /** Action that presented it (its measures are in `partes`). */
  accion: string;
  /** Current text. */
  partes: Parte[];
  /** Text of the chamber of origin while the revising chamber's changes are pending (CN art. 81), or null. */
  original: Parte[] | null;
  /** Majority the chamber of origin needs to insist on its text, while that vote is pending (CN art. 81). */
  redaccion: 'absoluta_presentes' | 'dos_tercios' | null;
  autor: string;
  materias: string[];
  mayoria: Mayoria;
  origen: Camara;
  camara: Camara;
  etapa: EtapaProyecto;
  comision: string;
  presentado: Day;
  /** Comisión: next day the committee considers it. Orden del día: first day it can reach the floor. */
  revisar: Day;
  /** Last day of the Executive's ten working days (art. 80); null until sanctioned. */
  plazoPromulgacion: Day | null;
  /** Year it was totally rejected (art. 81), or null. */
  desechadoEn: number | null;
  ley: string | null;
  votaciones: Votacion[];
  /** Votes the key legislators announced for the next vote in their chamber (action `congreso.votar`). */
  votosAnunciados: Record<string, Voto>;
  /**
   * `ley`: a bill. `control`: a decree under Congress's review (DNU, or siege / intervention decreed in recess); what is
   * voted is its rejection. `consentimiento`: one chamber lets a member take office in the Executive (CN art. 72); no text.
   * `acuerdo`: the Senate's agreement to appoint judges and ambassadors (CN art. 99 inc. 4 and 7); its part holds the candidate's ideas.
   */
  tipo: 'ley' | 'control' | 'consentimiento' | 'mocion' | 'acuerdo';
  /** `mocion`: summons, censure or impeachment (5D); `autor` is then the President, who answers for the Government. */
  mocion: Mocion | null;
  /** The Executive vetoed it (CN art. 83): it can no longer be vetoed, and it is under insistence while `insistencia`. */
  vetado: boolean;
  insistencia: boolean;
  /** Legislator who asked to treat it "sobre tablas" at the next session of the chamber, or null. */
  sobreTablas: string | null;
  control: Control | null;
  /** Support committed for this bill (5C1): governor → their province; key legislator → null. */
  compromisos: Record<string, string | null>;
  /** Governors openly against it, with their province: their legislators follow (5C4). */
  oposiciones: Record<string, string>;
}

export type ClaseMocion = 'interpelacion' | 'censura' | 'juicio_politico' | 'desafuero';
/** A motion against an official (5D). */
export interface Mocion {
  clase: ClaseMocion;
  objetivo: string;
  /** Office for which they answer. */
  cargo: string;
  impulsor: string;
  /** Censure: questioning first, then removal. Impeachment: accusation by Diputados, trial by the Senate. */
  fase: 'interpelacion' | 'remocion' | 'acusacion' | 'juicio';
  /** Chambers that already voted for the removal (CN art. 101). */
  camaras: Camara[];
}

/** Review of a decree by Congress (Ley 26.122; CN art. 75 incs. 29 and 31). */
export interface Control {
  norma: string;
  medida: string;
  /** Last working day of the Bicameral's term to report (Ley 26.122 art. 19). */
  plazoDictamen: Day;
  dictamen: 'rechazo' | 'validez' | 'sin_dictamen' | null;
  pronunciamientos: Partial<Record<Camara, 'rechazo' | 'aprobacion'>>;
  /** First day each chamber takes it up again after a vote without a majority either way. */
  espera: Partial<Record<Camara, Day>>;
  resultado: 'derogado' | 'ratificado' | null;
}

export const otraCamara = (c: Camara): Camara => (c === 'diputados' ? 'senado' : 'diputados');

// ---------------------------------------------------------------- procedural rules

/** Rule ids behind each restriction (cited to the player). */
export const FUENTES_TRAMITE = [
  'CN-072', 'CN-071', 'CN-101', 'CN-053', 'CN-070', 'CN-088',
  'CN-052', 'CN-057', 'CN-064', 'CN-075-2', 'CN-077', 'CN-078', 'CN-080', 'CN-081', 'CN-083', 'CN-099-9', 'CN-006', 'CN-023',
  'L-26122', 'REG-CAMARAS', 'L-24156-26',
];

/** Orientation of a decree under review: the exceptional instrument (`base`) and the measure's own axes, which prevail. */
export function orientacionControl(cal: CalibracionCongreso, medida: string): Partial<Ideologia> {
  const clave = cal.control.medidas[medida];
  return { ...cal.control.base, ...(clave ? cal.orientaciones[clave] : {}) };
}

/** Majority a bill needs given its subject matters. */
export function mayoriaRequerida(materias: string[]): Mayoria {
  if(materias.includes("reforma_constitucional"))return "dos_tercios_total";
  // CN art. 75 inc. 24: treaties that hand over powers; the first of the two steps needs only those present.
  if (materias.includes('integracion')) return 'absoluta_total';
  if (materias.includes('integracion_declaracion')) return 'absoluta_presentes';
  // CN art. 77 (electoral regime and parties) and art. 75 inc. 2 (coparticipation law-agreement).
  return materias.some((m) => m === 'electoral' || m === 'partidos' || m === 'coparticipacion') ? 'absoluta_total' : 'simple';
}

/** Chamber where a bill must start, or null if it may start in either (CN art. 77). */
export function camaraObligatoria(materias: string[]): { camara: Camara; fuente: string } | null {
  if (materias.includes('coparticipacion')) return { camara: 'senado', fuente: 'CN-075-2' };
  if (materias.includes('tributaria')) return { camara: 'diputados', fuente: 'CN-052' };
  if (materias.includes('presupuestaria')) return { camara: 'diputados', fuente: 'L-24156-26' };
  return null;
}

/**
 * Affirmative votes needed and whether the motion passes.
 * `simple`: more yes than no (absolute majority of the votes cast; ⚠ abstentions not counted unless the
 * calibration says so). `absoluta_total`: yes ≥ absolute majority of all members.
 */
export function resultado(
  mayoria: Mayoria, miembros: number, si: number, no: number, abstenciones: number, abstencionesCuentan: boolean,
): { requerido: number; aprobado: boolean; empate: boolean } {
  if(mayoria==='dos_tercios_total'){const requerido=Math.ceil(miembros*2/3);return {requerido,aprobado:si>=requerido,empate:false};}
  if (mayoria === 'absoluta_total') {
    const requerido = Math.floor(miembros / 2) + 1;
    return { requerido, aprobado: si >= requerido, empate: false };
  }
  if (mayoria === 'absoluta_presentes') {
    const requerido = Math.floor((si + no + abstenciones) / 2) + 1;
    return { requerido, aprobado: si >= requerido, empate: false };
  }
  if (mayoria === 'dos_tercios') {
    // Two thirds of the votes: yes × 3 ≥ votes × 2, in integers (no floating point).
    const emitidos = si + no + (abstencionesCuentan ? abstenciones : 0);
    const requerido = Math.max(1, Math.ceil((2 * emitidos) / 3));
    return { requerido, aprobado: si > 0 && 3 * si >= 2 * emitidos, empate: false };
  }
  const emitidos = si + no + (abstencionesCuentan ? abstenciones : 0);
  const requerido = Math.floor(emitidos / 2) + 1;
  return { requerido, aprobado: si >= requerido, empate: !abstencionesCuentan && si === no && si > 0 };
}

/** −1..1: how close an ideology is to a bill's orientation, on the axes the bill declares (0 if none). */
export function afinidadOrientacion(ideologia: Ideologia, orientacion: Partial<Ideologia>, escala = 50): number {
  let s = 0;
  let n = 0;
  for (const e of EJES) {
    const o = orientacion[e];
    if (o === undefined) continue;
    s += clamp(1 - Math.abs(ideologia[e] - o) / escala, -1, 1);
    n++;
  }
  return n === 0 ? 0 : s / n;
}

/** −1..1: affinity with a whole text: the mean of its measures, each weighed by its intensity (5C3). */
export function afinidadTexto(ideologia: Ideologia, partes: Parte[]): number {
  if (partes.length === 0) return 0;
  return partes.reduce((s, x) => s + x.intensidad * afinidadOrientacion(ideologia, x.orientacion), 0) / partes.length;
}

/** A bloc's utility for a bill (D-039): ideology, its leader's opinion of the author, belonging to the author's camp. */
export function utilidadBloque(cal: CalibracionCongreso['voto'], afinidad: number, opinionLider: number, oficialista: boolean): number {
  return cal.ideologia * afinidad + cal.autor * clamp(opinionLider / 100, -1, 1) + (oficialista ? cal.oficialismo : 0);
}

export type Posicion = 'a_favor' | 'en_contra' | 'libertad';
export function posicionDe(cal: CalibracionCongreso['voto'], u: number): Posicion {
  return u > cal.umbral_apoyo ? 'a_favor' : u < -cal.umbral_apoyo ? 'en_contra' : 'libertad';
}

/** A seat's vote from its utility (bloc utility plus individual variation). */
export function votoDeUtilidad(u: number, banda: number): Voto {
  return u > banda ? 'si' : u < -banda ? 'no' : 'abstencion';
}

/** Members of each bloc in a committee: proportional to the seats (D'Hondt; ⚠ the reglamentos say "proporcional"). */
export function composicionComision(bancasPorBloque: Record<string, number>, miembros: number): Record<string, number> {
  return dhondt(bancasPorBloque, miembros);
}

/** First committee of the chamber with a matching subject; otherwise the chamber's last one. */
export function comisionDeGiro(cal: CalibracionCongreso, camara: Camara, materias: string[]): string {
  const propias = cal.comisiones.filter((c) => c.camara === camara);
  return (propias.find((c) => c.materias.some((m) => materias.includes(m))) ?? propias[propias.length - 1]!).id;
}

// ---------------------------------------------------------------- helpers for other systems

/** What a system declares when it sends one of its measures to Congress. */
export interface Legislar {
  titulo: string;
  /** Identity of the bill for art. 81 (e.g. 'sectores.expropiar:petrolera_austral'). */
  clave: string;
  materias: string[];
  /** Key of `orientaciones` in the Congress calibration, or the orientation itself. */
  orientacion: string | Partial<Ideologia>;
  /** Chamber the author prefers; the Constitution may impose another one. */
  camara?: Camara | undefined;
  /** Milder version of the measure that Congress may approve instead (5C3). */
  moderada?: { titulo: string; params: unknown } | undefined;
}

interface VistaCongreso {
  proyectos: Record<string, Proyecto>;
}
const vista = (ctx: Pick<SimContext, 'estado'>) => ctx.estado.congreso as VistaCongreso | undefined;

/** Roles that can present bills of their own besides the President (5C2). */
export const ROLES_LEGISLADOR = ['diputado:*', 'senador:*'];

/** Chamber a legislator sits in, or null if the actor is not a legislator. */
export function camaraDeLegislador(actor: Pick<Actor, 'roles'>): Camara | null {
  if (actor.roles.some((r) => r.startsWith('diputado:'))) return 'diputados';
  if (actor.roles.some((r) => r.startsWith('senador:'))) return 'senado';
  return null;
}

/** A legislator can only present laws, never decrees (the Executive's instrument). */
export function motivosDelInstrumento(actor: Pick<Actor, 'roles'>, instrumento: string): string[] {
  if (actor.roles.includes('presidente')) return [];
  return instrumento === 'ley' ? [] : ['Un legislador solo puede presentar un proyecto de ley'];
}

/**
 * Reasons why the bill cannot be presented (empty = it can). Used in the `disponible` of the actions.
 * A legislator presents it in their own chamber (5C2): it must be the one the Constitution requires, if any.
 */
export function motivosParaLegislar(ctx: Pick<SimContext, 'estado' | 'hoy'>, l: Legislar, anio: number, autor?: Pick<Actor, 'id' | 'roles'>): string[] {
  const c = vista(ctx);
  if (!c) return ['No hay Congreso en esta partida'];
  if (sinCongreso(ctx)) return [];
  const motivos: string[] = [];
  const obligatoria = camaraObligatoria(l.materias);
  const propia = autor ? camaraDeLegislador(autor) : null;
  const pedida = propia ?? l.camara;
  if (obligatoria && pedida && pedida !== obligatoria.camara) {
    motivos.push(`Este proyecto debe empezar en ${obligatoria.camara === 'diputados' ? 'Diputados' : 'el Senado'} (${obligatoria.fuente})`);
  }
  if (propia && l.camara && l.camara !== propia) motivos.push('Un legislador presenta sus proyectos en su propia Cámara');
  for (const p of Object.values(c.proyectos)) {
    // Art. 81 bars repeating the rejected BILL; a measure that was inside a rejected omnibus can return on its own.
    const enSuTexto = p.clave === l.clave || p.partes.some((x) => x.clave === l.clave);
    // Two authors may have the same idea: only one's own bill in progress is a duplicate.
    const propio = !autor || p.autor === autor.id;
    if (enSuTexto && propio && (p.etapa === 'comision' || p.etapa === 'orden_del_dia' || p.etapa === 'sancionado')) motivos.push(`Ya hay un proyecto igual en trámite (${p.id})`);
    if (p.clave === l.clave && p.etapa === 'desechado' && p.desechadoEn === anio) motivos.push(`Un proyecto igual fue desechado este año: no puede repetirse en las sesiones de ${anio} (CN-081)`);
  }
  return motivos;
}

/** Whether a measure is already in a bill in progress, whoever presented it: the AI does not repeat what others proposed. */
export function yaPropuesta(ctx: Pick<SimContext, 'estado'>, clave: string): boolean {
  return Object.values(vista(ctx)?.proyectos ?? {}).some(
    (p) => (p.etapa === 'comision' || p.etapa === 'orden_del_dia' || p.etapa === 'sancionado') && p.partes.some((x) => x.clave === clave),
  );
}

/**
 * AI initiative of a key legislator (5C2, D-044): the goals a bill of theirs serves. Their ideology
 * against the bill's orientation weighs most; presenting it also builds image and standing in the party.
 * Returns null once they presented `iniciativa.proyectos_por_anio` bills of their own this year (⚠ behaviour,
 * not a rule: it keeps the floor from being flooded by the twenty key legislators; 0 turns the initiative off).
 */
export function aportesIniciativa(ctx: Pick<SimContext, 'estado' | 'hoy' | 'contenido'>, actor: Actor, orientacion: string): Record<string, number> | null {
  if (!camaraDeLegislador(actor)) return null;
  const pers = (ctx.estado.actores as EstadoActores | undefined)?.personajes[actor.id];
  const c = vista(ctx);
  if (!pers || !c) return null;
  const anio = toYMD(ctx.hoy).y;
  const cal = ctx.contenido<CalibracionCongreso>('congreso.calibracion');
  const propios = Object.values(c.proyectos).filter((p) => p.autor === actor.id && toYMD(p.presentado).y === anio).length;
  if (propios >= cal.iniciativa.proyectos_por_anio) return null;
  const o = cal.orientaciones[orientacion];
  if (!o) return null;
  // Nobody presents a bill against their own ideas, however much noise their judgment has.
  const afin = afinidadOrientacion(pers.ideologia, o);
  return afin > 0 ? { ideologia: afin, imagen: 0.1, liderazgo_partido: 0.1 } : null;
}

/** Effects that send a measure to Congress as a bill (instead of a decree). */
export function legislar(ctx: SimContext, actor: Actor, accion: string, params: unknown, l: Legislar): Effect[] {
  const cal = ctx.contenido<CalibracionCongreso>('congreso.calibracion');
  // Without a Congress the same measure is signed as a norm with the force of law (D-111).
  if (marcoDeFacto(ctx)) return dictarLey(ctx, actor, { titulo: l.titulo, accion, medidas: [{ accion, params: JSON.parse(JSON.stringify(params ?? null)) as unknown, titulo: l.titulo, materias: [...l.materias], via: 'ley' }] });
  const orientacion = typeof l.orientacion === 'string' ? cal.orientaciones[l.orientacion] : l.orientacion;
  if (!orientacion) throw new Error(`congreso.calibracion: falta la orientación "${l.orientacion}"`);
  const origen = camaraObligatoria(l.materias)?.camara ?? camaraDeLegislador(actor) ?? l.camara ?? 'diputados';
  return [
    {
      op: 'presentar_proyecto',
      titulo: l.titulo,
      clave: l.clave,
      accion,
      params: JSON.parse(JSON.stringify(params ?? null)) as unknown,
      autor: actor.id,
      materias: [...l.materias],
      orientacion: { ...orientacion },
      moderada: l.moderada ? (JSON.parse(JSON.stringify(l.moderada)) as { titulo: string; params: unknown }) : null,
      origen,
      comision: comisionDeGiro(cal, origen, l.materias),
      revisar_en_dias: cal.tramite.dias_estudio,
    },
  ];
}

/** A promulgated law, as the signal `congreso.leyPromulgada` carries it. */
export interface LeyPromulgada {
  proyecto: string;
  /** Title of the measure (a law may enact several). */
  titulo: string;
  accion: string;
  params: unknown;
  ley: string;
  autor: string;
}

/**
 * Subscription for the system that owns a measure: when a law enacting one of
 * its actions is promulgated, it applies the measure with its own write rights
 * (D-008). If the world changed and the measure no longer applies, nothing is
 * applied and the law is recorded as without effect.
 */
/** What a measure does when the law that enacts it is promulgated. */
export type MedidaPorLey = (ctx: SimContext, params: any, ley: LeyPromulgada) => Effect[];

export function alPromulgarse(medidas: Record<string, MedidaPorLey>): SignalHandler {
  return (s, ctx) => {
    const d = s.datos as LeyPromulgada;
    const medida = medidas[d.accion];
    if (!medida) return;
    const causa: Cause = { tipo: 'senal', id: 'congreso.leyPromulgada', ...(s.causa ? { origen: s.causa } : {}) };
    try {
      ctx.aplicar(medida(ctx, d.params, d), causa);
    } catch (err) {
      if (!(err instanceof EffectError)) throw err;
      ctx.aplicar(
        [{ op: 'hecho', tipo: 'ley_sin_efecto', etiquetas: [d.proyecto], datos: { ley: d.ley, motivo: err.message }, importancia: 3 }],
        causa,
      );
    }
  };
}
