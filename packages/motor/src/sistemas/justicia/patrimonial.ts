/**
 * What the State owes (Etapa 6C, D-053): the compensation for expropriating a
 * company (CN art. 17, Ley 21.499) and the transfers the Nation did not pay to
 * the provinces, claimed straight in the Supreme Court (CN art. 117).
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Actor } from '../../core/actors';
import type { Cause } from '../../core/cause';
import { EffectError, type Effect, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SimContext } from '../../core/system';
import type { EstadoActores } from '../actores/modelo';
import { coparticipacionMensual, coparticipacionVigente, participaciones, type EstadoFiscal } from '../fiscal';
import { opinionEntre, provinciaDeGobernador } from '../provincias/dinamica';
import { COSTO_EXPROPIACION, type EstadoSectores } from '../sectores';
import type { CalibracionJusticia, CausaPatrimonial, EstadoJusticia } from './modelo';
import { responder, votaLaCorte } from './tribunal';

const jus = (estado: GameState) => estado.justicia as EstadoJusticia;
const calDe = (ctx: Pick<SimContext, 'contenido'>) => ctx.contenido<CalibracionJusticia>('justicia.calibracion');
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
const empresaDe = (estado: GameState, id: string | null) => (id ? (estado.sectores as EstadoSectores).empresas[id] : undefined);
const CAUSA: Cause = { tipo: 'proceso', id: 'justicia.patrimonial' };
const PARTIDA = 'transferencias_corrientes';
const fmt = (n: number) => Math.round(n).toLocaleString('es-AR');

// ---------------------------------------------------------------- expropriations

/** The company left its owner's hands: the State owes its value, and the President chooses between agreeing and litigating. */
export const alExpropiar: SignalHandler = (s, ctx) => {
  const d = s.datos as { empresa: string; pais: string | null };
  const e = empresaDe(ctx.estado, d.empresa);
  const pres = titular(ctx.estado, 'presidente');
  if (!e || !pres) return;
  const cal = calDe(ctx).patrimonial;
  const causa: Cause = { tipo: 'senal', id: 'sectores.expropiacion', ...(s.causa ? { origen: s.causa } : {}) };
  const c: CausaPatrimonial = {
    id: '', tipo: 'expropiacion', caratula: `la expropiación de ${e.nombre}`, demandado: pres, empresa: e.id, reclamos: [], montoUSD: e.valor, desde: ctx.hoy,
    etapa: 'sentencia', proxima: ctx.hoy + cal.plazo_expropiacion, votosAnunciados: {}, resultado: null,
  };
  ctx.aplicar([{ op: 'abrir_patrimonial', causa: c }], causa);
  const id = Object.keys(jus(ctx.estado).patrimoniales).at(-1)!;
  ctx.aplicar(
    [
      {
        op: 'decision', actor: pres, tipo: `indemnizacion:${id}`, titulo: `¿Cómo se paga ${e.nombre}? La Constitución exige indemnizar (CN art. 17)`,
        opciones: [
          {
            id: 'acordar', texto: `Acordar con los dueños: ${fmt(e.valor)} MUSD en bonos`,
            efectos: [{ op: 'emitir_bono_judicial', monto: e.valor }, { op: 'cerrar_patrimonial', causa: id, resultado: 'acuerdo' }, ...calmar(e.id, d.pais)],
            aportes: { estabilidad: 0.4, imagen: -0.1 },
          },
          { id: 'litigar', texto: 'Que el monto lo decida un juez', efectos: [], aportes: { ideologia: 0.2, imagen: 0.1 } },
        ],
        vence_en_dias: 30, por_defecto: 'litigar',
      },
    ],
    causa,
  );
};

/** Paying the owners settles the matter, and gives back half of what expropriating cost. */
const calmar = (empresa: string, pais: string | null): Effect[] => [
  { op: 'marcar_indemnizada', empresa },
  { op: 'quitar_modificador', id: `sectores.expropiacion.${empresa}` },
  { op: 'modificador', id: `sectores.expropiacion.${empresa}`, clave: 'economia.confianza', valor: -COSTO_EXPROPIACION.confianza / 2, dias: COSTO_EXPROPIACION.dias },
  ...(pais ? [{ op: 'sumar' as const, ruta: `exterior.entidades.${pais}.relacion`, valor: -COSTO_EXPROPIACION.relacion / 2 }] : []),
];

// ---------------------------------------------------------------- what the Nation owes the provinces

/** Unpaid transfers that correspond to a province (MARS). ⚠ Share of the item that goes to the provinces, split as the coparticipation. */
export function transferenciasAdeudadas(ctx: Pick<SimContext, 'estado' | 'contenido'>, provincia: string): number {
  const impago = (ctx.estado.fiscal as EstadoFiscal).ejecucion.impago[PARTIDA] ?? 0;
  const p = participaciones(coparticipacionVigente(ctx));
  const total = Object.values(p).reduce((a, b) => a + b, 0);
  return (impago * calDe(ctx).patrimonial.parte_provincial * (p[provincia] ?? 0)) / total;
}
const causaDeFondos = (estado: GameState) => Object.values(jus(estado).patrimoniales).find((c) => c.tipo === 'fondos' && c.etapa !== 'cerrada');

function motivosReclamo(ctx: SimContext, actor: Actor): string[] {
  const provincia = provinciaDeGobernador(actor);
  if (!provincia) return ['Solo un gobernador puede demandar por su provincia'];
  if (causaDeFondos(ctx.estado)?.reclamos.some((r) => r.provincia === provincia)) return ['La provincia ya reclamó'];
  const minimo = calDe(ctx).patrimonial.reclamo_minimo * coparticipacionMensual(ctx, provincia);
  return transferenciasAdeudadas(ctx, provincia) < minimo ? ['La Nación no le debe transferencias atrasadas, o es muy poco'] : [];
}

export const ACCIONES_PATRIMONIALES: ActionDef<any>[] = [
  {
    id: 'justicia.reclamar_fondos',
    sistema: 'justicia',
    nombre: 'Demandar a la Nación por las transferencias que no pagó',
    descripcion: 'Cuando una partida se queda sin crédito, la Nación deja de pagar transferencias. La provincia las reclama ante la Corte, que interviene en forma originaria (CN art. 117). Las demás provincias se suman al mismo juicio.',
    roles: ['gobernador:*'],
    etiquetas: ['justicia', 'federal'],
    parametros: z.object({}).strict(),
    disponible: (ctx, actor) => motivosReclamo(ctx, actor),
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['justicia'] }),
    ejecutar(ctx, actor) {
      const provincia = provinciaDeGobernador(actor)!;
      const reclamo = { provincia, personaje: actor.id, monto: transferenciasAdeudadas(ctx, provincia) };
      const pres = titular(ctx.estado, 'presidente');
      const previa = causaDeFondos(ctx.estado);
      const c: CausaPatrimonial = {
        id: '', tipo: 'fondos', caratula: 'las transferencias adeudadas a las provincias', demandado: pres ?? actor.id, empresa: null, reclamos: [reclamo], montoUSD: 0, desde: ctx.hoy,
        etapa: 'sentencia', proxima: ctx.hoy + calDe(ctx).plazos.originaria, votosAnunciados: {}, resultado: null,
      };
      return [
        previa ? { op: 'sumar_reclamo', causa: previa.id, reclamo } : { op: 'abrir_patrimonial', causa: c },
        ...(pres ? [{ op: 'relacion' as const, de: pres, hacia: actor.id, valor: -10, texto: 'Llevó a la Nación a la Corte por plata', dias: 365 }] : []),
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        const pres = titular(ctx.estado, 'presidente');
        if (!pres || motivosReclamo(ctx, actor).length > 0) return [];
        const opinion = opinionEntre(ctx.estado, actor.id, pres, ctx.hoy) / 100;
        return [{ params: {}, aportes: { fondos_provincia: 0.5, imagen: 0.2, ideologia: -opinion, estabilidad: -0.2 } }];
      },
    },
  },
];

// ---------------------------------------------------------------- course

function cerrar(ctx: ProcessContext<EstadoJusticia>, c: CausaPatrimonial, resultado: NonNullable<CausaPatrimonial['resultado']>): void {
  ctx.aplicar([{ op: 'cerrar_patrimonial', causa: c.id, resultado }], CAUSA);
}

export function causasPatrimoniales(ctx: ProcessContext<EstadoJusticia>): void {
  const cal = calDe(ctx);
  for (const c of Object.values(ctx.propio.patrimoniales)) {
    if (c.etapa === 'cerrada') continue;
    const pres = titular(ctx.estado, 'presidente');
    if (c.tipo === 'expropiacion') {
      const e = empresaDe(ctx.estado, c.empresa);
      // Given back to its owner (a ruling or Congress took the decree down): there is nothing to pay.
      if (!e || e.estatizada === null) {
        cerrar(ctx, c, 'abstracta');
        continue;
      }
      if (ctx.hoy < c.proxima || !pres) continue;
      // Ley 21.499 arts. 10 and 20: the objective value when it was taken, and 6 % a year until it is paid.
      const tasacion = c.montoUSD * Math.max(0.5, 1 + cal.patrimonial.dispersion_tasacion * ctx.rngPropio.normal());
      const monto = Math.round(tasacion * (1 + (0.06 * (ctx.hoy - c.desde)) / 365));
      fallo(ctx, c, true, {});
      responder(ctx, CAUSA, pres, {
        clave: `${c.id}:1`, causa: c.id, titulo: `Un juez fijó en ${fmt(monto)} MUSD la indemnización por ${e.nombre}`, fallo: `la sentencia que fijó la indemnización por ${e.nombre}`,
        cumplir: [{ op: 'emitir_bono_judicial', monto }, ...calmar(e.id, e.pais ?? null)],
      });
      cerrar(ctx, c, 'condena');
      continue;
    }
    if (ctx.hoy < c.proxima || !pres) continue;
    // What is still owed: the Treasury may have paid part of it meanwhile.
    const pagos = c.reclamos.map((r) => ({ provincia: r.provincia, monto: Math.min(r.monto, transferenciasAdeudadas(ctx, r.provincia)) })).filter((r) => r.monto > 0);
    if (pagos.length === 0) {
      cerrar(ctx, c, 'abstracta');
      continue;
    }
    c.demandado = pres;
    const r = votaLaCorte(ctx, c, (juez, opinion, ruido) => cal.patrimonial.merito_fondos + (cal.patrimonial.federal * juez.ideologia.federal) / 100 - (cal.juez.opinion * opinion) / 100 + cal.juez.ruido * ruido);
    c.votosAnunciados = {};
    if (!r) {
      c.proxima = ctx.hoy + 30;
      continue;
    }
    fallo(ctx, c, r.contra, r.votos);
    if (r.contra) {
      const total = pagos.reduce((s, p) => s + p.monto, 0);
      responder(ctx, CAUSA, pres, {
        clave: `${c.id}:1`, causa: c.id, titulo: `La Corte ordena pagar ${fmt(total)} MARS de transferencias atrasadas a ${pagos.length} provincias`, fallo: 'el fallo que ordenó pagarles a las provincias',
        cumplir: [{ op: 'pagar_transferencias', pagos }],
      });
    }
    cerrar(ctx, c, r.contra ? 'condena' : 'rechazada');
  }
}

function fallo(ctx: ProcessContext<EstadoJusticia>, c: CausaPatrimonial, contra: boolean, votos: Record<string, string>): void {
  const datos = { causa: c.id, caratula: c.caratula, norma: '', instancia: c.tipo === 'fondos' ? 'corte' : 'primera', tipo: 'pago', contra, votos };
  ctx.aplicar([{ op: 'hecho', tipo: 'fallo', etiquetas: [c.id, 'pago'], actores: [c.demandado], datos, importancia: 4 }], CAUSA);
  ctx.emitir('justicia.fallo', datos, CAUSA);
}

// ---------------------------------------------------------------- effects

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };
const esquemaReclamo = z.object({ provincia: z.string(), personaje: z.string(), monto: z.number().min(0) }).strict();

export const TIPOS_EFECTO_PATRIMONIALES: TipoEfecto[] = [
  {
    op: 'abrir_patrimonial',
    esquema: () => z.object({ op: z.literal('abrir_patrimonial'), causa: z.record(z.string(), z.unknown()) }).strict(),
    verificar() {},
    aplicar(e, causa, rt) {
      const c = structuredClone(e.causa) as unknown as CausaPatrimonial;
      c.id = rt.nextId('patrimonial');
      jus(rt.state).patrimoniales[c.id] = c;
      const datos = { causa: c.id, caratula: c.caratula, provincia: c.reclamos[0]?.provincia ?? null };
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'demanda', etiquetas: [c.id, c.tipo], actores: c.reclamos.map((r) => r.personaje), datos, importancia: 3, causa });
      if (c.tipo === 'fondos') rt.bus.emit({ nombre: 'justicia.reclamo', datos, dia: rt.today, causa });
    },
  },
  {
    op: 'sumar_reclamo',
    esquema: () => z.object({ op: z.literal('sumar_reclamo'), causa: z.string(), reclamo: esquemaReclamo }).strict(),
    verificar(e, rt) {
      if (jus(rt.state).patrimoniales[e.causa as string]?.etapa !== 'sentencia') throw new EffectError('sumar_reclamo: esa causa no está abierta');
    },
    aplicar(e, _causa, rt) {
      jus(rt.state).patrimoniales[e.causa as string]!.reclamos.push({ ...(e.reclamo as CausaPatrimonial['reclamos'][number]) });
    },
  },
  {
    op: 'cerrar_patrimonial',
    esquema: () => z.object({ op: z.literal('cerrar_patrimonial'), causa: z.string(), resultado: z.enum(['acuerdo', 'condena', 'rechazada', 'abstracta']) }).strict(),
    verificar(e, rt) {
      if (jus(rt.state).patrimoniales[e.causa as string]?.etapa !== 'sentencia') throw new EffectError('cerrar_patrimonial: esa causa no está abierta');
    },
    aplicar(e, causa, rt) {
      const c = jus(rt.state).patrimoniales[e.causa as string]!;
      c.etapa = 'cerrada';
      c.resultado = e.resultado as CausaPatrimonial['resultado'];
      rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'causa_cerrada', etiquetas: [c.id, c.resultado!], actores: [c.demandado], datos: { causa: c.caratula }, importancia: 3, causa });
    },
  },
];

/** Names of the provinces' governors who claim, for the interface. */
export const reclamantes = (estado: GameState, c: CausaPatrimonial) => c.reclamos.map((r) => (estado.actores as EstadoActores).personajes[r.personaje]?.nombre ?? r.personaje);
