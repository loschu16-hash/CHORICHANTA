/**
 * Productive sectors, banks and trade by partner (Etapa 4E, ECO-04, D-036).
 *
 * - Sectors break down activity: each one has a raw index driven by the cycle,
 *   the real exchange rate, the terms of trade, the real rate, credit and the
 *   cepo; the indices are then scaled so that their weighted average IS the
 *   EMAE. Sectors explain activity; they do not contradict it.
 * - Banks: peso deposits follow the real rate and inflation expectations;
 *   dollar deposits follow confidence (a run below a threshold) and their
 *   reserve requirements are part of the BCRA's reserves; credit follows
 *   deposits, the real rate and confidence, and pushes consumption and investment.
 * - Trade by partner: the relation with each country moves what we sell it.
 */
import { z } from 'zod';
import { clamp, dexp, dpow } from '../../core/dmath';
import { DIAS_MES, type EstadoEconomia } from '../economia/modelo';
import { REGIONES } from '../provincias';

// ------------------------------------------------------------------ content

export function esquemaCalibracionSectores(h: { id: z.ZodType<string> }) {
  const n = z.number();
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      sectores: z
        .array(
          z
            .object({
              id: h.id, nombre: z.string().min(1), ciclo: n, tcr: n, terminos: n, tasa: n, credito: n,
              cepo: z.number().min(0).max(1), regalias: z.boolean(),
            })
            .strict(),
        )
        .min(2),
      bancos: z
        .object({
          depositos_tasa: n, depositos_expectativa: n, depositos_confianza: n, usd_confianza: n, umbral_confianza: n, umbral_corrida: n,
          corrida_mensual: n, encaje_usd: z.number().min(0).max(1), credito_tasa: n, credito_confianza: n, credito_consumo: n,
          credito_inversion: n, velocidad: z.number().gt(0).max(1),
        })
        .strict()
        .refine((b) => b.umbral_corrida < b.umbral_confianza, 'el umbral de corrida debe estar por debajo del de confianza'),
      comercio: z.object({ relacion: n, actividad_socio: n }).strict(),
      provincias: z.object({ regalias: z.number().min(0) }).strict(),
    })
    .strict();
}
export type CalibracionSectores = z.infer<ReturnType<typeof esquemaCalibracionSectores>>;

const suma = (r: Record<string, number>) => Object.values(r).reduce((s, v) => s + v, 0);
const sumaUno = (r: Record<string, number>) => Math.abs(suma(r) - 1) < 1e-6;

export function esquemaEscenarioSectores(h: { id: z.ZodType<string> }) {
  const reparto = z.record(z.string(), z.number().min(0)).refine(sumaUno, 'el reparto debe sumar 1');
  return z
    .object({
      participacion: reparto,
      empleo: reparto,
      regiones: z.record(z.enum(REGIONES), reparto).refine((r) => REGIONES.every((x) => x in r), `faltan regiones (${REGIONES.join(', ')})`),
      bancos: z.object({ depositos_pesos: z.number().positive(), depositos_usd: z.number().min(0), credito: z.number().positive() }).strict(),
      socios: z.object({ exportaciones: reparto, importaciones: reparto }).strict(),
      empresas: z
        .array(
          z
            .object({
              id: h.id,
              nombre: z.string().min(1),
              sector: z.string(),
              provincia: z.string(),
              accionista: z.enum(['privado_local', 'extranjero', 'estado']),
              pais: z.string().optional(),
              /** MUSD. */
              valor: z.number().positive(),
              empleo: z.number().int().min(0),
            })
            .strict()
            .refine((e) => (e.accionista === 'extranjero') === (e.pais !== undefined), 'solo las empresas de accionistas extranjeros indican país'),
        )
        .default([]),
    })
    .strict();
}
export type DatosSectores = z.infer<ReturnType<typeof esquemaEscenarioSectores>>;

// ------------------------------------------------------------------ state

export interface Empresa {
  id: string;
  nombre: string;
  sector: string;
  provincia: string;
  accionista: 'privado_local' | 'extranjero' | 'estado';
  pais: string | null;
  valor: number;
  empleo: number;
  /** Day it was taken over by the State, if so. */
  estatizada: number | null;
  /** Its former owners were paid (6C): the expropriation can no longer be undone. Absent in earlier saves. */
  indemnizada?: boolean;
}

export interface EstadoSectores {
  /** Activity index of each sector (100 = start); their weighted average is the EMAE. */
  indices: Record<string, number>;
  /** Unemployment-consistent employment index of each sector (100 = start). */
  empleo: Record<string, number>;
  /** Own-revenue factor of each region from its sector mix (1 = start). */
  regiones: Record<string, number>;
  bancos: {
    /** MARS. */
    depositosPesos: number;
    /** MUSD. */
    depositosUSD: number;
    /** MARS. */
    credito: number;
    /** Real credit (100 = start): pushes consumption and investment. */
    creditoReal: number;
    /** Multipliers of consumption and investment from credit (1 = start), read by the economy. */
    factorConsumo: number;
    factorInversion: number;
    /** Reserves gained (+) or lost (−) today through dollar deposits' reserve requirements (MUSD). */
    encajesHoy: number;
    enCorrida: boolean;
  };
  comercio: {
    /** Monthly exports and imports by partner (MUSD). */
    exportaciones: Record<string, number>;
    importaciones: Record<string, number>;
    /** Exports multiplier from the relations with partners (1 = start). */
    factorSocios: number;
  };
  empresas: Record<string, Empresa>;
  base: {
    participacion: Record<string, number>;
    empleo: Record<string, number>;
    mezclaRegional: Record<string, Record<string, number>>;
    /** Real values at the start: peso deposits and credit (MARS at start prices). */
    depositosReales: number;
    creditoReal: number;
    socios: { exportaciones: Record<string, number>; importaciones: Record<string, number> };
    /** Relation with each partner at the start. */
    relaciones: Record<string, number>;
    tasaReal: number;
    expectativa: number;
    confianza: number;
    desempleo: number;
  };
}

export function estadoInicialSectores(d: DatosSectores, cal: CalibracionSectores, eco: EstadoEconomia, relaciones: Record<string, number>): EstadoSectores {
  const ids = cal.sectores.map((s) => s.id);
  for (const r of [d.participacion, d.empleo, ...Object.values(d.regiones)]) {
    for (const k of Object.keys(r)) if (!ids.includes(k)) throw new Error(`sectores.yaml: sector inexistente "${k}"`);
    for (const k of ids) if (r[k] === undefined) throw new Error(`sectores.yaml: falta el sector "${k}"`);
  }
  for (const k of [...Object.keys(d.socios.exportaciones), ...Object.keys(d.socios.importaciones)]) {
    if (k !== 'resto' && relaciones[k] === undefined) throw new Error(`sectores.yaml: socio inexistente en el catálogo exterior "${k}"`);
  }
  const empresas: Record<string, Empresa> = {};
  for (const e of d.empresas) {
    if (!ids.includes(e.sector)) throw new Error(`sectores.yaml: ${e.id} tiene un sector inexistente "${e.sector}"`);
    if (e.pais && relaciones[e.pais] === undefined) throw new Error(`sectores.yaml: ${e.id} tiene un país inexistente "${e.pais}"`);
    empresas[e.id] = { ...e, pais: e.pais ?? null, estatizada: e.accionista === 'estado' ? 0 : null };
  }
  const uno = (r: Record<string, number>) => Object.fromEntries(Object.keys(r).map((k) => [k, 100]));
  return {
    indices: uno(d.participacion),
    empleo: uno(d.empleo),
    regiones: Object.fromEntries(Object.keys(d.regiones).map((r) => [r, 1])),
    bancos: {
      depositosPesos: d.bancos.depositos_pesos, depositosUSD: d.bancos.depositos_usd, credito: d.bancos.credito,
      creditoReal: 100, factorConsumo: 1, factorInversion: 1, encajesHoy: 0, enCorrida: false,
    },
    comercio: {
      exportaciones: Object.fromEntries(Object.entries(d.socios.exportaciones).map(([k, v]) => [k, v * eco.externo.exportaciones])),
      importaciones: Object.fromEntries(Object.entries(d.socios.importaciones).map(([k, v]) => [k, v * eco.externo.importaciones])),
      factorSocios: 1,
    },
    empresas,
    base: {
      participacion: { ...d.participacion },
      empleo: { ...d.empleo },
      mezclaRegional: Object.fromEntries(Object.entries(d.regiones).map(([k, v]) => [k, { ...v }])),
      depositosReales: d.bancos.depositos_pesos,
      creditoReal: d.bancos.credito,
      socios: { exportaciones: { ...d.socios.exportaciones }, importaciones: { ...d.socios.importaciones } },
      relaciones: Object.fromEntries(Object.keys(d.socios.exportaciones).filter((k) => k !== 'resto').map((k) => [k, relaciones[k] ?? 0])),
      tasaReal: eco.monetario.tasaReal,
      expectativa: eco.precios.expectativa,
      confianza: eco.mercado.confianza,
      desempleo: eco.trabajo.desempleo,
    },
  };
}

// ------------------------------------------------------------------ daily step

export interface EventoSectores {
  tipo: 'corrida_inicia' | 'corrida_termina';
}

const hacia = (actual: number, objetivo: number, velocidad: number) => actual + (objetivo - actual) * velocidad;

/** One day. Reads the economy as it ended today; returns the events (bank runs). */
export function pasoDiarioSectores(s: EstadoSectores, cal: CalibracionSectores, eco: EstadoEconomia, relaciones: Record<string, number>, actividad: Record<string, number> = {}, tratados: Record<string, number> = {}): EventoSectores[] {
  const eventos: EventoSectores[] = [];
  const b = s.base;
  const kb = cal.bancos;
  const conf = eco.mercado.confianza;
  const precios = eco.precios.nivel / 100;

  // 1. Banks. Peso deposits (real) follow the real rate, inflation expectations and confidence.
  const depositosObjetivo =
    b.depositosReales *
    (eco.actividad.emae / 100) *
    (1 + (kb.depositos_tasa * (eco.monetario.tasaReal - b.tasaReal)) / 100) *
    dexp(-kb.depositos_expectativa * (eco.precios.expectativa - b.expectativa)) *
    (1 + (kb.depositos_confianza * (conf - b.confianza)) / 100);
  s.bancos.depositosPesos = hacia(s.bancos.depositosPesos, Math.max(0, depositosObjetivo) * precios, kb.velocidad);

  // Dollar deposits: they grow with confidence above a threshold and leave below it; below a lower one, it is a run.
  const corrida = conf < kb.umbral_corrida;
  const mensual = (kb.usd_confianza * (conf - kb.umbral_confianza)) / 100 - (corrida ? kb.corrida_mensual / 100 : 0);
  const variacion = s.bancos.depositosUSD * (mensual / DIAS_MES);
  s.bancos.depositosUSD = Math.max(0, s.bancos.depositosUSD + variacion);
  s.bancos.encajesHoy = variacion * kb.encaje_usd;
  if (corrida !== s.bancos.enCorrida) eventos.push({ tipo: corrida ? 'corrida_inicia' : 'corrida_termina' });
  s.bancos.enCorrida = corrida;

  // Credit (real): follows deposits, the real rate and confidence.
  const creditoObjetivo =
    b.creditoReal *
    (s.bancos.depositosPesos / precios / b.depositosReales) *
    dexp(-kb.credito_tasa * (eco.monetario.tasaReal - b.tasaReal)) *
    (1 + (kb.credito_confianza * (conf - b.confianza)) / 100);
  const creditoReal = hacia(s.bancos.credito / precios, Math.max(0, creditoObjetivo), kb.velocidad);
  s.bancos.credito = creditoReal * precios;
  s.bancos.creditoReal = (creditoReal / b.creditoReal) * 100;
  s.bancos.factorConsumo = dpow(Math.max(1, s.bancos.creditoReal) / 100, kb.credito_consumo);
  s.bancos.factorInversion = dpow(Math.max(1, s.bancos.creditoReal) / 100, kb.credito_inversion);

  // 2. Sectors: raw indices from their drivers, scaled so that the weighted average is the EMAE.
  const ciclo = eco.actividad.emae / eco.actividad.potencial;
  const crudos: Record<string, number> = {};
  for (const sec of cal.sectores) {
    crudos[sec.id] =
      (eco.actividad.potencial / 100) *
      dpow(ciclo, sec.ciclo) *
      dpow(eco.cambio.tcr / 100, sec.tcr) *
      dpow(eco.externo.terminosIntercambio, sec.terminos) *
      (1 - (sec.tasa * (eco.monetario.tasaReal - b.tasaReal)) / 100) *
      dpow(Math.max(1, s.bancos.creditoReal) / 100, sec.credito) *
      (eco.politica.cepo ? 1 - sec.cepo : 1);
  }
  const ponderado = cal.sectores.reduce((acc, sec) => acc + (b.participacion[sec.id] ?? 0) * (crudos[sec.id] ?? 0), 0);
  const escala = ponderado > 0 ? eco.actividad.emae / 100 / ponderado : 0;
  for (const sec of cal.sectores) s.indices[sec.id] = (crudos[sec.id] ?? 0) * escala * 100;

  // Employment by sector: each one follows its activity, scaled to total employment.
  const empleoTotal = (100 - eco.trabajo.desempleo) / (100 - b.desempleo);
  const crudoEmpleo = cal.sectores.reduce((acc, sec) => acc + (b.empleo[sec.id] ?? 0) * dpow((s.indices[sec.id] ?? 100) / 100, 0.6), 0);
  for (const sec of cal.sectores) {
    s.empleo[sec.id] = crudoEmpleo > 0 ? (dpow((s.indices[sec.id] ?? 100) / 100, 0.6) / crudoEmpleo) * empleoTotal * 100 : 100;
  }

  // Regions: their own revenue follows their sector mix, natural resources weighing more (royalties).
  for (const [region, mezcla] of Object.entries(b.mezclaRegional)) {
    let acc = 0;
    let pesos = 0;
    for (const sec of cal.sectores) {
      const w = (mezcla[sec.id] ?? 0) * (sec.regalias ? cal.provincias.regalias : 1);
      acc += w * (s.indices[sec.id] ?? 100);
      pesos += w;
    }
    s.regiones[region] = pesos > 0 ? acc / pesos / eco.actividad.emae : 1;
  }

  // 3. Trade by partner: the relation with each country, how its economy does and the treaties in force (8C) move what it buys from us.
  const valores = Object.values(actividad);
  const mundial = valores.length > 0 ? valores.reduce((t, x) => t + x, 0) / valores.length : 1;
  let factor = 0;
  const pesosExportacion: Record<string, number> = {};
  for (const [socio, share] of Object.entries(b.socios.exportaciones)) {
    const delta = socio === 'resto' ? 0 : (relaciones[socio] ?? 0) - (b.relaciones[socio] ?? 0);
    pesosExportacion[socio] = share * clamp(1 + (cal.comercio.relacion * delta) / 100, 0, 3) * dpow(actividad[socio] ?? mundial, cal.comercio.actividad_socio) * (tratados[socio] ?? 1);
    factor += pesosExportacion[socio];
  }
  s.comercio.factorSocios = factor;
  for (const [socio, peso] of Object.entries(pesosExportacion)) s.comercio.exportaciones[socio] = factor > 0 ? (eco.externo.exportaciones * peso) / factor : 0;
  for (const [socio, share] of Object.entries(b.socios.importaciones)) s.comercio.importaciones[socio] = eco.externo.importaciones * share;
  return eventos;
}
