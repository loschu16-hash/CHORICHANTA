/**
 * Sistema `justicia` (Etapa 6A, D-050; INS-07 to INS-09). A decree with legal
 * faults can be taken to court: a federal judge may suspend it (Ley 26.854),
 * and the case goes up to the Supreme Court, whose five justices are
 * characters. A governor sues for their province straight in the Supreme Court
 * (CN art. 117). The Government obeys the ruling, or defies it and pays.
 *
 * Signals: justicia.demanda, justicia.fallo, justicia.desacato.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Cause } from '../../core/cause';
import { EffectError, type Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SystemDef } from '../../core/system';
import type { EstadoActores } from '../actores/modelo';
import type { CalendarioAR } from '../calendario';
import type { EstadoEjecutivo, Norma } from '../ejecutivo/modelo';
import { alPromulgarse } from '../congreso/legislativo';
import { opinionEntre } from '../provincias/dinamica';
import {
  ACCIONES_JUECES, alAsumirOtro, alCambiarLaComision, alVotarAcuerdo, completarPersonajes, consejoDeLaMagistratura, corte, demoraJudicial, favorDeLosTribunales, mandatosDeLaCorte, mayoriaCorte, MEDIDAS_LEY_JUSTICIA, ROL_JUEZ, TIPOS_EFECTO_JUECES,
} from './jueces';
import { esquemaCalibracionJusticia, fallaEnContra, inclinacion, type CalibracionJusticia, type Causa, type EstadoJusticia, type Fallo, type Nivel, type VotoJuez } from './modelo';

const jus = (estado: GameState) => estado.justicia as EstadoJusticia;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const normaDe = (estado: GameState, id: string): Norma | undefined => (estado.ejecutivo as EstadoEjecutivo | undefined)?.normas.find((n) => n.id === id);
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
const CAUSA: Cause = { tipo: 'proceso', id: 'justicia.causas' };

const esIrregular = (n: Norma): n is Norma & { legalidad: Nivel } => n.legalidad === 'gris' || n.legalidad === 'ilegal' || n.legalidad === 'inconstitucional';

// ---------------------------------------------------------------- the case

function cerrar(ctx: ProcessContext<EstadoJusticia>, c: Causa, resultado: NonNullable<Causa['resultado']>): void {
  c.etapa = 'cerrada';
  c.resultado = resultado;
  c.votosAnunciados = {};
  ctx.aplicar([{ op: 'hecho', tipo: 'causa_cerrada', etiquetas: [c.id, resultado, c.norma], actores: [c.demandado], datos: { causa: c.caratula }, importancia: 3 }], CAUSA);
}

function registrar(ctx: ProcessContext<EstadoJusticia>, c: Causa, f: Omit<Fallo, 'dia' | 'instancia'>): void {
  c.fallos.push({ dia: ctx.hoy, instancia: c.instancia, ...f });
  const datos = { causa: c.id, caratula: c.caratula, norma: c.norma, instancia: c.instancia, tipo: f.tipo, contra: f.contra, votos: f.votos };
  ctx.aplicar([{ op: 'hecho', tipo: 'fallo', etiquetas: [c.id, c.norma, c.instancia, f.tipo], actores: [c.demandado], datos, importancia: c.instancia === 'corte' ? 4 : 3 }], CAUSA);
  ctx.emitir('justicia.fallo', datos, CAUSA);
}

/** A ruling reaches the Government: it obeys, or it does not (CN art. 109; Código Penal art. 239). */
function notificar(ctx: ProcessContext<EstadoJusticia>, c: Causa, cambio: 'suspendida' | 'nula'): void {
  const pres = titular(ctx.estado, 'presidente');
  if (!pres) return;
  const cal = ctx.contenido<CalibracionJusticia>('justicia.calibracion');
  const tribunal = c.instancia === 'corte' ? 'La Corte' : 'La Justicia';
  ctx.aplicar(
    [
      {
        op: 'decision',
        actor: pres,
        tipo: `fallo:${c.id}:${c.fallos.length}`,
        titulo: `${tribunal} ${cambio === 'nula' ? 'anuló' : 'suspendió'} el ${c.caratula}`,
        opciones: [
          { id: 'acatar', texto: 'Cumplir el fallo', efectos: [{ op: 'cambiar_vigencia', norma: c.norma, cambio }], aportes: { estabilidad: 0.6, imagen: 0.3 } },
          {
            id: 'desacatar', texto: 'No cumplirlo',
            efectos: [
              {
                op: 'registrar_violacion', nivel: 'inconstitucional', reglas: ['CN-109', 'CP-239'], accion: 'justicia.desacato', actor: pres,
                motivo: `Desobedeció el fallo que ${cambio === 'nula' ? 'anuló' : 'suspendió'} el ${c.caratula}.`,
              },
              // Defying the final ruling also puts an end to obeying the injunction.
              ...(cambio === 'nula' ? [{ op: 'cambiar_vigencia', norma: c.norma, cambio: 'restablecida' }] : []),
              { op: 'modificador', id: `justicia.desacato.${c.id}.${c.fallos.length}`, clave: 'economia.confianza', valor: -cal.desacato.confianza, dias: cal.desacato.dias },
              { op: 'hecho', tipo: 'desacato', etiquetas: [c.id, c.norma], actores: [pres], importancia: 5 },
              { op: 'senal', nombre: 'justicia.desacato', datos: { causa: c.id, norma: c.norma, presidente: pres } },
            ] satisfies Effect[],
            aportes: { liderazgo_partido: 0.1, ideologia: 0.1, imagen: -0.3 },
          },
        ],
        vence_en_dias: cal.plazos.responder,
        por_defecto: 'acatar',
      },
    ],
    CAUSA,
  );
}

const recusado = (estado: GameState, c: Causa, juez: string) => juez === c.demandado || jus(estado).mandatos[juez]?.norma === c.norma;

/** The justices vote (D-007): each AI justice through the same action as a player; the absolute majority of the members decides (Ley 26.183). Nobody judges their own appointment or their own act. */
function votaLaCorte(ctx: ProcessContext<EstadoJusticia>, c: Causa, cal: CalibracionJusticia): { contra: boolean; votos: Record<string, VotoJuez> } | null {
  const votos: Record<string, VotoJuez> = {};
  for (const id of corte(ctx.estado)) {
    if (recusado(ctx.estado, c, id)) continue;
    if (!c.votosAnunciados[id] && ctx.estado.nucleo.actores[id]?.controlador === 'ia') {
      const p = per(ctx.estado)[id]!;
      const u = inclinacion(cal.juez, c.nivel, p.ideologia.institucional, opinionEntre(ctx.estado, id, c.demandado, ctx.hoy), ctx.rngPropio.normal());
      ctx.actuar(id, 'justicia.votar', { causa: c.id, voto: u > 0 ? 'anular' : 'confirmar' });
    }
    const v = c.votosAnunciados[id];
    if (v) votos[id] = v;
  }
  const mayoria = mayoriaCorte(ctx.estado);
  const contra = Object.values(votos).filter((v) => v === 'anular').length;
  if (contra >= mayoria) return { contra: true, votos };
  return Object.keys(votos).length - contra >= mayoria ? { contra: false, votos } : null;
}

function levantarCautelar(ctx: ProcessContext<EstadoJusticia>, c: Causa): void {
  c.cautelar = null;
  if (normaDe(ctx.estado, c.norma)?.suspendida && !hayOtraCautelar(ctx.estado, c)) ctx.aplicar([{ op: 'cambiar_vigencia', norma: c.norma, cambio: 'restablecida' }], CAUSA);
}
const hayOtraCautelar = (estado: GameState, c: Causa) => Object.values(jus(estado).causas).some((x) => x.id !== c.id && x.norma === c.norma && x.cautelar !== null && x.etapa !== 'cerrada');

function sentenciaFirme(ctx: ProcessContext<EstadoJusticia>, c: Causa, contra: boolean): void {
  if (contra) notificar(ctx, c, 'nula');
  else if (c.cautelar) levantarCautelar(ctx, c);
  cerrar(ctx, c, contra ? 'nula' : 'valida');
}

function avanzar(ctx: ProcessContext<EstadoJusticia>, c: Causa): void {
  const cal = ctx.contenido<CalibracionJusticia>('justicia.calibracion');
  const habiles = (n: number) => ctx.servicio<CalendarioAR>('calendario').sumarDiasHabiles(ctx.hoy, n);
  const norma = normaDe(ctx.estado, c.norma);
  // Repealed or already annulled: there is nothing left to decide.
  if (!norma || (!norma.vigente && !norma.suspendida)) {
    cerrar(ctx, c, 'abstracta');
    return;
  }
  const originaria = c.actora.tipo === 'provincia';
  const favor = favorDeLosTribunales(ctx.estado, c.demandado);
  const demora = (dias: number) => Math.round(dias * demoraJudicial(ctx.estado, cal));
  if (c.etapa === 'presentada') {
    c.etapa = 'cautelar';
    c.proxima = habiles(cal.plazos.informe_habiles + cal.plazos.despacho_habiles);
    const datos = { causa: c.id, caratula: c.caratula, norma: c.norma, provincia: c.actora.provincia };
    ctx.aplicar([{ op: 'hecho', tipo: 'demanda', etiquetas: [c.id, c.norma], actores: [...(c.actora.personaje ? [c.actora.personaje] : []), c.demandado], datos, importancia: 2 }], CAUSA);
    ctx.emitir('justicia.demanda', datos, CAUSA);
    return;
  }
  if (c.etapa === 'cautelar') {
    const r = originaria ? votaLaCorte(ctx, c, cal) : { contra: fallaEnContra(cal.juez, c.nivel, favor, ctx.rngPropio, cal.juez.exigencia_cautelar), votos: {} };
    c.votosAnunciados = {};
    c.etapa = 'sentencia';
    c.proxima = ctx.hoy + (originaria ? cal.plazos.originaria : demora(cal.plazos.sentencia.primera));
    registrar(ctx, c, { tipo: 'cautelar', contra: r?.contra ?? false, votos: r?.votos ?? {} });
    if (r?.contra) {
      c.cautelar = { desde: ctx.hoy, vence: ctx.hoy + 30 * cal.plazos.cautelar_meses, prorrogada: false };
      if (!norma.suspendida) notificar(ctx, c, 'suspendida');
    }
    return;
  }
  // Ruling of the instance. Until the last one, the appeal suspends it (Ley 16.986 art. 15): only the injunction keeps the decree stopped.
  if (c.instancia === 'corte') {
    if (!originaria && ctx.rngPropio.chance(cal.rechazo_280[c.nivel])) {
      const anterior = c.fallos.filter((f) => f.tipo === 'sentencia').at(-1)!.contra;
      registrar(ctx, c, { tipo: 'rechazo_280', contra: anterior, votos: {} });
      sentenciaFirme(ctx, c, anterior);
      return;
    }
    const r = votaLaCorte(ctx, c, cal);
    c.votosAnunciados = {};
    if (!r) {
      c.proxima = ctx.hoy + 30; // no majority of the members: the justices keep the file
      return;
    }
    registrar(ctx, c, { tipo: 'sentencia', contra: r.contra, votos: r.votos });
    // Whoever signed the decree remembers how each justice voted: it weighs when proposing, renewing or impeaching.
    if (per(ctx.estado)[c.demandado]) {
      ctx.aplicar(Object.entries(r.votos).map(([juez, v]) => ({
        op: 'relacion' as const, de: c.demandado, hacia: juez, valor: v === 'anular' ? -cal.corte.voto_recordado : cal.corte.voto_recordado / 2, texto: v === 'anular' ? 'Votó contra su decreto' : 'Votó por su decreto', dias: 730,
      })), CAUSA);
    }
    sentenciaFirme(ctx, c, r.contra);
    return;
  }
  registrar(ctx, c, { tipo: 'sentencia', contra: fallaEnContra(cal.juez, c.nivel, favor, ctx.rngPropio), votos: {} });
  // ⚠ Whoever loses always appeals.
  c.instancia = c.instancia === 'primera' ? 'camara' : 'corte';
  c.proxima = ctx.hoy + (c.instancia === 'corte' ? cal.plazos.sentencia.corte : demora(cal.plazos.sentencia.camara));
}

function abrir(n: Norma & { legalidad: Nivel }, id: string, actora: Causa['actora'], reglas: string[], proxima: number): Causa {
  return {
    id, caratula: `${n.titulo} (${n.resumen})`, norma: n.id, medida: n.medida, nivel: n.legalidad, reglas, actora, adherentes: [], demandado: n.firmante,
    instancia: actora.tipo === 'provincia' ? 'corte' : 'primera', etapa: 'presentada', proxima, cautelar: null, fallos: [], votosAnunciados: {}, resultado: null,
  };
}

/** Every effective decree with a legal fault may find someone affected who takes it to court. */
const alDecretarse: SignalHandler = (s, ctx) => {
  const d = s.datos as { norma: string; eficaz: boolean };
  const n = d.eficaz ? normaDe(ctx.estado, d.norma) : undefined;
  if (!n || !esIrregular(n)) return;
  const cal = ctx.contenido<CalibracionJusticia>('justicia.calibracion');
  const rng = ctx.rng('justicia');
  if (!rng.chance(cal.litigiosidad[n.legalidad])) return;
  ctx.aplicar(
    [{ op: 'abrir_causa', causa: abrir(n, '', { tipo: 'afectados', personaje: null, provincia: null }, [], ctx.hoy + rng.int(3, cal.plazos.demanda_max)) }],
    { tipo: 'senal', id: 'ejecutivo.decreto', ...(s.causa ? { origen: s.causa } : {}) },
  );
};

// ---------------------------------------------------------------- actions

const provinciaDe = (roles: string[]) => roles.find((r) => r.startsWith('gobernador:'))?.slice('gobernador:'.length) ?? null;

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'justicia.demandar',
    sistema: 'justicia',
    nombre: 'Demandar a la Nación por un decreto',
    descripcion: 'La provincia lleva el decreto directamente a la Corte Suprema, que interviene en forma originaria y exclusiva cuando una provincia es parte (CN art. 117).',
    roles: ['gobernador:*'],
    etiquetas: ['justicia'],
    parametros: z.object({ norma: z.string() }).strict(),
    disponible(ctx, actor, p: { norma: string }) {
      const n = normaDe(ctx.estado, p.norma);
      if (!n) return [`Decreto inexistente: "${p.norma}"`];
      if (!n.vigente) return ['El decreto no está vigente'];
      if (!esIrregular(n)) return ['El decreto no tiene un vicio que lleve a un juicio'];
      if (!ctx.contenido<CalibracionJusticia>('justicia.calibracion').interes_provincial.includes(n.medida)) return ['La medida no afecta a la provincia como tal: no hay causa (CN-117)'];
      return Object.values(jus(ctx.estado).causas).some((c) => c.norma === n.id && (c.actora.personaje === actor.id || c.adherentes.includes(actor.id))) ? ['La provincia ya lo demandó'] : [];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['justicia'] }),
    ejecutar(ctx, actor, p: { norma: string }) {
      const n = normaDe(ctx.estado, p.norma) as Norma & { legalidad: Nivel };
      // The Court hears the provinces together: the others join the lawsuit already under way.
      const previa = Object.values(jus(ctx.estado).causas).find((c) => c.norma === n.id && c.actora.tipo === 'provincia' && c.etapa !== 'cerrada');
      return [
        previa ? { op: 'adherir_causa', causa: previa.id, personaje: actor.id } : { op: 'abrir_causa', causa: abrir(n, '', { tipo: 'provincia', personaje: actor.id, provincia: provinciaDe(actor.roles) }, ['CN-117'], ctx.hoy + 1) },
        { op: 'relacion', de: n.firmante, hacia: actor.id, valor: -10, texto: 'Lo llevó a la Corte', dias: 365 },
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        const pres = titular(ctx.estado, 'presidente');
        if (!provinciaDe(actor.roles) || !pres) return [];
        const rechazo = -opinionEntre(ctx.estado, actor.id, pres, ctx.hoy) / 100;
        if (rechazo <= 0.1) return [];
        const afectan = ctx.contenido<CalibracionJusticia>('justicia.calibracion').interes_provincial;
        return (ctx.estado.ejecutivo as EstadoEjecutivo).normas
          .filter((n) => n.vigente && esIrregular(n) && n.legalidad !== 'gris' && ctx.hoy - n.dia < 120 && afectan.includes(n.medida))
          .map((n) => ({ params: { norma: n.id }, aportes: { imagen: 0.3, ideologia: rechazo, fondos_provincia: n.medida.startsWith('fiscal.') ? 0.3 : 0, estabilidad: -0.2 } }));
      },
    },
  },
  {
    id: 'justicia.votar',
    sistema: 'justicia',
    nombre: 'Votar en la Corte Suprema',
    descripcion: 'Anular el decreto o confirmarlo. La Corte decide por la mayoría absoluta de sus miembros (Ley 26.183). Quien no vota, no cuenta para ninguna de las dos posturas.',
    roles: [ROL_JUEZ],
    etiquetas: ['justicia', 'voto'],
    parametros: z.object({ causa: z.string(), voto: z.enum(['anular', 'confirmar']) }).strict(),
    disponible(ctx, a, p: { causa: string }) {
      const c = jus(ctx.estado).causas[p.causa];
      if (c && recusado(ctx.estado, c, a.id)) return ['No puede juzgar su propio nombramiento ni sus propios actos'];
      return c && c.instancia === 'corte' && c.etapa !== 'cerrada' ? [] : ['Esa causa no está a estudio de la Corte'];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['justicia'] }),
    ejecutar: (_ctx, actor, p: { causa: string; voto: VotoJuez }) => [{ op: 'votar_causa', causa: p.causa, juez: actor.id, voto: p.voto }],
  },
];

// ---------------------------------------------------------------- system

/** ⚠ The vacancy of a migrated save is the content's initial one when this was written. */
const SIN_JUECES: Omit<EstadoJusticia, 'causas'> = {
  miembros: 5, mandatos: {}, vacanteEnReceso: false, tribunales: { vacancia: 0.3, cercanos: {}, proximaTerna: 0, propuesta: null }, completo: false,
};

export const sistemaJusticia: SystemDef<EstadoJusticia> = {
  id: 'justicia',
  version: 2,
  migraciones: {
    // Etapa 6B: who the judges are. The jurists a President can propose are filled in on the first day.
    1: (viejo) => ({ ...(viejo as object), ...SIN_JUECES }),
  },
  dependeDe: ['congreso', 'partidos', 'ejecutivo', 'constitucion', 'actores', 'provincias', 'calendario', 'economia'],
  contenido: [{ tipo: 'justicia.calibracion', archivo: 'justicia/calibracion.yaml', esquema: () => esquemaCalibracionJusticia() }],
  acciones: [...ACCIONES, ...ACCIONES_JUECES],
  suscripciones: {
    'ejecutivo.decreto': alDecretarse,
    'ejecutivo.vigencia': alCambiarLaComision,
    'ejecutivo.asuncion': alAsumirOtro,
    'congreso.acuerdo': alVotarAcuerdo,
    'congreso.leyPromulgada': alPromulgarse(MEDIDAS_LEY_JUSTICIA),
  },
  tiposEfecto: [
    ...TIPOS_EFECTO_JUECES,
    {
      op: 'abrir_causa',
      esquema: () => z.object({ op: z.literal('abrir_causa'), causa: z.record(z.string(), z.unknown()) }).strict(),
      verificar(e, rt) {
        if (!normaDe(rt.state, (e.causa as unknown as Causa).norma)) throw new EffectError('abrir_causa: decreto inexistente');
      },
      aplicar(e, _causa, rt) {
        const c = structuredClone(e.causa) as unknown as Causa;
        c.id = rt.nextId('causa');
        jus(rt.state).causas[c.id] = c;
      },
    },
    {
      op: 'adherir_causa',
      esquema: () => z.object({ op: z.literal('adherir_causa'), causa: z.string(), personaje: z.string() }).strict(),
      verificar(e, rt) {
        if (!jus(rt.state).causas[e.causa as string]) throw new EffectError(`adherir_causa: causa inexistente "${String(e.causa)}"`);
      },
      aplicar(e, _causa, rt) {
        jus(rt.state).causas[e.causa as string]!.adherentes.push(e.personaje as string);
      },
    },
    {
      op: 'votar_causa',
      esquema: () => z.object({ op: z.literal('votar_causa'), causa: z.string(), juez: z.string(), voto: z.enum(['anular', 'confirmar']) }).strict(),
      verificar(e, rt) {
        if (!jus(rt.state).causas[e.causa as string]) throw new EffectError(`votar_causa: causa inexistente "${String(e.causa)}"`);
      },
      aplicar(e, _causa, rt) {
        jus(rt.state).causas[e.causa as string]!.votosAnunciados[e.juez as string] = e.voto as VotoJuez;
      },
    },
  ],
  estadoInicial: ({ contenido, fechaInicio }) => {
    const cal = (contenido['justicia.calibracion'] as CalibracionJusticia).consejo;
    return { causas: {}, ...structuredClone(SIN_JUECES), tribunales: { ...SIN_JUECES.tribunales, cercanos: {}, vacancia: cal.vacancia_inicial, proximaTerna: fechaInicio + cal.dias_entre_ternas } };
  },
  procesos: [
    {
      id: 'justicia.jueces',
      fase: 'instituciones',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        completarPersonajes(ctx);
        mandatosDeLaCorte(ctx);
        consejoDeLaMagistratura(ctx);
      },
    },
    {
      id: 'justicia.causas',
      fase: 'instituciones',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        for (const c of Object.values(ctx.propio.causas)) {
          if (c.etapa === 'cerrada') continue;
          if (c.cautelar && ctx.hoy >= c.cautelar.vence) {
            const cal = ctx.contenido<CalibracionJusticia>('justicia.calibracion');
            // Ley 26.854 art. 5: up to six months, and one extension of up to six more.
            const sigue = !c.cautelar.prorrogada && fallaEnContra(cal.juez, c.nivel, favorDeLosTribunales(ctx.estado, c.demandado), ctx.rngPropio, cal.juez.exigencia_cautelar);
            registrar(ctx, c, { tipo: 'prorroga', contra: sigue, votos: {} });
            if (sigue) c.cautelar = { ...c.cautelar, vence: ctx.hoy + 30 * cal.plazos.cautelar_meses, prorrogada: true };
            else levantarCautelar(ctx, c);
          }
          if (ctx.hoy >= c.proxima) avanzar(ctx, c);
        }
      },
    },
  ],
};

export * from './modelo';
export * from './jueces';
