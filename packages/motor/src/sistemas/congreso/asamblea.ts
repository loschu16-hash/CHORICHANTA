import { dictaduraVigente } from '../../core/regimen';
/**
 * The Legislative Assembly: both chambers together (Etapa 5D, D-048). It
 * accepts or rejects the resignation of the President or the Vice President (CN
 * art. 75 inc. 21) and, when both are missing, chooses who will be President
 * (CN art. 88, Ley 20.972 as amended by Ley 25.716).
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { EffectError, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, ProcessDef, SignalHandler } from '../../core/system';
import type { EstadoActores } from '../actores/modelo';
import { afinidad } from '../comun/ideologia';
import { opinionEntre } from '../provincias/dinamica';
import { conduccion, enSuCampo } from './bloques';
import type { Banca, EstadoCongreso } from './index';
import { ROLES_LEGISLADOR, type CalibracionCongreso } from './legislativo';

export interface Asamblea {
  clase: 'renuncia' | 'eleccion';
  fecha: Day;
  /** Ley 20.972 art. 2: the first call needs two thirds of each chamber; the second, a simple majority. */
  convocatoria: 1 | 2;
  /** Who resigns, and from which office. */
  personaje: string | null;
  cargo: 'presidente' | 'vicepresidente' | null;
  /** Votes announced by players: 'si' / 'no' on a resignation, a candidate's id in an election. */
  votos: Record<string, string>;
}

const cong = (estado: GameState) => estado.congreso as EstadoCongreso;
const personajes = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
const CAUSA: Cause = { tipo: 'proceso', id: 'congreso.asamblea' };
const MANDATO_POPULAR = /^(senador|diputado|gobernador):/;

/** Ley 20.972 art. 4 and CN art. 89: a senator, deputy or governor, at least thirty years old (⚠ born Argentine: assumed). */
export function puedeSerDesignado(estado: GameState, id: string, hoy: Day): boolean {
  const p = personajes(estado)[id];
  return !!p?.activo && toYMD(hoy).y - p.nacimiento > 30 && (estado.nucleo.actores[id]?.roles ?? []).some((r) => MANDATO_POPULAR.test(r));
}

/** Who each party puts forward: its leader if the law allows it; otherwise, its best known eligible figure. */
export function candidatos(estado: GameState, hoy: Day): string[] {
  const partidos = (estado.partidos as { partidos: Record<string, { id: string; lider: string }> }).partidos;
  const out: string[] = [];
  for (const p of Object.values(partidos)) {
    const posibles = Object.values(personajes(estado)).filter((x) => x.partido === p.id && puedeSerDesignado(estado, x.id, hoy));
    const elegido = posibles.find((x) => x.id === p.lider) ?? posibles.sort((a, b) => b.notoriedad - a.notoriedad || a.id.localeCompare(b.id))[0];
    if (elegido) out.push(elegido.id);
  }
  return out;
}

interface Votante {
  banca: Banca;
  /** Character whose opinion decides the vote: the legislator or, for the rest, whoever leads the bloc. */
  quien: string;
  jugador: boolean;
}

export function presentes(ctx: ProcessContext<EstadoCongreso>, cal: CalibracionCongreso, anunciados: Record<string, string>): Votante[] {
  const est = ctx.propio;
  return Object.values(est.bancas)
    .sort((a, b) => a.id.localeCompare(b.id))
    .flatMap((banca): Votante[] => {
      const cond = est.bloques[banca.bloque] ? conduccion(ctx.estado, est.bloques[banca.bloque]!) : null;
      const quien = banca.titular ?? cond?.lider;
      if (!quien) return [];
      const jugador = !!banca.titular && ctx.estado.nucleo.actores[banca.titular]?.controlador === 'jugador';
      if (jugador) return anunciados[quien] ? [{ banca, quien, jugador }] : [];
      return !banca.titular && ctx.rngPropio.chance(cal.voto.ausentismo) ? [] : [{ banca, quien, jugador }];
    });
}

/** How much a voter likes a candidate for President: their own party first, then ideas and personal regard. ⚠ A calibrar. */
function preferencia(ctx: ProcessContext<EstadoCongreso>, v: Votante, candidato: string): number {
  const ps = personajes(ctx.estado);
  const [a, b] = [ps[v.quien], ps[candidato]];
  if (!a || !b) return -1;
  const propio = b.partido === v.banca.partido ? 0.6 : 0;
  return propio + 2 * (afinidad(a.ideologia, b.ideologia) - 0.75) + 0.5 * (v.quien === candidato ? 1 : opinionEntre(ctx.estado, v.quien, candidato, ctx.hoy) / 100);
}

export function elegir(ctx: ProcessContext<EstadoCongreso>, votantes: Votante[], lista: string[], anunciados: Record<string, string>): Map<string, number> {
  const votos = new Map(lista.map((c) => [c, 0]));
  for (const v of votantes) {
    const anunciado = v.jugador ? anunciados[v.quien] : undefined;
    if (anunciado !== undefined) {
      if (votos.has(anunciado)) votos.set(anunciado, votos.get(anunciado)! + 1);
      continue;
    }
    let mejor = lista[0]!;
    let u = -Infinity;
    for (const c of lista) {
      const x = preferencia(ctx, v, c) + (v.banca.titular ? 0 : 0.1 * ctx.rngPropio.normal());
      if (x > u) [mejor, u] = [c, x];
    }
    votos.set(mejor, votos.get(mejor)! + 1);
  }
  return votos;
}

function tratarRenuncia(ctx: ProcessContext<EstadoCongreso>, votantes: Votante[], cal: CalibracionCongreso): void {
  const a = ctx.propio.asamblea!;
  let si = 0;
  for (const v of votantes) {
    if (v.jugador) {
      if (a.votos[v.quien] === 'si') si++;
      continue;
    }
    const op = v.quien === a.personaje ? 1 : opinionEntre(ctx.estado, v.quien, a.personaje!, ctx.hoy) / 100;
    const propio = enSuCampo(ctx.estado, ctx.propio.bloques[v.banca.bloque]!, a.personaje) ? cal.voto.oficialismo : 0;
    if (cal.responsabilidad.aceptar_renuncia - cal.voto.autor * op - propio + 0.1 * ctx.rngPropio.normal() > 0) si++;
  }
  const acepta = si > votantes.length / 2;
  const { personaje, cargo } = a;
  ctx.propio.asamblea = null;
  ctx.aplicar(
    [{ op: 'hecho', tipo: acepta ? 'renuncia_aceptada' : 'renuncia_rechazada', etiquetas: [cargo!], actores: [personaje!], datos: { si, no: votantes.length - si }, importancia: 5 }],
    CAUSA,
  );
  ctx.emitir('congreso.asamblea', { clase: 'renuncia', personaje, cargo, acepta, si, no: votantes.length - si }, CAUSA);
  if (acepta) ctx.emitir('ejecutivo.vacancia', { cargo, motivo: 'renuncia' }, CAUSA);
}

function elegirPresidente(ctx: ProcessContext<EstadoCongreso>, votantes: Votante[]): void {
  const lista = candidatos(ctx.estado, ctx.hoy);
  const orden = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const { votos: anunciados } = ctx.propio.asamblea!;
  const mayoria = Math.floor(votantes.length / 2) + 1;
  let votos = orden(elegir(ctx, votantes, lista, anunciados));
  let vueltas = 1;
  // Ley 20.972 art. 3: without an absolute majority, a second vote between the two most voted; a tie is voted again, and then whoever presides decides.
  if (votos[0]![1] < mayoria && votos.length > 1) {
    const dos = votos.slice(0, 2).map(([c]) => c);
    votos = orden(elegir(ctx, votantes, dos, anunciados));
    vueltas++;
    if (votos[0]![1] === votos[1]![1]) {
      votos = orden(elegir(ctx, votantes, dos, anunciados));
      vueltas++;
    }
    if (votos[0]![1] === votos[1]![1]) {
      const preside = titular(ctx.estado, 'vicepresidente') ?? titular(ctx.estado, 'presidente_provisional_senado');
      if (preside && opinionEntre(ctx.estado, preside, dos[1]!, ctx.hoy) > opinionEntre(ctx.estado, preside, dos[0]!, ctx.hoy)) votos = [[dos[1]!, votos[0]![1] + 1], [dos[0]!, votos[0]![1]]];
    }
  }
  const [ganador, n] = votos[0]!;
  ctx.propio.asamblea = null;
  ctx.aplicar([{ op: 'designar_presidente', personaje: ganador, votos: n, presentes: votantes.length }], CAUSA);
  ctx.emitir('congreso.asamblea', { clase: 'eleccion', personaje: ganador, votos: n, presentes: votantes.length, vueltas }, CAUSA);
}

export const PROCESO_ASAMBLEA: ProcessDef<EstadoCongreso> = {
  // It meets by force of the law, also during the recess.
  id: 'congreso.asamblea',
  fase: 'instituciones',
  frecuencia: { tipo: 'diaria' },
  ejecutar(ctx) {
    if (dictaduraVigente(ctx.estado, ctx.hoy)) return;
    const a = ctx.propio.asamblea;
    if (!a || ctx.hoy < a.fecha) return;
    if (a.clase === 'renuncia' && !ctx.estado.nucleo.actores[a.personaje!]?.roles.includes(a.cargo!)) {
      ctx.propio.asamblea = null; // no longer in office: nothing to accept
      return;
    }
    const cal = ctx.contenido<CalibracionCongreso>('congreso.calibracion');
    const votantes = presentes(ctx, cal, a.votos);
    const hayQuorum = (['diputados', 'senado'] as const).every((c) => {
      const total = Object.values(ctx.propio.bancas).filter((b) => b.camara === c).length;
      const n = votantes.filter((v) => v.banca.camara === c).length;
      return a.convocatoria === 1 ? 3 * n >= 2 * total : 2 * n > total;
    });
    if (!hayQuorum) {
      a.convocatoria = 2;
      a.fecha = ctx.hoy + 2;
      return;
    }
    if (a.clase === 'renuncia') tratarRenuncia(ctx, votantes, cal);
    else elegirPresidente(ctx, votantes);
  },
};

/** Both the President and the Vice President are missing: the Assembly meets within 48 hours (Ley 20.972 art. 2). */
export const alQuedarAcefalo: SignalHandler = (s, ctx) => {
  const d = s.datos as { asambleaLegislativa: boolean };
  if (d.asambleaLegislativa) ctx.aplicar([{ op: 'convocar_asamblea', clase: 'eleccion' }], { tipo: 'senal', id: 'ejecutivo.acefalia', ...(s.causa ? { origen: s.causa } : {}) });
};

export const ACCIONES_ASAMBLEA: ActionDef<any>[] = [
  {
    id: 'congreso.renunciar',
    sistema: 'congreso',
    nombre: 'Presentar la renuncia',
    descripcion: 'La renuncia del presidente o del vicepresidente la acepta o la rechaza el Congreso (CN art. 75 inc. 21), reunido en Asamblea dentro de las 48 horas. Si la acepta, asume quien sigue en la línea sucesoria.',
    roles: ['presidente', 'vicepresidente'],
    etiquetas: ['congreso'],
    parametros: z.object({}).strict(),
    disponible: (ctx) => (cong(ctx.estado).asamblea ? ['La Asamblea Legislativa ya está convocada'] : []),
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['congreso'] }),
    ejecutar: (_ctx, actor) => [
      { op: 'convocar_asamblea', clase: 'renuncia', personaje: actor.id, cargo: actor.roles.includes('presidente') ? 'presidente' : 'vicepresidente' },
      { op: 'hecho', tipo: 'renuncia_presentada', actores: [actor.id], importancia: 5 },
    ],
  },
  {
    id: 'congreso.votar_en_asamblea',
    sistema: 'congreso',
    nombre: 'Anunciar el voto en la Asamblea Legislativa',
    descripcion: 'En una renuncia, "si" la acepta y "no" la rechaza. En una elección, el voto es el id de la persona elegida: un senador, diputado o gobernador (Ley 20.972 art. 4).',
    roles: ROLES_LEGISLADOR,
    etiquetas: ['voto'],
    parametros: z.object({ voto: z.string() }).strict(),
    disponible(ctx, _a, p: { voto: string }) {
      const a = cong(ctx.estado).asamblea;
      if (!a) return ['La Asamblea Legislativa no está convocada'];
      if (a.clase === 'renuncia') return p.voto === 'si' || p.voto === 'no' ? [] : ['El voto debe ser "si" o "no"'];
      return candidatos(ctx.estado, ctx.hoy).includes(p.voto) ? [] : [`Candidatos: ${candidatos(ctx.estado, ctx.hoy).join(', ')}`];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['congreso'] }),
    ejecutar: (_ctx, actor, p: { voto: string }) => [{ op: 'anunciar_voto_asamblea', personaje: actor.id, voto: p.voto }],
  },
];

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };

export const TIPOS_EFECTO_ASAMBLEA: TipoEfecto[] = [
  {
    op: 'convocar_asamblea',
    esquema: () =>
      z.object({ op: z.literal('convocar_asamblea'), clase: z.enum(['renuncia', 'eleccion']), personaje: z.string().optional(), cargo: z.enum(['presidente', 'vicepresidente']).optional() }).strict(),
    verificar(e) {
      if (e.clase === 'renuncia' && (!e.personaje || !e.cargo)) throw new EffectError('convocar_asamblea: falta quién renuncia');
    },
    aplicar(e, causa, rt) {
      cong(rt.state).asamblea = {
        clase: e.clase as Asamblea['clase'], fecha: rt.today + 2, convocatoria: 1, personaje: (e.personaje as string | undefined) ?? null,
        cargo: (e.cargo as Asamblea['cargo'] | undefined) ?? null, votos: {},
      };
      rt.bus.emit({ nombre: 'congreso.asambleaConvocada', datos: { clase: e.clase, personaje: e.personaje ?? null }, dia: rt.today, causa });
    },
  },
  {
    op: 'anunciar_voto_asamblea',
    esquema: () => z.object({ op: z.literal('anunciar_voto_asamblea'), personaje: z.string(), voto: z.string() }).strict(),
    verificar(_e, rt) {
      if (!cong(rt.state).asamblea) throw new EffectError('anunciar_voto_asamblea: la Asamblea no está convocada');
    },
    aplicar(e, _c, rt) {
      cong(rt.state).asamblea!.votos[e.personaje as string] = e.voto as string;
    },
  },
];
