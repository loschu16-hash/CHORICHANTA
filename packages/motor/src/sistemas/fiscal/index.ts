import { coparticipacionHistoricaDisponible, historicoDe, provinciaHistoricaDisponible } from '../../core/regimen';
/**
 * Sistema `fiscal` (Etapa 4B): the national Treasury, the automatic daily
 * coparticipation (CN art. 75 inc. 2, Ley 23.548), provincial accounts and the
 * discretionary ATN fund (art. 5). Debt stocks and the budget law arrive in
 * Etapa 4C; tax-policy actions in 4D.
 *
 * Reads the economy (`economia`) and the published CPI (`informacion`); the
 * economy reads back this system's indicators (real spending, money printed
 * for the Treasury, dollars paid, primary result). Executive governability
 * reads the fiscal capacity (D-026, D-031).
 */
import { alCambiarVigencia } from '../ejecutivo/vigencia';
import { alPresentarConvenio, alVotarConvenio, coparticipacionVigente, TIPOS_EFECTO_CONVENIO } from './convenio';
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { toYMD } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { EffectError } from '../../core/effects';
import type { ContentBundle, ProcessContext, SimContext, SystemDef } from '../../core/system';
import type { Scenario } from '../../core/state';
import type { Calibracion } from '../economia/calibracion';
import { DIAS_MES, estadoInicialEconomia, type DatosEconomia, type EstadoEconomia } from '../economia/modelo';
import type { DatosJurisdicciones, EstadoProvincias } from '../provincias';
import {
  cierreMensualFiscal, esquemaCalibracionFiscal, esquemaCoparticipacion, esquemaEscenarioFiscal, estadoInicialFiscal,
  participaciones, pasoDiarioFiscal,
  type CalibracionFiscal, type DatosCoparticipacion, type DatosFiscal, type EntradasFiscales, type EstadoFiscal,
} from './modelo';
import { deudaInicial } from './deuda';
import { alPromulgarse } from '../congreso/legislativo';
import { TIPOS_EFECTO_JUDICIALES } from './judicial';
import { ACCIONES_POLITICA_FISCAL, MEDIDAS_LEY_FISCAL, TIPOS_EFECTO_POLITICA_FISCAL } from './acciones';

const fiscal = (ctx: Pick<SimContext, 'estado'>) => ctx.estado.fiscal as EstadoFiscal;

/** The budget in force, read without importing the `presupuesto` system (it depends on this one). */
interface PresupuestoLeido {
  vigente?: { creditos: Record<string, number>; autorizacionDeudaUSD: number };
}

function entradas(ctx: ProcessContext<EstadoFiscal>): EntradasFiscales {
  const periodos = (ctx.estado.calendario as { periodos?: Record<string, boolean> } | undefined)?.periodos ?? {};
  const info = ctx.estado.informacion as { ultimo?: Record<string, { valores: Record<string, number> } | null> } | undefined;
  const presupuesto = (ctx.estado.presupuesto as PresupuestoLeido | undefined)?.vigente;
  return {
    invierno: !!periodos.invierno_energetico,
    sinCoparticipacion: !coparticipacionHistoricaDisponible(ctx.estado,ctx.hoy),
    ...(historicoDe(ctx.estado)?.asuncion ? { territorios: Object.keys(fiscal(ctx).provincias).filter((id) => !provinciaHistoricaDisponible(ctx.estado, ctx.hoy, id)) } : {}),
    ipcPublicado: info?.ultimo?.ipc?.valores.variacion ?? null,
    hoy: ctx.hoy,
    creditos: presupuesto?.creditos ?? null,
    autorizacionDeudaUSD: presupuesto?.autorizacionDeudaUSD ?? null,
    pisoRiesgo: ctx.contenido<Calibracion>('economia.calibracion').riesgo_pais.piso,
    tasaMundial: (ctx.estado.exterior as { mundo?: { tasaDif: number } | null } | undefined)?.mundo?.tasaDif ?? 0,
    factorRegional: factorRegional(ctx),
  };
}

/** Each province's own-revenue factor, from its region (sistema `sectores`, read without importing it). */
function factorRegional(ctx: ProcessContext<EstadoFiscal>): Record<string, number> | null {
  const regiones = (ctx.estado.sectores as { regiones?: Record<string, number> } | undefined)?.regiones;
  if (!regiones) return null;
  const prov = ctx.contenido<DatosJurisdicciones>('provincias.jurisdicciones').jurisdicciones;
  return Object.fromEntries(prov.map((j) => [j.id, regiones[j.region] ?? 1]));
}

/** The scenario's fiscal data, from the game or (for older saves) from the current content. */
function datosFiscales(escenario: Scenario, contenido: ContentBundle): DatosFiscal | undefined {
  const actual = (contenido['nucleo.escenarios'] as Scenario[] | undefined)?.find((s) => s.id === escenario.id);
  return (escenario.datos.fiscal ?? actual?.datos.fiscal) as DatosFiscal | undefined;
}

/** Monthly coparticipation a jurisdiction receives at today's revenue (MARS/month). */
export function coparticipacionMensual(ctx: Pick<SimContext, 'estado' | 'contenido'>, provincia: string): number {
  if(!coparticipacionHistoricaDisponible(ctx.estado,ctx.estado.meta.dia))return 0;
  const share = participaciones(coparticipacionVigente(ctx))[provincia] ?? 0;
  return fiscal(ctx).hoy.coparticipable * DIAS_MES * share;
}

const titular = (ctx: SimContext, rol: string) => Object.values(ctx.estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;

interface ParamsAtn {
  provincia: string;
  /** MARS. */
  monto: number;
}

export const ACCIONES_FISCALES: ActionDef<any>[] = [
  {
    id: 'fiscal.asignar_atn',
    sistema: 'fiscal',
    nombre: 'Asignar Aportes del Tesoro Nacional (ATN) a una provincia',
    descripcion:
      'Fondos discrecionales del 1 % de la masa coparticipable. Los asigna el Ministerio del Interior y la ley los destina a emergencias y desequilibrios financieros (Ley 23.548 art. 5). Compran voluntades, y queda registrado.',
    roles: ['presidente'],
    etiquetas: ['atn', 'federal'],
    parametros: z.object({ provincia: z.string(), monto: z.number().positive() }).strict(),
    disponible(ctx, _actor, p: ParamsAtn) {
      const motivos: string[] = [];
      const f = fiscal(ctx);
      if (!f.provincias[p.provincia]) motivos.push(`Jurisdicción inexistente: "${p.provincia}"`);
      if (p.monto > f.fondoAtn) motivos.push(`El Fondo ATN tiene ${Math.floor(f.fondoAtn).toLocaleString('es-AR')} MARS`);
      if (!titular(ctx, 'ministro:interior')) motivos.push('No hay ministro del Interior: es quien asigna los ATN (Ley 23.548 art. 5)');
      return motivos;
    },
    encuadre: (ctx, _actor, p: ParamsAtn) => ({
      instrumento: 'decision_administrativa',
      materias: ['federal', 'presupuestaria'],
      facultad: 'atn',
      ministerio: 'interior',
      datos: { provincia: p.provincia, desequilibrio: fiscal(ctx).provincias[p.provincia]?.desequilibrio ?? false },
    }),
    ejecutar(ctx, actor, p: ParamsAtn) {
      const j = (ctx.estado.provincias as EstadoProvincias).jurisdicciones[p.provincia];
      const gob = j?.gobernador ?? null;
      // The bigger the transfer against what the province gets each month, the more it is worth politically.
      const relativo = p.monto / Math.max(1, coparticipacionMensual(ctx, p.provincia));
      const ministro = titular(ctx, 'ministro:interior');
      return [
        { op: 'asignar_atn', provincia: p.provincia, monto: p.monto },
        ...(j ? [{ op: 'sumar', ruta: `provincias.jurisdicciones.${p.provincia}.alineamiento`, valor: clamp(20 * relativo, 1, 15) }] : []),
        ...(gob && gob !== actor.id
          ? [{ op: 'relacion', de: gob, hacia: actor.id, valor: clamp(25 * relativo, 2, 20), texto: 'Le giró ATN', dias: 180 }]
          : []),
        {
          op: 'hecho', tipo: 'atn', etiquetas: [p.provincia, 'atn'],
          actores: [actor.id, ...(gob ? [gob] : []), ...(ministro ? [ministro] : [])],
          datos: { provincia: p.provincia, monto: p.monto }, importancia: 2,
        },
      ];
    },
  },
];

const CAUSA_DEUDA: Cause = { tipo: 'proceso', id: 'fiscal.deuda' };
const CAUSA_EJECUCION: Cause = { tipo: 'proceso', id: 'fiscal.ejecucion' };

export const sistemaFiscal: SystemDef<EstadoFiscal> = {
  id: 'fiscal',
  version: 4,
  migraciones: {
    // Etapa 5C4: a law-agreement can replace the revenue-sharing regime.
    3: (viejo) => ({ ...(viejo as EstadoFiscal), regimen: null, convenio: null }),
    // Etapa 4D: export taxes move exports; IMF disbursements reach the reserves.
    2: (viejo) => {
      const f = viejo as EstadoFiscal;
      return {
        ...f,
        base: { ...f.base, retenciones: f.politica.retenciones },
        indicadores: { ...f.indicadores, precioExportador: 1 },
        deuda: f.deuda ? { ...f.deuda, desembolsosPendientesUSD: 0 } : null,
      };
    },
    // Etapa 4C: fixed interest gives way to the debt instruments (built on the first day) and budget execution.
    1: (viejo) => {
      const { intereses: _i, base, indicadores, ...resto } = viejo as EstadoFiscal & { intereses: unknown; base: EstadoFiscal['base'] & { interesesPesos?: number } };
      const { interesesPesos: _p, ...baseNueva } = base;
      const { pagosDivisasMensuales: _m, ...ind } = indicadores as EstadoFiscal['indicadores'] & { pagosDivisasMensuales?: number };
      return {
        ...resto,
        base: baseNueva,
        indicadores: { ...ind, pagosDivisasHoy: 0, deudaPBI: 0, deudaUSD: 0, enDefault: 0, deudaFlotante: 0 },
        deuda: null,
        ejecucion: { anio: 0, pagado: {}, impago: {}, agotadas: [] },
      };
    },
  },
  dependeDe: ['economia', 'provincias', 'calendario'],
  contenido: [
    { tipo: 'fiscal.coparticipacion', archivo: 'fiscal/coparticipacion.yaml', esquema: () => esquemaCoparticipacion() },
    { tipo: 'fiscal.calibracion', archivo: 'fiscal/calibracion.yaml', esquema: esquemaCalibracionFiscal },
    { tipo: 'fiscal.recortes', archivo: 'fiscal/recortes.yaml', esquema: () => z.object({ estado: z.string(), maximo: z.number().min(1).max(100), piso: z.number().min(0).max(1), piso_supremo: z.number().min(0).max(1) }).strict() },
  ],
  esquemaEscenario: (h) => esquemaEscenarioFiscal(h),
  variables: [
    { ruta: 'fiscal.indicadores.*', tipo: 'numero', escribible: false, descripcion: 'Resultado, presión tributaria y emisión (% del PBI), gasto real, capacidad fiscal' },
    { ruta: 'fiscal.fondoAtn', tipo: 'numero', escribible: false, min: 0, unidad: 'MARS', descripcion: 'Saldo del Fondo de Aportes del Tesoro Nacional' },
    { ruta: 'fiscal.politica.*', tipo: 'numero', escribible: false, descripcion: 'Retenciones y aranceles medios (%), financiamiento con emisión (fracción)' },
    { ruta: 'fiscal.provincias.*.saldo', tipo: 'numero', escribible: false, unidad: 'MARS', descripcion: 'Caja de la provincia' },
    { ruta: 'fiscal.provincias.*.desequilibrio', tipo: 'booleano', escribible: false, descripcion: 'Provincia en desequilibrio financiero (Ley 23.548 art. 5)' },
  ],
  acciones: [...ACCIONES_FISCALES, ...ACCIONES_POLITICA_FISCAL],
  // Etapa 5A: the measures enacted by law apply when the law is promulgated.
  suscripciones: {
    'congreso.leyPromulgada': alPromulgarse(MEDIDAS_LEY_FISCAL),
    'congreso.proyectoPresentado': alPresentarConvenio,
    'congreso.votacion': alVotarConvenio,
    'ejecutivo.vigencia': alCambiarVigencia('fiscal'),
  },

  tiposEfecto: [
    ...TIPOS_EFECTO_POLITICA_FISCAL,
    ...TIPOS_EFECTO_CONVENIO,
    ...TIPOS_EFECTO_JUDICIALES,
    {
      op: 'asignar_atn',
      esquema: () => z.object({ op: z.literal('asignar_atn'), provincia: z.string(), monto: z.number().positive() }).strict(),
      verificar(e, rt) {
        const f = rt.state.fiscal as EstadoFiscal;
        if (!f.provincias[e.provincia as string]) throw new EffectError(`asignar_atn: jurisdicción inexistente "${String(e.provincia)}"`);
        if ((e.monto as number) > f.fondoAtn) throw new EffectError('asignar_atn: el monto supera el saldo del Fondo ATN');
      },
      aplicar(e, _causa, rt) {
        const f = rt.state.fiscal as EstadoFiscal;
        const c = f.provincias[e.provincia as string]!;
        const monto = e.monto as number;
        f.fondoAtn -= monto;
        c.saldo += monto;
        c.mes.atn += monto;
        c.atnAnio += monto;
      },
    },
  ],

  estadoInicial({ escenario, contenido, fechaInicio }) {
    // A save made before Etapa 4B stores its scenario without fiscal data: take it from the current content.
    const actual = (contenido['nucleo.escenarios'] as Scenario[] | undefined)?.find((s) => s.id === escenario.id);
    const datos = datosFiscales(escenario, contenido);
    if (!datos) throw new Error('El escenario no tiene datos fiscales (fiscal.yaml)');
    const eco = estadoEconomicoInicial(escenario, contenido, actual);
    const jurisdicciones = (contenido['provincias.jurisdicciones'] as DatosJurisdicciones).jurisdicciones;
    return estadoInicialFiscal(
      datos,
      contenido['fiscal.calibracion'] as CalibracionFiscal,
      contenido['fiscal.coparticipacion'] as DatosCoparticipacion,
      eco,
      jurisdicciones,
      toYMD(fechaInicio).y,
    );
  },

  procesos: [
    {
      // First day of each month, before the daily step: close the month and index the monthly items.
      id: 'fiscal.mes',
      fase: 'provincias',
      frecuencia: { tipo: 'mensual', dia: 1 },
      ejecutar(ctx) {
        cierreMensualFiscal(ctx.propio, ctx.contenido<CalibracionFiscal>('fiscal.calibracion'), ctx.estado.economia as EstadoEconomia, entradas(ctx), ctx.hoy);
      },
    },
    {
      id: 'fiscal.dia',
      fase: 'provincias',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const f = ctx.propio;
        const cal = ctx.contenido<CalibracionFiscal>('fiscal.calibracion');
        // A game saved before Etapa 4C has no debt yet: build it from the scenario.
        if (!f.deuda) {
          const datos = datosFiscales(ctx.estado.meta.escenario, { 'nucleo.escenarios': ctx.contenido('nucleo.escenarios') });
          if (!datos) throw new Error('El escenario no tiene datos fiscales (fiscal.yaml)');
          f.deuda = deudaInicial(datos.deuda);
        }
        if (f.ejecucion.anio === 0) f.ejecucion.anio = toYMD(ctx.hoy).y;
        const r = pasoDiarioFiscal(f, cal, coparticipacionVigente(ctx), ctx.estado.economia as EstadoEconomia, entradas(ctx));
        for (const ev of r.eventosDeuda) {
          if (ev.tipo === 'pago') {
            ctx.emitir('fiscal.pagoDeuda', ev, CAUSA_DEUDA);
            continue;
          }
          // Default: a fact that stays in history and a lasting blow to confidence (removed only by a restructuring, Etapa 4D).
          ctx.aplicar(
            [
              { op: 'hecho', tipo: 'default', etiquetas: [ev.instrumento, 'deuda'], datos: { instrumento: ev.instrumento, montoUSD: ev.montoUSD }, importancia: 5 },
              { op: 'modificador', id: `fiscal.default.${ev.instrumento}`, clave: 'economia.confianza', valor: -cal.deuda.default_confianza },
            ],
            CAUSA_DEUDA,
          );
          ctx.emitir('fiscal.default', ev, CAUSA_DEUDA);
        }
        for (const partida of r.creditosAgotados) {
          ctx.aplicar([{ op: 'hecho', tipo: 'credito_agotado', etiquetas: [partida, 'presupuesto'], datos: { partida }, importancia: 3 }], CAUSA_EJECUCION);
          ctx.emitir('fiscal.creditoAgotado', { partida }, CAUSA_EJECUCION);
        }
      },
    },
  ],
};

/**
 * The starting economy, to anchor the fiscal bases. Built again from the
 * scenario (systems do not see each other's slices at creation).
 */
function estadoEconomicoInicial(escenario: Scenario, contenido: ContentBundle, actual: Scenario | undefined): EstadoEconomia {
  const datos = (escenario.datos.economia ?? actual?.datos.economia) as DatosEconomia | undefined;
  if (!datos) throw new Error('El escenario no tiene datos de economía (economia.yaml)');
  const sinPeriodos = { cosechaGruesa: false, cosechaFina: false, invierno: false, paritarias: false };
  return estadoInicialEconomia(datos, contenido['economia.calibracion'] as Calibracion, sinPeriodos);
}

export * from './modelo';
export * from './convenio';
export * from './deuda';
export * from './acciones';
