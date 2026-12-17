/**
 * Sistema `sociedad` (Etapa 7A): daily life in each province and what each
 * segment thinks of the President. The player sees it only through official
 * statistics and polls (D-010).
 *
 * Signals: sociedad.impacto.
 */
import { z } from 'zod';
import { fromYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { EffectError } from '../../core/effects';
import type { GameState, Scenario } from '../../core/state';
import type { ProcessContext, SignalHandler, SimContext, SystemDef } from '../../core/system';
import type { EstadoActores } from '../actores/modelo';
import { ideologiaNeutral } from '../comun/ideologia';
import type { EstadoConstitucion } from '../constitucion/modelo';
import type { EstadoEconomia } from '../economia/modelo';
import type { EstadoElecciones } from '../elecciones';
import type { EstadoFiscal } from '../fiscal';
import { aliados, type EstadoPartidos } from '../partidos';
import type { EstadoPoblacion } from '../poblacion';
import type { ServicioProvincias } from '../provincias';
import { aprobacion } from './aprobacion';
import {
  esquemaCalibracionSociedad, esquemaEscenarioSociedad, gini, ingresoDeEstrato, metaDeAprobacion, metaDeServicio, SERVICIOS, valorImpacto,
  type CalibracionSociedad, type Componentes, type DatosSociedad, type EstadoSociedad, type Presiones,
} from './modelo';

const soc = (estado: GameState) => estado.sociedad as EstadoSociedad;
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
const pob = (estado: GameState) => estado.poblacion as EstadoPoblacion;
type Ctx = ProcessContext<EstadoSociedad>;
const calDe = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<CalibracionSociedad>('sociedad.calibracion');

// ---------------------------------------------------------------- daily life

/** What each source of income is worth today against the start of the game (1 = the same). */
function componentes(estado: GameState): Componentes {
  const eco = estado.economia as EstadoEconomia;
  const f = estado.fiscal as EstadoFiscal;
  const precios = eco.precios.nivel / f.base.nivelPrecios;
  // An item without credit is not paid: what the household gets is what reaches it.
  const real = (partida: string) => {
    const mensual = f.gasto[partida] ?? 0;
    const atraso = mensual > 0 ? clamp((f.ejecucion.impago[partida] ?? 0) / (3 * mensual), 0, 1) : 0;
    return f.base.gasto[partida] ? ((mensual / f.base.gasto[partida]!) / precios) * (1 - 0.5 * atraso) : 1;
  };
  return { salario: eco.trabajo.salarioReal / 100, jubilaciones: real('jubilaciones'), programas: real('programas_sociales'), actividad: eco.actividad.emae / 100 };
}

const regional = (estado: GameState, region: string) => (estado.sectores as { regiones?: Record<string, number> } | undefined)?.regiones?.[region] ?? 1;

function ingresos(ctx: Ctx, region: string, c: Componentes): Record<string, number> {
  const eco = ctx.estado.economia as EstadoEconomia;
  const desempleo = eco.trabajo.desempleo - eco.base.desempleo;
  return Object.fromEntries(Object.entries(calDe(ctx).estratos).map(([id, e]) => [id, ingresoDeEstrato(e, c, desempleo, regional(ctx.estado, region))]));
}

function presiones(ctx: Ctx, provincia: string, c: Componentes): Presiones {
  const eco = ctx.estado.economia as EstadoEconomia;
  const f = ctx.estado.fiscal as EstadoFiscal;
  const cuenta = f.provincias[provincia]!;
  const capital = f.base.gasto.capital ? (f.gasto.capital! / f.base.gasto.capital) / (eco.precios.nivel / f.base.nivelPrecios) : 1;
  const debe = (partida: string, meses: number) => clamp((f.ejecucion.impago[partida] ?? 0) / Math.max(1, meses * (f.gasto[partida] ?? 0)), 0, 1);
  return {
    cajaProvincial: clamp(-cuenta.saldo / Math.max(1, 6 * cuenta.gasto), 0, 1),
    transferencias: debe('transferencias_corrientes', 12),
    // Works that are not paid stop.
    obraPublica: capital * (1 - debe('capital', 6)),
    salario: c.salario,
    desempleo: eco.trabajo.desempleo - eco.base.desempleo,
    pobreza: eco.social.pobreza - eco.base.pobreza,
  };
}

const datosDe = (escenario: Scenario, actuales: Scenario[] | undefined) =>
  (escenario.datos.sociedad ?? actuales?.find((s) => s.id === escenario.id)?.datos.sociedad) as DatosSociedad | undefined;

/** First day: how people live, which is also what they will compare the Government with. */
function iniciar(ctx: Ctx): void {
  const s = ctx.propio;
  const datos = datosDe(ctx.estado.meta.escenario, ctx.contenido<Scenario[]>('nucleo.escenarios'));
  if (!datos) throw new Error('El escenario no tiene datos de la sociedad (sociedad.yaml)');
  const c = componentes(ctx.estado);
  for (const j of ctx.servicio<ServicioProvincias>('provincias').todas()) {
    s.base[j.id] = { ...datos.servicios[j.region] };
    s.vida[j.id] = { ingreso: ingresos(ctx, j.region, c), servicios: { ...datos.servicios[j.region] } };
  }
  // In a game loaded from before this system existed, the Government has been in office for a while.
  const inicio = (ctx.estado.elecciones as EstadoElecciones | undefined)?.mandatos.at(-1)?.inicio;
  fijarReferencia(ctx.estado, inicio === undefined ? ctx.hoy : Math.min(ctx.hoy, fromYMD(inicio, 12, 10)));
  juzgarDeNuevo(ctx);
}

/** Someone else governs: what people think of them does not start from what they thought of the previous one. */
function juzgarDeNuevo(ctx: SimContext): void {
  const s = soc(ctx.estado);
  const meta = metas(ctx);
  for (const j of Object.keys(s.vida)) s.aprobacion[j] = Object.fromEntries(Object.keys(calDe(ctx).estratos).map((e) => [e, meta(j, e)]));
  s.popularidad = aprobacion(ctx.estado) ?? 50;
}

function fijarReferencia(estado: GameState, dia: Day): void {
  const eco = estado.economia as EstadoEconomia;
  const s = soc(estado);
  s.referencia = { dia, inflacion: eco.precios.inflacionMensual, desempleo: eco.trabajo.desempleo, vida: structuredClone(s.vida) };
}

// ---------------------------------------------------------------- opinion

/** Vote of the President's space in each district against its national vote, from the results each district starts with. */
function ventajasElectorales(estado: GameState, partido: string | null): Record<string, number> {
  const base = (estado.elecciones as EstadoElecciones | undefined)?.base ?? {};
  if (!partido) return {};
  const suyos = aliados(estado.partidos as EstadoPartidos, partido);
  const votos = Object.fromEntries(Object.entries(base).map(([k, d]) => [k, suyos.reduce((s, p) => s + (d[p] ?? 0), 0)]));
  const todos = Object.values(votos);
  const media = todos.reduce((s, v) => s + v, 0) / Math.max(1, todos.length);
  return Object.fromEntries(Object.entries(votos).map(([k, v]) => [k, v - media]));
}

/** What the media each stratum follows say about the Government. Read from the state: `medios` depends on this system. */
const climaDeMedios = (estado: GameState, estrato: string) => (estado.medios as { clima?: Record<string, number> } | undefined)?.clima?.[estrato] ?? 0;

/** Where the approval of each segment is heading today. */
function metas(ctx: SimContext): (provincia: string, estrato: string) => number {
  const { estado, hoy } = ctx;
  const s = soc(estado);
  const cal = calDe(ctx);
  const r = s.referencia!;
  const eco = estado.economia as EstadoEconomia;
  const presidente = (estado.actores as EstadoActores).personajes[titular(estado, 'presidente') ?? ''];
  const ventajas = ventajasElectorales(estado, presidente?.partido ?? null);
  const { legitimidad } = estado.constitucion as EstadoConstitucion;
  return (provincia, estrato) =>
    metaDeAprobacion(cal, estrato, {
      ideologiaPresidente: presidente?.ideologia ?? ideologiaNeutral(),
      voto: ventajas[provincia] ?? 0, vida: s.vida[provincia]!, vidaAntes: r.vida[provincia]!, inflacion: eco.precios.inflacionMensual, inflacionAntes: r.inflacion,
      desempleo: eco.trabajo.desempleo, desempleoAntes: r.desempleo, legitimidad, dias: hoy - r.dia,
      eventos: s.impactos.reduce((t, i) => t + (i.provincia === null || i.provincia === provincia ? valorImpacto(i, estrato, hoy) : 0), 0),
      medios: climaDeMedios(estado, estrato),
    });
}

// ---------------------------------------------------------------- events people remember

const MINISTERIAL = /^(jefe_gabinete|ministro:.+)$/;
const doble = (estado: GameState, quien: string): number => (estado.nucleo.actores[quien]?.roles.includes('presidente') ? 2 : 1);
const delGobierno = (estado: GameState, quien: string) => !!estado.nucleo.actores[quien]?.roles.some((r) => r === 'presidente' || MINISTERIAL.test(r));

/** Which event of the calibration a signal is, and how much it counts (0 = nobody notices). */
const EVENTOS: Record<string, (d: any, estado: GameState) => [string, number] | null> = {
  'justicia.desacato': () => ['desacato', 1],
  'justicia.penal': (d, estado) => {
    if (d.evento === 'indulto') return ['indulto', 1];
    if (!delGobierno(estado, d.imputado)) return null;
    return d.evento === 'procesado' ? ['funcionario_procesado', doble(estado, d.imputado)] : d.evento === 'firme' ? ['funcionario_condenado', doble(estado, d.imputado)] : null;
  },
  'fiscal.default': () => ['default', 1],
  'economia.corrida': (d) => (d.evento === 'empieza' ? ['corrida_cambiaria', 1] : null),
  'sectores.corridaBancaria': (d) => (d.accion === 'inicia' ? ['corrida_bancaria', 1] : null),
  'sectores.expropiacion': () => ['expropiacion', 1],
  'constitucion.estadoDeSitio': (d) => (d.accion === 'declarado' ? ['estado_de_sitio', 1] : null),
};
const alPasarAlgo = (nombre: string): SignalHandler => (s, ctx) => {
  const r = EVENTOS[nombre]!(s.datos, ctx.estado);
  if (r) ctx.aplicar([{ op: 'impacto_opinion', evento: r[0], factor: r[1] }], { tipo: 'senal', id: nombre, ...(s.causa ? { origen: s.causa } : {}) } as Cause);
};

// ---------------------------------------------------------------- system

export const sistemaSociedad: SystemDef<EstadoSociedad> = {
  id: 'sociedad',
  version: 1,
  dependeDe: ['poblacion', 'economia', 'fiscal', 'sectores', 'provincias', 'constitucion', 'partidos', 'actores', 'elecciones'],
  contenido: [{ tipo: 'sociedad.calibracion', archivo: 'sociedad/calibracion.yaml', esquema: () => esquemaCalibracionSociedad() }],
  esquemaEscenario: () => esquemaEscenarioSociedad(),
  variables: [
    { ruta: 'sociedad.popularidad', tipo: 'numero', escribible: false, min: 0, max: 100, descripcion: 'Aprobación real del presidente (el jugador ve encuestas)' },
    { ruta: 'sociedad.desigualdad', tipo: 'numero', escribible: false, min: 0, max: 1, descripcion: 'Gini entre estratos' },
    { ruta: 'sociedad.vida.*.servicios.*', tipo: 'numero', escribible: false, min: 0, max: 100, descripcion: 'Salud, educación, vivienda y seguridad en cada provincia' },
    { ruta: 'sociedad.vida.*.ingreso.*', tipo: 'numero', escribible: false, descripcion: 'Ingreso de cada estrato (100 = inicio)' },
  ],
  suscripciones: {
    ...Object.fromEntries(Object.keys(EVENTOS).map((k) => [k, alPasarAlgo(k)])),
    // A new Government is compared with the country it receives, and nobody blames it for what came before.
    'ejecutivo.asuncion': (s, ctx) => {
      const x = soc(ctx.estado);
      if (Object.keys(x.vida).length === 0) return;
      fijarReferencia(ctx.estado, ctx.hoy);
      if (!(s.datos as { cambia: boolean }).cambia) return;
      x.impactos = [];
      juzgarDeNuevo(ctx);
    },
    // Succession (CN art. 88): same Government, another President.
    'ejecutivo.acefalia': (s, ctx) => {
      if ((s.datos as { sucesor: string | null }).sucesor && Object.keys(soc(ctx.estado).vida).length > 0) juzgarDeNuevo(ctx);
    },
  },
  tiposEfecto: [
    {
      /** Something people remember for a while. Its weight comes from the calibration, not from who applies it. */
      op: 'impacto_opinion',
      esquema: () => z.object({ op: z.literal('impacto_opinion'), evento: z.string(), factor: z.number().default(1), provincia: z.string().optional() }).strict(),
      verificar(e, rt) {
        if (e.provincia !== undefined && !pob(rt.state).jurisdicciones[e.provincia as string]) throw new EffectError(`impacto_opinion: jurisdicción inexistente "${String(e.provincia)}"`);
      },
      aplicar(e, causa, rt) {
        rt.bus.emit({ nombre: 'sociedad.impacto', datos: { evento: e.evento, factor: e.factor ?? 1, provincia: e.provincia ?? null }, dia: rt.today, causa });
      },
    },
  ],
  estadoInicial: () => ({ vida: {}, base: {}, referencia: null, aprobacion: {}, impactos: [], desigualdad: 0, popularidad: 50 }),
  procesos: [
    {
      id: 'sociedad.vida',
      fase: 'sociedad',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const s = ctx.propio;
        if (!s.referencia) iniciar(ctx);
        else if (ctx.hoy % 7 !== 0) return;
        const cal = calDe(ctx);
        const c = componentes(ctx.estado);
        const semana = (mensual: number) => mensual / 4.35;
        for (const j of ctx.servicio<ServicioProvincias>('provincias').todas()) {
          const v = s.vida[j.id]!;
          v.ingreso = ingresos(ctx, j.region, c);
          const p = presiones(ctx, j.id, c);
          for (const x of SERVICIOS) v.servicios[x] += semana(cal.servicios.velocidad[x]) * (metaDeServicio(cal.servicios, x, s.base[j.id]![x], p) - v.servicios[x]);
        }
        s.desigualdad = gini(Object.entries(pob(ctx.estado).jurisdicciones).flatMap(([id, j]) => Object.entries(j.estratos).map(([e, x]) => ({ personas: x.personas, ingreso: (cal.estratos[e]!.relativo * s.vida[id]!.ingreso[e]!) / 100 }))));
      },
    },
    {
      id: 'sociedad.opinion',
      fase: 'opinion',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const s = ctx.propio;
        if (ctx.hoy % 7 === 0) {
          s.impactos = s.impactos.filter((i) => ctx.hoy - i.desde < i.dias);
          const v = calDe(ctx).opinion.velocidad_semanal;
          const meta = metas(ctx);
          for (const [prov, porEstrato] of Object.entries(s.aprobacion)) for (const e of Object.keys(porEstrato)) porEstrato[e]! += v * (meta(prov, e) - porEstrato[e]!);
          s.popularidad = aprobacion(ctx.estado) ?? 50;
        }
      },
    },
  ],
};

/** The weight of an event is content, which effects cannot read: the system that owns it answers to the signal. */
sistemaSociedad.suscripciones!['sociedad.impacto'] = (s, ctx) => {
  const d = s.datos as { evento: string; factor: number; provincia: string | null };
  const cal = calDe(ctx);
  const e = cal.eventos[d.evento];
  if (!e) throw new Error(`sociedad/calibracion.yaml: falta el evento "${d.evento}"`);
  const puntos = Object.fromEntries(Object.keys(cal.estratos).map((id) => {
    const p = e.valor * d.factor * (e.estratos[id] ?? 1);
    // A friendly press softens the bad news and makes the most of the good.
    return [id, p * (1 + Math.sign(p) * cal.opinion.amplificacion * climaDeMedios(ctx.estado, id))];
  }));
  soc(ctx.estado).impactos.push({ evento: d.evento, texto: e.texto, desde: ctx.hoy, dias: e.dias, puntos, provincia: d.provincia });
};

export * from './modelo';
export { aprobacion } from './aprobacion';
