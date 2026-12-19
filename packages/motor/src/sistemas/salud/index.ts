/**
 * Sistema `salud` (D-123): a President can fall ill, and the State goes on. The chance grows with age and with the warnings
 * that were ignored. The player always gets two warnings before losing the office to their own health; a President run by
 * the computer can die in office. Then the line of succession does its work (Ley 20.972, sistema `ejecutivo`).
 *
 * Nothing about the health of people who existed is made up (D-108): in a historical game it does not apply to them.
 */
import { z } from 'zod';
import { toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { dpowi } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SystemDef } from '../../core/system';
import { esPersonaReal, personajes, presidenteActual } from '../comun/gobierno';

export interface EstadoSalud { presidente: string | null; ignorados: number; ultimo: Day | null }
export const esquemaSalud = () =>
  z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      por_anio: z.array(z.object({ desde: z.number().int(), probabilidad: z.number().min(0).max(1) }).strict()).min(1),
      por_aviso_ignorado: z.number().min(1), pausa_dias: z.number().int().positive(), avisos: z.number().int().min(1), incapacidad: z.number().min(0).max(1), fallecimiento_ia: z.number().min(0).max(1),
    })
    .strict();
export type DatosSalud = z.infer<ReturnType<typeof esquemaSalud>>;

const CAUSA: Cause = { tipo: 'proceso', id: 'salud.mes' };
const est = (estado: GameState) => estado.salud as EstadoSalud;
const SUCESION = ['vicepresidente', 'presidente_provisional_senado', 'presidente_diputados', 'presidente_corte'];
const haySucesor = (estado: GameState, pres: string) => Object.values(estado.nucleo.actores).some((a) => a.id !== pres && a.roles.some((r) => SUCESION.includes(r)));

function mes(ctx: ProcessContext<EstadoSalud>): void {
  const pres = presidenteActual(ctx.estado);
  const s = ctx.propio;
  const p = pres ? personajes(ctx.estado)[pres] : undefined;
  if (!pres || !p) return;
  if (s.presidente !== pres) Object.assign(s, { presidente: pres, ignorados: 0, ultimo: null });
  if (esPersonaReal(ctx.estado, pres)) return;
  const d = ctx.contenido<DatosSalud>('salud.datos');
  const edad = toYMD(ctx.hoy).y - p.nacimiento;
  const base = d.por_anio.filter((x) => edad >= x.desde).at(-1)?.probabilidad ?? 0;
  if (s.ultimo !== null && ctx.hoy - s.ultimo < d.pausa_dias) return;
  if (!ctx.rngPropio.chance(Math.min(1, (base * dpowi(d.por_aviso_ignorado, s.ignorados)) / 12))) return;
  s.ultimo = ctx.hoy;
  const jugador = ctx.estado.nucleo.actores[pres]?.controlador === 'jugador';
  // Some modes live some years by themselves before the player arrives: those years do not take away who the scenario is about.
  if (!Object.values(ctx.estado.nucleo.actores).some((a) => a.controlador === 'jugador')) return;
  const dejar = (motivo: 'fallecimiento' | 'incapacidad', titulo: string): void => {
    ctx.aplicar([
      { op: 'hecho', tipo: 'salud_presidencial', etiquetas: [motivo], actores: [pres], datos: { titulo }, importancia: 5 },
      { op: 'senal', nombre: 'ejecutivo.vacancia', datos: { cargo: 'presidente', motivo } },
      ...(motivo === 'fallecimiento' ? [{ op: 'cambiar_actividad', personaje: pres, activo: false } as Effect] : []),
    ], CAUSA);
    ctx.emitir('historia.contexto', { texto: titulo }, CAUSA);
  };
  if (!jugador) {
    if (haySucesor(ctx.estado, pres) && ctx.rngPropio.chance(d.fallecimiento_ia)) dejar('fallecimiento', `Murió el presidente ${p.nombre}`);
    return;
  }
  if (s.ignorados >= d.avisos && haySucesor(ctx.estado, pres) && ctx.rngPropio.chance(d.incapacidad)) return dejar('incapacidad', 'Los médicos no te dejan seguir: dejás la Presidencia por incapacidad');
  const ultima = s.ignorados >= d.avisos;
  ctx.aplicar([{
    op: 'decision', actor: pres, tipo: 'salud:aviso', titulo: ultima ? 'El médico ya no te lo pide por favor' : 'El médico de la Casa Rosada te pide que pares',
    descripcion: ultima ? 'Es la última vez que te lo dice así. La próxima puede decidir el cuerpo, y asumiría quien sigue en la línea de sucesión.' : 'Presión alta, cuatro horas de sueño y una dieta a base de sándwiches de miga. Recomienda unos días de reposo.',
    vence_en_dias: 7, por_defecto: 'seguir',
    opciones: [
      { id: 'reposo', texto: 'Tomarte unos días y que siga el Gabinete', aportes: { estabilidad: 0.1 }, efectos: [{ op: 'senal', nombre: 'salud.respuesta', datos: { reposo: true } }, { op: 'hecho', tipo: 'salud_presidencial', etiquetas: ['reposo'], actores: [pres], datos: { titulo: 'El presidente se toma unos días de reposo' }, importancia: 3 }] },
      { id: 'seguir', texto: 'Seguir como si nada', aportes: { imagen: 0.2 }, efectos: [{ op: 'senal', nombre: 'salud.respuesta', datos: { reposo: false } }] },
    ],
  }], CAUSA);
}

const alResponder: SignalHandler = (s, ctx) => {
  const { reposo } = s.datos as { reposo: boolean };
  const libres = (ctx.estado.ejecutivo as { agenda: { disponibles: number } }).agenda.disponibles;
  ctx.aplicar([
    { op: 'anotar_salud', reposo },
    // Resting is not free: the meetings of the week are gone.
    ...(reposo ? Array.from({ length: libres }, () => ({ op: 'usar_agenda' }) as Effect) : []),
  ], { tipo: 'senal', id: 'salud.respuesta' });
};

export const sistemaSalud: SystemDef<EstadoSalud> = {
  id: 'salud',
  version: 1,
  dependeDe: ['actores', 'ejecutivo', 'congreso'],
  contenido: [{ tipo: 'salud.datos', archivo: 'ejecutivo/salud.yaml', esquema: esquemaSalud }],
  suscripciones: { 'salud.respuesta': alResponder },
  tiposEfecto: [{
    op: 'anotar_salud',
    esquema: () => z.object({ op: z.literal('anotar_salud'), reposo: z.boolean() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      const s = est(rt.state);
      s.ignorados = e.reposo ? 0 : s.ignorados + 1;
    },
  }],
  estadoInicial: () => ({ presidente: null, ignorados: 0, ultimo: null }),
  procesos: [{ id: 'salud.mes', fase: 'eventos', frecuencia: { tipo: 'mensual', dia: 23 }, ejecutar: mes }],
};
