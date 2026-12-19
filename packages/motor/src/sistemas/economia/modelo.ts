/**
 * Daily macroeconomic model (Etapa 4A, ECO-01, ECO-02, D-029).
 *
 * Every variable is computed from others: nothing moves on its own. The step
 * is a pure function of (previous state, inputs from other systems, random
 * draws), so it can be tested in isolation. All coefficients come from
 * content/economia/calibracion.yaml (⚠ a calibrar).
 *
 * Conventions: monthly rates in percentage points (pp); amounts in millions of
 * USD (MUSD) or of pesos (MARS); indices = 100 at the start of the game.
 * Most variables move each day a fraction ("velocidad") toward a target, so
 * shocks propagate with lags instead of jumping.
 */
import { z } from 'zod';
import { clamp, dexp, dlog, dpow } from '../../core/dmath';
import type { Calibracion } from './calibracion';

/** Average month length: monthly rates are compounded daily with this. */
export const DIAS_MES = 30.4375;
const DIAS_ANIO = 365.25;
/** Floor of the excess-money stock (% of the base): keeps the base positive in extreme reserve losses. */
const EXCEDENTE_MINIMO = -80;

export function esquemaEscenarioEconomia() {
  const pos = z.number().positive();
  return z
    .object({
      politica: z
        .object({
          /** BCRA policy rate, nominal annual (TNA, %). */
          tasa_politica: z.number().min(0).max(5000),
          /** Monthly pace of the official exchange rate (crawling peg, %). */
          crawl_mensual: z.number().min(-10).max(300),
          cepo: z.boolean(),
        })
        .strict(),
      /** The bounds only catch typing errors: a historical start can be a hyperinflation (D-109). */
      precios: z.object({ inflacion_mensual: z.number().min(-20).max(300), expectativa: z.number().min(-20).max(300) }).strict(),
      cambio: z
        .object({
          oficial: pos,
          brecha: z.number().min(0).max(500),
          /** How overvalued (%) the official real exchange rate is at the start. */
          atraso_inicial: z.number().min(-50).max(100),
        })
        .strict(),
      reservas: z.number(),
      base_monetaria: pos,
      terminos_intercambio: pos,
      comercio: z
        .object({
          /** Monthly exports and imports outside harvest/winter seasons (MUSD). */
          exportaciones_base: pos,
          importaciones_base: pos,
          /** Monthly deficit of services and income (tourism, freight, profits, private interest), MUSD. */
          servicios_y_rentas: z.number().min(0),
        })
        .strict(),
      flujos: z
        .object({
          financiero_base: z.number(),
          ied_base: z.number().min(0),
          /** Dollars people and firms would buy if they could (MUSD): released when the cepo is lifted (Etapa 4D). */
          demanda_reprimida: z.number().min(0).default(0),
        })
        .strict(),
      actividad: z.object({ brecha_producto: z.number().min(-30).max(30) }).strict(),
      trabajo: z.object({ desempleo: z.number().min(0).max(60) }).strict(),
      social: z.object({ pobreza: z.number().min(0).max(100), indigencia: z.number().min(0).max(100) }).strict(),
      mercado: z.object({ confianza: z.number().min(0).max(100), riesgo_pais: pos }).strict(),
      /** Annual nominal GDP at the start (MARS). */
      pbi_nominal_anual: pos,
    })
    .strict()
    .refine((d) => d.social.indigencia <= d.social.pobreza, 'la indigencia no puede superar a la pobreza');
}
export type DatosEconomia = z.infer<ReturnType<typeof esquemaEscenarioEconomia>>;

export interface EstadoEconomia {
  /** Policy instruments. Fixed by the scenario until the actions of Etapa 4C. */
  politica: { tasaPolitica: number; crawlMensual: number; cepo: boolean };
  precios: {
    /** Consumer price level (100 = start). */
    nivel: number;
    /** Instantaneous monthly inflation (pp). */
    inflacionMensual: number;
    /** Expected monthly inflation (pp). */
    expectativa: number;
    /** Foreign price level (100 = start). */
    nivelExterno: number;
  };
  cambio: {
    /** ARS per USD. */
    oficial: number;
    paralelo: number;
    /** Parallel premium over the official rate (%). */
    brecha: number;
    /** Official real exchange rate (100 = start; higher = more competitive). */
    tcr: number;
    /** Overvaluation of the official real rate (%; positive = "atraso"). */
    atraso: number;
    /** Extra devaluation that nobody decided (% per month): the BCRA is running out of dollars to defend its rate (11B). Since version 4. */
    deslizamiento: number;
    /** Whether that is a run everybody talks about. */
    corrida: boolean;
  };
  monetario: {
    /** Monetary base (MARS). */
    baseMonetaria: number;
    /** Excess pesos over money demand (% of the base). */
    excedente: number;
    /** Real policy rate (monthly pp). */
    tasaReal: number;
    esterilizacion: number;
  };
  externo: {
    /** BCRA gross reserves (MUSD). */
    reservas: number;
    terminosIntercambio: number;
    /** Monthly flows (MUSD/month). */
    exportaciones: number;
    importaciones: number;
    serviciosYRentas: number;
    flujoFinanciero: number;
    inversionExtranjera: number;
    /** Pent-up demand for dollars accumulated under the cepo (MUSD stock). Since version 3. */
    demandaReprimida: number;
    /** Dollars the Treasury bought from the BCRA today to pay public debt (MUSD, negative). Since version 2. */
    deudaPublica: number;
  };
  actividad: {
    /** Monthly activity estimator (100 = start). */
    emae: number;
    potencial: number;
    /** Output gap (%). */
    brechaProducto: number;
    industria: number;
    /** Demand components relative to trend (100 = start). */
    consumo: number;
    inversion: number;
    gasto: number;
  };
  trabajo: { salarioNominal: number; salarioReal: number; desempleo: number };
  social: { pobreza: number; indigencia: number };
  mercado: {
    confianza: number; riesgoPais: number;
    /** What pushes the country risk (in logs) and the gap (in points), as they feed through day by day (D-119). Only to explain, never read by the model. */
    causas?: { riesgo: Record<string, number>; brecha: Record<string, number> };
  };
  pbi: { nominalAnual: number; anualUSD: number };
  /** Starting point: anchor of indices and of local elasticities. */
  base: {
    oficialInicial: number;
    tcrEquilibrio: number;
    expectativa: number;
    tasaReal: number;
    brecha: number;
    confianza: number;
    riesgoPais: number;
    reservas: number;
    desempleo: number;
    pobreza: number;
    indigencia: number;
    pbiNominal: number;
    baseMonetaria: number;
    exportacionesBase: number;
    importacionesBase: number;
    serviciosYRentas: number;
    financieroBase: number;
    iedBase: number;
    /** Normalizers so that the detrended trade indices average 100 over a year. */
    normaExportaciones: number;
    normaImportaciones: number;
    normaIndustria: number;
  };
}

/** What the model reads from the rest of the simulation each day. */
export interface Entradas {
  /** constitucion.legitimidad (0..100), if the system exists. */
  legitimidad: number | null;
  /** ejecutivo.gobernabilidad.total (0..100), if the system exists. */
  gobernabilidad: number | null;
  /** Last PUBLISHED monthly CPI (D-010): expectations look at the official number. */
  ipcPublicado: number | null;
  /** World markets against the start (sistema `exterior`, Etapa 8A). Without it, a calm world. */
  mundo?: { terminos: number; tasa: number; aversion: number };
  periodos: { cosechaGruesa: boolean; cosechaFina: boolean; invierno: boolean; paritarias: boolean };
  /** What the Treasury (sistema `fiscal`, Etapa 4B) does to the economy; null fields if it does not exist. */
  fiscal: {
    /** Real primary spending (100 = start). */
    gastoRealIndice: number | null;
    /** Money printed for the Treasury (MARS/month). */
    emisionMensual: number;
    /** Dollars paid today for public debt (MUSD): they leave the reserves on the due date. */
    pagosDivisasHoy: number;
    /** Annualized primary result (% of GDP). */
    resultadoPrimarioPBI: number | null;
    /** Public debt over GDP (%) and whether some instrument is in default. */
    deudaPBI: number | null;
    enDefault: boolean;
    /** What exporters keep after export taxes, against the start (1 = unchanged). */
    precioExportador: number;
  };
  /** What banks and trade by partner (sistema `sectores`, Etapa 4E) do to the economy; neutral without it. */
  sectorial: {
    factorConsumo: number;
    factorInversion: number;
    /** Exports multiplier from the relations with partners. */
    factorSocios: number;
    /** Imports multiplier from the treaties in force (8C). */
    factorImportaciones?: number;
    /** Reserves gained (+) or lost (−) yesterday through dollar deposits (MUSD). */
    encajesHoy: number;
  };
  /** Totals of the registered factors (modifiers). */
  factores: {
    presionInflacionaria: number;
    impulsoConsumo: number;
    impulsoInversion: number;
    confianza: number;
    emision: number;
    flujoFinanciero: number;
    gastoPublico: number;
    /** % of output and of exports that strikes stop. */
    produccion: number;
    exportaciones: number;
  };
}

/** Standard normal draws, in a fixed order (determinism, D-009). */
export type Ruido = () => number;

const mensualADiario = (tasaMensual: number) => dpow(1 + tasaMensual / 100, 1 / DIAS_MES);
const hacia = (actual: number, objetivo: number, velocidad: number) => actual + (objetivo - actual) * velocidad;

function estacionalidadX(cal: Calibracion, p: Entradas['periodos']): number {
  return 1 + (p.cosechaGruesa ? cal.comercio.cosecha_gruesa : 0) + (p.cosechaFina ? cal.comercio.cosecha_fina : 0);
}
function estacionalidadM(cal: Calibracion, p: Entradas['periodos']): number {
  return 1 + (p.invierno ? cal.comercio.invierno_energia : 0);
}
/** Yearly averages of the seasonal factors (gruesa: 4 months, fina: 3, winter: 3; see content/calendario). */
const promedioX = (cal: Calibracion) => 1 + (4 * cal.comercio.cosecha_gruesa + 3 * cal.comercio.cosecha_fina) / 12;
const promedioM = (cal: Calibracion) => 1 + (3 * cal.comercio.invierno_energia) / 12;

function objetivoExportaciones(e: EstadoEconomia, cal: Calibracion, p: Entradas['periodos'], precioExportador = 1): number {
  const retencion = Math.min(cal.comercio.retencion_maxima, cal.comercio.retencion_por_brecha * e.cambio.brecha);
  return (
    // Export taxes cut what exporters get: they sell less (Etapa 4D).
    dpow(precioExportador, cal.comercio.elasticidad_x_retenciones) *
    e.base.exportacionesBase *
    (e.actividad.potencial / 100) *
    dpow(e.externo.terminosIntercambio, cal.comercio.elasticidad_x_terminos) *
    dpow(e.cambio.tcr / 100, cal.comercio.elasticidad_x_tcr) *
    estacionalidadX(cal, p) *
    (1 - retencion)
  );
}

function objetivoImportaciones(e: EstadoEconomia, cal: Calibracion, p: Entradas['periodos']): number {
  return (
    e.base.importacionesBase *
    (e.actividad.potencial / 100) *
    dpow(e.actividad.emae / e.actividad.potencial, cal.comercio.elasticidad_m_ciclo) *
    dpow(e.cambio.tcr / 100, -cal.comercio.elasticidad_m_tcr) *
    estacionalidadM(cal, p) *
    (e.politica.cepo ? 1 - cal.comercio.cepo_importaciones : 1)
  );
}

function industriaCruda(e: EstadoEconomia, cal: Calibracion): number {
  return (
    100 *
    dpow(e.actividad.emae / 100, cal.actividad.industria_elasticidad) *
    dpow(e.cambio.tcr / 100, cal.actividad.industria_tcr) *
    (e.politica.cepo ? 1 - cal.actividad.industria_cepo : 1)
  );
}

/** Builds the starting state from the scenario data (D-012: plausible, fictional). */
export function estadoInicialEconomia(d: DatosEconomia, cal: Calibracion, periodos: Entradas['periodos']): EstadoEconomia {
  const tasaReal = d.politica.tasa_politica / 12 - d.precios.expectativa;
  const potencial = 100 / (1 + d.actividad.brecha_producto / 100);
  const e: EstadoEconomia = {
    politica: { tasaPolitica: d.politica.tasa_politica, crawlMensual: d.politica.crawl_mensual, cepo: d.politica.cepo },
    precios: { nivel: 100, inflacionMensual: d.precios.inflacion_mensual, expectativa: d.precios.expectativa, nivelExterno: 100 },
    cambio: {
      oficial: d.cambio.oficial,
      paralelo: d.cambio.oficial * (1 + d.cambio.brecha / 100),
      brecha: d.cambio.brecha,
      tcr: 100,
      atraso: d.cambio.atraso_inicial,
      deslizamiento: 0,
      corrida: false,
    },
    monetario: {
      baseMonetaria: d.base_monetaria,
      excedente: 0,
      tasaReal,
      esterilizacion: clamp(cal.dinero.esterilizacion_base + cal.dinero.esterilizacion_tasa * tasaReal, 0, cal.dinero.esterilizacion_maxima),
    },
    externo: {
      reservas: d.reservas,
      terminosIntercambio: d.terminos_intercambio,
      exportaciones: 0,
      importaciones: 0,
      serviciosYRentas: -d.comercio.servicios_y_rentas,
      flujoFinanciero: 0,
      inversionExtranjera: d.flujos.ied_base,
      demandaReprimida: d.flujos.demanda_reprimida,
      deudaPublica: 0,
    },
    actividad: { emae: 100, potencial, brechaProducto: d.actividad.brecha_producto, industria: 100, consumo: 100, inversion: 100, gasto: 100 },
    trabajo: { salarioNominal: 100, salarioReal: 100, desempleo: d.trabajo.desempleo },
    social: { pobreza: d.social.pobreza, indigencia: d.social.indigencia },
    mercado: { confianza: d.mercado.confianza, riesgoPais: d.mercado.riesgo_pais },
    pbi: { nominalAnual: d.pbi_nominal_anual, anualUSD: d.pbi_nominal_anual / d.cambio.oficial },
    base: {
      oficialInicial: d.cambio.oficial,
      tcrEquilibrio: 100 * (1 + d.cambio.atraso_inicial / 100),
      expectativa: d.precios.expectativa,
      tasaReal,
      brecha: d.cambio.brecha,
      confianza: d.mercado.confianza,
      riesgoPais: d.mercado.riesgo_pais,
      reservas: d.reservas,
      desempleo: d.trabajo.desempleo,
      pobreza: d.social.pobreza,
      indigencia: d.social.indigencia,
      pbiNominal: d.pbi_nominal_anual,
      baseMonetaria: d.base_monetaria,
      exportacionesBase: d.comercio.exportaciones_base,
      importacionesBase: d.comercio.importaciones_base,
      serviciosYRentas: d.comercio.servicios_y_rentas,
      financieroBase: d.flujos.financiero_base,
      iedBase: d.flujos.ied_base,
      normaExportaciones: 1,
      normaImportaciones: 1,
      normaIndustria: 1,
    },
  };
  // Trade starts at its targets; the detrended indices are normalized to their yearly average.
  e.externo.exportaciones = objetivoExportaciones(e, cal, periodos);
  e.externo.importaciones = objetivoImportaciones(e, cal, periodos);
  e.base.normaExportaciones = (e.externo.exportaciones / estacionalidadX(cal, periodos)) * promedioX(cal);
  e.base.normaImportaciones = (e.externo.importaciones / estacionalidadM(cal, periodos)) * promedioM(cal);
  e.base.normaIndustria = industriaCruda(e, cal) / 100;
  e.externo.flujoFinanciero = d.flujos.financiero_base < 0 && d.politica.cepo ? d.flujos.financiero_base * (1 - cal.flujos.cepo_salidas) : d.flujos.financiero_base;
  return e;
}

/**
 * How fast the official rate slips away from the Government (% per month, 11B,
 * D-083). With few dollars left, and more going out than coming in, the BCRA
 * cannot defend it: people buy all it sells. It calms down by itself when the
 * peso gets cheap enough, or when dollars come in again.
 */
export function presionCambiaria(e: EstadoEconomia, cal: Calibracion): number {
  const k = cal.corrida;
  const x = e.externo;
  const escasez = clamp((k.umbral - x.reservas) / (k.umbral - cal.flujos.reservas_piso), 0, 1);
  if (escasez === 0) return 0;
  const salida = clamp(-saldoCambiario(e) / (0.25 * Math.max(1, x.importaciones)), 0, 1);
  const caro = clamp(1 + e.cambio.atraso / k.desahogo, 0, 1);
  return k.maxima_mensual * escasez * caro * (0.35 + 0.65 * salida) * (e.politica.cepo ? k.cepo : 1);
}

/** Monthly balance of payments seen by the BCRA (MUSD/month): what it buys (+) or sells (−). */
export function saldoCambiario(e: EstadoEconomia): number {
  const x = e.externo;
  return x.exportaciones - x.importaciones + x.serviciosYRentas + x.flujoFinanciero + x.inversionExtranjera;
}

/**
 * One simulated day. Order matters and is fixed: markets and expectations
 * first, then prices, the external sector, demand, activity, labor and social
 * outcomes. Every block reads yesterday's values of the later blocks.
 */
export function pasoDiario(e: EstadoEconomia, cal: Calibracion, ent: Entradas, ruido: Ruido): void {
  const f = ent.factores;
  const p = e.precios;
  const c = e.cambio;
  const m = e.monetario;
  const x = e.externo;
  const a = e.actividad;
  const b = e.base;

  // 1. Terms of trade: they follow the world prices of what we sell.
  const km = cal.mundo;
  const mundo = ent.mundo ?? { terminos: 0, tasa: 0, aversion: 0 };
  const lt = dlog(x.terminosIntercambio);
  x.terminosIntercambio = dexp(lt + cal.terminos_intercambio.reversion * (mundo.terminos - lt) + cal.terminos_intercambio.ruido * ruido());

  // 2. Confidence: politics (legitimacy, governability) and the macro picture.
  const k = cal.confianza;
  const objetivoConfianza =
    k.referencia +
    k.legitimidad * ((ent.legitimidad ?? k.legitimidad_referencia) - k.legitimidad_referencia) +
    k.gobernabilidad * ((ent.gobernabilidad ?? k.gobernabilidad_referencia) - k.gobernabilidad_referencia) -
    k.inflacion * (p.expectativa - k.inflacion_referencia) -
    k.brecha * (c.brecha - k.brecha_referencia) +
    clamp((k.reservas * (x.reservas - k.reservas_referencia)) / 1000, -k.reservas_tope, k.reservas_tope) +
    f.confianza;
  e.mercado.confianza = clamp(hacia(e.mercado.confianza, clamp(objetivoConfianza, 0, 100), k.velocidad) + k.ruido * ruido(), 0, 100);
  const conf = e.mercado.confianza;

  // 3. Policy rate in real terms.
  m.tasaReal = e.politica.tasaPolitica / 12 - p.expectativa;
  m.esterilizacion = clamp(cal.dinero.esterilizacion_base + cal.dinero.esterilizacion_tasa * m.tasaReal, 0, cal.dinero.esterilizacion_maxima);

  // 4. Exchange rates: crawling official rate; the parallel premium follows overvaluation, real rates, confidence and reserves.
  // Short of dollars, the official rate also moves on its own (11B).
  c.deslizamiento = hacia(c.deslizamiento, presionCambiaria(e, cal), 0.1);
  c.corrida = c.corrida ? c.deslizamiento > cal.corrida.calma / 3 : c.deslizamiento > cal.corrida.calma;
  const devaluacion = e.politica.crawlMensual + c.deslizamiento;
  c.oficial *= mensualADiario(devaluacion);
  p.nivelExterno *= mensualADiario(cal.cambio.inflacion_externa_mensual);
  c.tcr = 100 * (c.oficial / b.oficialInicial) * (p.nivelExterno / p.nivel);
  c.atraso = (b.tcrEquilibrio / c.tcr - 1) * 100;
  const kc = cal.cambio;
  const objetivoBrecha =
    Math.max(
      0,
      kc.brecha_base +
        kc.brecha_atraso * Math.max(0, c.atraso) +
        kc.brecha_tasa * Math.max(0, -m.tasaReal) -
        kc.brecha_confianza * (conf - k.referencia) +
        (kc.brecha_reservas * Math.max(0, k.reservas_referencia - x.reservas)) / 1000,
    ) * (e.politica.cepo ? 1 : kc.sin_cepo);
  c.brecha = Math.max(0, hacia(c.brecha, objetivoBrecha, kc.velocidad) + kc.ruido * ruido());
  c.paralelo = c.oficial * (1 + c.brecha / 100);

  // 5. Inflation: expectations + crawl, real-exchange-rate pass-through, output gap and excess money.
  const ki = cal.inflacion;
  const tcrEfectivo = c.tcr * (1 + (ki.peso_paralelo * c.brecha) / 100);
  const tcrEfectivoEquilibrio = b.tcrEquilibrio * (1 + (ki.peso_paralelo * kc.brecha_base) / 100);
  const desalineamiento = (tcrEfectivo / tcrEfectivoEquilibrio - 1) * 100;
  const objetivoInflacion =
    ki.peso_expectativas * p.expectativa +
    ki.peso_devaluacion * devaluacion +
    ki.traslado_tcr * desalineamiento +
    ki.brecha_producto * a.brechaProducto +
    ki.excedente_monetario * m.excedente +
    f.presionInflacionaria;
  p.inflacionMensual = hacia(p.inflacionMensual, objetivoInflacion, ki.velocidad) + ki.ruido * ruido();
  p.nivel *= mensualADiario(p.inflacionMensual);

  // 6. Expectations: adapt to the PUBLISHED CPI (D-010); confidence anchors them to the crawl.
  const observada = ent.ipcPublicado ?? p.inflacionMensual;
  const ancla = (cal.expectativas.anclaje_maximo * conf) / 100;
  p.expectativa = hacia(p.expectativa, (1 - ancla) * observada + ancla * devaluacion, cal.expectativas.velocidad);

  // 7. External sector and reserves. The BCRA buys (or sells) the whole net flow at the official rate.
  const kf = cal.flujos;
  x.exportaciones = hacia(x.exportaciones, objetivoExportaciones(e, cal, ent.periodos, ent.fiscal.precioExportador) * ent.sectorial.factorSocios * (1 + f.exportaciones / 100), cal.comercio.velocidad);
  x.importaciones = hacia(x.importaciones, objetivoImportaciones(e, cal, ent.periodos) * (ent.sectorial.factorImportaciones ?? 1), cal.comercio.velocidad);
  x.serviciosYRentas = -b.serviciosYRentas * (a.emae / 100) * dpow(100 / c.tcr, cal.comercio.servicios_elasticidad_tcr);
  let financiero =
    b.financieroBase + kf.tasa_real * (m.tasaReal - b.tasaReal) + kf.confianza * (conf - b.confianza) - kf.riesgo * Math.min(e.mercado.riesgoPais - b.riesgoPais, kf.riesgo_tope) + f.flujoFinanciero -
    km.flujo_aversion * mundo.aversion - km.flujo_tasa * mundo.tasa;
  if (financiero < 0 && e.politica.cepo) financiero *= 1 - kf.cepo_salidas;
  // Pent-up demand: it grows with the gap while the cepo holds, and leaves over a few months once it is lifted.
  if (e.politica.cepo) {
    // It saturates at some months of normal imports (without seasons, along the trend).
    const tope = (kf.reprimida_tope_meses * b.normaImportaciones * a.potencial) / 100;
    x.demandaReprimida = Math.min(Math.max(tope, x.demandaReprimida), x.demandaReprimida + (kf.reprimida_por_brecha * c.brecha) / DIAS_MES);
  } else if (x.demandaReprimida > 0) {
    const salida = (x.demandaReprimida * kf.reprimida_liberacion) / DIAS_MES;
    x.demandaReprimida -= salida;
    financiero -= salida * DIAS_MES;
  }
  x.flujoFinanciero = financiero;
  x.inversionExtranjera = Math.max(0, b.iedBase * (1 + kf.ied_confianza * (conf - b.confianza)) * dexp(-kf.ied_riesgo * (e.mercado.riesgoPais - b.riesgoPais)));
  // The BCRA cannot sell dollars it does not have: whoever wanted to take them out has to wait.
  const faltante = -saldoCambiario(e) - Math.max(0, x.reservas - kf.reservas_piso) * DIAS_MES;
  if (faltante > 0) {
    x.flujoFinanciero += faltante;
    x.demandaReprimida += faltante / DIAS_MES;
  }
  const comprasDia = saldoCambiario(e) / DIAS_MES;
  x.reservas += comprasDia;
  // Debt service: the Treasury buys the dollars from the BCRA on the due date (pesos it already has: no new money).
  x.deudaPublica = -ent.fiscal.pagosDivisasHoy;
  x.reservas -= ent.fiscal.pagosDivisasHoy;
  // Dollar deposits: their reserve requirements sit in the BCRA; a withdrawal takes them out.
  x.reservas = Math.max(0, x.reservas + ent.sectorial.encajesHoy);

  // 8. Money: buying dollars issues pesos; the BCRA sterilizes part; inflation slowly absorbs the excess.
  // Money printed for the Treasury is not sterilized.
  const emisionDia = comprasDia * c.oficial * (1 - m.esterilizacion) + (f.emision + ent.fiscal.emisionMensual) / DIAS_MES;
  m.excedente += (emisionDia / m.baseMonetaria) * 100;
  m.excedente -= (m.excedente * cal.dinero.absorcion_mensual) / DIAS_MES;
  // A monetary contraction cannot destroy more than most of the base.
  m.excedente = Math.max(EXCEDENTE_MINIMO, m.excedente);
  m.baseMonetaria =
    b.baseMonetaria * (p.nivel / 100) * (a.emae / 100) * dexp(-cal.dinero.semielasticidad * (p.expectativa - b.expectativa)) * (1 + m.excedente / 100);

  // 9. Demand, relative to trend (100 = normal).
  const kd = cal.demanda;
  const t = e.trabajo;
  const objetivoConsumo =
    100 *
    dpow(Math.max(1, t.salarioReal) / 100, kd.consumo_salario) *
    (1 - (kd.consumo_desempleo * (t.desempleo - b.desempleo)) / 100) *
    (1 + (kd.consumo_confianza * (conf - b.confianza)) / 100) *
    (1 - (kd.consumo_tasa * (m.tasaReal - b.tasaReal)) / 100) *
    (1 + f.impulsoConsumo / 100) *
    ent.sectorial.factorConsumo;
  const objetivoInversion =
    Math.max(
      30,
      100 *
        (1 +
          (kd.inversion_confianza * (conf - b.confianza) -
            kd.inversion_tasa * (m.tasaReal - b.tasaReal) -
            kd.inversion_brecha * (c.brecha - b.brecha) +
            kd.inversion_producto * a.brechaProducto) /
            100),
    ) *
    (1 + f.impulsoInversion / 100) *
    ent.sectorial.factorInversion;
  a.consumo = hacia(a.consumo, Math.max(30, objetivoConsumo), kd.velocidad);
  a.inversion = hacia(a.inversion, objetivoInversion, kd.velocidad);
  a.gasto = Math.max(0, (ent.fiscal.gastoRealIndice ?? 100) * (1 + f.gastoPublico / 100));
  const tendencia = a.potencial / 100;
  const exportacionesIndice = (x.exportaciones / tendencia / b.normaExportaciones) * 100;
  const importacionesIndice = (x.importaciones / tendencia / b.normaImportaciones) * 100;

  // 10. Activity: demand pulls the EMAE; potential grows with investment.
  const ka = cal.actividad;
  const demanda =
    kd.participacion_consumo * a.consumo +
    kd.participacion_inversion * a.inversion +
    kd.participacion_gasto * a.gasto +
    kd.participacion_exportaciones * exportacionesIndice -
    kd.participacion_importaciones * importacionesIndice;
  // In a slump people still eat, travel and work off the books: the deeper it is, the less each blow adds (11B).
  const compuesto = demanda < ka.resistencia_desde ? ka.resistencia_desde - (ka.resistencia_desde - demanda) * (1 - ka.resistencia) : demanda;
  a.potencial *= dpow(1 + (ka.crecimiento_potencial_anual + ka.potencial_inversion * (a.inversion - 100)) / 100, 1 / DIAS_ANIO);
  a.emae = Math.max(1, hacia(a.emae, ((a.potencial * compuesto) / 100) * (1 + f.produccion / 100), ka.velocidad));
  a.brechaProducto = (a.emae / a.potencial - 1) * 100;
  a.industria = industriaCruda(e, cal) / b.normaIndustria;

  // 11. Wages: indexation to observed inflation, catch-up (stronger in the paritarias season), slack.
  const ks = cal.salarios;
  const recuperacion = ent.periodos.paritarias ? ks.recuperacion_paritarias : ks.recuperacion_resto;
  // The higher the inflation, the more often wages are negotiated: at some point they follow prices almost fully (11B).
  const indexacion = ks.indexacion + (1 - ks.indexacion) * clamp((observada - ks.indexacion_plena_desde) / (ks.indexacion_plena_en - ks.indexacion_plena_desde), 0, 1);
  const subaSalarial = indexacion * observada + recuperacion * Math.max(0, 100 - t.salarioReal) - ks.desempleo * Math.max(0, t.desempleo - cal.trabajo.desempleo_natural);
  t.salarioNominal *= mensualADiario(Math.max(0, subaSalarial));
  t.salarioReal = (t.salarioNominal / p.nivel) * 100;

  // 12. Unemployment (Okun's law), with a slow adjustment.
  t.desempleo = clamp(hacia(t.desempleo, cal.trabajo.desempleo_natural - cal.trabajo.okun * a.brechaProducto, cal.trabajo.velocidad), 0, 60);

  // 13. Poverty and destitution: real household income (real wage and employment) against the basic baskets.
  const kso = cal.social;
  const ingreso = Math.max(0.05, (t.salarioReal / 100) * (1 - (kso.desempleo_ingreso * (t.desempleo - b.desempleo)) / 100));
  const s = e.social;
  s.pobreza = clamp(hacia(s.pobreza, b.pobreza * dpow(ingreso, -kso.elasticidad_pobreza), kso.velocidad), 0, 95);
  s.indigencia = clamp(hacia(s.indigencia, b.indigencia * dpow(ingreso, -kso.elasticidad_indigencia), kso.velocidad), 0, s.pobreza);

  // 14. Country risk: reserves, confidence, inflation expectations, the fiscal result.
  const kr = cal.riesgo_pais;
  const objetivoRiesgo =
    b.riesgoPais *
    dexp(-kr.reservas * dlog(Math.max(x.reservas / b.reservas, kr.reservas_fondo)) - (kr.confianza * (conf - b.confianza)) / 100 + kr.inflacion * (p.expectativa - b.expectativa) -
      kr.resultado_fiscal * ((ent.fiscal.resultadoPrimarioPBI ?? kr.resultado_fiscal_referencia) - kr.resultado_fiscal_referencia) +
      kr.deuda * ((ent.fiscal.deudaPBI ?? kr.deuda_referencia) - kr.deuda_referencia) + km.riesgo_aversion * mundo.aversion + km.riesgo_tasa * mundo.tasa);
  const mueven = {
    reservas: -kr.reservas * dlog(Math.max(x.reservas / b.reservas, kr.reservas_fondo)), confianza: -(kr.confianza * (conf - b.confianza)) / 100, inflacion: kr.inflacion * (p.expectativa - b.expectativa),
    fiscal: -kr.resultado_fiscal * ((ent.fiscal.resultadoPrimarioPBI ?? kr.resultado_fiscal_referencia) - kr.resultado_fiscal_referencia),
    deuda: kr.deuda * ((ent.fiscal.deudaPBI ?? kr.deuda_referencia) - kr.deuda_referencia), mundo: km.riesgo_aversion * mundo.aversion + km.riesgo_tasa * mundo.tasa,
  };
  const apretado = e.politica.cepo ? 1 : kc.sin_cepo;
  const brechas = {
    atraso: apretado * kc.brecha_atraso * Math.max(0, c.atraso), tasa: apretado * kc.brecha_tasa * Math.max(0, -m.tasaReal), confianza: -apretado * kc.brecha_confianza * (conf - k.referencia),
    reservas: (apretado * kc.brecha_reservas * Math.max(0, k.reservas_referencia - x.reservas)) / 1000, cepo: apretado * kc.brecha_base,
  };
  const seguir = (antes: Record<string, number> | undefined, ahora: Record<string, number>, v: number) => Object.fromEntries(Object.entries(ahora).map(([i, y]) => [i, antes?.[i] === undefined ? y : hacia(antes[i]!, y, v)]));
  e.mercado.causas = { riesgo: seguir(e.mercado.causas?.riesgo, mueven, kr.velocidad), brecha: seguir(e.mercado.causas?.brecha, brechas, kc.velocidad) };
  // In default, country risk does not go below the default floor.
  const piso = ent.fiscal.enDefault ? kr.piso_default : kr.piso;
  e.mercado.riesgoPais = clamp(hacia(e.mercado.riesgoPais, Math.max(piso, objetivoRiesgo), kr.velocidad) * dexp(kr.ruido * ruido()), kr.piso, kr.techo);

  // 15. Nominal GDP.
  e.pbi.nominalAnual = b.pbiNominal * (a.emae / 100) * (p.nivel / 100);
  e.pbi.anualUSD = e.pbi.nominalAnual / c.oficial;
}

