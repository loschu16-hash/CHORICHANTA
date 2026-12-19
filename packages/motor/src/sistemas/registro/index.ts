/**
 * Sistema `registro` (D-118): every measure the player confirmed, with its own number. It decides nothing: it keeps
 * what was ordered and which norm, bill or pending answer came out of it, so that the screen can always say whether
 * something was sent, approved, in force or refused, also after saving and loading.
 */
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import type { GameState } from '../../core/state';
import type { SignalHandler, SystemDef } from '../../core/system';
import type { EstadoCongreso } from '../congreso';
import type { EstadoEjecutivo } from '../ejecutivo';

export interface Orden {
  id: string;
  /** Given by the screen: the same confirmation never counts twice. */
  clave: string | null;
  dia: Day;
  accion: string;
  params: unknown;
  norma: string | null;
  proyecto: string | null;
  /** Somebody else has to answer: the type of that decision. */
  espera: string | null;
}
export interface EstadoRegistro { ordenes: Orden[]; contador: number }

const CUANTAS = 150;
export const esquemaAyuda = () =>
  z
    .object({
      medidas: z.record(
        z.string(),
        z
          .object({
            quien: z.string().min(1), cuando: z.string().min(1), despues: z.array(z.object({ que: z.string().min(1), plazo: z.string().min(1) }).strict()).min(1),
            listo: z.union([z.string().min(1), z.object({ param: z.string(), si: z.string(), no: z.string() }).strict()]), ver: z.string(),
          })
          .strict(),
      ),
      glosario: z.record(z.string(), z.object({ nombre: z.string().min(1), explica: z.string().min(1) }).strict()),
    })
    .strict();
export type DatosAyuda = z.infer<ReturnType<typeof esquemaAyuda>>;

export const ordenesDe = (estado: GameState): Orden[] => (estado.registro as EstadoRegistro | undefined)?.ordenes ?? [];
export const ordenConClave = (estado: GameState, clave: string): Orden | undefined => ordenesDe(estado).find((o) => o.clave === clave);

const alActuar: SignalHandler = (s, ctx) => {
  const d = s.datos as { accion: string; actor: string; parametros: unknown; clave?: string };
  if (ctx.estado.nucleo.actores[d.actor]?.controlador !== 'jugador') return;
  ctx.aplicar([{ op: 'registrar_orden', accion: d.accion, actor: d.actor, params: (d.parametros ?? null) as never, clave: d.clave ?? null }], { tipo: 'senal', id: s.nombre });
};

export const sistemaRegistro: SystemDef<EstadoRegistro> = {
  id: 'registro',
  version: 1,
  dependeDe: ['ejecutivo', 'congreso'],
  contenido: [{ tipo: 'registro.ayuda', archivo: 'ayuda/medidas.yaml', esquema: esquemaAyuda }],
  suscripciones: { 'nucleo.accionEjecutada': alActuar },
  tiposEfecto: [
    {
      op: 'registrar_orden',
      esquema: () => z.object({ op: z.literal('registrar_orden'), accion: z.string(), actor: z.string(), params: z.unknown(), clave: z.string().nullable() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const r = rt.state.registro as EstadoRegistro;
        const { normas } = rt.state.ejecutivo as EstadoEjecutivo;
        const { proyectos } = rt.state.congreso as EstadoCongreso;
        const usadas = new Set(r.ordenes.flatMap((o) => [o.norma, o.proyecto]));
        const norma = normas.findLast((n) => n.dia === rt.today && n.firmante === e.actor && n.medida === e.accion && !usadas.has(n.id));
        const proyecto = Object.values(proyectos).findLast((p) => p.presentado === rt.today && p.autor === e.actor && (p.accion === e.accion || p.tipo === 'acuerdo' || p.tipo === 'consentimiento') && !usadas.has(p.id));
        const otro = rt.state.nucleo.decisiones.findLast((x) => x.creada === rt.today && x.actor !== e.actor);
        r.ordenes.push({
          id: `M-${++r.contador}`, clave: e.clave as string | null, dia: rt.today, accion: e.accion as string, params: e.params,
          norma: norma?.id ?? null, proyecto: proyecto?.id ?? null, espera: !norma && !proyecto && otro && /^(oferta|invitacion)/.test(otro.tipo) ? otro.id : null,
        });
        if (r.ordenes.length > CUANTAS) r.ordenes.splice(0, r.ordenes.length - CUANTAS);
      },
    },
  ],
  estadoInicial: () => ({ ordenes: [], contador: 0 }),
};
