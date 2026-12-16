/**
 * Negotiation of support for a bill (Etapa 5C1, D-043). The President asks a
 * governor (optionally with ATN for their province) or a key legislator to
 * support a bill in Congress. The other side decides with its own AI (D-023)
 * or, if it is a player, through the same decision; nobody votes for anyone
 * (D-007). A governor who accepts commits the seats of their party in their
 * province; a legislator who accepts announces their vote.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { clamp } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import type { SimContext } from '../../core/system';
import type { EstadoActores } from '../actores/modelo';
import { afinidadTexto, type EstadoCongreso, type Proyecto } from '../congreso';
import { DIAS_MES } from '../economia/modelo';
import { participaciones, type DatosCoparticipacion, type EstadoFiscal } from '../fiscal/modelo';
import { aliados, type EstadoPartidos } from '../partidos';
import type { EstadoProvincias } from '../provincias';
import { opinionEntre } from '../provincias/dinamica';
import type { EstadoEjecutivo } from './modelo';

const pApoyo = z
  .object({
    proyecto: z.string(),
    /** Governor or key legislator asked for support. */
    a: z.string(),
    /** ATN for the governor's province, paid if they accept (MARS). */
    atn: z.number().positive().optional(),
  })
  .strict();
type ParamsApoyo = z.infer<typeof pApoyo>;

const gobernacion = (ctx: Pick<SimContext, 'estado'>, id: string) =>
  ctx.estado.nucleo.actores[id]?.roles.find((r) => r.startsWith('gobernador:'))?.slice('gobernador:'.length) ?? null;
const legislador = (ctx: Pick<SimContext, 'estado'>, id: string) =>
  !!ctx.estado.nucleo.actores[id]?.roles.some((r) => r.startsWith('diputado:') || r.startsWith('senador:'));
const proyectoDe = (ctx: Pick<SimContext, 'estado'>, id: string): Proyecto | undefined =>
  (ctx.estado.congreso as EstadoCongreso | undefined)?.proyectos[id];
const fiscal = (ctx: Pick<SimContext, 'estado'>) => ctx.estado.fiscal as EstadoFiscal | undefined;
const tipoDecision = (p: ParamsApoyo) => `apoyo:${p.proyecto}:${p.a}`;

/** Monthly coparticipation of a province at today's revenue (as in `fiscal.asignar_atn`), to weigh what an ATN is worth. */
function coparticipacionMensual(ctx: SimContext, provincia: string): number {
  const f = fiscal(ctx);
  if (!f) return 1;
  const share = participaciones(ctx.contenido<DatosCoparticipacion>('fiscal.coparticipacion'))[provincia] ?? 0;
  return Math.max(1, f.hoy.coparticipable * DIAS_MES * share);
}

export const ACCIONES_NEGOCIACION: ActionDef<any>[] = [
  {
    id: 'ejecutivo.pedir_apoyo',
    sistema: 'ejecutivo',
    nombre: 'Pedir apoyo para un proyecto de ley',
    descripcion:
      'Usa un turno de agenda. Un gobernador que acepta compromete a los legisladores de su partido en su provincia; un legislador clave anuncia su voto. Se pueden ofrecer ATN a la provincia: se pagan si acepta, y la ley los destina a emergencias y desequilibrios (Ley 23.548 art. 5).',
    roles: ['presidente'],
    etiquetas: ['congreso', 'negociacion'],
    parametros: pApoyo,
    disponible(ctx, actor, p: ParamsApoyo) {
      const motivos: string[] = [];
      if (((ctx.estado.ejecutivo as EstadoEjecutivo).agenda.disponibles ?? 0) <= 0) motivos.push('No quedan turnos en la agenda presidencial de esta semana');
      const proy = proyectoDe(ctx, p.proyecto);
      if (!proy || proy.tipo !== 'ley') motivos.push(`Proyecto de ley inexistente: "${p.proyecto}"`);
      else if (proy.etapa !== 'comision' && proy.etapa !== 'orden_del_dia') motivos.push('El proyecto no está en tratamiento');
      else if (proy.redaccion) motivos.push('El Congreso ya lo aprobó: la Cámara de origen solo elige la redacción (CN-081)');
      else if (proy.compromisos[p.a] !== undefined) motivos.push('Ya se comprometió a apoyarlo');
      const provincia = gobernacion(ctx, p.a);
      const pers = (ctx.estado.actores as EstadoActores).personajes[p.a];
      if (p.a === actor.id || !pers?.activo || (!provincia && !legislador(ctx, p.a))) motivos.push('Solo se puede pedir apoyo a un gobernador o a un legislador clave');
      if (p.atn !== undefined) {
        if (!provincia) motivos.push('Los ATN van a una provincia: solo se le ofrecen a un gobernador');
        const f = fiscal(ctx);
        if (!f || p.atn > f.fondoAtn) motivos.push(`El Fondo ATN tiene ${Math.floor(f?.fondoAtn ?? 0).toLocaleString('es-AR')} MARS`);
        if (!Object.values(ctx.estado.nucleo.actores).some((a) => a.roles.includes('ministro:interior'))) motivos.push('No hay ministro del Interior: es quien asigna los ATN (Ley 23.548 art. 5)');
      }
      if (ctx.estado.nucleo.decisiones.some((d) => d.tipo === tipoDecision(p))) motivos.push('Ya hay un pedido pendiente');
      return motivos;
    },
    encuadre(ctx, _a, p: ParamsApoyo) {
      const provincia = gobernacion(ctx, p.a);
      if (p.atn === undefined || !provincia) return { instrumento: 'acto_politico', materias: ['congreso'] };
      // The ATN offered goes through the same legality check as any other ATN (L-23548-5).
      return {
        instrumento: 'decision_administrativa', materias: ['federal', 'presupuestaria'], facultad: 'atn', ministerio: 'interior',
        datos: { provincia, desequilibrio: fiscal(ctx)?.provincias[provincia]?.desequilibrio ?? false },
      };
    },
    ejecutar(ctx, actor, p: ParamsApoyo) {
      const proy = proyectoDe(ctx, p.proyecto)!;
      const pers = (ctx.estado.actores as EstadoActores).personajes[p.a]!;
      const provincia = gobernacion(ctx, p.a);
      const partidos = ctx.estado.partidos as EstadoPartidos;
      const presPartido = (ctx.estado.actores as EstadoActores).personajes[actor.id]?.partido ?? null;
      const aliado = !!presPartido && !!pers.partido && aliados(partidos, presPartido).includes(pers.partido);
      const afin = afinidadTexto(pers.ideologia, proy.partes);
      const opinion = opinionEntre(ctx.estado, p.a, actor.id, ctx.hoy) / 100;
      const relativo = p.atn !== undefined && provincia ? p.atn / coparticipacionMensual(ctx, provincia) : 0;

      const alAceptar: Effect[] = [
        { op: 'comprometer_apoyo', proyecto: proy.id, personaje: p.a, provincia },
        { op: 'relacion', de: actor.id, hacia: p.a, valor: 10, texto: `Comprometió su apoyo al ${proy.id}`, dias: 365 },
      ];
      if (!provincia) alAceptar.push({ op: 'anunciar_voto', proyecto: proy.id, personaje: p.a, voto: 'si' });
      if (p.atn !== undefined && provincia) {
        // Same consequences as `fiscal.asignar_atn`, paid on acceptance.
        alAceptar.push(
          { op: 'asignar_atn', provincia, monto: p.atn },
          { op: 'sumar', ruta: `provincias.jurisdicciones.${provincia}.alineamiento`, valor: clamp(20 * relativo, 1, 15) },
          { op: 'relacion', de: p.a, hacia: actor.id, valor: clamp(25 * relativo, 2, 20), texto: 'Le giró ATN', dias: 180 },
          { op: 'hecho', tipo: 'atn', etiquetas: [provincia, 'atn', proy.id], actores: [actor.id, p.a], datos: { provincia, monto: p.atn }, importancia: 2 },
        );
      }
      return [
        { op: 'sumar', ruta: 'ejecutivo.agenda.disponibles', valor: -1 },
        {
          op: 'decision',
          actor: p.a,
          tipo: tipoDecision(p),
          titulo: `El presidente te pide apoyo para el ${proy.id} (${proy.titulo})${p.atn !== undefined ? `, con ${Math.round(p.atn).toLocaleString('es-AR')} MARS de ATN para tu provincia` : ''}`,
          opciones: [
            {
              id: 'aceptar',
              texto: provincia ? 'Comprometer a tus legisladores' : 'Comprometer tu voto',
              efectos: alAceptar,
              // ⚠ A calibrar: what an ally or an opponent gains or loses inside their party by agreeing.
              aportes: {
                ideologia: afin, fondos_provincia: clamp(2 * relativo, 0, 1), estabilidad: 0.2, reeleccion: 0.3 * opinion,
                liderazgo_partido: aliado ? 0.2 : -0.4,
              },
            },
            {
              id: 'rechazar',
              texto: 'No comprometerse',
              efectos: [{ op: 'hecho', tipo: 'apoyo_rechazado', etiquetas: [proy.id], actores: [p.a, actor.id], importancia: 2 }],
              aportes: { ideologia: -afin, liderazgo_partido: aliado ? -0.2 : 0.4 },
            },
          ],
          vence_en_dias: 7,
          por_defecto: 'rechazar',
        },
      ];
    },
  },
];
