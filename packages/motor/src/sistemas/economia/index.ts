/**
 * Sistema `economia` (Etapa 4A): the real economy, simulated every day
 * (ECO-01, ECO-02). What the actors SEE is published by the `informacion`
 * system with its real lag (D-010); this slice is the truth behind it.
 *
 * Reads from other systems: calendar periods (harvests, winter, paritarias),
 * legitimacy (constitucion), governability (ejecutivo) and the last published
 * CPI (informacion). Other systems and events push it through the registered
 * factors (modifiers), never by writing its variables (D-008).
 */
import type { Cause } from '../../core/cause';
import type { Scenario } from '../../core/state';
import type { ProcessContext, SimContext, SystemDef } from '../../core/system';
import { crearServicioCalendario } from '../calendario';
import type { EstadoConstitucion } from '../constitucion/modelo';
import type { EstadoEjecutivo } from '../ejecutivo/modelo';
import { ACCIONES_ECONOMIA, TIPOS_EFECTO_ECONOMIA } from './acciones';
import { esquemaCalibracion, type Calibracion } from './calibracion';
import { esquemaEscenarioEconomia, estadoInicialEconomia, pasoDiario, type DatosEconomia, type Entradas, type EstadoEconomia } from './modelo';

/** Modifier keys the model reads (§2.7). Values are added to the model's targets. */
export const FACTORES_ECONOMIA = {
  presionInflacionaria: { clave: 'economia.presionInflacionaria', unidad: 'pp mensuales', descripcion: 'Presión adicional sobre la inflación mensual' },
  impulsoConsumo: { clave: 'economia.impulsoConsumo', unidad: '%', descripcion: 'Impulso al consumo de los hogares' },
  impulsoInversion: { clave: 'economia.impulsoInversion', unidad: '%', descripcion: 'Impulso a la inversión' },
  confianza: { clave: 'economia.confianza', unidad: 'puntos', descripcion: 'Shock de confianza de mercados y empresas' },
  emision: { clave: 'economia.emision', unidad: 'MARS por mes', descripcion: 'Emisión monetaria adicional (por ejemplo, financiamiento al Tesoro, Etapa 4B)' },
  flujoFinanciero: { clave: 'economia.flujoFinanciero', unidad: 'MUSD por mes', descripcion: 'Entrada (+) o salida (−) de capitales adicional' },
  gastoPublico: { clave: 'economia.gastoPublico', unidad: '%', descripcion: 'Variación adicional del gasto público real (se suma al del Tesoro)' },
  produccion: { clave: 'economia.produccion', unidad: '%', descripcion: 'Producción que se pierde (paros y cortes, Etapa 7B)' },
  exportaciones: { clave: 'economia.exportaciones', unidad: '%', descripcion: 'Exportaciones que no salen (cese de comercialización, Etapa 7B)' },
} as const;

/** Reads the published CPI without importing the `informacion` system (it depends on this one). */
function ipcPublicado(ctx: SimContext): number | null {
  const info = ctx.estado.informacion as { ultimo?: Record<string, { valores: Record<string, number> } | undefined> } | undefined;
  return info?.ultimo?.ipc?.valores.variacion ?? null;
}

/** Calendar periods (content/calendario/institucional.yaml) that move the economy. */
export function periodosEconomicos(p: Record<string, boolean>): Entradas['periodos'] {
  return { cosechaGruesa: !!p.cosecha_gruesa, cosechaFina: !!p.cosecha_fina, invierno: !!p.invierno_energetico, paritarias: !!p.paritarias };
}

function entradas(ctx: ProcessContext<EstadoEconomia>): Entradas {
  const total = (k: keyof typeof FACTORES_ECONOMIA) => ctx.modificadores.total(FACTORES_ECONOMIA[k].clave);
  return {
    legitimidad: (ctx.estado.constitucion as EstadoConstitucion | undefined)?.legitimidad ?? null,
    // Governability is computed at the close of each day: on the first day it does not exist yet.
    gobernabilidad: ctx.hoy === ctx.estado.meta.fechaInicio ? null : ((ctx.estado.ejecutivo as EstadoEjecutivo | undefined)?.gobernabilidad.total ?? null),
    ipcPublicado: ipcPublicado(ctx),
    periodos: periodosEconomicos((ctx.estado.calendario as { periodos?: Record<string, boolean> } | undefined)?.periodos ?? {}),
    ...entradasDelMundo(ctx),
    fiscal: entradasFiscales(ctx),
    sectorial: entradasSectoriales(ctx),
    factores: {
      presionInflacionaria: total('presionInflacionaria'),
      impulsoConsumo: total('impulsoConsumo'),
      impulsoInversion: total('impulsoInversion'),
      confianza: total('confianza'),
      emision: total('emision'),
      flujoFinanciero: total('flujoFinanciero'),
      gastoPublico: total('gastoPublico'),
      produccion: Math.max(-95, total('produccion')),
      exportaciones: Math.max(-95, total('exportaciones')),
    },
  };
}

/** Reads world markets (today's: that system runs earlier) without importing `exterior`. */
function entradasDelMundo(ctx: SimContext): Pick<Entradas, 'mundo'> {
  const m = (ctx.estado.exterior as { mundo?: { terminos: number; tasaDif: number; aversion: number } | null } | undefined)?.mundo;
  return m ? { mundo: { terminos: m.terminos, tasa: m.tasaDif, aversion: m.aversion } } : {};
}

/** Reads the Treasury's indicators without importing the `fiscal` system (it depends on this one). It runs later in the day: these are yesterday's values. */
function entradasFiscales(ctx: SimContext): Entradas['fiscal'] {
  const f = ctx.estado.fiscal as { indicadores?: Record<string, number>; hoy?: { dias: number } } | undefined;
  const ind = f?.indicadores;
  // Before the first fiscal day there are no flows yet.
  if (!ind || !f?.hoy?.dias) {
    return { gastoRealIndice: null, emisionMensual: 0, pagosDivisasHoy: 0, resultadoPrimarioPBI: null, deudaPBI: null, enDefault: false, precioExportador: 1 };
  }
  return {
    gastoRealIndice: ind.gastoRealIndice ?? null,
    emisionMensual: ind.emisionMensual ?? 0,
    // Yesterday's payments (the Treasury runs later in the day): they leave the reserves one day after the due date.
    pagosDivisasHoy: ind.pagosDivisasHoy ?? 0,
    resultadoPrimarioPBI: ind.resultadoPrimarioPBI ?? null,
    deudaPBI: ind.deudaPBI || null,
    enDefault: (ind.enDefault ?? 0) > 0,
    precioExportador: ind.precioExportador ?? 1,
  };
}

/** Reads banks and trade by partner without importing the `sectores` system (it depends on this one): yesterday's values. */
function entradasSectoriales(ctx: SimContext): Entradas['sectorial'] {
  const s = ctx.estado.sectores as { bancos?: { factorConsumo: number; factorInversion: number; encajesHoy: number }; comercio?: { factorSocios: number } } | undefined;
  return {
    factorConsumo: s?.bancos?.factorConsumo ?? 1,
    factorInversion: s?.bancos?.factorInversion ?? 1,
    factorSocios: s?.comercio?.factorSocios ?? 1,
    factorImportaciones: (ctx.estado.diplomacia as { comercio?: { importaciones: number } } | undefined)?.comercio?.importaciones ?? 1,
    encajesHoy: s?.bancos?.encajesHoy ?? 0,
  };
}

const CAUSA_CORRIDA: Cause = { tipo: 'proceso', id: 'economia.dia' };
const CAUSA_AGUINALDO: Cause = { tipo: 'senal', id: 'calendario.fechaInstitucional' };

const num = (ruta: string, descripcion: string, unidad?: string, min?: number, max?: number) => ({
  ruta, tipo: 'numero' as const, escribible: false, descripcion,
  ...(unidad ? { unidad } : {}), ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}),
});

export const sistemaEconomia: SystemDef<EstadoEconomia> = {
  id: 'economia',
  version: 4,
  migraciones: {
    // Etapa 11B: the run on the official rate.
    3: (viejo) => {
      const e = viejo as EstadoEconomia;
      return { ...e, cambio: { ...e.cambio, deslizamiento: 0, corrida: false } };
    },
    // Etapa 4D: pent-up demand for dollars under the cepo (it starts at zero in an older game).
    2: (viejo) => {
      const e = viejo as EstadoEconomia;
      return { ...e, externo: { ...e.externo, demandaReprimida: 0 } };
    },
    // Etapa 4B: dollars paid for public debt enter the balance of payments.
    1: (viejo) => {
      const e = viejo as EstadoEconomia;
      return { ...e, externo: { ...e.externo, deudaPublica: 0 } };
    },
  },
  dependeDe: ['calendario'],
  contenido: [{ tipo: 'economia.calibracion', archivo: 'economia/calibracion.yaml', esquema: () => esquemaCalibracion() }],
  esquemaEscenario: () => esquemaEscenarioEconomia(),
  acciones: ACCIONES_ECONOMIA,
  tiposEfecto: TIPOS_EFECTO_ECONOMIA,
  factores: Object.values(FACTORES_ECONOMIA).map((f) => ({ clave: f.clave, descripcion: f.descripcion, unidad: f.unidad })),
  variables: [
    num('economia.politica.tasaPolitica', 'Tasa de política monetaria del BCRA (TNA)', '%', 0),
    num('economia.politica.crawlMensual', 'Ritmo mensual de devaluación del tipo de cambio oficial', '%'),
    { ruta: 'economia.politica.cepo', tipo: 'booleano', escribible: false, descripcion: 'Restricciones cambiarias vigentes' },
    num('economia.precios.*', 'Precios: nivel (base 100), inflación y expectativa mensuales (pp)'),
    num('economia.cambio.*', 'Tipos de cambio (ARS/USD), brecha y tipo de cambio real'),
    num('economia.monetario.*', 'Base monetaria (MARS), excedente de pesos, tasa real y esterilización'),
    num('economia.externo.*', 'Reservas (MUSD), términos de intercambio y flujos mensuales (MUSD/mes)'),
    num('economia.actividad.*', 'Actividad (EMAE), potencial, brecha de producto, industria y demanda (base 100)'),
    num('economia.trabajo.*', 'Salario nominal y real (base 100) y desempleo (%)'),
    num('economia.social.*', 'Pobreza e indigencia (% de personas)', '%', 0, 100),
    num('economia.mercado.confianza', 'Confianza de mercados y empresas', 'puntos', 0, 100),
    num('economia.mercado.riesgoPais', 'Riesgo país', 'pb', 0),
    num('economia.pbi.*', 'PBI nominal anual (MARS) y en dólares (MUSD)'),
  ],

  estadoInicial({ escenario, contenido, fechaInicio }) {
    // A save made before Etapa 4A stores its scenario without economy data: take it from the current content.
    const actual = (contenido['nucleo.escenarios'] as Scenario[] | undefined)?.find((s) => s.id === escenario.id);
    const datos = (escenario.datos.economia ?? actual?.datos.economia) as DatosEconomia | undefined;
    if (!datos) throw new Error('El escenario no tiene datos de economía (economia.yaml)');
    const cal = contenido['economia.calibracion'] as Calibracion;
    // Seasons active on the first day (harvests, winter), from the calendar data.
    const activos = Object.fromEntries(crearServicioCalendario(contenido, escenario).periodosActivos(fechaInicio).map((p) => [p.id, true]));
    return estadoInicialEconomia(datos, cal, periodosEconomicos(activos));
  },

  suscripciones: {
    // Aguinaldo (SAC): a consumption impulse when it is paid (05-CALENDARIO §4).
    'calendario.fechaInstitucional': (s, ctx) => {
      const id = (s.datos as { id?: string } | undefined)?.id ?? '';
      if (!id.startsWith('aguinaldo')) return;
      const cal = ctx.contenido<Calibracion>('economia.calibracion');
      ctx.aplicar(
        [{ op: 'modificador', id: `economia.aguinaldo.${ctx.hoy}`, clave: FACTORES_ECONOMIA.impulsoConsumo.clave, valor: cal.demanda.aguinaldo_impulso, dias: cal.demanda.aguinaldo_dias }],
        { ...CAUSA_AGUINALDO, ...(s.causa ? { origen: s.causa } : {}) },
      );
    },
  },

  procesos: [
    {
      id: 'economia.dia',
      fase: 'economia',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const cal = ctx.contenido<Calibracion>('economia.calibracion');
        const rng = ctx.rngPropio;
        const antes = ctx.propio.cambio.corrida;
        pasoDiario(ctx.propio, cal, entradas(ctx), () => rng.normal());
        const { corrida, oficial } = ctx.propio.cambio;
        if (corrida === antes) return;
        // For those who keep count of devaluations (promises, the AI), this is one more: nobody decided it, but it happened.
        if (corrida) ctx.aplicar([{ op: 'hecho', tipo: 'devaluacion', etiquetas: ['dolar', 'corrida'], datos: { corrida: true, oficialAntes: oficial }, importancia: 5 }], CAUSA_CORRIDA);
        ctx.emitir('economia.corrida', { evento: corrida ? 'empieza' : 'termina', oficial: Math.round(oficial) }, CAUSA_CORRIDA);
      },
    },
  ],
};

export * from './acciones';
export * from './calibracion';
export * from './modelo';
