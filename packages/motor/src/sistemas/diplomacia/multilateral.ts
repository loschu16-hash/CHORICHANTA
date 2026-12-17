/**
 * Sanctions, summits and multilateral credit (Etapa 8D, D-068, D-069). A
 * country whose ambassador is gone may cut what it buys from us; we can do it
 * too, and pay for it in prices. Every year has its summits, and the World Bank
 * and the IDB lend to those they get along with.
 *
 * Signals: diplomacia.sancion, diplomacia.credito, diplomacia.cumbre.
 */
import { z } from 'zod';
import type { ActionDef, Encuadre } from '../../core/actions';
import type { Actor } from '../../core/actors';
import { fromYMD, toYMD } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { EffectError, type Effect, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, SimContext } from '../../core/system';
import type { EstadoActores } from '../actores';
import { congresoSesionando } from '../constitucion';
import { decretar } from '../ejecutivo';
import type { EstadoExterior, CatalogoExterior } from '../exterior';
import { presidenteActual } from '../provincias/dinamica';
import type { EstadoDiplomacia } from './modelo';
import type { ComercioPorTratados } from './tratados';

export const MEDIDAS_PROPIAS = ['arancel', 'embargo'] as const;
export type MedidaPropia = (typeof MEDIDAS_PROPIAS)[number];

export function esquemaMultilateral(h: { id: z.ZodType<string> }) {
  const peso = z.number().min(0).max(1);
  const propia = z.object({ corte: peso, relacion: z.number(), represalia: peso }).strict();
  const opcion = z
    .object({
      id: h.id, texto: z.string().min(1), viaja: z.boolean().default(false), rumbo: z.number().min(-1).max(1).default(0), relaciones: z.record(h.id, z.number()),
      impacto: z.object({ evento: h.id, factor: z.number() }).strict().optional(), imagen: z.number().min(-1).max(1).default(0),
    })
    .strict();
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      fuentes: z.record(z.string(), z.string()),
      sanciones: z
        .object({
          paises: z.array(h.id), relacion: z.number(), mensual: peso, exportaciones: peso, confianza: z.record(h.id, z.number()),
          levantar: z.object({ relacion: z.number(), mensual: peso }).strict(), propias: z.object({ arancel: propia, embargo: propia }).strict(), precios: z.number().min(0), al_levantar: z.number(),
        })
        .strict(),
      credito: z
        .object({ organismos: z.array(h.id), tope: z.number().gt(0), relacion_minima: z.number(), espera: z.number().int().min(0), demora: z.number().int().min(1), inversion: z.number().min(0) })
        .strict(),
      cumbres: z.array(
        z
          .object({ id: h.id, nombre: z.string().min(1), fecha: z.object({ mes: z.number().int().min(1).max(12), dia: z.number().int().min(1).max(28) }).strict(), opciones: z.array(opcion).min(2) })
          .strict()
          .refine((c) => c.opciones.some((o) => !o.viaja), 'cada cumbre necesita una opción que no exija viajar'),
      ),
    })
    .strict();
}
export type DatosMultilateral = z.infer<ReturnType<typeof esquemaMultilateral>>;

type ConContenido = { contenido<T>(t: string): T };
const dip = (estado: GameState) => estado.diplomacia as EstadoDiplomacia;
const relacionCon = (estado: GameState, id: string) => (estado.exterior as EstadoExterior).entidades[id]!.relacion;
const datosDe = (ctx: ConContenido) => ctx.contenido<DatosMultilateral>('diplomacia.multilateral');
const lugar = (ctx: ConContenido, id: string) => ctx.contenido<CatalogoExterior>('exterior.catalogo').entidades.find((e) => e.id === id)?.nombre ?? id;
const mover = (entidad: string, valor: number): Effect => ({ op: 'sumar', ruta: `exterior.entidades.${entidad}.relacion`, valor });
const CAUSA: Cause = { tipo: 'proceso', id: 'diplomacia.dia' };
const rumboDe = (estado: GameState, id: string) => ((estado.actores as EstadoActores).personajes[id]?.ideologia.internacional ?? 0) / 100;
/** −1..1 by how far a choice goes in the direction the character believes in; taking no side is for those with no strong ideas. */
export const aporteDelRumbo = (mio: number, rumbo: number): number => (rumbo === 0 ? 0.3 - Math.abs(mio) : mio * rumbo);

// ---------------------------------------------------------------- sanctions

/** Share of our imports that came from a country at the start. */
const pesoImportador = (estado: GameState, pais: string): number =>
  (estado.sectores as { base?: { socios: { importaciones: Record<string, number> } } } | undefined)?.base?.socios.importaciones[pais] ?? 0.01;

/** What sanctions, theirs and ours, leave of trade after the treaties. */
export function comercioConSanciones(d: DatosMultilateral, c: ComercioPorTratados, sanciones: Record<string, unknown>, medidas: Record<string, { medida: MedidaPropia }>, peso: (pais: string) => number): ComercioPorTratados {
  const exportaciones = { ...c.exportaciones };
  for (const pais of Object.keys(sanciones)) exportaciones[pais] = (exportaciones[pais] ?? 1) * (1 - d.sanciones.exportaciones);
  let importaciones = c.importaciones;
  for (const [pais, m] of Object.entries(medidas)) importaciones -= d.sanciones.propias[m.medida].corte * peso(pais);
  return { exportaciones, importaciones: Math.max(0.2, importaciones) };
}

const idAjena = (pais: string) => `diplomacia.sancion.${pais}`;
const idPropia = (pais: string) => `diplomacia.medida.${pais}`;

const recibirSancion = (ctx: ConContenido, pais: string, motivo: string): Effect[] => {
  const confianza = datosDe(ctx).sanciones.confianza[pais] ?? 0;
  return [
    { op: 'fijar_sancion', pais, vigente: true }, ...(confianza !== 0 ? [{ op: 'modificador' as const, id: idAjena(pais), clave: 'economia.confianza', valor: confianza }] : []),
    { op: 'hecho', tipo: 'sancion_recibida', etiquetas: [pais, motivo], importancia: 4 }, { op: 'senal', nombre: 'diplomacia.sancion', datos: { pais, lugar: lugar(ctx, pais), evento: 'recibida' } },
  ];
};
const salirDeLaSancion = (ctx: ConContenido, pais: string): Effect[] => [
  { op: 'fijar_sancion', pais, vigente: false }, ...(datosDe(ctx).sanciones.confianza[pais] ? [{ op: 'quitar_modificador' as const, id: idAjena(pais) }] : []),
  { op: 'hecho', tipo: 'sancion_levantada', etiquetas: [pais], importancia: 3 }, { op: 'senal', nombre: 'diplomacia.sancion', datos: { pais, lugar: lugar(ctx, pais), evento: 'levantada' } },
];

/** Month by month: who cuts trade with us, and who lifts it. */
export function mesDeSanciones(ctx: ProcessContext<EstadoDiplomacia>): void {
  const k = datosDe(ctx).sanciones;
  const s = ctx.propio;
  for (const pais of k.paises) {
    const relacion = relacionCon(ctx.estado, pais);
    const nivel = s.conflictos[pais]?.nivel ?? 0;
    const azar = ctx.rngPropio.float();
    if (s.sanciones[pais] !== undefined) {
      if (nivel === 0 && !s.medidas[pais] && relacion > k.levantar.relacion && azar < k.levantar.mensual) ctx.aplicar(salirDeLaSancion(ctx, pais), CAUSA);
    } else if (s.medidas[pais] && !s.medidas[pais]!.contestada) {
      // They answer our measure once, one way or the other.
      s.medidas[pais]!.contestada = true;
      if (azar < k.propias[s.medidas[pais]!.medida].represalia) ctx.aplicar(recibirSancion(ctx, pais, 'represalia'), CAUSA);
    } else if ((nivel === 3 || relacion < k.relacion) && azar < k.mensual) {
      ctx.aplicar(recibirSancion(ctx, pais, nivel === 3 ? 'conflicto' : 'relacion'), CAUSA);
    }
  }
}

interface ParamsSancion { pais: string; medida: MedidaPropia }
const ENCUADRE_ARANCEL: Encuadre = { instrumento: 'decreto', materias: ['aduanera', 'exterior'], facultad: 'sancion_comercial', ministerio: 'economia' };
const aplicarMedida = (ctx: SimContext, p: ParamsSancion): Effect[] => [
  { op: 'fijar_medida', pais: p.pais, medida: p.medida },
  { op: 'modificador', id: idPropia(p.pais), clave: 'economia.presionInflacionaria', valor: 100 * datosDe(ctx).sanciones.propias[p.medida].corte * pesoImportador(ctx.estado, p.pais) * datosDe(ctx).sanciones.precios },
];
const sacarMedida = (pais: string): Effect[] => [{ op: 'fijar_medida', pais, medida: null }, { op: 'quitar_modificador', id: idPropia(pais) }];

// ---------------------------------------------------------------- credit

interface ParamsCredito { organismo: string; monto: number }
/** What an organization would lend today (MUSD). */
export const topeDeCredito = (d: DatosMultilateral, relacion: number): number => (relacion < d.credito.relacion_minima ? 0 : Math.round(d.credito.tope * clamp(relacion / 50, 0, 1)));

function motivosCredito(ctx: SimContext, p: ParamsCredito): string[] {
  const k = datosDe(ctx).credito;
  const s = dip(ctx.estado);
  if (!k.organismos.includes(p.organismo)) return [`${lugar(ctx, p.organismo)} no presta para esto${p.organismo === 'fmi' ? ': con el FMI hace falta un programa (fiscal.acuerdo_fmi)' : ''}`];
  if (((ctx.estado.fiscal as { indicadores?: Record<string, number> } | undefined)?.indicadores?.enDefault ?? 0) > 0) return ['Nadie le presta a un país en default'];
  if (s.creditos.some((c) => c.organismo === p.organismo)) return ['Ya hay un crédito en trámite'];
  if (s.ultimoCredito[p.organismo] !== undefined && ctx.hoy - s.ultimoCredito[p.organismo]! < k.espera) return ['Ya dio un crédito hace menos de un año'];
  const tope = topeDeCredito(datosDe(ctx), relacionCon(ctx.estado, p.organismo));
  return tope <= 0 ? ['La relación no alcanza para un crédito'] : p.monto > tope ? [`Hoy no prestaría más de ${tope.toLocaleString('es-AR')} millones de dólares`] : [];
}

// ---------------------------------------------------------------- actions

const esPresidente = (a: Actor) => a.roles.includes('presidente');
export const ACCIONES_MULTILATERALES: ActionDef<any>[] = [
  {
    id: 'diplomacia.sancionar',
    sistema: 'diplomacia',
    nombre: 'Sancionar a un país',
    descripcion:
      'Un arancel extra o un embargo a lo que le compramos. Muestra firmeza, encarece lo importado y puede traer represalias. El Código Aduanero deja que el Ejecutivo suba aranceles, pero se discute que el Congreso pueda delegarlo (CN arts. 75 inc. 1 y 76).',
    roles: ['presidente'],
    etiquetas: ['exterior', 'politica_economica'],
    parametros: z.object({ pais: z.string(), medida: z.enum(MEDIDAS_PROPIAS) }).strict(),
    disponible(ctx, _a, p: ParamsSancion) {
      const e = ctx.contenido<CatalogoExterior>('exterior.catalogo').entidades.find((x) => x.id === p.pais);
      if (!e || (e.tipo === 'organismo' && p.pais !== 'union_europea') || p.pais === 'santa_sede') return ['No hay comercio con ese destino para sancionar'];
      return dip(ctx.estado).medidas[p.pais]?.medida === p.medida ? ['Esa medida ya está vigente'] : [];
    },
    encuadre: () => ENCUADRE_ARANCEL,
    ejecutar(ctx, actor, p: ParamsSancion) {
      const k = datosDe(ctx).sanciones;
      const { relacion } = k.propias[p.medida];
      const antes = dip(ctx.estado).medidas[p.pais]?.medida ?? null;
      return decretar(ctx, actor, 'diplomacia.sancionar', p, ENCUADRE_ARANCEL, {
        tipo: 'decreto', resumen: p.medida === 'embargo' ? `Embargo comercial contra ${lugar(ctx, p.pais)}` : `Arancel extraordinario a lo que viene de ${lugar(ctx, p.pais)}`,
        reversion: { deshacer: antes ? aplicarMedida(ctx, { pais: p.pais, medida: antes }) : sacarMedida(p.pais), rehacer: aplicarMedida(ctx, p) },
        politica: () => [
          ...aplicarMedida(ctx, p), mover(p.pais, relacion), { op: 'impacto_opinion', evento: 'firmeza_exterior', factor: p.medida === 'embargo' ? 1 : 0.6 },
          { op: 'hecho', tipo: 'sancion_propia', etiquetas: [p.pais, p.medida], actores: [actor.id], importancia: 4 },
          { op: 'senal', nombre: 'diplomacia.sancion', datos: { pais: p.pais, lugar: lugar(ctx, p.pais), evento: 'propia', medida: p.medida } },
        ],
      });
    },
    ia: {
      // Only against someone far from their ideas who already took their ambassador home.
      candidatos: (ctx, actor) =>
        !esPresidente(actor) ? [] : Object.entries(dip(ctx.estado).conflictos)
          .filter(([pais, c]) => c.nivel === 3 && !dip(ctx.estado).medidas[pais])
          .map(([pais]) => ({ params: { pais, medida: 'arancel' as const }, aportes: { imagen: 0.35, estabilidad: -0.4, ideologia: -relacionCon(ctx.estado, pais) / 100 } })),
    },
  },
  {
    id: 'diplomacia.levantar_sancion',
    sistema: 'diplomacia',
    nombre: 'Levantar una sanción',
    descripcion: 'Saca el arancel o el embargo que le pusimos a un país. La relación mejora un poco.',
    roles: ['presidente'],
    etiquetas: ['exterior'],
    parametros: z.object({ pais: z.string() }).strict(),
    disponible: (ctx, _a, p: { pais: string }) => (dip(ctx.estado).medidas[p.pais] ? [] : ['No hay ninguna medida nuestra contra ese país']),
    encuadre: (): Encuadre => ({ instrumento: 'decision_administrativa', materias: ['aduanera', 'exterior'] }),
    ejecutar: (ctx, actor, p: { pais: string }) => [...sacarMedida(p.pais), mover(p.pais, datosDe(ctx).sanciones.al_levantar), { op: 'hecho', tipo: 'sancion_propia_levantada', etiquetas: [p.pais], actores: [actor.id], importancia: 3 }],
    ia: {
      candidatos: (ctx, actor) =>
        !esPresidente(actor) ? [] : Object.keys(dip(ctx.estado).medidas).filter((pais) => !dip(ctx.estado).conflictos[pais]).map((pais) => ({ params: { pais }, aportes: { estabilidad: 0.5 } })),
    },
  },
  {
    id: 'diplomacia.pedir_credito',
    sistema: 'diplomacia',
    nombre: 'Pedir un crédito a un organismo internacional',
    descripcion: 'El Banco Mundial o el BID prestan según la relación. Los dólares llegan a los dos o tres meses, entran a las reservas, financian obras y hay que devolverlos. No hace falta una ley (Ley 24.156 art. 60).',
    roles: ['presidente'],
    etiquetas: ['exterior', 'politica_economica'],
    parametros: z.object({ organismo: z.string(), monto: z.number().min(100).max(10_000) }).strict(),
    disponible: (ctx, _a, p: ParamsCredito) => motivosCredito(ctx, p),
    encuadre: (): Encuadre => ({ instrumento: 'decreto', materias: ['deuda'], facultad: 'credito_organismos', ministerio: 'economia' }),
    ejecutar: (ctx, actor, p: ParamsCredito) => [
      { op: 'aprobar_credito', organismo: p.organismo, monto: p.monto, fecha: ctx.hoy + datosDe(ctx).credito.demora },
      { op: 'hecho', tipo: 'credito_pedido', etiquetas: [p.organismo], actores: [actor.id], datos: { monto: p.monto }, importancia: 2 },
    ],
    ia: {
      candidatos(ctx, actor) {
        if (!esPresidente(actor)) return [];
        const e = ctx.estado.economia as { externo: { reservas: number }; base: { reservas: number } };
        const falta = clamp(1 - e.externo.reservas / e.base.reservas, 0, 1);
        return datosDe(ctx).credito.organismos
          .map((organismo) => ({ organismo, monto: topeDeCredito(datosDe(ctx), relacionCon(ctx.estado, organismo)) }))
          .filter((p) => p.monto >= 100 && motivosCredito(ctx, p).length === 0)
          .map((params) => ({ params, aportes: { estabilidad: 0.05 + 1.2 * falta, reeleccion: 0.1 } }));
      },
    },
  },
];

// ---------------------------------------------------------------- effects

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };
export const TIPOS_EFECTO_MULTILATERALES: TipoEfecto[] = [
  {
    op: 'fijar_sancion',
    esquema: () => z.object({ op: z.literal('fijar_sancion'), pais: z.string(), vigente: z.boolean() }).strict(),
    verificar(e, rt) {
      if ((dip(rt.state).sanciones[e.pais as string] !== undefined) === e.vigente) throw new EffectError('fijar_sancion: ya estaba así');
    },
    aplicar(e, _causa, rt) {
      const s = dip(rt.state).sanciones;
      if (e.vigente) s[e.pais as string] = rt.today;
      else delete s[e.pais as string];
    },
  },
  {
    op: 'fijar_medida',
    esquema: () => z.object({ op: z.literal('fijar_medida'), pais: z.string(), medida: z.enum(MEDIDAS_PROPIAS).nullable() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      const s = dip(rt.state).medidas;
      if (e.medida) s[e.pais as string] = { medida: e.medida as MedidaPropia, desde: rt.today, contestada: false };
      else delete s[e.pais as string];
    },
  },
  {
    op: 'aprobar_credito',
    esquema: () => z.object({ op: z.literal('aprobar_credito'), organismo: z.string(), monto: z.number().positive(), fecha: z.number().int() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      const s = dip(rt.state);
      s.creditos.push({ organismo: e.organismo as string, monto: e.monto as number, fecha: e.fecha as number });
      s.ultimoCredito[e.organismo as string] = rt.today;
    },
  },
];

// ---------------------------------------------------------------- daily life

/** Loans that arrive today: dollars, debt and works. */
export function creditosDeHoy(ctx: ProcessContext<EstadoDiplomacia>): void {
  const s = ctx.propio;
  const llegan = s.creditos.filter((c) => c.fecha <= ctx.hoy);
  if (llegan.length === 0) return;
  s.creditos = s.creditos.filter((c) => c.fecha > ctx.hoy);
  for (const c of llegan) {
    ctx.aplicar(
      [
        { op: 'desembolso_organismos', monto: c.monto },
        { op: 'modificador', id: `diplomacia.credito.${c.organismo}.${ctx.hoy}`, clave: 'economia.impulsoInversion', valor: (datosDe(ctx).credito.inversion * c.monto) / 1000, dias: 365 },
        { op: 'hecho', tipo: 'credito_de_organismo', etiquetas: [c.organismo], datos: { monto: c.monto }, importancia: 3 },
      ],
      CAUSA,
    );
    ctx.emitir('diplomacia.credito', { organismo: c.organismo, lugar: lugar(ctx, c.organismo), monto: c.monto }, CAUSA);
  }
}

const ANTES = 10;
/** Ten days before each summit, the President decides who goes and what to say. */
export function cumbresDeHoy(ctx: ProcessContext<EstadoDiplomacia>): void {
  const pres = presidenteActual(ctx.estado);
  if (!pres) return;
  const { y } = toYMD(ctx.hoy + ANTES);
  for (const c of datosDe(ctx).cumbres) {
    if (fromYMD(y, c.fecha.mes, c.fecha.dia) !== ctx.hoy + ANTES) continue;
    // CN art. 99 inc. 18: without Congress's leave, travelling is not on the table while it is in session.
    const puedeSalir = ctx.propio.permiso === y || !congresoSesionando(ctx);
    const opciones = c.opciones.filter((o) => puedeSalir || !o.viaja);
    const mio = rumboDe(ctx.estado, pres);
    ctx.aplicar(
      [{
        op: 'decision', actor: pres, tipo: `cumbre:${c.id}`, titulo: c.nombre, ...(puedeSalir ? {} : { descripcion: 'No hay permiso del Congreso para que el presidente salga del país.' }),
        opciones: opciones.map((o) => ({
          id: o.id, texto: o.texto,
          efectos: [
            ...Object.entries(o.relaciones).map(([id, v]) => mover(id, v)), ...(o.impacto ? [{ op: 'impacto_opinion', ...o.impacto }] : []),
            { op: 'hecho', tipo: 'cumbre', etiquetas: [c.id, o.id], actores: [pres], datos: { texto: o.texto }, importancia: 2 }, { op: 'senal', nombre: 'diplomacia.cumbre', datos: { cumbre: c.id, nombre: c.nombre, opcion: o.id, texto: o.texto } },
          ],
          // In a summit, a choice without a direction is not a refusal to take sides.
          aportes: { ideologia: 0.6 * mio * o.rumbo, imagen: o.imagen },
        })),
        vence_en_dias: ANTES - 1, por_defecto: opciones.find((o) => !o.viaja)!.id,
      }],
      CAUSA,
    );
  }
}
