/**
 * Public debt (Etapa 4C, ECO-01, D-033).
 *
 * Each instrument has a currency, a creditor, a stock, a rate and a payment
 * schedule. Peso instruments capitalize their interest and are always rolled
 * over (the peso market renews them, at a cost: the debt snowballs). Dollar
 * instruments accrue interest daily and pay on their dates: the amortization
 * is refinanced in the share the market (country risk), the IMF or the
 * multilaterals allow, and the rest is paid with the BCRA's reserves. If the
 * reserves do not cover a payment, the instrument goes into default.
 */
import { z } from 'zod';
import { toYMD, type Day } from '../../core/calendar';
import { clamp } from '../../core/dmath';

const DIAS_ANIO = 365.25;

export const ACREEDORES = ['privados', 'fmi', 'organismos', 'sector_publico'] as const;
export type Acreedor = (typeof ACREEDORES)[number];

export function esquemaInstrumentos(h: { id: z.ZodType<string> }) {
  return z
    .array(
      z
        .object({
          id: h.id,
          nombre: z.string().min(1),
          moneda: z.enum(['USD', 'ARS']),
          acreedor: z.enum(ACREEDORES),
          /** MUSD or MARS. */
          capital: z.number().min(0),
          /** Annual rate (%). */
          tasa: z.number().min(0).max(5000),
          /** The rate follows the BCRA policy rate (TNA): short-term peso bills. */
          tasa_politica: z.boolean().default(false),
          /** Payment dates every year. Ignored for peso instruments (always rolled over). */
          pagos: z.object({ meses: z.array(z.number().int().min(1).max(12)).min(1), dia: z.number().int().min(1).max(28) }).strict(),
          /** Year of the last payment. */
          vence: z.number().int().min(2000).max(2200),
          /** Peso deficits are financed by issuing more of this instrument. */
          financia_deficit: z.boolean().default(false),
        })
        .strict(),
    )
    .min(1)
    .superRefine((lista, ctx) => {
      if (new Set(lista.map((i) => i.id)).size !== lista.length) ctx.addIssue({ code: 'custom', message: 'hay instrumentos de deuda repetidos' });
      if (lista.filter((i) => i.financia_deficit).length !== 1) ctx.addIssue({ code: 'custom', message: 'exactamente un instrumento financia el déficit en pesos' });
      for (const i of lista) if (i.financia_deficit && i.moneda !== 'ARS') ctx.addIssue({ code: 'custom', message: `${i.id}: el déficit se financia en pesos` });
    });
}
export type DatosInstrumento = z.infer<ReturnType<typeof esquemaInstrumentos>>[number];

export interface InstrumentoDeuda extends Omit<DatosInstrumento, 'pagos'> {
  pagos: { meses: number[]; dia: number };
  /** Interest accrued since the last payment (same currency). */
  interesDevengado: number;
  estado: 'normal' | 'default';
  /** Unpaid amounts once in default. */
  atrasos: number;
}

export interface EstadoDeuda {
  instrumentos: InstrumentoDeuda[];
  /** New dollar debt placed with private creditors this year (MUSD): counts against the budget authorization (Ley 24.156 art. 60). */
  colocadoUSDAnio: number;
  /** Disbursements received and not yet passed to the reserves (MUSD). Since fiscal version 3. */
  desembolsosPendientesUSD: number;
  hoy: { pagosUSD: number; refinanciadoUSD: number; interesesUSD: number; interesesCapitalizadosARS: number };
}

export interface CalibracionDeuda {
  umbral_acceso: number;
  tasa_base_usd: number;
  rollover_fmi: number;
  rollover_organismos: number;
}

export function deudaInicial(datos: DatosInstrumento[]): EstadoDeuda {
  return {
    instrumentos: datos.map((d) => ({ ...d, pagos: { meses: [...d.pagos.meses].sort((a, b) => a - b), dia: d.pagos.dia }, interesDevengado: 0, estado: 'normal', atrasos: 0 })),
    colocadoUSDAnio: 0,
    desembolsosPendientesUSD: 0,
    hoy: { pagosUSD: 0, refinanciadoUSD: 0, interesesUSD: 0, interesesCapitalizadosARS: 0 },
  };
}

/** Payments left, today's included, until the end of the instrument's last year. */
export function pagosRestantes(i: Pick<InstrumentoDeuda, 'pagos' | 'vence'>, hoy: Day): number {
  const { y, m, d } = toYMD(hoy);
  if (y > i.vence) return 0;
  const esteAnio = i.pagos.meses.filter((mes) => mes > m || (mes === m && i.pagos.dia >= d)).length;
  return esteAnio + (i.vence - y) * i.pagos.meses.length;
}

export const esDiaDePago = (i: Pick<InstrumentoDeuda, 'pagos'>, hoy: Day) => {
  const { m, d } = toYMD(hoy);
  return d === i.pagos.dia && i.pagos.meses.includes(m);
};

/** Share of a dollar amortization that can be refinanced, by creditor. */
export function fraccionRefinanciable(acreedor: Acreedor, riesgoPais: number, piso: number, cal: CalibracionDeuda): number {
  switch (acreedor) {
    case 'sector_publico':
      return 1;
    case 'fmi':
      return cal.rollover_fmi;
    case 'organismos':
      return cal.rollover_organismos;
    case 'privados':
      // Market access shrinks as country risk approaches the threshold.
      return clamp((cal.umbral_acceso - riesgoPais) / (cal.umbral_acceso - piso), 0, 1);
  }
}

export interface Mercado {
  tasaPolitica: number;
  riesgoPais: number;
  /** World reference rate against the start (points). */
  tasaMundial?: number;
  pisoRiesgo: number;
  reservas: number;
  /** MUSD of private dollar debt the budget law still authorizes this year. */
  autorizacionDisponibleUSD: number;
}

export interface EventoDeuda {
  tipo: 'pago' | 'default';
  instrumento: string;
  montoUSD: number;
}

/**
 * One day of debt service. Returns the events of the day (payments and
 * defaults). Peso interest capitalizes; dollar interest accrues and is paid
 * on the payment dates together with the amortization.
 */
export function pasoDiarioDeuda(deuda: EstadoDeuda, hoy: Day, mercado: Mercado, cal: CalibracionDeuda): EventoDeuda[] {
  const eventos: EventoDeuda[] = [];
  const h = (deuda.hoy = { pagosUSD: 0, refinanciadoUSD: 0, interesesUSD: 0, interesesCapitalizadosARS: 0 });
  let reservas = mercado.reservas;
  let autorizacion = mercado.autorizacionDisponibleUSD;
  for (const i of deuda.instrumentos) {
    const tasa = i.tasa_politica ? mercado.tasaPolitica : i.tasa;
    if (i.tasa_politica) i.tasa = tasa;
    const interes = (i.capital * tasa) / 100 / DIAS_ANIO;
    if (i.moneda === 'ARS') {
      // Pesos: interest capitalizes and maturities roll over.
      i.capital += interes;
      h.interesesCapitalizadosARS += interes;
      continue;
    }
    h.interesesUSD += interes;
    if (i.estado === 'default') {
      i.atrasos += interes;
      continue;
    }
    i.interesDevengado += interes;
    if (!esDiaDePago(i, hoy)) continue;

    const restantes = pagosRestantes(i, hoy);
    // Past its last year with capital left (e.g. after refinancing), the rest is due at once.
    const amortizacion = restantes > 0 ? i.capital / restantes : i.capital;
    let refinanciado = amortizacion * fraccionRefinanciable(i.acreedor, mercado.riesgoPais, mercado.pisoRiesgo, cal);
    if (i.acreedor === 'privados') refinanciado = Math.min(refinanciado, Math.max(0, autorizacion));
    const pago = i.interesDevengado + amortizacion - refinanciado;
    if (pago > reservas) {
      // Not enough reserves: the instrument goes into default and stops paying.
      i.estado = 'default';
      i.atrasos += i.interesDevengado + amortizacion;
      i.interesDevengado = 0;
      eventos.push({ tipo: 'default', instrumento: i.id, montoUSD: pago });
      continue;
    }
    reservas -= pago;
    if (refinanciado > 0) {
      // New debt replaces the old one; private creditors charge the base rate plus the country risk.
      const tasaNueva = i.acreedor === 'privados' ? cal.tasa_base_usd + (mercado.tasaMundial ?? 0) + mercado.riesgoPais / 100 : i.tasa;
      const resto = i.capital - amortizacion;
      i.tasa = resto + refinanciado > 0 ? (resto * i.tasa + refinanciado * tasaNueva) / (resto + refinanciado) : i.tasa;
      if (i.acreedor === 'privados') {
        autorizacion -= refinanciado;
        deuda.colocadoUSDAnio += refinanciado;
      }
    }
    i.capital += refinanciado - amortizacion;
    i.interesDevengado = 0;
    h.pagosUSD += pago;
    h.refinanciadoUSD += refinanciado;
    eventos.push({ tipo: 'pago', instrumento: i.id, montoUSD: pago });
  }
  return eventos;
}

/** Peso deficits issue more of the designated instrument; surpluses buy it back. */
export function financiarEnPesos(deuda: EstadoDeuda, monto: number): void {
  const i = deuda.instrumentos.find((x) => x.financia_deficit);
  if (i) i.capital = Math.max(0, i.capital + monto);
}

export function stockDeuda(deuda: EstadoDeuda, oficial: number): { usd: number; ars: number; totalMARS: number; enDefault: boolean } {
  let usd = 0;
  let ars = 0;
  for (const i of deuda.instrumentos) {
    if (i.moneda === 'USD') usd += i.capital + i.atrasos;
    else ars += i.capital;
  }
  return { usd, ars, totalMARS: ars + usd * oficial, enDefault: deuda.instrumentos.some((i) => i.estado === 'default') };
}
