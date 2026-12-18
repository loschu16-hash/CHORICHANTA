/**
 * Sistema `calendario` (Etapa 0): publishes the Argentine calendar as state
 * and signals. It does not decide anything; other systems subscribe to it as
 * they arrive in their stages.
 *
 * Signals:
 *  - calendario.nuevoAnio       { anio }
 *  - calendario.nuevoMes        { anio, mes }
 *  - calendario.feriado         { id, nombre, tipo, fechaOriginal? }
 *  - calendario.fechaInstitucional { id, nombre, fuente, etiquetas }
 *  - calendario.periodoInicia / calendario.periodoTermina { id, nombre }
 */
import { fechaTexto } from '../../core/regimen';
import { z } from 'zod';
import { toYMD } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { EffectError } from '../../core/effects';
import type { Scenario } from '../../core/state';
import type { ContentBundle, SystemDef } from '../../core/system';
import { CalendarioAR, type DiaDecretado } from './calendario-ar';
import { esquemaFeriados, esquemaInstitucional, type DatosFeriados, type DatosInstitucional } from './esquemas';

export interface EstadoCalendario {
  esFeriado: boolean;
  esDiaHabil: boolean;
  /** Id of today's holiday or non-working day, if any. */
  feriadoHoy: string | null;
  /** Active seasonal/institutional periods, by id. */
  periodos: Record<string, boolean>;
  /** Tourist non-working days decreed by the Executive (Ley 27.399 art. 7). Since version 2. */
  decretados: DiaDecretado[];
}

function crearServicio(contenido: ContentBundle, escenario: Scenario, propio?: () => EstadoCalendario): CalendarioAR {
  return new CalendarioAR(
    contenido['calendario.feriados'] as DatosFeriados,
    contenido['calendario.institucional'] as DatosInstitucional,
    escenario.parametros,
    () => propio?.().decretados ?? [],
  );
}

const CAUSA: Cause = { tipo: 'proceso', id: 'calendario.dia' };

export const sistemaCalendario: SystemDef<EstadoCalendario> = {
  id: 'calendario',
  version: 2,
  migraciones: {
    // v1 → v2: decreed non-working days (Etapa 3).
    1: (viejo) => ({ ...(viejo as Omit<EstadoCalendario, 'decretados'>), decretados: [] }),
  },
  tiposEfecto: [
    {
      op: 'decretar_no_laborables',
      esquema: () =>
        z.object({ op: z.literal('decretar_no_laborables'), dias: z.array(z.number().int()).min(1), decreto: z.string() }).strict(),
      verificar(e, rt) {
        const cal = rt.state.calendario as EstadoCalendario;
        const dias = e.dias as number[];
        if (new Set(dias).size !== dias.length) throw new EffectError('decretar_no_laborables: hay días repetidos');
        for (const d of dias) {
          if (d <= rt.today) throw new EffectError(`decretar_no_laborables: el día ${fechaTexto(rt.state, d)} ya pasó`);
          if (cal.decretados.some((x) => x.dia === d)) throw new EffectError(`decretar_no_laborables: el ${fechaTexto(rt.state, d)} ya es no laborable`);
        }
      },
      aplicar(e, causa, rt) {
        const cal = rt.state.calendario as EstadoCalendario;
        for (const d of e.dias as number[]) cal.decretados.push({ dia: d, decreto: e.decreto as string });
        cal.decretados.sort((a, b) => a.dia - b.dia);
        rt.ledger.add({ dia: rt.today, ruta: 'calendario.decretados', antes: null, despues: e.dias, causa });
      },
    },
  ],
  contenido: [
    { tipo: 'calendario.feriados', archivo: 'calendario/feriados.yaml', esquema: esquemaFeriados },
    { tipo: 'calendario.institucional', archivo: 'calendario/institucional.yaml', esquema: esquemaInstitucional },
  ],
  variables: [
    { ruta: 'calendario.esFeriado', tipo: 'booleano', escribible: false, descripcion: 'Hoy es feriado nacional' },
    { ruta: 'calendario.esDiaHabil', tipo: 'booleano', escribible: false, descripcion: 'Hoy es día hábil' },
    { ruta: 'calendario.feriadoHoy', tipo: 'texto', escribible: false, descripcion: 'Id del feriado o día no laborable de hoy' },
    { ruta: 'calendario.periodos.*', tipo: 'booleano', escribible: false, descripcion: 'Si el período está activo hoy' },
  ],

  servicio: crearServicio,

  estadoInicial({ contenido, escenario, fechaInicio }) {
    // State describes the day before the start, so the first simulated day
    // emits only real transitions.
    const cal = crearServicio(contenido, escenario);
    const ayer = fechaInicio - 1;
    const feriados = cal.feriados(ayer);
    return {
      esFeriado: cal.esFeriado(ayer),
      esDiaHabil: cal.esDiaHabil(ayer),
      feriadoHoy: feriados[0]?.id ?? null,
      periodos: Object.fromEntries(cal.periodos.map((p) => [p.id, cal.periodoActivo(p, ayer)])),
      decretados: [],
    };
  },

  procesos: [
    {
      id: 'calendario.dia',
      fase: 'calendario',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const cal = ctx.servicio<CalendarioAR>('calendario');
        const hoy = ctx.hoy;
        const yo = ctx.propio;
        const { y, m, d } = toYMD(hoy);

        if (d === 1) {
          if (m === 1) ctx.emitir('calendario.nuevoAnio', { anio: y }, CAUSA);
          ctx.emitir('calendario.nuevoMes', { anio: y, mes: m }, CAUSA);
        }

        const feriados = cal.feriados(hoy);
        yo.esFeriado = cal.esFeriado(hoy);
        yo.esDiaHabil = cal.esDiaHabil(hoy);
        yo.feriadoHoy = feriados[0]?.id ?? null;
        for (const f of feriados) ctx.emitir('calendario.feriado', f, CAUSA);

        for (const p of cal.periodos) {
          const activo = cal.periodoActivo(p, hoy);
          const antes = yo.periodos[p.id] ?? false;
          if (activo !== antes) {
            ctx.emitir(activo ? 'calendario.periodoInicia' : 'calendario.periodoTermina', { id: p.id, nombre: p.nombre }, CAUSA);
          }
          yo.periodos[p.id] = activo;
        }

        for (const f of cal.fechasInstitucionales(hoy)) {
          ctx.emitir('calendario.fechaInstitucional', { id: f.id, nombre: f.nombre, fuente: f.fuente, etiquetas: f.etiquetas }, CAUSA);
        }
      },
    },
  ],
};

export { CalendarioAR } from './calendario-ar';
export { crearServicio as crearServicioCalendario };
export type { FeriadoDelDia, DiaDecretado } from './calendario-ar';
