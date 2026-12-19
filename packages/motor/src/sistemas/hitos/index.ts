/**
 * Sistema `hitos` (D-121): what happened on a date, decided by the player. Each one arrives on its historical day, only if
 * the game has not made it impossible: a condition on the simulation, or an answer to an earlier one. The measures of an
 * option are the President's own actions, with the same rules and limits; a trial (`prueba`) is settled by the state of
 * the game, never by a die. What really happened is told afterwards, and never forced.
 *
 * Only in historical games started since D-109, where the player governs. Signal: hitos.decidido.
 */
import { z } from 'zod';
import { parseISO, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import type { Condition } from '../../core/conditions';
import type { Effect } from '../../core/effects';
import { getPath } from '../../core/paths';
import { diaHistorico, historicoDe } from '../../core/regimen';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SystemDef } from '../../core/system';

export interface OpcionHito {
  id: string;
  texto: string;
  /** The road history took. Told after choosing, so that it does not decide for the player. */
  historica?: boolean | undefined;
  medidas: { accion: string; params: unknown }[];
  efectos: Effect[];
  aportes: Record<string, number>;
  prueba?: { ruta: string; minimo: number; gana: string; pierde: string; si_gana: Effect[]; si_pierde: Effect[] } | undefined;
}
export interface Hito {
  id: string;
  fecha: string;
  mandatos: string[];
  titulo: string;
  texto: string;
  real: string;
  escena?: boolean | undefined;
  condicion?: Condition | undefined;
  requiere?: { hito: string; opciones: string[] } | undefined;
  evitado?: string | undefined;
  opciones: OpcionHito[];
  por_defecto?: string | undefined;
}
/** `resueltos`: what was chosen, `evitado`, or `pendiente` while it waits on the desk. */
export interface EstadoHitos { desde: Day | null; resueltos: Record<string, string> }

export const esquemaHitos = (h: SchemaHelpers) =>
  z
    .object({
      estado: z.enum(['a_verificar', 'verificado']),
      hitos: z
        .array(
          z
            .object({
              id: h.id, fecha: h.fechaISO, mandatos: z.array(h.id).min(1), titulo: z.string().min(1), texto: z.string().min(1), real: z.string().min(1), escena: z.boolean().optional(),
              condicion: h.condicion.optional(), requiere: z.object({ hito: h.id, opciones: z.array(h.id).min(1) }).strict().optional(), evitado: z.string().min(1).optional(),
              opciones: z
                .array(
                  z
                    .object({
                      id: h.id, texto: z.string().min(1), historica: z.boolean().optional(), medidas: z.array(z.object({ accion: z.string(), params: z.unknown() }).strict()).default([]), efectos: h.efectos.default([]),
                      aportes: z.record(z.string(), z.number().min(-1).max(1)).default({}),
                      prueba: z.object({ ruta: z.string(), minimo: z.number(), gana: z.string(), pierde: z.string(), si_gana: h.efectos, si_pierde: h.efectos }).strict().optional(),
                    })
                    .strict(),
                )
                .default([]),
              por_defecto: h.id.optional(),
            })
            .strict(),
        )
        .min(1),
    })
    .strict()
    .superRefine((d, ctx) => {
      const mal = (message: string) => ctx.addIssue({ code: 'custom', message });
      const ids = new Map(d.hitos.map((x) => [x.id, x]));
      if (ids.size !== d.hitos.length) mal('Hay hitos repetidos');
      for (const x of d.hitos) {
        if (!x.escena && (x.opciones.length < 2 || !x.opciones.some((o) => o.id === x.por_defecto))) mal(`${x.id}: hacen falta dos opciones y una por defecto`);
        if (!x.escena && x.opciones.filter((o) => o.historica).length !== 1) mal(`${x.id}: una opción, y solo una, es la histórica`);
        if ((x.condicion || x.requiere) && !x.evitado) mal(`${x.id}: si puede no pasar, hay que decir qué pasó en su lugar`);
        const previo = x.requiere && ids.get(x.requiere.hito);
        if (x.requiere && (!previo || previo.fecha > x.fecha || !x.requiere.opciones.every((o) => previo.opciones.some((y) => y.id === o)))) mal(`${x.id}: lo que requiere no existe o es posterior`);
      }
    });
export type DatosHitos = { estado: string; hitos: Hito[] };

const hitos = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosHitos>('hitos.hitos').hitos;
const est = (estado: GameState) => estado.hitos as EstadoHitos;
const CAUSA: Cause = { tipo: 'proceso', id: 'hitos.dia' };
const TIPO = 'historia:hito:';
export const hitoDeDecision = (tipo: string): string | null => (tipo.startsWith(TIPO) ? tipo.slice(TIPO.length) : null);

function dia(ctx: ProcessContext<EstadoHitos>): void {
  const h = historicoDe(ctx.estado);
  if (!h?.asuncion) return;
  const s = ctx.propio;
  const hoy = diaHistorico(ctx.estado, ctx.hoy);
  // A game that started before this existed does not receive what was already behind it.
  s.desde ??= ctx.hoy === ctx.estado.meta.fechaInicio ? parseISO(h.desde) : hoy;
  const yo = Object.values(ctx.estado.nucleo.actores).find((a) => a.controlador === 'jugador' && a.roles.includes('presidente'));
  if (!yo) return;
  for (const x of hitos(ctx)) {
    const fecha = parseISO(x.fecha);
    if (!x.mandatos.includes(h.id) || s.resueltos[x.id] !== undefined || fecha < s.desde || hoy < fecha) continue;
    const previo = x.requiere && s.resueltos[x.requiere.hito];
    if (previo === 'pendiente') continue;
    if ((x.requiere && !x.requiere.opciones.includes(previo ?? '')) || (x.condicion && !ctx.evaluar(x.condicion))) {
      s.resueltos[x.id] = 'evitado';
      ctx.aplicar([{ op: 'hecho', tipo: 'hito_evitado', etiquetas: [x.id], actores: [yo.id], datos: { titulo: x.evitado!, motivo: `En la historia real: ${x.real}` }, importancia: 4 }], CAUSA);
      ctx.emitir('historia.contexto', { texto: x.evitado }, CAUSA);
      continue;
    }
    s.resueltos[x.id] = 'pendiente';
    const opciones = x.opciones.length > 0 ? x.opciones : [{ id: 'seguir', texto: 'Seguir', medidas: [], efectos: [], aportes: {} } as OpcionHito];
    ctx.aplicar(
      [{
        op: 'decision', actor: yo.id, tipo: TIPO + x.id, titulo: x.titulo, descripcion: x.texto, vence_en_dias: x.escena ? 30 : 12, por_defecto: x.por_defecto ?? 'seguir',
        opciones: opciones.map((o) => ({ id: o.id, texto: o.texto, aportes: o.aportes, efectos: [...o.efectos, { op: 'senal', nombre: 'hitos.decidido', datos: { hito: x.id, opcion: o.id } } as Effect] })),
      }],
      CAUSA,
    );
  }
}

const alDecidir: SignalHandler = (s, ctx) => {
  const d = s.datos as { hito: string; opcion: string };
  const x = hitos(ctx).find((y) => y.id === d.hito);
  const pres = Object.values(ctx.estado.nucleo.actores).find((a) => a.roles.includes('presidente'))?.id;
  if (!x || !pres || est(ctx.estado).resueltos[x.id] !== 'pendiente') return;
  const causa: Cause = { tipo: 'senal', id: 'hitos.decidido' };
  const o = x.opciones.find((y) => y.id === d.opcion);
  const dichos: string[] = [];
  for (const m of o?.medidas ?? []) {
    const r = ctx.actuar(pres, m.accion, m.params, { aceptarRiesgo: true });
    if (r.estado !== 'ejecutada') dichos.push(`No se pudo hacer todo: ${'motivos' in r ? r.motivos.join('. ') : 'faltó confirmarlo'}.`);
  }
  if (o?.prueba) {
    const gana = Number(getPath(ctx.estado, o.prueba.ruta)) >= o.prueba.minimo;
    dichos.unshift(gana ? o.prueba.gana : o.prueba.pierde);
    ctx.emitir('historia.contexto', { texto: gana ? o.prueba.gana : o.prueba.pierde }, causa);
    const despues = gana ? o.prueba.si_gana : o.prueba.si_pierde;
    ctx.aplicar([{ op: 'anotar_hito', hito: x.id, valor: `${d.opcion}:${gana ? 'gana' : 'pierde'}` }, ...despues], causa);
  } else ctx.aplicar([{ op: 'anotar_hito', hito: x.id, valor: d.opcion }], causa);
  ctx.aplicar(
    [{
      op: 'hecho', tipo: 'hito_historico', etiquetas: [x.id, d.opcion, ...(o?.historica ? ['como_en_la_historia'] : [])], actores: [pres], importancia: 5,
      datos: { titulo: x.titulo, motivo: [o && `Elegiste: ${o.texto.toLowerCase()}.`, ...dichos, `En la historia real: ${x.real}`].filter(Boolean).join(' ') },
    }],
    causa,
  );
};

export const sistemaHitos: SystemDef<EstadoHitos> = {
  id: 'hitos',
  version: 1,
  dependeDe: ['modos', 'ejecutivo', 'congreso', 'economia', 'fiscal', 'sociedad', 'provincias', 'constitucion'],
  contenido: [{ tipo: 'hitos.hitos', archivo: 'historia/hitos.yaml', esquema: (h) => esquemaHitos(h) }],
  suscripciones: { 'hitos.decidido': alDecidir },
  tiposEfecto: [{
    op: 'anotar_hito',
    esquema: () => z.object({ op: z.literal('anotar_hito'), hito: z.string(), valor: z.string() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      est(rt.state).resueltos[e.hito as string] = e.valor as string;
    },
  }],
  estadoInicial: () => ({ desde: null, resueltos: {} }),
  procesos: [{ id: 'hitos.dia', fase: 'eventos', frecuencia: { tipo: 'diaria' }, ejecutar: dia }],
};
