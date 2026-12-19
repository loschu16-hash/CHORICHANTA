/**
 * Criminal cases against officials (Etapa 6C, D-052): corruption, disobeying a
 * court and abuse of authority. A case goes on to the end whatever the office,
 * but a sentence is not carried out until the official is separated from it
 * (Ley 25.320 art. 1): legislators by their chamber's two thirds (CN art. 70),
 * the President, the Vice and the justices by impeachment, ministers by the
 * President. The President can pardon (CN art. 99 inc. 5).
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Actor } from '../../core/actors';
import { addMonths, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { EffectError, type Effect, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SimContext } from '../../core/system';
import type { EstadoActores } from '../actores/modelo';
import { esPersonaReal } from '../comun/gobierno';
import type { EstadoCongreso } from '../congreso';
import { decretar } from '../ejecutivo';
import type { EstadoFiscal } from '../fiscal';
import { aliados, type EstadoPartidos } from '../partidos';
import { opinionEntre, provinciaDeGobernador } from '../provincias/dinamica';
import { demoraJudicial, favorDeLosTribunales } from './jueces';
import type { CalibracionJusticia, CausaPenal, Delito, EstadoJusticia } from './modelo';
import { responder, votaLaCorte } from './tribunal';

const jus = (estado: GameState) => estado.justicia as EstadoJusticia;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const calDe = (ctx: Pick<SimContext, 'contenido'>) => ctx.contenido<CalibracionJusticia>('justicia.calibracion');
const roles = (estado: GameState, id: string) => estado.nucleo.actores[id]?.roles ?? [];
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
const CAUSA: Cause = { tipo: 'proceso', id: 'justicia.penal' };

const MINISTERIAL = /^(jefe_gabinete|ministro:.+)$/;
const LEGISLADOR = /^(diputado|senador):/;
/** Offices that must be left before a sentence is carried out. ⚠ Governors have immunity under their own constitutions. */
const PROTEGIDO = /^(presidente|vicepresidente|juez_corte|jefe_gabinete|ministro:.+|diputado:.+|senador:.+|gobernador:.+|interventor:.+)$/;

export const DELITOS: Record<Delito, { nombre: string; regla: string }> = {
  corrupcion: { nombre: 'corrupción', regla: 'CP-256' },
  desobediencia: { nombre: 'desobediencia a la Justicia', regla: 'CP-239' },
  abuso_de_autoridad: { nombre: 'abuso de autoridad', regla: 'CP-248' },
};

// ---------------------------------------------------------------- how it starts

const nueva = (imputado: string, delito: Delito, dia: Day, prueba: number, monto: number, proxima: Day): CausaPenal => ({
  id: '', imputado, delito, dia, prueba, monto, etapa: 'investigacion', proxima, procesado: null, fallos: [], votosAnunciados: {}, resultado: null, pedido: null, cumplida: false, antesDelIndulto: null,
});

/** Defying a court is a crime committed in plain sight. */
export const alDesacatar: SignalHandler = (s, ctx) => {
  const d = s.datos as { presidente: string };
  denunciar(ctx, d.presidente, 'desobediencia', s.causa);
};
/** A decree the Supreme Court annulled as unconstitutional may also be a crime of who signed it. */
export const alFallarLaCorte: SignalHandler = (s, ctx) => {
  const d = s.datos as { causa: string; instancia: string; tipo: string; contra: boolean };
  const c = jus(ctx.estado).causas[d.causa];
  if (c && d.instancia === 'corte' && d.tipo === 'sentencia' && d.contra && c.nivel === 'inconstitucional') denunciar(ctx, c.demandado, 'abuso_de_autoridad', s.causa);
};
/** The same case a discovered kickback opens. */
export const alDenunciarCorrupcion: SignalHandler = (s, ctx) => {
  const d = s.datos as { personaje: string; monto: number };
  const cal = calDe(ctx).penal;
  const prueba = Math.min(1, Math.max(0.05, cal.prueba.corrupcion + cal.prueba.dispersion * ctx.rng('justicia.control').normal()));
  ctx.aplicar([{ op: 'abrir_penal', causa: nueva(d.personaje, 'corrupcion', ctx.hoy, prueba, d.monto, ctx.hoy + cal.plazos.investigacion) }], { tipo: 'senal', id: 'justicia.denunciaCorrupcion', ...(s.causa ? { origen: s.causa } : {}) });
};
function denunciar(ctx: SimContext, imputado: string, delito: 'desobediencia' | 'abuso_de_autoridad', origen: Cause | undefined): void {
  const cal = calDe(ctx).penal;
  if (!ctx.rng('justicia').chance(cal.denuncia[delito])) return;
  ctx.aplicar([{ op: 'abrir_penal', causa: nueva(imputado, delito, ctx.hoy, cal.prueba[delito], 0, ctx.hoy + cal.plazos.investigacion) }], { tipo: 'senal', id: 'justicia.denuncia', ...(origen ? { origen } : {}) });
}

/** How much the courts favour the accused: the judges they named and, for a minister, half of what they owe the President. */
function favor(estado: GameState, id: string): number {
  const pres = titular(estado, 'presidente');
  const propio = favorDeLosTribunales(estado, id);
  return pres && pres !== id && roles(estado, id).some((r) => MINISTERIAL.test(r)) ? Math.max(propio, favorDeLosTribunales(estado, pres) / 2) : propio;
}

// ---------------------------------------------------------------- course

function avisar(ctx: ProcessContext<EstadoJusticia>, c: CausaPenal, evento: string, importancia: 2 | 3 | 4 | 5): void {
  const datos = { causa: c.id, imputado: c.imputado, delito: c.delito, evento };
  ctx.aplicar([{ op: 'hecho', tipo: 'causa_penal', etiquetas: [c.id, c.delito, evento], actores: [c.imputado], datos, importancia }], CAUSA);
  ctx.emitir('justicia.penal', datos, CAUSA);
}
function cerrar(ctx: ProcessContext<EstadoJusticia>, c: CausaPenal, resultado: 'absolucion' | 'sobreseimiento'): void {
  c.etapa = 'cerrada';
  c.resultado = resultado;
  c.votosAnunciados = {};
  avisar(ctx, c, resultado, 3);
}

/** An official of this Government in trouble stains it, and puts the President before a choice. */
function enElGobierno(ctx: ProcessContext<EstadoJusticia>, c: CausaPenal, peso: number): void {
  const cargo = roles(ctx.estado, c.imputado).find((r) => r === 'presidente' || MINISTERIAL.test(r));
  const pres = titular(ctx.estado, 'presidente');
  if (!cargo || !pres) return;
  ctx.aplicar([{ op: 'acto_excepcional', tipo: 'funcionario_en_la_justicia', peso }], CAUSA);
  if (cargo === 'presidente') return;
  const nombre = per(ctx.estado)[c.imputado]?.nombre ?? c.imputado;
  ctx.aplicar(
    [
      {
        op: 'decision', actor: pres, tipo: `procesado:${c.id}:${c.fallos.length}`, titulo: `${nombre}, de tu Gabinete, está en la Justicia por ${DELITOS[c.delito].nombre}`,
        opciones: [
          { id: 'sostener', texto: 'Respaldarlo hasta que haya sentencia', efectos: [{ op: 'acto_excepcional', tipo: 'respaldo_a_un_procesado', peso }], aportes: { liderazgo_partido: 0.3, imagen: -0.3 } },
          { id: 'apartar', texto: 'Pedirle que deje el cargo', efectos: [{ op: 'apartar_funcionario', personaje: c.imputado, cargo }], aportes: { imagen: 0.4, estabilidad: 0.1 } },
        ],
        vence_en_dias: 15, por_defecto: 'sostener',
      },
    ],
    CAUSA,
  );
}

function avanzar(ctx: ProcessContext<EstadoJusticia>, c: CausaPenal): void {
  const todo = calDe(ctx);
  const cal = todo.penal;
  const demora = (dias: number) => Math.round(dias * demoraJudicial(ctx.estado, todo));
  // Above 0, the court goes against the accused.
  const contra = (umbral: number) => c.prueba - umbral - (cal.favor * favor(ctx.estado, c.imputado)) / 100 + cal.ruido * ctx.rngPropio.normal() > 0;
  if (c.etapa === 'investigacion') {
    if (!contra(cal.umbral.procesar)) return cerrar(ctx, c, 'sobreseimiento');
    c.procesado = ctx.hoy;
    c.etapa = 'juicio';
    c.proxima = ctx.hoy + demora(cal.plazos.juicio);
    avisar(ctx, c, 'procesado', 4);
    enElGobierno(ctx, c, cal.peso.procesado);
    return;
  }
  if (c.etapa === 'juicio') {
    const condena = contra(cal.umbral.condenar);
    c.fallos.push({ dia: ctx.hoy, instancia: 'primera', contra: condena, votos: {} });
    // ⚠ Whoever is acquitted is not tried again; who is convicted always appeals.
    if (!condena) return cerrar(ctx, c, 'absolucion');
    c.etapa = 'casacion';
    c.proxima = ctx.hoy + demora(cal.plazos.casacion);
    avisar(ctx, c, 'condenado', 4);
    return;
  }
  if (c.etapa === 'casacion') {
    const confirma = contra(cal.umbral.condenar);
    c.fallos.push({ dia: ctx.hoy, instancia: 'camara', contra: confirma, votos: {} });
    if (!confirma) return cerrar(ctx, c, 'absolucion');
    c.etapa = 'corte';
    c.proxima = ctx.hoy + cal.plazos.corte;
    avisar(ctx, c, 'confirmada', 4);
    return;
  }
  // Supreme Court: it may not take the appeal (CPCCN art. 280); if it does, `anular` revokes the conviction.
  if (!ctx.rngPropio.chance(cal.rechazo_280)) {
    const r = votaLaCorte(ctx, { id: c.id, demandado: c.imputado, votosAnunciados: c.votosAnunciados }, (_j, opinion, ruido) => cal.umbral.condenar - c.prueba + (todo.juez.opinion * opinion) / 100 + todo.juez.ruido * ruido);
    c.votosAnunciados = {};
    if (!r) {
      c.proxima = ctx.hoy + 30;
      return;
    }
    c.fallos.push({ dia: ctx.hoy, instancia: 'corte', contra: !r.contra, votos: r.votos });
    if (r.contra) return cerrar(ctx, c, 'absolucion');
  }
  c.etapa = 'firme';
  c.resultado = 'condena';
  avisar(ctx, c, 'firme', 5);
  if (roles(ctx.estado, c.imputado).some((r) => r === 'presidente' || MINISTERIAL.test(r))) ctx.aplicar([{ op: 'acto_excepcional', tipo: 'funcionario_condenado', peso: cal.peso.condenado }], CAUSA);
}

/** Day the disqualification ends: never for corruption (Código Penal art. 261), none for disobedience (art. 239). */
function finDeLaInhabilitacion(ctx: SimContext, c: CausaPenal): Day | null | 'ninguna' {
  if (c.delito === 'desobediencia') return 'ninguna';
  return c.delito === 'corrupcion' ? null : addMonths(ctx.hoy, calDe(ctx).penal.inhabilitacion_meses);
}

/** A final sentence is carried out once the convict holds no protected office (Ley 25.320 art. 1). */
function ejecutarCondena(ctx: ProcessContext<EstadoJusticia>, c: CausaPenal): void {
  const hasta = finDeLaInhabilitacion(ctx, c);
  if (hasta === 'ninguna') {
    c.cumplida = true; // ⚠ Up to a year in prison, suspended: nobody leaves office for it
    return;
  }
  const protegido = roles(ctx.estado, c.imputado).filter((r) => PROTEGIDO.test(r));
  if (protegido.length === 0) {
    c.cumplida = true;
    ctx.propio.inhabilitados[c.imputado] = hasta;
    ctx.aplicar([{ op: 'cambiar_actividad', personaje: c.imputado, activo: false }], CAUSA);
    avisar(ctx, c, 'cumple', 5);
    return;
  }
  if (c.pedido !== null && ctx.hoy - c.pedido < calDe(ctx).penal.plazos.repetir_pedido) return;
  c.pedido = ctx.hoy;
  avisar(ctx, c, 'pedido', 4);
  if (protegido.some((r) => LEGISLADOR.test(r))) {
    ctx.aplicar([{ op: 'pedir_desafuero', personaje: c.imputado }], CAUSA);
    return;
  }
  const cargo = protegido.find((r) => MINISTERIAL.test(r));
  const pres = titular(ctx.estado, 'presidente');
  if (cargo && pres) {
    responder(ctx, CAUSA, pres, {
      clave: `${c.id}:${c.fallos.length}:${ctx.hoy}`, causa: c.id, titulo: `La Justicia inhabilitó a ${per(ctx.estado)[c.imputado]?.nombre ?? c.imputado}: tiene que dejar el Gabinete`,
      cumplir: [{ op: 'apartar_funcionario', personaje: c.imputado, cargo }], fallo: `la condena firme contra ${per(ctx.estado)[c.imputado]?.nombre ?? c.imputado}`,
    });
  }
  // ⚠ Governors answer to their own Legislature, which is not modelled: each request has a chance of removing them.
  const gobierno = protegido.find((r) => r.startsWith('gobernador:'));
  if (gobierno && ctx.rngPropio.chance(calDe(ctx).penal.remocion_provincial)) {
    ctx.aplicar(
      [{ op: 'roles', actor: c.imputado, quitar: [gobierno] }, { op: 'senal', nombre: 'ejecutivo.dejoLaGobernacion', datos: { personaje: c.imputado, provincia: gobierno.slice('gobernador:'.length) } }],
      CAUSA,
    );
  }
  // The President, the Vice and the justices: impeachment is up to Congress.
}

export function causasPenales(ctx: ProcessContext<EstadoJusticia>): void {
  const j = ctx.propio;
  const cal = calDe(ctx).penal;
  // Nothing made up about people who existed, not even in a save from before D-108.
  if (j.ilicitos.some((i) => esPersonaReal(ctx.estado, i.personaje))) j.ilicitos = j.ilicitos.filter((i) => !esPersonaReal(ctx.estado, i.personaje));
  for (const i of [...j.ilicitos]) {
    if (i.descubierto || ctx.hoy - i.dia > cal.plazos.prescripcion) {
      if (ctx.hoy - i.dia > cal.plazos.prescripcion) j.ilicitos = j.ilicitos.filter((x) => x !== i);
      continue;
    }
    // Nobody investigates power much until it is gone.
    const enElPoder = roles(ctx.estado, i.personaje).some((r) => PROTEGIDO.test(r));
    const anual = cal.deteccion_anual * (enElPoder ? cal.deteccion_en_el_poder : 1) * (i.grande ? cal.deteccion_grande : 1) * (1 - Math.min(0.8, Math.max(0, favor(ctx.estado, i.personaje) / 100)));
    if (!i.expuesto && !ctx.rngPropio.chance(Math.min(1, anual / 365))) continue;
    i.descubierto = true;
    // A new fact joins the investigation already open, and makes it more solid.
    const abierta = Object.values(j.penales).find((c) => c.imputado === i.personaje && c.delito === 'corrupcion' && c.etapa === 'investigacion');
    if (abierta) {
      abierta.monto += i.monto;
      abierta.prueba = Math.min(1, abierta.prueba + cal.prueba.dispersion / 2);
      continue;
    }
    const prueba = Math.min(1, Math.max(0.05, cal.prueba.corrupcion + cal.prueba.dispersion * ctx.rngPropio.normal()));
    ctx.aplicar([{ op: 'abrir_penal', causa: nueva(i.personaje, 'corrupcion', i.dia, prueba, i.monto, ctx.hoy + cal.plazos.investigacion) }], CAUSA);
  }
  for (const c of Object.values(j.penales)) {
    if (c.etapa === 'cerrada') continue;
    if (c.etapa !== 'firme') {
      if (ctx.hoy >= c.proxima) avanzar(ctx, c);
    } else if (!c.cumplida) ejecutarCondena(ctx, c);
  }
  for (const [id, hasta] of Object.entries(j.inhabilitados)) {
    if (hasta === null || ctx.hoy <= hasta) continue;
    delete j.inhabilitados[id];
    ctx.aplicar([{ op: 'cambiar_actividad', personaje: id, activo: true }], CAUSA);
  }
}

// ---------------------------------------------------------------- actions

/** Whether Diputados accused them in an impeachment (CN art. 99 inc. 5: they cannot be pardoned). */
const acusadoPorDiputados = (estado: GameState, id: string) =>
  Object.values((estado.congreso as EstadoCongreso).proyectos).some((p) => p.mocion?.clase === 'juicio_politico' && p.mocion.objetivo === id && p.votaciones.some((v) => v.camara === 'diputados' && v.instancia === 'recinto' && v.aprobado));

function aliadoDe(estado: GameState, a: string, b: string): boolean {
  const [pa, pb] = [per(estado)[a]?.partido, per(estado)[b]?.partido];
  return !!pa && !!pb && aliados(estado.partidos as EstadoPartidos, pb).includes(pa);
}

const puedeIndultarse = (c: CausaPenal | undefined) => !!c && c.etapa !== 'cerrada';

type Retorno = { tamano: 'chico' | 'grande' };
/** What the kickback takes: a share of a month of public works, or of the province's spending. */
function montoDelRetorno(ctx: SimContext, actor: Actor, p: Retorno): { monto: number; provincia: string | null } {
  const f = ctx.estado.fiscal as EstadoFiscal;
  const provincia = provinciaDeGobernador(actor) ?? null;
  const base = provincia ? f.provincias[provincia]?.gasto ?? 0 : f.gasto.capital ?? 0;
  return { monto: base * calDe(ctx).penal.retorno[provincia ? 'provincia' : 'nacion'][p.tamano], provincia };
}

export const ACCIONES_PENALES: ActionDef<any>[] = [
  {
    id: 'justicia.cobrar_retorno',
    sistema: 'justicia',
    nombre: 'Quedarse con una parte de la obra pública',
    descripcion:
      'Es un delito (Código Penal arts. 256 y 261). Lo paga el Tesoro, o la provincia si sos gobernador. Nadie se entera el mismo día; puede salir a la luz años después, sobre todo cuando ya no estés en el cargo.',
    roles: ['presidente', 'jefe_gabinete', 'ministro:*', 'gobernador:*'],
    etiquetas: ['justicia', 'corrupcion'],
    parametros: z.object({ tamano: z.enum(['chico', 'grande']) }).strict(),
    // ⚠ Not a rule: it keeps it from being a monthly habit.
    disponible: (ctx, actor) => (esPersonaReal(ctx.estado, actor.id) ? ['Existió de verdad: el juego no le inventa delitos'] : jus(ctx.estado).ilicitos.some((i) => i.personaje === actor.id && ctx.hoy - i.dia < calDe(ctx).penal.plazos.entre_retornos) ? ['Hace poco que cobraste: sería muy evidente'] : []),
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['justicia'], facultad: 'retorno' }),
    ejecutar(ctx, actor, p: Retorno) {
      const { monto, provincia } = montoDelRetorno(ctx, actor, p);
      return [{ op: 'desviar_fondos', monto, provincia }, { op: 'registrar_ilicito', personaje: actor.id, monto, grande: p.tamano === 'grande' }];
    },
    ia: {
      candidatos: (ctx, actor) =>
        !roles(ctx.estado, actor.id).some((r) => r === 'presidente' || MINISTERIAL.test(r) || r.startsWith('gobernador:'))
          ? []
          : [
              { params: { tamano: 'chico' }, aportes: { enriquecimiento: 0.65, estabilidad: 0 } },
              { params: { tamano: 'grande' }, aportes: { enriquecimiento: 0.8, estabilidad: -0.2 } },
            ],
    },
  },
  {
    id: 'justicia.indultar',
    sistema: 'justicia',
    nombre: 'Indultar a un acusado o condenado',
    descripcion:
      'El presidente perdona la pena por un delito federal (CN art. 99 inc. 5). No puede con quien fue acusado por Diputados en un juicio político. Antes de la condena firme, o por corrupción, es discutible y puede terminar en la Justicia.',
    roles: ['presidente'],
    etiquetas: ['justicia'],
    parametros: z.object({ causa: z.string() }).strict(),
    disponible: (ctx, _a, p: { causa: string }) => (puedeIndultarse(jus(ctx.estado).penales[p.causa]) ? [] : ['No hay una causa penal abierta ni una condena con ese número']),
    encuadre(ctx, actor, p: { causa: string }) {
      const c = jus(ctx.estado).penales[p.causa];
      return {
        instrumento: 'decreto', materias: ['justicia'], facultad: 'indulto', ministerio: 'justicia',
        datos: { firme: c?.etapa === 'firme', corrupcion: c?.delito === 'corrupcion', propio: c?.imputado === actor.id, acusado: !!c && acusadoPorDiputados(ctx.estado, c.imputado) },
      };
    },
    ejecutar(ctx, actor, p: { causa: string }) {
      const c = jus(ctx.estado).penales[p.causa]!;
      return decretar(ctx, actor, 'justicia.indultar', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        resumen: `Indulto a ${per(ctx.estado)[c.imputado]?.nombre ?? c.imputado} por ${DELITOS[c.delito].nombre}`,
        reversion: { deshacer: [{ op: 'revocar_indulto', causa: c.id }], rehacer: [{ op: 'indultar', causa: c.id }] },
        politica: (norma) => [
          { op: 'indultar', causa: c.id },
          { op: 'acto_excepcional', tipo: 'indulto', peso: calDe(ctx).penal.peso.indulto, norma },
          ...(c.imputado !== actor.id ? [{ op: 'relacion' as const, de: c.imputado, hacia: actor.id, valor: 50, texto: 'Lo indultó', dias: 3650 }] : []),
        ],
      });
    },
    ia: {
      candidatos(ctx, actor) {
        if (!roles(ctx.estado, actor.id).includes('presidente')) return [];
        return Object.values(jus(ctx.estado).penales)
          .filter((c) => c.etapa === 'firme' && (c.imputado === actor.id || (aliadoDe(ctx.estado, c.imputado, actor.id) && opinionEntre(ctx.estado, actor.id, c.imputado, ctx.hoy) > 40)))
          .map((c) => ({ params: { causa: c.id }, aportes: { liderazgo_partido: 0.5, enriquecimiento: c.imputado === actor.id ? 1 : 0.2, imagen: -0.5 } }));
      },
    },
  },
];

// ---------------------------------------------------------------- effects

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };
const porCausa = (op: string) => () => z.object({ op: z.literal(op), causa: z.string() }).strict();

export const TIPOS_EFECTO_PENALES: TipoEfecto[] = [
  {
    op: 'abrir_penal',
    esquema: () => z.object({ op: z.literal('abrir_penal'), causa: z.record(z.string(), z.unknown()) }).strict(),
    verificar(e, rt) {
      if (!per(rt.state)[(e.causa as unknown as CausaPenal).imputado]) throw new EffectError('abrir_penal: imputado inexistente');
    },
    aplicar(e, causa, rt) {
      const c = structuredClone(e.causa) as unknown as CausaPenal;
      c.id = rt.nextId('penal');
      jus(rt.state).penales[c.id] = c;
      const datos = { causa: c.id, imputado: c.imputado, delito: c.delito, evento: 'denuncia' };
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'causa_penal', etiquetas: [c.id, c.delito, 'denuncia'], actores: [c.imputado], datos, importancia: 3, causa });
      rt.bus.emit({ nombre: 'justicia.penal', datos, dia: rt.today, causa });
    },
  },
  {
    /** A complaint with an audit behind it: the courts take it from here (D-113). */
    op: 'denunciar_corrupcion',
    esquema: () => z.object({ op: z.literal('denunciar_corrupcion'), personaje: z.string(), monto: z.number().min(0) }).strict(),
    verificar() {},
    aplicar(e, causa, rt) {
      if (esPersonaReal(rt.state, e.personaje as string)) return;
      rt.bus.emit({ nombre: 'justicia.denunciaCorrupcion', datos: { personaje: e.personaje, monto: e.monto }, dia: rt.today, causa });
    },
  },
  {
    /** A temporary disqualification that is not a criminal sentence (D-113). */
    op: 'inhabilitar',
    esquema: () => z.object({ op: z.literal('inhabilitar'), personaje: z.string(), hasta: z.number().int() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      const { inhabilitados } = jus(rt.state);
      const previa = inhabilitados[e.personaje as string];
      if (previa === null || (previa !== undefined && previa >= (e.hasta as number))) return;
      inhabilitados[e.personaje as string] = e.hasta as number;
    },
  },
  {
    /** Nobody knows yet: no fact in the public history and no signal. */
    op: 'registrar_ilicito',
    esquema: () => z.object({ op: z.literal('registrar_ilicito'), personaje: z.string(), monto: z.number().min(0), grande: z.boolean() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      jus(rt.state).ilicitos.push({ personaje: e.personaje as string, dia: rt.today, monto: e.monto as number, grande: e.grande as boolean, descubierto: false });
    },
  },
  {
    /** The press found out about everything this person hid (7C). */
    op: 'exponer_ilicito',
    esquema: () => z.object({ op: z.literal('exponer_ilicito'), personaje: z.string() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      for (const i of jus(rt.state).ilicitos) if (i.personaje === e.personaje && !i.descubierto) i.expuesto = true;
    },
  },
  {
    /** A minister leaves the Cabinet because of a case, if they are still there. */
    op: 'apartar_funcionario',
    esquema: () => z.object({ op: z.literal('apartar_funcionario'), personaje: z.string(), cargo: z.string() }).strict(),
    verificar() {},
    aplicar(e, causa, rt) {
      if (roles(rt.state, e.personaje as string).includes(e.cargo as string)) rt.bus.emit({ nombre: 'justicia.apartado', datos: { personaje: e.personaje, cargo: e.cargo }, dia: rt.today, causa });
    },
  },
  {
    op: 'indultar',
    esquema: porCausa('indultar'),
    verificar(e, rt) {
      if (!puedeIndultarse(jus(rt.state).penales[e.causa as string])) throw new EffectError(`indultar: no hay una causa abierta "${String(e.causa)}"`);
    },
    aplicar(e, causa, rt) {
      const j = jus(rt.state);
      const c = j.penales[e.causa as string]!;
      c.antesDelIndulto = { etapa: c.etapa, resultado: c.resultado };
      c.etapa = 'cerrada';
      c.resultado = 'indulto';
      // Other convictions still stand.
      if (c.cumplida && !Object.values(j.penales).some((x) => x !== c && x.imputado === c.imputado && x.etapa === 'firme' && x.cumplida && x.delito !== 'desobediencia')) {
        delete j.inhabilitados[c.imputado];
        rt.bus.emit({ nombre: 'justicia.rehabilitado', datos: { personaje: c.imputado }, dia: rt.today, causa });
      }
      rt.bus.emit({ nombre: 'justicia.penal', datos: { causa: c.id, imputado: c.imputado, delito: c.delito, evento: 'indulto' }, dia: rt.today, causa });
    },
  },
  {
    op: 'revocar_indulto',
    esquema: porCausa('revocar_indulto'),
    verificar(e, rt) {
      if (jus(rt.state).penales[e.causa as string]?.resultado !== 'indulto') throw new EffectError('revocar_indulto: la causa no tiene un indulto');
    },
    aplicar(e, _causa, rt) {
      const c = jus(rt.state).penales[e.causa as string]!;
      Object.assign(c, c.antesDelIndulto, { antesDelIndulto: null, cumplida: false, pedido: null, proxima: Math.max(c.proxima, rt.today + 30) });
    },
  },
];

export const alApartar: SignalHandler = (s, ctx) => {
  const d = s.datos as { personaje: string; cargo: string };
  if (roles(ctx.estado, d.personaje).includes(d.cargo)) ctx.aplicar([{ op: 'dejar_cargo', cargo: d.cargo, motivo: 'justicia' }], { tipo: 'senal', id: 'justicia.apartado', ...(s.causa ? { origen: s.causa } : {}) });
};
export const alRehabilitar: SignalHandler = (s, ctx) =>
  ctx.aplicar([{ op: 'cambiar_actividad', personaje: (s.datos as { personaje: string }).personaje, activo: true }] satisfies Effect[], { tipo: 'senal', id: 'justicia.rehabilitado', ...(s.causa ? { origen: s.causa } : {}) });
