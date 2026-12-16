/**
 * What every kind of case shares (6A to 6C): how the Supreme Court votes
 * (D-007) and how the Government answers a ruling (CN art. 109).
 */
import type { Cause } from '../../core/cause';
import type { Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { ProcessContext, SimContext } from '../../core/system';
import type { EstadoActores, Personaje } from '../actores/modelo';
import { opinionEntre } from '../provincias/dinamica';
import { corte, mayoriaCorte } from './jueces';
import type { CalibracionJusticia, EstadoJusticia, VotoJuez } from './modelo';

const jus = (estado: GameState) => estado.justicia as EstadoJusticia;

/** A case the justices can vote on, whatever it is about. */
export interface Votable {
  id: string;
  /** Who signed the act, or is accused: they cannot judge themselves. */
  demandado: string;
  votosAnunciados: Record<string, VotoJuez>;
  /** The decree in question, if any. */
  norma?: string;
}

/** The case with that id, if it is before the Supreme Court today. */
export function enLaCorte(estado: GameState, id: string): Votable | null {
  const j = jus(estado);
  const c = j.causas[id];
  if (c) return c.instancia === 'corte' && c.etapa !== 'cerrada' ? c : null;
  const p = j.penales[id];
  if (p) return p.etapa === 'corte' ? { id: p.id, demandado: p.imputado, votosAnunciados: p.votosAnunciados } : null;
  const r = j.patrimoniales[id];
  return r && r.tipo === 'fondos' && r.etapa === 'sentencia' ? r : null;
}

export const votosDe = (estado: GameState, id: string): Record<string, VotoJuez> | undefined => (jus(estado).causas[id] ?? jus(estado).penales[id] ?? jus(estado).patrimoniales[id])?.votosAnunciados;

/** Nobody judges their own appointment or their own act. */
export const recusado = (estado: GameState, c: Votable, juez: string) => juez === c.demandado || (!!c.norma && jus(estado).mandatos[juez]?.norma === c.norma);

/**
 * The justices vote: each AI justice through the same action as a player; the
 * absolute majority of the members decides (Ley 26.183). `inclinacion` above 0
 * votes `anular`. Returns null when no side gathers the majority.
 */
export function votaLaCorte(
  ctx: ProcessContext<EstadoJusticia>, c: Votable, inclinacion: (juez: Personaje, opinion: number, ruido: number) => number,
): { contra: boolean; votos: Record<string, VotoJuez> } | null {
  const votos: Record<string, VotoJuez> = {};
  for (const id of corte(ctx.estado)) {
    if (recusado(ctx.estado, c, id)) continue;
    if (!c.votosAnunciados[id] && ctx.estado.nucleo.actores[id]?.controlador === 'ia') {
      const p = (ctx.estado.actores as EstadoActores).personajes[id]!;
      const u = inclinacion(p, opinionEntre(ctx.estado, id, c.demandado, ctx.hoy), ctx.rngPropio.normal());
      ctx.actuar(id, 'justicia.votar', { causa: c.id, voto: u > 0 ? 'anular' : 'confirmar' });
    }
    const v = c.votosAnunciados[id];
    if (v) votos[id] = v;
  }
  const mayoria = mayoriaCorte(ctx.estado);
  const contra = Object.values(votos).filter((v) => v === 'anular').length;
  if (contra >= mayoria) return { contra: true, votos };
  return Object.keys(votos).length - contra >= mayoria ? { contra: false, votos } : null;
}

export interface FalloAResponder {
  /** Case and ruling, to tell one decision from another. */
  clave: string;
  causa: string;
  norma?: string;
  titulo: string;
  /** What obeying does. */
  cumplir: Effect[];
  /** What defying changes besides its cost. */
  incumplir?: Effect[];
  /** "el fallo que anuló el Decreto 3/2028". */
  fallo: string;
}

/** A ruling reaches the Government: it obeys (the default), or defies it and pays (CN art. 109; Código Penal art. 239). */
export function responder(ctx: SimContext, causa: Cause, presidente: string, f: FalloAResponder): void {
  const cal = ctx.contenido<CalibracionJusticia>('justicia.calibracion');
  ctx.aplicar(
    [
      {
        op: 'decision', actor: presidente, tipo: `fallo:${f.clave}`, titulo: f.titulo,
        opciones: [
          { id: 'acatar', texto: 'Cumplir el fallo', efectos: f.cumplir, aportes: { estabilidad: 0.6, imagen: 0.3 } },
          {
            id: 'desacatar', texto: 'No cumplirlo',
            efectos: [
              { op: 'registrar_violacion', nivel: 'inconstitucional', reglas: ['CN-109', 'CP-239'], accion: 'justicia.desacato', actor: presidente, motivo: `Desobedeció ${f.fallo}.` },
              ...(f.incumplir ?? []),
              { op: 'modificador', id: `justicia.desacato.${f.clave.replace(':', '.')}`, clave: 'economia.confianza', valor: -cal.desacato.confianza, dias: cal.desacato.dias },
              { op: 'hecho', tipo: 'desacato', etiquetas: [f.causa, ...(f.norma ? [f.norma] : [])], actores: [presidente], importancia: 5 },
              { op: 'senal', nombre: 'justicia.desacato', datos: { causa: f.causa, norma: f.norma ?? null, presidente, fallo: f.fallo } },
            ],
            aportes: { liderazgo_partido: 0.1, ideologia: 0.1, imagen: -0.3 },
          },
        ],
        vence_en_dias: cal.plazos.responder,
        por_defecto: 'acatar',
      },
    ],
    causa,
  );
}
