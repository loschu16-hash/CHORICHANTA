/**
 * National Treasury and federal transfers (Etapa 4B, ECO-01, FED-02, D-031).
 *
 * Every day: revenue by tax follows the economy; the coparticipable part is
 * distributed automatically (Ley 23.548 arts. 3, 4 and 6); spending by item
 * follows its indexation rule; the primary and overall results are financed
 * with money (BCRA) or peso debt. Provinces receive their share daily and run
 * simple accounts (own revenue, spending, cash balance).
 */
import { z } from 'zod';
import { toYMD, type Day } from '../../core/calendar';
import { clamp, dpow } from '../../core/dmath';
import { DIAS_MES, type EstadoEconomia } from '../economia/modelo';
import { REGIONES } from '../provincias';
import type { Convenio, RegimenCoparticipacion } from './convenio';
import {
  deudaInicial, esquemaInstrumentos, financiarEnPesos, pasoDiarioDeuda, stockDeuda,
  type CalibracionDeuda, type EstadoDeuda, type EventoDeuda,
} from './deuda';

const DIAS_ANIO = 365.25;
/** Days of the exponential moving averages of the fiscal indicators. */
const SUAVIZADO_COCIENTES = 90;
const SUAVIZADO_GASTO = 30;

// ------------------------------------------------------------------ content

export function esquemaCoparticipacion() {
  const pct = z.number().min(0).max(100);
  return z
    .object({
      fuente: z.string().min(1),
      primaria: z.object({ nacion: pct, provincias: pct, recupero_nivel_relativo: pct, fondo_atn: pct }).strict(),
      recupero: z.record(z.string(), pct),
      secundaria: z.record(z.string(), pct),
      desde_la_nacion: z.record(z.string(), z.object({ porcentaje: pct, norma: z.string().min(1), verificar: z.string().optional() }).strict()),
      transferencia: z.literal('diaria'),
    })
    .strict()
    .superRefine((d, ctx) => {
      const p = d.primaria;
      const suma = (r: Record<string, number>) => Object.values(r).reduce((s, v) => s + v, 0);
      const cerca = (a: number, b: number) => Math.abs(a - b) < 1e-6;
      if (!cerca(p.nacion + p.provincias + p.recupero_nivel_relativo + p.fondo_atn, 100)) ctx.addIssue({ code: 'custom', message: 'la distribución primaria no suma 100 (Ley 23.548 art. 3)' });
      if (!cerca(suma(d.recupero), p.recupero_nivel_relativo)) ctx.addIssue({ code: 'custom', message: 'el recupero del nivel relativo no suma lo del art. 3 inc. c)' });
      if (!cerca(suma(d.secundaria), 100)) ctx.addIssue({ code: 'custom', message: `la distribución secundaria suma ${suma(d.secundaria)}, no 100 (Ley 23.548 art. 4)` });
      if (Object.values(d.desde_la_nacion).reduce((s, x) => s + x.porcentaje, 0) >= p.nacion) ctx.addIssue({ code: 'custom', message: 'lo que se paga desde la parte de la Nación supera esa parte' });
    });
}
export type DatosCoparticipacion = z.infer<ReturnType<typeof esquemaCoparticipacion>>;

export const BASES_TRIBUTO = ['consumo', 'actividad', 'salarios', 'exportaciones', 'importaciones'] as const;
export const INDEXACIONES = ['ipc_publicado', 'salarios', 'precios', 'tipo_de_cambio'] as const;

export function esquemaCalibracionFiscal(h: { id: z.ZodType<string> }) {
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      tributos: z
        .array(
          z
            .object({
              id: h.id,
              nombre: z.string().min(1),
              base: z.enum(BASES_TRIBUTO),
              coparticipable: z.number().min(0).max(1),
              elasticidad: z.number().min(0).max(5),
              /** General rate today (%), if it has a single one: only to say from how much to how much it goes (D-119). */
              alicuota: z.number().positive().max(100).optional(),
            })
            .strict(),
        )
        .min(1),
      partidas: z
        .array(z.object({ id: h.id, nombre: z.string().min(1), indexacion: z.enum(INDEXACIONES), continuidad: z.boolean().default(false) }).strict())
        .min(1),
      coeficientes: z
        .object({ olivera_tanzi_meses: z.number().min(0).max(6), subsidios_invierno: z.number().min(0).max(2), provincias_gasto_salarios: z.number().min(0).max(1) })
        .strict(),
      capacidad: z
        .object({
          base: z.number(), resultado_primario: z.number(), emision: z.number(), fondo_atn: z.number(), meses_fondo_lleno: z.number().positive(),
          deuda_flotante: z.number().min(0),
        })
        .strict(),
      deuda: z
        .object({
          umbral_acceso: z.number().positive(),
          tasa_base_usd: z.number().min(0),
          rollover_fmi: z.number().min(0).max(1),
          rollover_organismos: z.number().min(0).max(1),
          default_confianza: z.number().min(0).max(100),
        })
        .strict(),
    })
    .strict()
    .superRefine((d, ctx) => {
      for (const lista of [d.tributos, d.partidas]) {
        if (new Set(lista.map((x) => x.id)).size !== lista.length) ctx.addIssue({ code: 'custom', message: 'hay ids repetidos' });
      }
    });
}
export type CalibracionFiscal = z.infer<ReturnType<typeof esquemaCalibracionFiscal>>;

export function esquemaEscenarioFiscal(h: { id: z.ZodType<string> }) {
  const montos = z.record(z.string(), z.number().min(0));
  const porRegion = z.record(z.enum(REGIONES), z.number());
  return z
    .object({
      politica: z
        .object({ retenciones: z.number().min(0).max(90), aranceles: z.number().min(0).max(100), financiamiento_bcra: z.number().min(0).max(1) })
        .strict(),
      recaudacion_mensual: montos,
      gasto_mensual: montos,
      /** Public debt at the start (Etapa 4C). */
      deuda: esquemaInstrumentos(h),
      fondo_atn_inicial: z.number().min(0),
      provincias: z
        .object({ recursos_propios: porRegion, deficit_inicial: porRegion })
        .strict()
        .refine((p) => REGIONES.every((r) => r in p.recursos_propios && r in p.deficit_inicial), `faltan regiones (${REGIONES.join(', ')})`),
    })
    .strict();
}
export type DatosFiscal = z.infer<ReturnType<typeof esquemaEscenarioFiscal>>;

// ------------------------------------------------------------------ state

/** Flows of a period, in MARS (sums of daily amounts). */
export interface FlujosFiscales {
  dias: number;
  recaudacion: Record<string, number>;
  recaudacionTotal: number;
  coparticipable: number;
  /** Automatic transfers to provinces (art. 3 b, c and art. 8). */
  transferenciasAutomaticas: number;
  aportesAtn: number;
  recursosNacion: number;
  gastoPrimario: number;
  intereses: number;
  resultadoPrimario: number;
  resultadoFinanciero: number;
  emision: number;
}

export interface CuentaProvincial {
  /** Monthly own revenue and spending at today's prices (MARS/month). */
  recursosPropios: number;
  gasto: number;
  /** Treasury cash (MARS): accumulated results; negative = debts with suppliers, banks... */
  saldo: number;
  mes: { coparticipacion: number; atn: number; propios: number; gasto: number };
  ultimoMes: { coparticipacion: number; atn: number; propios: number; gasto: number; resultado: number } | null;
  /** ATN received this calendar year (MARS). */
  atnAnio: number;
  /** In financial imbalance (Ley 23.548 art. 5): negative cash or a deficit last month. */
  desequilibrio: boolean;
}

export interface EstadoFiscal {
  politica: { retenciones: number; aranceles: number; financiamientoBcra: number };
  /** How much each tax rate moved since the start (1 = as it was), by law or decree (D-119). */
  alicuotas?: Record<string, number>;
  /** Current monthly amount of each tax and spending item (MARS/month). */
  recaudacion: Record<string, number>;
  gasto: Record<string, number>;
  /** Real increases agreed by item (7B), as factors. Absent until the first one. */
  actualizaciones?: Record<string, number>;
  /** Public debt (Etapa 4C). Null in a game saved before it: built from the scenario on the first day. */
  deuda: EstadoDeuda | null;
  /**
   * Budget execution of the year (Ley 24.156 art. 29: credits are the spending limit).
   * What has no credit is not paid and accumulates as floating debt.
   */
  ejecucion: { anio: number; pagado: Record<string, number>; impago: Record<string, number>; agotadas: string[] };
  hoy: FlujosFiscales;
  mes: FlujosFiscales;
  ultimoMes: FlujosFiscales | null;
  /** Accumulated financing (MARS): peso debt issued (or repaid, if negative) and money printed for the Treasury. */
  financiamiento: { deudaPesos: number; emision: number };
  fondoAtn: number;
  provincias: Record<string, CuentaProvincial>;
  /** Revenue-sharing regime of a law-agreement (Etapa 5C4), or null while Ley 23.548 rules. */
  regimen: RegimenCoparticipacion | null;
  /** New regime under negotiation, or null. */
  convenio: Convenio | null;
  indicadores: {
    /** Annualized results and flows over GDP (%), from today's flows. */
    resultadoPrimarioPBI: number;
    resultadoFinancieroPBI: number;
    presionTributaria: number;
    emisionPBI: number;
    /** Real primary spending (100 = start): moves public demand in the economy. */
    gastoRealIndice: number;
    /** Monthly money printed for the Treasury (MARS/month). */
    emisionMensual: number;
    /** Dollars the Treasury bought from the BCRA today to pay debt (MUSD). */
    pagosDivisasHoy: number;
    /** Public debt over GDP (%) and in dollars (MUSD, pesos at the official rate). */
    deudaPBI: number;
    deudaUSD: number;
    /** 1 if some instrument is in default. */
    enDefault: number;
    /** Spending accrued without budget credit and unpaid (MARS). */
    deudaFlotante: number;
    /** What exporters keep after export taxes, against the start (1 = unchanged). Since version 3. */
    precioExportador: number;
    /** 0..100, governability component (D-031). */
    capacidadFiscal: number;
  };
  base: {
    recaudacion: Record<string, number>;
    gasto: Record<string, number>;
    /** Export tax rate at the start (%). Since version 3. */
    retenciones: number;
    oficial: number;
    inflacion: number;
    desempleo: number;
    gastoPrimario: number;
    /** Nominal wage at the last monthly update (for wage-indexed items). */
    salarioAlCierre: number;
    /** Price level of the economy the amounts were written for. */
    nivelPrecios: number;
    /**
     * Whether the monthly-indexed amounts were already brought to the prices of
     * the first simulated day (matters when the system is added to a game in progress).
     */
    anclado: boolean;
    provincias: Record<string, { propios: number; gasto: number }>;
  };
}

export const flujosVacios = (): FlujosFiscales => ({
  dias: 0, recaudacion: {}, recaudacionTotal: 0, coparticipable: 0, transferenciasAutomaticas: 0, aportesAtn: 0,
  recursosNacion: 0, gastoPrimario: 0, intereses: 0, resultadoPrimario: 0, resultadoFinanciero: 0, emision: 0,
});

/** Shares of the coparticipable mass that go automatically to each jurisdiction (fractions, not %). */
export function participaciones(c: DatosCoparticipacion): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, p] of Object.entries(c.secundaria)) out[id] = ((c.primaria.provincias / 100) * p) / 100;
  for (const [id, p] of Object.entries(c.recupero)) out[id] = (out[id] ?? 0) + p / 100;
  for (const [id, x] of Object.entries(c.desde_la_nacion)) out[id] = (out[id] ?? 0) + x.porcentaje / 100;
  return out;
}

/** Share left to the Nation: art. 3 a) minus what art. 8 pays from it (CABA, Tierra del Fuego). */
export function parteNacion(c: DatosCoparticipacion): number {
  return (c.primaria.nacion - Object.values(c.desde_la_nacion).reduce((s, x) => s + x.porcentaje, 0)) / 100;
}

export interface Jurisdiccion {
  id: string;
  region: string;
}

export function estadoInicialFiscal(
  d: DatosFiscal, cal: CalibracionFiscal, copa: DatosCoparticipacion, eco: EstadoEconomia, jurisdicciones: readonly Jurisdiccion[], anio: number,
): EstadoFiscal {
  for (const t of cal.tributos) {
    const comercio = t.base === 'exportaciones' || t.base === 'importaciones';
    if (!comercio && d.recaudacion_mensual[t.id] === undefined) throw new Error(`fiscal.yaml: falta la recaudación de "${t.id}"`);
  }
  for (const p of cal.partidas) if (d.gasto_mensual[p.id] === undefined) throw new Error(`fiscal.yaml: falta el gasto de "${p.id}"`);
  const conocidos = new Set([...cal.tributos.map((t) => t.id), ...cal.partidas.map((p) => p.id)]);
  for (const k of [...Object.keys(d.recaudacion_mensual), ...Object.keys(d.gasto_mensual)]) {
    if (!conocidos.has(k)) throw new Error(`fiscal.yaml: "${k}" no es un tributo ni una partida de content/fiscal/calibracion.yaml`);
  }
  const ids = new Set(jurisdicciones.map((j) => j.id));
  const shares = participaciones(copa);
  for (const id of Object.keys(shares)) if (!ids.has(id)) throw new Error(`coparticipacion.yaml: jurisdicción inexistente "${id}"`);
  for (const id of ids) if (shares[id] === undefined) throw new Error(`coparticipacion.yaml: "${id}" no recibe coparticipación`);

  const e: EstadoFiscal = {
    politica: { retenciones: d.politica.retenciones, aranceles: d.politica.aranceles, financiamientoBcra: d.politica.financiamiento_bcra },
    recaudacion: { ...d.recaudacion_mensual },
    gasto: { ...d.gasto_mensual },
    deuda: deudaInicial(d.deuda),
    ejecucion: { anio, pagado: {}, impago: {}, agotadas: [] },
    hoy: flujosVacios(),
    mes: flujosVacios(),
    ultimoMes: null,
    financiamiento: { deudaPesos: 0, emision: 0 },
    fondoAtn: d.fondo_atn_inicial,
    regimen: null,
    convenio: null,
    provincias: {},
    indicadores: {
      resultadoPrimarioPBI: 0, resultadoFinancieroPBI: 0, presionTributaria: 0, emisionPBI: 0,
      gastoRealIndice: 100, emisionMensual: 0, pagosDivisasHoy: 0, deudaPBI: 0, deudaUSD: 0, enDefault: 0, deudaFlotante: 0, precioExportador: 1,
      capacidadFiscal: cal.capacidad.base,
    },
    base: {
      recaudacion: { ...d.recaudacion_mensual },
      gasto: { ...d.gasto_mensual },
      retenciones: d.politica.retenciones,
      oficial: eco.cambio.oficial,
      inflacion: eco.precios.inflacionMensual,
      desempleo: eco.trabajo.desempleo,
      gastoPrimario: Object.values(d.gasto_mensual).reduce((s, v) => s + v, 0),
      salarioAlCierre: eco.trabajo.salarioNominal,
      nivelPrecios: eco.precios.nivel,
      anclado: false,
      provincias: {},
    },
  };
  // Provincial accounts start from what each one receives at the starting revenue.
  const masaMensual = cal.tributos.reduce((s, t) => s + (d.recaudacion_mensual[t.id] ?? 0) * t.coparticipable, 0);
  for (const j of jurisdicciones) {
    const copaMes = masaMensual * (shares[j.id] ?? 0);
    const propios = copaMes * (d.provincias.recursos_propios[j.region as keyof typeof d.provincias.recursos_propios] ?? 0);
    const gasto = (copaMes + propios) * (1 + (d.provincias.deficit_inicial[j.region as keyof typeof d.provincias.deficit_inicial] ?? 0));
    e.base.provincias[j.id] = { propios, gasto };
    e.provincias[j.id] = {
      recursosPropios: propios, gasto, saldo: 0,
      mes: { coparticipacion: 0, atn: 0, propios: 0, gasto: 0 }, ultimoMes: null, atnAnio: 0,
      desequilibrio: gasto > copaMes + propios,
    };
  }
  return e;
}

// ------------------------------------------------------------------ daily step

export interface EntradasFiscales {
  /** No modern automatic federal sharing before 1935 or in a separate Buenos Aires scenario. */
  sinCoparticipacion?: boolean;
  /** National territories: the Nation spends their share itself, they have no treasury of their own (D-112). */
  territorios?: readonly string[];
  invierno: boolean;
  /** Last published monthly CPI (D-010): the pension formula uses the official figure. */
  ipcPublicado: number | null;
  hoy: Day;
  /** Budget credits in force (sistema `presupuesto`, Etapa 4C), annual MARS by item; null without that system. */
  creditos: Record<string, number> | null;
  /** Private dollar debt the budget law authorizes this year (MUSD, Ley 24.156 art. 60); null = no limit modelled. */
  autorizacionDeudaUSD: number | null;
  /** Floor of the country risk (economy calibration), for market access. */
  pisoRiesgo: number;
  /** World reference rate against the start (points). */
  tasaMundial?: number;
  /** Own-revenue factor of each province from its region's sector mix (sistema `sectores`); null without it. */
  factorRegional: Record<string, number> | null;
}

/**
 * First simulated day: the monthly-indexed items were written at the prices of
 * the scenario; bring them to today's prices and wages. In a new game the
 * correction is one day of inflation; loading a game in progress, it is years.
 */
function anclar(f: EstadoFiscal, cal: CalibracionFiscal, eco: EstadoEconomia): void {
  const precios = eco.precios.nivel / f.base.nivelPrecios;
  const salarios = eco.trabajo.salarioNominal / f.base.salarioAlCierre;
  for (const p of cal.partidas) {
    if (p.indexacion === 'ipc_publicado') f.gasto[p.id] = (f.gasto[p.id] ?? 0) * precios;
    if (p.indexacion === 'salarios') f.gasto[p.id] = (f.gasto[p.id] ?? 0) * salarios;
  }
  f.base.salarioAlCierre = eco.trabajo.salarioNominal;
  f.base.anclado = true;
}

function baseTributo(base: (typeof BASES_TRIBUTO)[number], elasticidad: number, eco: EstadoEconomia, f: EstadoFiscal): number {
  const precios = eco.precios.nivel / 100;
  // The elasticity applies to the cycle (activity over potential), not to trend growth.
  const actividad = dpow(eco.actividad.emae / eco.actividad.potencial, elasticidad) * (eco.actividad.potencial / 100);
  switch (base) {
    case 'consumo':
      return precios * actividad * (eco.actividad.consumo / 100);
    case 'actividad':
      return precios * actividad;
    case 'salarios':
      return (eco.trabajo.salarioNominal / 100) * ((100 - eco.trabajo.desempleo) / (100 - f.base.desempleo)) * (eco.actividad.potencial / 100);
    default:
      return 0;
  }
}

/** One day of the Treasury and of federal transfers. Returns the daily automatic transfer to each jurisdiction. */
export function pasoDiarioFiscal(
  f: EstadoFiscal, cal: CalibracionFiscal, copa: DatosCoparticipacion, eco: EstadoEconomia, ent: EntradasFiscales,
): { transferencias: Record<string, number>; eventosDeuda: EventoDeuda[]; creditosAgotados: string[] } {
  const k = cal.coeficientes;
  if (!f.base.anclado) anclar(f, cal, eco);
  // Olivera-Tanzi: with collection lags, inflation above the starting one erodes real revenue.
  const oliveraTanzi = dpow((1 + f.base.inflacion / 100) / (1 + Math.max(-50, eco.precios.inflacionMensual) / 100), k.olivera_tanzi_meses);
  const hoy = flujosVacios();
  hoy.dias = 1;
  for (const t of cal.tributos) {
    let mensual: number;
    if (t.base === 'exportaciones') mensual = (f.politica.retenciones / 100) * eco.externo.exportaciones * eco.cambio.oficial;
    else if (t.base === 'importaciones') mensual = (f.politica.aranceles / 100) * eco.externo.importaciones * eco.cambio.oficial;
    else mensual = (f.base.recaudacion[t.id] ?? 0) * baseTributo(t.base, t.elasticidad, eco, f) * oliveraTanzi;
    f.recaudacion[t.id] = mensual;
    const dia = mensual / DIAS_MES;
    hoy.recaudacion[t.id] = dia;
    hoy.recaudacionTotal += dia;
    if (!ent.sinCoparticipacion) hoy.coparticipable += dia * t.coparticipable;
  }

  // Automatic daily distribution (Ley 23.548 arts. 3, 4, 6 and 8).
  const shares = participaciones(copa);
  const transferencias: Record<string, number> = {};
  let deTerritorios = 0;
  for (const [id, s] of Object.entries(shares)) {
    if (ent.territorios?.includes(id)) { deTerritorios += hoy.coparticipable * s; continue; }
    transferencias[id] = hoy.coparticipable * s;
    hoy.transferenciasAutomaticas += transferencias[id];
  }
  hoy.aportesAtn = (hoy.coparticipable * copa.primaria.fondo_atn) / 100;
  f.fondoAtn += hoy.aportesAtn;
  hoy.recursosNacion = hoy.recaudacionTotal - hoy.coparticipable + hoy.coparticipable * parteNacion(copa) + deTerritorios;

  // Spending: daily-indexed items follow prices or the exchange rate; the rest moves once a month.
  // Ley 24.156 art. 29: credits are the maximum spending authorization. Without credit, the item is not paid.
  const ej = f.ejecucion;
  const creditosAgotados: string[] = [];
  for (const p of cal.partidas) {
    const base = (f.base.gasto[p.id] ?? 0) * (f.actualizaciones?.[p.id] ?? 1);
    if (p.indexacion === 'precios') f.gasto[p.id] = base * (eco.precios.nivel / 100);
    else if (p.indexacion === 'tipo_de_cambio') f.gasto[p.id] = base * (eco.cambio.oficial / f.base.oficial) * (ent.invierno ? 1 + k.subsidios_invierno : 1);
    const delDia = (f.gasto[p.id] ?? 0) / DIAS_MES;
    const adeudado = (ej.impago[p.id] ?? 0) + delDia;
    const disponible = ent.creditos ? Math.max(0, (ent.creditos[p.id] ?? 0) - (ej.pagado[p.id] ?? 0)) : Infinity;
    const pago = Math.min(adeudado, disponible);
    ej.pagado[p.id] = (ej.pagado[p.id] ?? 0) + pago;
    ej.impago[p.id] = adeudado - pago;
    if (ej.impago[p.id]! > 0 && !ej.agotadas.includes(p.id)) {
      ej.agotadas.push(p.id);
      creditosAgotados.push(p.id);
    } else if (ej.impago[p.id] === 0 && ej.agotadas.includes(p.id)) {
      ej.agotadas = ej.agotadas.filter((x) => x !== p.id);
    }
    hoy.gastoPrimario += pago;
  }

  // Public debt: dollar interest accrues (cash result) and is paid on its dates; peso interest capitalizes.
  if (!f.deuda) throw new Error('fiscal: falta la deuda (se arma el primer día desde el escenario)');
  const eventosDeuda = pasoDiarioDeuda(
    f.deuda,
    ent.hoy,
    {
      tasaPolitica: eco.politica.tasaPolitica,
      riesgoPais: eco.mercado.riesgoPais,
      pisoRiesgo: ent.pisoRiesgo,
      tasaMundial: ent.tasaMundial ?? 0,
      reservas: eco.externo.reservas,
      autorizacionDisponibleUSD: ent.autorizacionDeudaUSD === null ? Infinity : ent.autorizacionDeudaUSD - f.deuda.colocadoUSDAnio,
    },
    cal.deuda as CalibracionDeuda,
  );
  hoy.intereses = f.deuda.hoy.interesesUSD * eco.cambio.oficial;
  hoy.resultadoPrimario = hoy.recursosNacion - hoy.gastoPrimario;
  hoy.resultadoFinanciero = hoy.resultadoPrimario - hoy.intereses;

  // Financing: a deficit is covered with money (share set by policy) or peso debt; a surplus repays debt.
  if (hoy.resultadoFinanciero < 0) {
    hoy.emision = -hoy.resultadoFinanciero * f.politica.financiamientoBcra;
    f.financiamiento.emision += hoy.emision;
    f.financiamiento.deudaPesos += -hoy.resultadoFinanciero - hoy.emision;
  } else {
    f.financiamiento.deudaPesos -= hoy.resultadoFinanciero;
  }
  // The peso part of the result moves the designated peso instrument (bills).
  const enPesos = hoy.resultadoFinanciero < 0 ? -hoy.resultadoFinanciero - hoy.emision : -hoy.resultadoFinanciero;
  financiarEnPesos(f.deuda, enPesos);

  // Provinces: transfers, own revenue (follows prices and activity) and spending (wages and prices).
  const precios = eco.precios.nivel / 100;
  const salarios = eco.trabajo.salarioNominal / 100;
  for (const [id, cuenta] of Object.entries(f.provincias)) {
    if (ent.territorios?.includes(id)) continue;
    const b = f.base.provincias[id]!;
    cuenta.recursosPropios = b.propios * precios * (eco.actividad.emae / 100) * (ent.factorRegional?.[id] ?? 1);
    cuenta.gasto = b.gasto * (k.provincias_gasto_salarios * salarios + (1 - k.provincias_gasto_salarios) * precios);
    const copaDia = transferencias[id] ?? 0;
    cuenta.mes.coparticipacion += copaDia;
    cuenta.mes.propios += cuenta.recursosPropios / DIAS_MES;
    cuenta.mes.gasto += cuenta.gasto / DIAS_MES;
    cuenta.saldo += copaDia + (cuenta.recursosPropios - cuenta.gasto) / DIAS_MES;
  }

  acumular(f.mes, hoy);
  f.hoy = hoy;

  // Indicators (annualized from today's flows).
  const pbi = eco.pbi.nominalAnual;
  const anual = (x: number) => (x * DIAS_ANIO * 100) / pbi;
  const i = f.indicadores;
  // Flows are lumpy (arrears paid in one day, winter subsidies): indicators are moving averages,
  // like the 12-month figures analysts read. The first day starts them at today's value.
  const primero = f.mes.dias === 1 && f.ultimoMes === null;
  const suave = (anterior: number, actual: number, dias: number) => (primero ? actual : anterior + (actual - anterior) / dias);
  i.resultadoPrimarioPBI = suave(i.resultadoPrimarioPBI, anual(hoy.resultadoPrimario), SUAVIZADO_COCIENTES);
  i.resultadoFinancieroPBI = suave(i.resultadoFinancieroPBI, anual(hoy.resultadoFinanciero), SUAVIZADO_COCIENTES);
  i.presionTributaria = suave(i.presionTributaria, anual(hoy.recaudacionTotal), SUAVIZADO_COCIENTES);
  i.emisionPBI = suave(i.emisionPBI, anual(hoy.emision), SUAVIZADO_COCIENTES);
  i.gastoRealIndice = suave(i.gastoRealIndice, ((hoy.gastoPrimario * DIAS_MES) / precios / f.base.gastoPrimario) * 100, SUAVIZADO_GASTO);
  i.emisionMensual = hoy.emision * DIAS_MES;
  // Net dollars: payments minus disbursements received today (an IMF program, Etapa 4D).
  i.pagosDivisasHoy = f.deuda.hoy.pagosUSD - f.deuda.desembolsosPendientesUSD;
  f.deuda.desembolsosPendientesUSD = 0;
  i.precioExportador = (1 - f.politica.retenciones / 100) / (1 - f.base.retenciones / 100);
  const stock = stockDeuda(f.deuda, eco.cambio.oficial);
  i.deudaPBI = (stock.totalMARS / pbi) * 100;
  i.deudaUSD = stock.totalMARS / eco.cambio.oficial;
  i.enDefault = stock.enDefault ? 1 : 0;
  i.deudaFlotante = Object.values(ej.impago).reduce((s, v) => s + v, 0);
  const c = cal.capacidad;
  const fondoLleno = hoy.aportesAtn * DIAS_MES * c.meses_fondo_lleno;
  const llenado = fondoLleno > 0 ? clamp(f.fondoAtn / fondoLleno, 0, 1) : 0;
  // Unpaid bills (suppliers, universities, public works) are a debt too: a surplus made of them is not strength.
  const flotantePBI = (i.deudaFlotante / pbi) * 100;
  i.capacidadFiscal = clamp(
    c.base + c.resultado_primario * i.resultadoPrimarioPBI - c.emision * i.emisionPBI + c.fondo_atn * (llenado - 0.5) - c.deuda_flotante * flotantePBI,
    0, 100,
  );
  return { transferencias, eventosDeuda, creditosAgotados };
}

function acumular(a: FlujosFiscales, b: FlujosFiscales): void {
  a.dias += b.dias;
  for (const [k, v] of Object.entries(b.recaudacion)) a.recaudacion[k] = (a.recaudacion[k] ?? 0) + v;
  a.recaudacionTotal += b.recaudacionTotal;
  a.coparticipable += b.coparticipable;
  a.transferenciasAutomaticas += b.transferenciasAutomaticas;
  a.aportesAtn += b.aportesAtn;
  a.recursosNacion += b.recursosNacion;
  a.gastoPrimario += b.gastoPrimario;
  a.intereses += b.intereses;
  a.resultadoPrimario += b.resultadoPrimario;
  a.resultadoFinanciero += b.resultadoFinanciero;
  a.emision += b.emision;
}

/**
 * First day of a month: closes the previous month and applies the monthly
 * indexations (pensions by the last PUBLISHED CPI, public wages like private ones).
 */
export function cierreMensualFiscal(f: EstadoFiscal, cal: CalibracionFiscal, eco: EstadoEconomia, ent: EntradasFiscales, hoy: Day): void {
  if (f.mes.dias > 0) f.ultimoMes = f.mes;
  f.mes = flujosVacios();
  const subaSalarios = eco.trabajo.salarioNominal / f.base.salarioAlCierre;
  for (const p of cal.partidas) {
    if (p.indexacion === 'ipc_publicado' && ent.ipcPublicado !== null) f.gasto[p.id] = (f.gasto[p.id] ?? 0) * (1 + ent.ipcPublicado / 100);
    if (p.indexacion === 'salarios') f.gasto[p.id] = (f.gasto[p.id] ?? 0) * subaSalarios;
  }
  f.base.salarioAlCierre = eco.trabajo.salarioNominal;
  // A new fiscal year: execution starts again (unpaid amounts carry over as floating debt).
  const anio = toYMD(hoy).y;
  if (anio !== f.ejecucion.anio) {
    f.ejecucion = { anio, pagado: {}, impago: f.ejecucion.impago, agotadas: [] };
    if (f.deuda) f.deuda.colocadoUSDAnio = 0;
  }
  for (const c of Object.values(f.provincias)) {
    if (c.mes.gasto > 0) {
      c.ultimoMes = { ...c.mes, resultado: c.mes.coparticipacion + c.mes.atn + c.mes.propios - c.mes.gasto };
    }
    c.desequilibrio = c.saldo < 0 || (c.ultimoMes !== null && c.ultimoMes.resultado < 0);
    c.mes = { coparticipacion: 0, atn: 0, propios: 0, gasto: 0 };
    if (toYMD(hoy).m === 1) c.atnAnio = 0;
  }
}
