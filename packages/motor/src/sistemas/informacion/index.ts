/**
 * Sistema `informacion` (Etapa 4A, D-010, D-030): official statistics.
 *
 * The real economy lives in `economia`; what actors (the player, the AI, the
 * markets' expectations) SEE is what this system publishes: each indicator is
 * measured over its period (month, quarter, semester) and published on a
 * business day some months later, following the INDEC release calendar
 * (content/informacion/indicadores.yaml). Etapa 7 adds polls with error;
 * an intervened INDEC that "draws" the numbers can be built on top of this.
 *
 * Signal: informacion.publicacion { indicador, periodo, valores }
 */
import { z } from 'zod';
import { firstDayOfMonth, lastDayOfMonth, parseISO, toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { dpow } from '../../core/dmath';
import type { RegimenHistorico } from '../../core/regimen';
import type { SystemDef } from '../../core/system';
import { crearServicioCalendario, type CalendarioAR } from '../calendario';
import type { EstadoEconomia } from '../economia/modelo';
import { MEDIDAS } from './medidas';

export type Frecuencia = 'mensual' | 'trimestral' | 'semestral';
const MESES: Record<Frecuencia, number> = { mensual: 1, trimestral: 3, semestral: 6 };
const POR_ANIO: Record<Frecuencia, number> = { mensual: 12, trimestral: 4, semestral: 2 };

function esquemaIndicadores(h: { id: z.ZodType<string> }) {
  return z
    .object({
      fuentes: z.record(z.string(), z.string()),
      indicadores: z
        .array(
          z
            .object({
              id: h.id,
              nombre: z.string().min(1),
              organismo: z.string().min(1),
              medicion: z.string().refine((m) => m in MEDIDAS, 'medición desconocida (ver informacion/medidas.ts)'),
              frecuencia: z.enum(['mensual', 'trimestral', 'semestral']),
              // At least one month: a figure is never known before its period ends (D-010).
              rezago: z.object({ meses: z.number().int().min(1).max(12), dia_habil: z.number().int().min(1).max(23) }).strict(),
              fuente: z.array(z.string()).min(1),
              verificar: z.string().optional(),
            })
            .strict(),
        )
        .min(1),
    })
    .strict()
    .superRefine((d, ctx) => {
      for (const i of d.indicadores) {
        for (const f of i.fuente) if (!d.fuentes[f]) ctx.addIssue({ code: 'custom', message: `${i.id}: fuente inexistente "${f}"` });
      }
      if (new Set(d.indicadores.map((i) => i.id)).size !== d.indicadores.length) ctx.addIssue({ code: 'custom', message: 'hay indicadores repetidos' });
    });
}
export type DatosIndicadores = z.infer<ReturnType<typeof esquemaIndicadores>>;
export type Indicador = DatosIndicadores['indicadores'][number];

function esquemaEscenario() {
  return z
    .object({
      /** Figures already published (or about to be) when the game starts: plausible, fictional (D-012). */
      publicaciones: z
        .array(z.object({ indicador: z.string(), periodo: z.string(), publicado: z.string().optional(), valores: z.record(z.string(), z.number()) }).strict())
        .default([]),
    })
    .strict();
}
type DatosEscenarioInformacion = z.infer<ReturnType<typeof esquemaEscenario>>;

export interface Publicacion {
  indicador: string;
  /** '2028-01', '2028-T1' or '2028-S1'. */
  periodo: string;
  /** Publication day (scheduled, while pending). */
  dia: Day;
  valores: Record<string, number>;
}

interface Acumulador {
  periodo: string;
  /** First measured day and last day of the period. */
  desde: Day;
  hasta: Day;
  dias: number;
  valores: Record<string, number>;
  /** Values at the end of the previous period (for `fin` measures). */
  iniciales: Record<string, number> | null;
}

export interface EstadoInformacion {
  /**
   * Days from the engine's calendar to the one statistics follow: in a historical game, months, quarters and
   * release dates are those of the time (D-109). Absent in ordinary games and older saves.
   */
  desfase?: number;
  acumuladores: Record<string, Acumulador>;
  /** Measured (true) values of the last periods, newest last: base of the published variations. */
  medidos: Record<string, { periodo: string; valores: Record<string, number> }[]>;
  pendientes: Publicacion[];
  ultimo: Record<string, Publicacion | null>;
  series: Record<string, Publicacion[]>;
}

/** Period containing a day. */
export function periodoDe(dia: Day, frecuencia: Frecuencia): { id: string; desde: Day; hasta: Day } {
  const { y, m } = toYMD(dia);
  const n = MESES[frecuencia];
  const inicio = Math.floor((m - 1) / n) * n + 1;
  const fin = inicio + n - 1;
  const etiqueta =
    frecuencia === 'mensual' ? String(m).padStart(2, '0') : frecuencia === 'trimestral' ? `T${(inicio + 2) / 3}` : `S${(inicio + 5) / 6}`;
  return { id: `${y}-${etiqueta}`, desde: firstDayOfMonth(y, inicio), hasta: lastDayOfMonth(y, fin) };
}

/** Last day of a period given its id ('2027-10', '2027-T4', '2027-S2'). */
export function finDePeriodo(periodo: string, frecuencia: Frecuencia): Day {
  const r = /^(\d{4})-(?:(\d{2})|T([1-4])|S([12]))$/.exec(periodo);
  if (!r) throw new Error(`Período inválido: "${periodo}"`);
  const y = Number(r[1]);
  const mes = r[2] ? Number(r[2]) : r[3] ? Number(r[3]) * 3 : Number(r[4]) * 6;
  const esperado = r[2] ? 'mensual' : r[3] ? 'trimestral' : 'semestral';
  if (esperado !== frecuencia || mes < 1 || mes > 12) throw new Error(`El período "${periodo}" no es ${frecuencia}`);
  return lastDayOfMonth(y, mes);
}

/** Publication day: the n-th business day of the month `meses` months after the period ends. */
export function fechaPublicacion(finPeriodo: Day, rezago: Indicador['rezago'], cal: CalendarioAR): Day {
  const { y, m } = toYMD(finPeriodo);
  const total = y * 12 + (m - 1) + rezago.meses;
  const anio = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const n = cal.sumarDiasHabiles(firstDayOfMonth(anio, mes) - 1, rezago.dia_habil);
  // Never past the month: fall back to its last business day.
  let d = Math.min(n, lastDayOfMonth(anio, mes));
  while (!cal.esDiaHabil(d) && d > firstDayOfMonth(anio, mes)) d -= 1;
  return d;
}

const redondear = (x: number) => Math.round(x * 10) / 10;
const nombreVariacion = (k: string, pref: string) => (k === 'indice' ? pref : `${pref}_${k}`);

function nuevoAcumulador(dia: Day, frecuencia: Frecuencia, iniciales: Record<string, number> | null, desfase = 0): Acumulador {
  const p = periodoDe(dia + desfase, frecuencia);
  return { periodo: p.id, desde: dia, hasta: p.hasta - desfase, dias: 0, valores: {}, iniciales };
}

/** Closes a period: aggregated values plus variations against the previous period and the year before. */
function cerrar(ind: Indicador, acc: Acumulador, historia: { periodo: string; valores: Record<string, number> }[], desfase = 0): Record<string, number> {
  const medida = MEDIDAS[ind.medicion]!;
  const frec = ind.frecuencia as Frecuencia;
  const largo = acc.hasta + desfase - periodoDe(acc.hasta + desfase, frec).desde + 1;
  const cobertura = acc.dias > 0 ? largo / acc.dias : 1;
  const v: Record<string, number> = {};
  for (const [k, x] of Object.entries(acc.valores)) {
    v[k] = medida.agregacion === 'fin' ? x : medida.agregacion === 'promedio' ? x / Math.max(1, acc.dias) : x * cobertura;
  }
  const previo = historia.at(-1);
  const anioAntes = historia.length >= POR_ANIO[frec] ? historia[historia.length - POR_ANIO[frec]] : undefined;
  for (const k of medida.variaciones) {
    const actual = v[k];
    if (actual === undefined) continue;
    if (medida.agregacion === 'fin') {
      const ini = acc.iniciales?.[k];
      // A partial first period is extrapolated to the whole period at the same pace.
      if (ini) v[nombreVariacion(k, 'variacion')] = (dpow(actual / ini, cobertura) - 1) * 100;
    } else if (previo?.valores[k]) {
      v[nombreVariacion(k, 'variacion')] = (actual / previo.valores[k] - 1) * 100;
    }
    if (anioAntes?.valores[k]) v[nombreVariacion(k, 'interanual')] = (actual / anioAntes.valores[k] - 1) * 100;
  }
  return { ...v, ...(medida.derivar?.(v) ?? {}) };
}

const CAUSA: Cause = { tipo: 'proceso', id: 'informacion.publicar' };

export const sistemaInformacion: SystemDef<EstadoInformacion> = {
  id: 'informacion',
  version: 1,
  dependeDe: ['economia', 'calendario'],
  contenido: [{ tipo: 'informacion.indicadores', archivo: 'informacion/indicadores.yaml', esquema: esquemaIndicadores }],
  esquemaEscenario: () => esquemaEscenario(),
  variables: [
    { ruta: 'informacion.ultimo.*.valores.*', tipo: 'numero', escribible: false, descripcion: 'Último valor oficial publicado de cada indicador' },
    { ruta: 'informacion.ultimo.*.periodo', tipo: 'texto', escribible: false, descripcion: 'Período del último dato publicado' },
    { ruta: 'informacion.ultimo.*.dia', tipo: 'numero', escribible: false, descripcion: 'Día en que se publicó el último dato' },
  ],
  servicio: (contenido) => contenido['informacion.indicadores'] as DatosIndicadores,

  estadoInicial({ escenario, contenido, fechaInicio }) {
    const defs = (contenido['informacion.indicadores'] as DatosIndicadores).indicadores;
    const datos = (escenario.datos.informacion as DatosEscenarioInformacion | undefined) ?? { publicaciones: [] };
    const cal = crearServicioCalendario(contenido, escenario);
    const h = escenario.parametros.historico as RegimenHistorico | undefined;
    const desfase = h?.asuncion ? parseISO(h.desde) - fechaInicio : 0;
    const estado: EstadoInformacion = { ...(h?.asuncion ? { desfase } : {}), acumuladores: {}, medidos: {}, pendientes: [], ultimo: {}, series: {} };
    for (const ind of defs) {
      estado.acumuladores[ind.id] = nuevoAcumulador(fechaInicio, ind.frecuencia, null, desfase);
      estado.medidos[ind.id] = [];
      estado.ultimo[ind.id] = null;
      estado.series[ind.id] = [];
    }
    const vistos = new Set<string>();
    for (const p of datos.publicaciones) {
      const clave = p.indicador + '/' + p.periodo;
      if (vistos.has(clave)) throw new Error('informacion.yaml: publicación repetida de "' + p.indicador + '" para ' + p.periodo);
      vistos.add(clave);
      const ind = defs.find((i) => i.id === p.indicador);
      if (!ind) throw new Error(`informacion.yaml: indicador inexistente "${p.indicador}"`);
      const dia = (p.publicado ? parseISO(p.publicado) : fechaPublicacion(finDePeriodo(p.periodo, ind.frecuencia), ind.rezago, cal)) - desfase;
      // The index links the inherited months with the game's: it measures the first year-on-year figures, and it is not published.
      const { indice, ...valores } = p.valores;
      if (h?.asuncion && indice !== undefined) estado.medidos[ind.id]!.push({ periodo: p.periodo, valores: { indice } });
      const pub: Publicacion = { indicador: ind.id, periodo: p.periodo, dia, valores: h?.asuncion ? valores : { ...p.valores } };
      if (Object.keys(pub.valores).length === 0) continue;
      if (dia < fechaInicio) {
        estado.series[ind.id]!.push(pub);
        estado.ultimo[ind.id] = pub;
      } else {
        estado.pendientes.push(pub);
      }
    }
    for (const s of Object.values(estado.series)) s.sort((a, b) => a.dia - b.dia);
    for (const [id, s] of Object.entries(estado.series)) estado.ultimo[id] = s.at(-1) ?? null;
    estado.pendientes.sort((a, b) => a.dia - b.dia);
    if (h?.asuncion) {
      // The month of the inauguration is measured whole: from the last inherited index, with the days already gone.
      const ultimo = estado.medidos.ipc?.at(-1);
      const acc = estado.acumuladores.ipc;
      if (ultimo && acc) {
        const mes = periodoDe(fechaInicio + desfase, 'mensual');
        estado.acumuladores.ipc = { ...acc, desde: mes.desde - desfase, dias: fechaInicio + desfase - mes.desde, iniciales: { ...ultimo.valores } };
      }
    }
    return estado;
  },

  procesos: [
    {
      // Before the economy moves today: the values at the end of yesterday open a new period.
      id: 'informacion.apertura',
      fase: 'calendario',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const eco = ctx.estado.economia as EstadoEconomia;
        for (const ind of ctx.contenido<DatosIndicadores>('informacion.indicadores').indicadores) {
          const medida = MEDIDAS[ind.medicion]!;
          let acc = ctx.propio.acumuladores[ind.id];
          // A stale accumulator (system initialized late, e.g. loading an older save) opens today's period.
          if (!acc || ctx.hoy > acc.hasta) acc = ctx.propio.acumuladores[ind.id] = nuevoAcumulador(ctx.hoy, ind.frecuencia, null, ctx.propio.desfase);
          if (acc.iniciales === null && medida.agregacion === 'fin') acc.iniciales = medida.leer(eco, ctx.estado);
        }
      },
    },
    {
      // After the economy: measure today, close the periods that end today, publish what is due.
      id: 'informacion.publicar',
      fase: 'opinion',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const yo = ctx.propio;
        const desfase = yo.desfase ?? 0;
        const eco = ctx.estado.economia as EstadoEconomia;
        const cal = ctx.servicio<CalendarioAR>('calendario');
        for (const ind of ctx.contenido<DatosIndicadores>('informacion.indicadores').indicadores) {
          const medida = MEDIDAS[ind.medicion]!;
          let acc = yo.acumuladores[ind.id];
          if (!acc || ctx.hoy > acc.hasta) acc = yo.acumuladores[ind.id] = nuevoAcumulador(ctx.hoy, ind.frecuencia, null, desfase);
          const v = medida.leer(eco, ctx.estado);
          // Its source system does not exist in this game: nothing to measure or publish.
          if (Object.keys(v).length === 0) continue;
          for (const [k, x] of Object.entries(v)) acc.valores[k] = medida.agregacion === 'fin' ? x : (acc.valores[k] ?? 0) + x;
          acc.dias += 1;
          if (ctx.hoy !== acc.hasta) continue;

          const historia = (yo.medidos[ind.id] ??= []);
          const medido = cerrar(ind, acc, historia, desfase);
          historia.push({ periodo: acc.periodo, valores: medido });
          if (historia.length > POR_ANIO[ind.frecuencia] + 1) historia.shift();
          const valores = Object.fromEntries(Object.entries(medido).map(([k, x]) => [k, redondear(x)]));
          yo.pendientes.push({ indicador: ind.id, periodo: acc.periodo, dia: fechaPublicacion(acc.hasta + desfase, ind.rezago, cal) - desfase, valores });
          yo.acumuladores[ind.id] = nuevoAcumulador(ctx.hoy + 1, ind.frecuencia, medida.agregacion === 'fin' ? { ...acc.valores } : null, desfase);
        }

        yo.pendientes.sort((a, b) => a.dia - b.dia);
        while (yo.pendientes.length > 0 && yo.pendientes[0]!.dia <= ctx.hoy) {
          const pub = { ...yo.pendientes.shift()!, dia: ctx.hoy };
          const serie = (yo.series[pub.indicador] ??= []);
          serie.push(pub);
          if (serie.length > 60) serie.shift();
          yo.ultimo[pub.indicador] = pub;
          ctx.aplicar(
            [{ op: 'hecho', tipo: 'estadistica_publicada', etiquetas: [pub.indicador, 'indec'], datos: { indicador: pub.indicador, periodo: pub.periodo, ...pub.valores }, importancia: 1 }],
            CAUSA,
          );
          ctx.emitir('informacion.publicacion', { indicador: pub.indicador, periodo: pub.periodo, valores: pub.valores }, CAUSA);
        }
      },
    },
  ],
};

export { MEDIDAS } from './medidas';
