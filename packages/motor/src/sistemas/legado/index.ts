import { consejoDisponible, fechaTexto } from '../../core/regimen';
import type { EstadoElecciones } from '../elecciones';
/**
 * What a government leaves (Etapa 14, D-101). When a President takes office
 * the country is photographed; when they leave, it is photographed again, and
 * the term is judged area by area — economy, society, public accounts,
 * institutions, rights and freedoms, their word — and by each sector with its
 * own interests (the same yardstick the unions, the farmers or the pensioners
 * use to decide whether to protest). There is no single score: a government
 * can leave a better economy and worse institutions at the same time.
 *
 * Governments born of a break of the constitutional order are judged as such:
 * order or growth never redeem the suspension of rights (master document §34).
 *
 * ⚠ For ChatGPT (archive and book of the game): `mandatosDe(estado)` and
 * `evaluar(...)` give everything needed; the signal `legado.cierre` marks each end.
 *
 * Signal: legado.cierre.
 */
import { type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import type { History } from '../../core/history';
import type { GameState } from '../../core/state';
import type { SystemDef } from '../../core/system';
import { nombreDe, presidenteActual } from '../comun/gobierno';
import { medir } from '../conflictos';
import { empeora, MIRADAS, type DatosGrupos, type Termometro } from '../conflictos/modelo';
import type { EstadoEconomia } from '../economia';
import type { EstadoEjecutivo } from '../ejecutivo';
import type { EstadoFiscal } from '../fiscal';

export interface Foto {
  dia: Day;
  inflacion: number;
  pobreza: number;
  desempleo: number;
  salarioReal: number;
  reservas: number;
  riesgo: number;
  dolar: number;
  deudaPBI: number;
  resultadoPBI: number;
  popularidad: number;
  pazSocial: number;
  gobernabilidad: number;
  termometro: Termometro | null;
}
export interface MandatoLegado {
  presidente: string;
  nombre: string;
  desde: Day;
  hasta: Day | null;
  inicio: Foto;
  fin: Foto | null;
  popularidad: { minima: number; maxima: number };
  /** The game mode it was played in: a de facto government is judged as such. */
  defacto: boolean;
}
export interface EstadoLegado { mandatos: MandatoLegado[] }

export interface JuicioLegado { id: string; nombre: string; /** −1 (much worse) .. 1 (much better). */ valor: number; detalles: string[] }
export interface Evaluacion {
  presidente: string;
  nombre: string;
  periodo: string;
  provisoria: boolean;
  areas: JuicioLegado[];
  sectores: JuicioLegado[];
  cuentas: Record<string, number>;
  /** Sentences that join what goes well with what goes badly. */
  sintesis: string[];
}

const CAUSA: Cause = { tipo: 'proceso', id: 'legado.dia' };
const MIRADA: Record<(typeof MIRADAS)[number], string> = {
  salario: 'salarios', salario_publico: 'sueldos estatales', jubilaciones: 'jubilaciones', programas: 'programas sociales', transferencias: 'transferencias', educacion: 'educación',
  desempleo: 'empleo', pobreza: 'pobreza', inflacion: 'precios', actividad: 'actividad', retenciones: 'retenciones', tasa_real: 'tasas de interés', brecha: 'brecha cambiaria',
};
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

export function foto(estado: GameState, hoy: Day): Foto {
  const e = estado.economia as EstadoEconomia | undefined;
  const f = estado.fiscal as EstadoFiscal | undefined;
  return {
    dia: hoy,
    inflacion: num(e?.precios.inflacionMensual),
    pobreza: num(e?.social.pobreza),
    desempleo: num(e?.trabajo.desempleo),
    salarioReal: num(e?.trabajo.salarioReal),
    reservas: num(e?.externo.reservas),
    riesgo: num(e?.mercado.riesgoPais),
    dolar: num(e?.cambio.oficial),
    deudaPBI: num(f?.indicadores.deudaPBI),
    resultadoPBI: num(f?.indicadores.resultadoFinancieroPBI),
    popularidad: num((estado.sociedad as { popularidad?: number } | undefined)?.popularidad),
    pazSocial: num((estado.conflictos as { pazSocial?: number } | undefined)?.pazSocial),
    gobernabilidad: num((estado.ejecutivo as EstadoEjecutivo | undefined)?.gobernabilidad.total),
    termometro: e && f ? medir(estado) : null,
  };
}

export const mandatosDe = (estado: GameState): MandatoLegado[] => (estado.legado as EstadoLegado | undefined)?.mandatos ?? [];

/** Change of an indicator as −1..1, with a scale of what counts as a lot; `mejor` says which way is good. */
const cambio = (antes: number, despues: number, escala: number, mejor: 1 | -1) => clamp((mejor * (despues - antes)) / escala, -1, 1);
const ar = (x: number, d = 1) => x.toLocaleString('es-AR', { maximumFractionDigits: d });
const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function contar(h: History, desde: Day, hasta: Day, tipos: string[]): number {
  return tipos.reduce((s, tipo) => s + h.count({ tipo, desde, hasta }), 0);
}

export function evaluar(estado: GameState, historial: History, grupos: DatosGrupos | null, m: MandatoLegado, hoy: Day): Evaluacion {
  const a = m.inicio;
  const b = m.fin ?? foto(estado, hoy);
  const hasta = m.hasta ?? hoy;
  const c = (tipos: string[]) => contar(historial, m.desde, hasta, tipos);
  const normas = ((estado.ejecutivo as EstadoEjecutivo | undefined)?.normas ?? []).filter((n) => n.dia >= m.desde && n.dia <= hasta);
  const cuentas: Record<string, number> = {
    leyes: c(['ley_promulgada']), leyes_implementadas: c(['ley_implementada']), leyes_sin_reglamentar: c(['ley_sin_reglamentar']),
    dnu: normas.filter((n) => n.tipo === 'dnu').length, decretos_caidos: c(['decreto_anulado', 'decreto_derogado']),
    vetos: c(['veto', 'veto_parcial']), estados_de_sitio: c(['estado_de_sitio']), intervenciones: c(['intervencion_federal']),
    represiones: c(['represion']), desacatos: c(['desacato']), indultos: c(['indulto']), default: c(['default']),
    paros: c(['paro_general', 'medida_de_fuerza']), acuerdos_sociales: c(['acuerdo_con_un_grupo']),
    tratados: c(['tratado_firmado', 'visita_oficial']), promesas_cumplidas: c(['compromiso_cumplido']), promesas_incumplidas: c(['compromiso_incumplido']),
    contradicciones: c(['contradiccion_ideologica']), renuncias_gabinete: c(['renuncia_en_gabinete']), criticas: c(['critica']),
    obras: c(['obra_provincial']),
  };
  const areas: JuicioLegado[] = [];
  const eco = [cambio(a.inflacion, b.inflacion, 3, -1), cambio(a.salarioReal, b.salarioReal, 15, 1), cambio(a.desempleo, b.desempleo, 3, -1), cambio(a.reservas, b.reservas, Math.max(5000, a.reservas * 0.5), 1), cambio(a.riesgo, b.riesgo, 600, -1)];
  areas.push({ id: 'economia', nombre: 'Economía', valor: media(eco), detalles: [
    `Inflación mensual: de ${ar(a.inflacion)} % a ${ar(b.inflacion)} %.`, `Salario real: de ${ar(a.salarioReal, 0)} a ${ar(b.salarioReal, 0)} (base 100 al empezar la partida).`,
    `Desempleo: de ${ar(a.desempleo)} % a ${ar(b.desempleo)} %.`, `Reservas: de ${ar(a.reservas, 0)} a ${ar(b.reservas, 0)} millones de dólares.`, `Riesgo país: de ${ar(a.riesgo, 0)} a ${ar(b.riesgo, 0)} puntos.`,
  ] });
  areas.push({ id: 'sociedad', nombre: 'Sociedad', valor: media([cambio(a.pobreza, b.pobreza, 8, -1), cambio(a.pazSocial, b.pazSocial, 25, 1)]), detalles: [
    `Pobreza: de ${ar(a.pobreza)} % a ${ar(b.pobreza)} %.`, `Paz social: de ${ar(a.pazSocial, 0)} a ${ar(b.pazSocial, 0)} sobre 100.`, `Paros y medidas de fuerza: ${cuentas.paros}. Acuerdos con sectores: ${cuentas.acuerdos_sociales}.`,
  ] });
  areas.push({ id: 'cuentas', nombre: 'Cuentas públicas', valor: media([cambio(a.resultadoPBI, b.resultadoPBI, 3, 1), cambio(a.deudaPBI, b.deudaPBI, 15, -1), cuentas.default! > 0 ? -1 : 0]), detalles: [
    `Resultado financiero: de ${ar(a.resultadoPBI)} % a ${ar(b.resultadoPBI)} % del PBI.`, `Deuda: de ${ar(a.deudaPBI)} % a ${ar(b.deudaPBI)} % del PBI.`, ...(cuentas.default ? ['Hubo un default.'] : []),
  ] });
  const institucional = m.defacto
    ? -1
    : clamp(0.15 * Math.min(cuentas.leyes!, 6) / 6 - 0.12 * cuentas.dnu! - 0.25 * cuentas.desacatos! - 0.2 * cuentas.indultos! - 0.15 * cuentas.intervenciones! - 0.2 * cuentas.decretos_caidos! - 0.05 * cuentas.leyes_sin_reglamentar!, -1, 1);
  areas.push({ id: 'instituciones', nombre: 'Instituciones', valor: institucional, detalles: m.defacto
    ? ['Gobierno surgido de una ruptura del orden constitucional: sin Congreso que sesione ni elecciones.']
    : [`Leyes promulgadas: ${cuentas.leyes} (aplicadas del todo: ${cuentas.leyes_implementadas}; sin reglamentar a tiempo: ${cuentas.leyes_sin_reglamentar}).`, `DNU: ${cuentas.dnu}. Decretos anulados o derogados: ${cuentas.decretos_caidos}. Vetos: ${cuentas.vetos}.`, `Intervenciones federales: ${cuentas.intervenciones}. Desacatos a la Justicia: ${cuentas.desacatos}. Indultos: ${cuentas.indultos}.`] });
  const derechos = m.defacto ? -1 : clamp(-0.35 * cuentas.represiones! - 0.3 * cuentas.estados_de_sitio!, -1, 0.2);
  areas.push({ id: 'derechos', nombre: 'Derechos y libertades', valor: derechos, detalles: m.defacto
    ? ['Se suspendieron garantías constitucionales y hubo violaciones de derechos denunciadas por organismos y familias. Ningún resultado económico lo compensa.']
    : [`Estados de sitio: ${cuentas.estados_de_sitio}. Represiones: ${cuentas.represiones}.`] });
  const palabra = cuentas.promesas_cumplidas! + cuentas.promesas_incumplidas! > 0 ? (cuentas.promesas_cumplidas! - cuentas.promesas_incumplidas!) / (cuentas.promesas_cumplidas! + cuentas.promesas_incumplidas!) : 0;
  areas.push({ id: 'palabra', nombre: 'Su palabra', valor: clamp(palabra - 0.15 * cuentas.contradicciones!, -1, 1), detalles: [
    `Compromisos cumplidos: ${cuentas.promesas_cumplidas}; incumplidos: ${cuentas.promesas_incumplidas}.`, `Veces que hizo lo contrario de lo que decía: ${cuentas.contradicciones}.`,
  ] });
  areas.push({ id: 'politica', nombre: 'Poder político', valor: media([cambio(a.popularidad, b.popularidad, 20, 1), cambio(a.gobernabilidad, b.gobernabilidad, 25, 1)]), detalles: [
    `Aprobación: de ${ar(a.popularidad, 0)} % a ${ar(b.popularidad, 0)} % (entre ${ar(m.popularidad.minima, 0)} y ${ar(m.popularidad.maxima, 0)}).`, `Gobernabilidad: de ${ar(a.gobernabilidad, 0)} a ${ar(b.gobernabilidad, 0)}. Renuncias en el Gabinete: ${cuentas.renuncias_gabinete}.`,
  ] });

  // Each sector, with the yardstick it uses to decide whether to protest.
  const sectores: JuicioLegado[] = [];
  const ta = a.termometro;
  const tb = b.termometro;
  if (grupos && ta && tb) {
    for (const g of grupos.grupos) {
      const pesos = Object.entries(g.mira) as [(typeof MIRADAS)[number], number][];
      const total = pesos.reduce((s, [, w]) => s + w, 0) || 1;
      const valor = clamp(pesos.reduce((s, [k, w]) => s - w * empeora(k, ta[k], tb[k]), 0) / total, -1, 1);
      const peor = pesos.map(([k]) => ({ k, e: empeora(k, ta[k], tb[k]) })).sort((x, y) => y.e - x.e)[0];
      sectores.push({ id: g.id, nombre: g.nombre, valor, detalles: [valor > 0.15 ? 'Le fue mejor que cuando asumió.' : valor < -0.15 ? `Le fue peor${peor && peor.e > 0 ? `, sobre todo en ${MIRADA[peor.k]}` : ''}.` : 'Quedó más o menos igual.'] });
    }
  }
  if (m.defacto) for (const s of sectores) s.detalles.push('Sin libertad para reclamar: el silencio no era conformidad.');

  const bien = areas.filter((x) => x.valor >= 0.25).map((x) => x.nombre.toLowerCase());
  const mal = areas.filter((x) => x.valor <= -0.25).map((x) => x.nombre.toLowerCase());
  const sintesis = [
    bien.length && mal.length ? `Dejó mejor ${bien.join(', ')}, y peor ${mal.join(', ')}.` : bien.length ? `Dejó mejor ${bien.join(', ')}.` : mal.length ? `Dejó peor ${mal.join(', ')}.` : 'Dejó el país parecido a como lo encontró.',
    ...(sectores.length ? [`Lo extrañan ${sectores.filter((s) => s.valor > 0.15).map((s) => s.nombre).join(', ') || 'pocos'}; lo padecieron ${sectores.filter((s) => s.valor < -0.15).map((s) => s.nombre).join(', ') || 'pocos'}.`] : []),
  ];
  return { presidente: m.presidente, nombre: m.nombre, periodo: `${fechaTexto(estado, m.desde)} – ${m.hasta === null ? 'hoy' : fechaTexto(estado, m.hasta)}`, provisoria: m.hasta === null, areas, sectores, cuentas, sintesis };
}

export const sistemaLegado: SystemDef<EstadoLegado> = {
  id: 'legado',
  version: 1,
  dependeDe: ['economia', 'fiscal', 'sociedad', 'conflictos', 'ejecutivo', 'modos'],
  estadoInicial: () => ({ mandatos: [] }),
  procesos: [
    {
      id: 'legado.dia',
      fase: 'cierre',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const s = ctx.propio;
        const pres = presidenteActual(ctx.estado);
        const actual = s.mandatos.at(-1);
        const defacto=consejoDisponible(ctx.estado,ctx.hoy)||((ctx.estado.modos as {modo?:string})?.modo==='dictadura'&&(ctx.estado.elecciones as EstadoElecciones).mandatos.length<=1);
        if (actual && actual.hasta === null && (actual.presidente !== pres||actual.defacto!==defacto)) {
          actual.hasta = ctx.hoy;
          actual.fin = foto(ctx.estado, ctx.hoy);
          ctx.emitir('legado.cierre', { presidente: actual.presidente, nombre: actual.nombre, desde: actual.desde, hasta: ctx.hoy }, CAUSA);
        }
        if (pres && (!actual || actual.hasta !== null || actual.presidente !== pres)) {
          const f = foto(ctx.estado, ctx.hoy);
          s.mandatos = [...s.mandatos, { presidente: pres, nombre: nombreDe(ctx.estado, pres), desde: ctx.hoy, hasta: null, inicio: f, fin: null, popularidad: { minima: f.popularidad, maxima: f.popularidad }, defacto }].slice(-12);
          return;
        }
        if (actual && actual.hasta === null) {
          const p = num((ctx.estado.sociedad as { popularidad?: number } | undefined)?.popularidad);
          actual.popularidad = { minima: Math.min(actual.popularidad.minima, p), maxima: Math.max(actual.popularidad.maxima, p) };
        }
      },
    },
  ],
};
