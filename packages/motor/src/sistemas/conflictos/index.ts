/**
 * Sistema `conflictos` (Etapa 7B, SOC-01 to SOC-03, D-056, D-057): unions,
 * businesses, farmers, social movements, pensioners and universities. Their
 * leaders are characters who decide like any other (D-007): they call strikes
 * and marches when their people have reasons. The Government negotiates, orders
 * the compulsory conciliation (Ley 14.786), clears the street or waits.
 *
 * Signals: conflictos.medida, conflictos.acuerdo.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Actor } from '../../core/actors';
import type { Cause } from '../../core/cause';
import { toYMD } from '../../core/calendar';
import { clamp } from '../../core/dmath';
import { EffectError, type Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { ProcessContext, SimContext, SystemDef } from '../../core/system';
import { incorporarFaltantes, type EstadoActores } from '../actores';
import type { EstadoConstitucion } from '../constitucion/modelo';
import type { EstadoEconomia } from '../economia/modelo';
import type { EstadoFiscal } from '../fiscal';
import { creditoDisponible } from '../presupuesto';
import { opinionEntre } from '../provincias/dinamica';
import type { EstadoSociedad } from '../sociedad';
import { adhesion, esquemaGrupos, metaDeMalestar, reclamo, TIPOS_MEDIDA, type DatosGrupos, type EstadoConflictos, type Grupo, type Medida, type Termometro, type TipoMedida } from './modelo';

const con = (estado: GameState) => estado.conflictos as EstadoConflictos;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const calDe = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosGrupos>('conflictos.grupos');
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
export const ROL_DIRIGENTE = 'dirigente:';
export const dirigenteDe = (estado: GameState, grupo: string) => titular(estado, ROL_DIRIGENTE + grupo);
const grupoDe = (actor: Pick<Actor, 'roles'>) => actor.roles.find((r) => r.startsWith(ROL_DIRIGENTE))?.slice(ROL_DIRIGENTE.length) ?? null;
const CAUSA: Cause = { tipo: 'proceso', id: 'conflictos.dia' };

/** What groups look at, today. Real incomes are fractions of the start of the game. */
export function medir(estado: GameState): Termometro {
  const eco = estado.economia as EstadoEconomia;
  const f = estado.fiscal as EstadoFiscal;
  const precios = eco.precios.nivel / f.base.nivelPrecios;
  const real = (partida: string) => {
    const mensual = f.gasto[partida] ?? 0;
    const atraso = mensual > 0 ? clamp((f.ejecucion.impago[partida] ?? 0) / (3 * mensual), 0, 1) : 0;
    return f.base.gasto[partida] ? (mensual / f.base.gasto[partida]! / precios) * (1 - 0.5 * atraso) : 1;
  };
  const vida = Object.values((estado.sociedad as EstadoSociedad | undefined)?.vida ?? {});
  return {
    salario: eco.trabajo.salarioReal / 100, salario_publico: real('salarios'), jubilaciones: real('jubilaciones'), programas: real('programas_sociales'), transferencias: real('transferencias_corrientes'),
    educacion: vida.length > 0 ? vida.reduce((s, v) => s + v.servicios.educacion, 0) / vida.length : 50, desempleo: eco.trabajo.desempleo, pobreza: eco.social.pobreza, inflacion: eco.precios.inflacionMensual,
    actividad: eco.actividad.emae / 100, retenciones: f.politica.retenciones, tasa_real: eco.monetario.tasaReal, brecha: eco.cambio.brecha,
  };
}

const abierta = (m: Medida) => m.etapa !== 'terminada';
/** The measure a group has announced or under way, if any. */
export const medidaDe = (estado: GameState, grupo: string): Medida | undefined => Object.values(con(estado).medidas).find((m) => m.grupo === grupo && abierta(m));
const agravios = (estado: GameState, grupo: string, hoy: number) => con(estado).grupos[grupo]!.agravios.reduce((s, a) => s + Math.max(0, a.puntos * (1 - (hoy - a.desde) / a.dias)), 0);

/** What the group is asking for today (%), or 0 if it asks for a policy and not for money. */
export function reclamoDe(ctx: Pick<SimContext, 'estado' | 'contenido'>, g: Grupo): number {
  const antes = con(ctx.estado).referencia;
  return antes ? Math.min(calDe(ctx).negociacion.maximo, Math.ceil(reclamo(g, antes, medir(ctx.estado)))) : 0;
}

// ---------------------------------------------------------------- actions

const porId = (ctx: Pick<SimContext, 'contenido'>, id: string) => calDe(ctx).grupos.find((g) => g.id === id);
const acto = (materias: string[]) => ({ instrumento: 'acto_politico' as const, materias });

interface ParamsConvocar { tipo: TipoMedida; minimos?: boolean | undefined }
interface ParamsNegociar { grupo: string; mejora: number }

/** What accepting an offer does: the State pays it, or wages go up and prices with them. */
function efectosDeLaConcesion(ctx: SimContext, g: Grupo, mejora: number): Effect[] {
  if (g.concesion.tipo === 'salarios') return [{ op: 'acuerdo_salarial', porcentaje: mejora, expectativa: calDe(ctx).negociacion.expectativa_por_punto * mejora }];
  if (g.concesion.tipo !== 'partida') return [];
  const { partida } = g.concesion;
  const { paga } = calDe(ctx).negociacion;
  // A raise without credit would only run up debts sooner: public works give up part of theirs.
  const f = ctx.estado.fiscal as EstadoFiscal;
  const falta = (f.ejecucion.impago[partida] ?? 0) + (((f.gasto[partida] ?? 0) * mejora) / 100) * (13 - toYMD(ctx.hoy).m);
  const monto = partida === paga ? 0 : Math.floor(Math.min(falta, creditoDisponible(ctx.estado, paga) / 2));
  return [{ op: 'recomponer_partida', partida, porcentaje: mejora }, ...(monto > 0 ? [{ op: 'modificar_creditos', tipo: 'reestructuracion', desde: paga, hacia: partida, monto }] : [])];
}

/** What an agreement weighs on those who govern, for the AI: the share of spending it raises, or wages on prices. */
function costo(ctx: SimContext, g: Grupo, mejora: number): number {
  const gasto = (ctx.estado.fiscal as EstadoFiscal).gasto;
  const parte = g.concesion.tipo === 'partida' ? (gasto[g.concesion.partida] ?? 0) / Object.values(gasto).reduce((a, b) => a + b, 0) : 0.15;
  return calDe(ctx).negociacion.costo * mejora * parte;
}

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'conflictos.convocar',
    sistema: 'conflictos',
    nombre: 'Convocar una medida de fuerza',
    descripcion:
      'Un paro, una movilización o un corte. Se anuncia unos días antes. La Constitución garantiza el derecho de huelga (art. 14 bis); en los servicios esenciales hay que mantener una guardia mínima (Ley 25.877 art. 24) y durante la conciliación obligatoria no se puede parar (Ley 14.786).',
    roles: ['dirigente:*'],
    etiquetas: ['conflicto'],
    parametros: z.object({ tipo: z.enum(TIPOS_MEDIDA), minimos: z.boolean().default(true) }).strict(),
    disponible(ctx, actor, p: ParamsConvocar) {
      const g = porId(ctx, grupoDe(actor) ?? '');
      if (!g) return ['No dirige un grupo'];
      if (!g.medidas.includes(p.tipo)) return [`${g.nombre} no puede hacer esa medida`];
      const s = con(ctx.estado).grupos[g.id]!;
      if (medidaDe(ctx.estado, g.id)) return ['Ya hay una medida anunciada o en curso'];
      // ⚠ Not a rule: people cannot be called every week.
      return s.ultima !== null && ctx.hoy - s.ultima < calDe(ctx).descanso ? ['La gente todavía no se repuso de la medida anterior'] : [];
    },
    encuadre(ctx, actor, p: ParamsConvocar) {
      const m = calDe(ctx).medidas[p.tipo]!;
      return { ...acto(['laboral']), facultad: 'medida_de_fuerza', datos: { sinMinimos: m.servicio_minimo > 0 && p.minimos === false, huelga: m.laboral } };
    },
    ejecutar(ctx, actor, p: ParamsConvocar) {
      const g = porId(ctx, grupoDe(actor)!)!;
      const m = calDe(ctx).medidas[p.tipo]!;
      const desde = ctx.hoy + m.aviso;
      const enTregua = (con(ctx.estado).grupos[g.id]!.tregua ?? 0) > ctx.hoy;
      const pres = titular(ctx.estado, 'presidente');
      return [
        { op: 'anunciar_medida', medida: { id: '', grupo: g.id, tipo: p.tipo, convoca: actor.id, minimos: p.minimos !== false, desde, hasta: desde + m.dias - 1, etapa: 'anunciada', adhesion: null, conciliada: false, fin: null } satisfies Medida },
        // Breaking what they signed is remembered.
        ...(enTregua && pres ? [{ op: 'relacion' as const, de: pres, hacia: actor.id, valor: -25, texto: 'Rompió el acuerdo que había firmado', dias: 730 }] : []),
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        const g = porId(ctx, grupoDe(actor) ?? '');
        const s = g && con(ctx.estado).grupos[g.id];
        const pres = titular(ctx.estado, 'presidente');
        if (!g || !s || !pres || medidaDe(ctx.estado, g.id)) return [];
        // They keep their word while it is worth keeping.
        const freno = (s.tregua ?? 0) > ctx.hoy ? 0.6 : 0;
        const enojo = -opinionEntre(ctx.estado, actor.id, pres, ctx.hoy) / 100;
        // What did not work last time is worth less: plans of struggle escalate.
        const anterior = Object.values(con(ctx.estado).medidas).filter((m) => m.grupo === g.id).at(-1);
        const repetida = (tipo: TipoMedida) => (g.medidas.length > 1 && anterior?.tipo === tipo && anterior.fin !== 'acuerdo' && ctx.hoy - anterior.hasta < calDe(ctx).escalada ? 0.4 : 0);
        return g.medidas.flatMap((tipo) => {
          const m = calDe(ctx).medidas[tipo]!;
          if (s.malestar < m.desde) return [];
          // A leader who does nothing while their people are angry loses the post.
          return [{ params: { tipo, minimos: true }, aportes: { reeleccion: clamp((s.malestar - m.desde) / 25 + 0.2, 0, 1) - freno - repetida(tipo), ideologia: 0.4 * enojo, imagen: 0.2, estabilidad: -0.2 } }];
        });
      },
    },
  },
  {
    id: 'conflictos.negociar',
    sistema: 'conflictos',
    nombre: 'Ofrecer una mejora a un grupo',
    descripcion:
      'Una suba de salarios, jubilaciones, programas o fondos. Si el dirigente acepta, levanta la medida y hay tregua. No es gratis: lo paga el Tesoro todos los meses o, si son salarios privados, empuja los precios.',
    roles: ['presidente'],
    etiquetas: ['conflicto'],
    parametros: z.object({ grupo: z.string(), mejora: z.number().min(1).max(50) }).strict(),
    disponible(ctx, _a, p: ParamsNegociar) {
      const g = porId(ctx, p.grupo);
      const dirigente = g && dirigenteDe(ctx.estado, g.id);
      if (!g) return [`Grupo inexistente: "${p.grupo}"`];
      if (g.concesion.tipo === 'politica') return [`${g.nombre} no pide plata: pide ${g.concesion.pide}`];
      if (!dirigente) return ['No hay con quién negociar'];
      if (p.mejora > calDe(ctx).negociacion.maximo) return [`Nadie cree en una mejora de más del ${calDe(ctx).negociacion.maximo} %`];
      if (ctx.decisionesDe(dirigente).some((d) => d.tipo === 'oferta_a_un_grupo')) return ['Ya hay una oferta sobre la mesa'];
      return (con(ctx.estado).grupos[g.id]!.tregua ?? 0) > ctx.hoy ? ['Ya hay un acuerdo vigente con ese grupo'] : [];
    },
    encuadre: () => acto(['laboral', 'presupuestaria']),
    ejecutar(ctx, actor, p: ParamsNegociar) {
      const g = porId(ctx, p.grupo)!;
      const cal = calDe(ctx);
      const pedido = Math.max(1, reclamoDe(ctx, g));
      const alcanza = clamp(p.mejora / pedido, 0, 1.5);
      const m = medidaDe(ctx.estado, g.id);
      const dirigente = dirigenteDe(ctx.estado, g.id)!;
      return [
        {
          op: 'decision', actor: dirigente, tipo: 'oferta_a_un_grupo', titulo: `El Gobierno ofrece una mejora del ${p.mejora.toLocaleString('es-AR')} % (pedían ${pedido.toLocaleString('es-AR')} %)`,
          opciones: [
            {
              id: 'aceptar', texto: 'Aceptar y firmar una tregua',
              efectos: [
                ...efectosDeLaConcesion(ctx, g, p.mejora), { op: 'firmar_tregua', grupo: g.id, hasta: ctx.hoy + cal.tregua }, ...(m ? [{ op: 'terminar_medida', medida: m.id, fin: 'acuerdo' }] : []),
                { op: 'relacion', de: dirigente, hacia: actor.id, valor: Math.round(15 * alcanza), texto: 'Cumplió con su gente', dias: 365 },
                { op: 'hecho', tipo: 'acuerdo_con_un_grupo', etiquetas: [g.id], actores: [actor.id, dirigente], datos: { grupo: g.nombre, mejora: p.mejora, pedido }, importancia: 3 },
                { op: 'senal', nombre: 'conflictos.acuerdo', datos: { grupo: g.id, mejora: p.mejora, pedido } },
              ],
              aportes: { reeleccion: alcanza - 0.6, estabilidad: 0.4 },
            },
            { id: 'rechazar', texto: 'Rechazarla: es una burla', efectos: [{ op: 'relacion', de: dirigente, hacia: actor.id, valor: -5, texto: 'Le ofreció migajas', dias: 180 }], aportes: { reeleccion: 0.1, imagen: 0.1 } },
          ],
          vence_en_dias: cal.negociacion.dias, por_defecto: 'rechazar',
        },
      ];
    },
    ia: {
      // The Government's AI talks to those who already have a measure on, and offers what it takes.
      candidatos(ctx, actor) {
        if (!actor.roles.includes('presidente')) return [];
        return calDe(ctx).grupos.flatMap((g) => {
          const pedido = g.concesion.tipo === 'politica' || !medidaDe(ctx.estado, g.id) ? 0 : reclamoDe(ctx, g);
          return pedido < 1 ? [] : [1, 0.6].map((parte) => ({ params: { grupo: g.id, mejora: Math.max(1, Math.round(pedido * parte)) }, aportes: { estabilidad: 0.4 + 0.2 * parte - costo(ctx, g, pedido * parte), imagen: 0.1 } }));
        });
      },
    },
  },
  {
    id: 'conflictos.dictar_conciliacion',
    sistema: 'conflictos',
    nombre: 'Dictar la conciliación obligatoria',
    descripcion: 'En un conflicto de trabajo, frena el paro por quince días mientras las partes negocian (Ley 14.786). Se puede una sola vez por conflicto: si no se arregla nada, el paro vuelve.',
    roles: ['presidente'],
    etiquetas: ['conflicto'],
    parametros: z.object({ medida: z.string() }).strict(),
    disponible(ctx, _a, p: { medida: string }) {
      const m = con(ctx.estado).medidas[p.medida];
      if (!m || !abierta(m)) return ['No hay una medida abierta con ese número'];
      if (!calDe(ctx).medidas[m.tipo]!.laboral) return ['No es un conflicto de trabajo: la Ley 14.786 no se aplica'];
      if (ctx.decisionesDe(dirigenteDe(ctx.estado, m.grupo) ?? m.convoca).some((d) => d.tipo === `conciliacion:${m.id}`)) return ['Ya se la notificaron: falta que contesten'];
      return m.conciliada ? ['Ya hubo conciliación en este conflicto, y venció el plazo (Ley 14.786 art. 11)'] : [];
    },
    encuadre: () => acto(['laboral']),
    ejecutar(ctx, actor, p: { medida: string }) {
      const m = con(ctx.estado).medidas[p.medida]!;
      const dirigente = dirigenteDe(ctx.estado, m.grupo) ?? m.convoca;
      return [
        {
          op: 'decision', actor: dirigente, tipo: `conciliacion:${m.id}`, titulo: 'El Gobierno dictó la conciliación obligatoria: hay que suspender el paro',
          opciones: [
            { id: 'acatar', texto: 'Suspenderlo y sentarse a negociar', efectos: [{ op: 'conciliar_medida', medida: m.id, hasta: ctx.hoy + calDe(ctx).conciliacion_dias }], aportes: { estabilidad: 0.4, reeleccion: 0.2 } },
            {
              id: 'desacatar', texto: 'Parar igual',
              efectos: [
                { op: 'hecho', tipo: 'ilegalidad_de_un_grupo', etiquetas: ['L-14786', m.grupo], actores: [dirigente], importancia: 3 },
                { op: 'relacion', de: actor.id, hacia: dirigente, valor: -15, texto: 'Desconoció la conciliación', dias: 365 },
              ],
              aportes: { ideologia: 0.2, imagen: 0.1 },
            },
          ],
          vence_en_dias: 2, por_defecto: 'acatar',
        },
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        if (!actor.roles.includes('presidente')) return [];
        return Object.values(con(ctx.estado).medidas)
          .filter((m) => abierta(m) && !m.conciliada && calDe(ctx).medidas[m.tipo]!.laboral)
          .map((m) => ({ params: { medida: m.id }, aportes: { estabilidad: 0.55 } }));
      },
    },
  },
  {
    id: 'conflictos.desalojar',
    sistema: 'conflictos',
    nombre: 'Desalojar una protesta',
    descripcion: 'La policía despeja la calle. Termina el corte, pero puede haber heridos: entonces el malestar sube, y la opinión lo recuerda. El derecho de peticionar está garantizado (CN art. 14): sin estado de sitio, es discutible.',
    roles: ['presidente'],
    etiquetas: ['conflicto', 'seguridad'],
    parametros: z.object({ medida: z.string() }).strict(),
    disponible(ctx, _a, p: { medida: string }) {
      const m = con(ctx.estado).medidas[p.medida];
      if (!m || m.etapa !== 'en_curso') return ['No hay una protesta en curso con ese número'];
      return calDe(ctx).medidas[m.tipo]!.callejera ? [] : ['No hay nadie en la calle: no se puede desalojar un paro'];
    },
    encuadre: (ctx) => ({ ...acto(['seguridad']), facultad: 'desalojo', datos: { sitio: (ctx.estado.constitucion as EstadoConstitucion).estadoDeSitioVigente } }),
    ejecutar: (ctx, _actor, p: { medida: string }) => {
      const d = calDe(ctx).desalojo;
      const violencia = ctx.rng('conflictos').chance(d.probabilidad_violencia);
      const { grupo } = con(ctx.estado).medidas[p.medida]!;
      return [
        { op: 'terminar_medida', medida: p.medida, fin: 'desalojo' },
        { op: 'agraviar_grupo', grupo, puntos: violencia ? d.agravio : d.agravio / 4, dias: d.dias },
        ...(violencia ? [{ op: 'impacto_opinion', evento: 'represion' }, { op: 'acto_excepcional' as const, tipo: 'represion', peso: 4 }] : []),
        { op: 'hecho', tipo: violencia ? 'represion' : 'desalojo', etiquetas: [grupo], importancia: violencia ? 4 : 3 },
        { op: 'senal', nombre: 'conflictos.desalojo', datos: { medida: p.medida, grupo, violencia } },
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        const p = per(ctx.estado)[actor.id];
        // Only those who do not mind the forms.
        if (!actor.roles.includes('presidente') || !p || p.ideologia.institucional > 0) return [];
        return Object.values(con(ctx.estado).medidas)
          .filter((m) => m.etapa === 'en_curso' && calDe(ctx).medidas[m.tipo]!.callejera)
          .map((m) => ({ params: { medida: m.id }, aportes: { ideologia: clamp((p.ideologia.social - p.ideologia.institucional) / 100, 0, 1), estabilidad: 0.2, imagen: -0.1 } }));
      },
    },
  },
];

// ---------------------------------------------------------------- course

function terminar(estado: GameState, m: Medida, fin: NonNullable<Medida['fin']>, hoy: number): void {
  m.etapa = 'terminada';
  m.fin = fin;
  con(estado).grupos[m.grupo]!.ultima = hoy;
}
const modificadores = (m: Medida) => (['produccion', 'exportaciones', 'inversion'] as const).map((k) => `conflictos.${m.id}.${k}`);
const CLAVES = { produccion: 'economia.produccion', exportaciones: 'economia.exportaciones', inversion: 'economia.impulsoInversion' } as const;

function empezar(ctx: ProcessContext<EstadoConflictos>, m: Medida): void {
  const cal = calDe(ctx);
  const t = cal.medidas[m.tipo]!;
  const { malestar } = ctx.propio.grupos[m.grupo]!;
  // Called weeks ago, for something that was solved meanwhile: nobody would come.
  if (malestar < t.desde - 15) {
    terminar(ctx.estado, m, 'levantada', ctx.hoy);
    ctx.emitir('conflictos.medida', { medida: m.id, evento: 'levantada', grupo: m.grupo, tipo: m.tipo }, CAUSA);
    return;
  }
  m.etapa = 'en_curso';
  m.adhesion = adhesion(cal.adhesion, malestar, ctx.rngPropio.normal(), m.minimos ? t.servicio_minimo : 0);
  // The economy already moved today: it feels the measure from tomorrow, for as many days as it lasts.
  const efectos: Effect[] = (['produccion', 'exportaciones', 'inversion'] as const)
    .filter((k) => t.efectos[k] !== 0)
    .map((k) => ({ op: 'modificador', id: `conflictos.${m.id}.${k}`, clave: CLAVES[k], valor: t.efectos[k] * m.adhesion!, dias: m.hasta - ctx.hoy + 2 }));
  ctx.aplicar(
    [
      ...efectos, { op: 'impacto_opinion', evento: t.evento, factor: m.adhesion },
      { op: 'hecho', tipo: 'medida_de_fuerza', etiquetas: [m.grupo, m.tipo], actores: [m.convoca], datos: { adhesion: Math.round(100 * m.adhesion), dias: m.hasta - m.desde + 1 }, importancia: m.tipo === 'movilizacion' ? 2 : 4 },
    ],
    CAUSA,
  );
  ctx.emitir('conflictos.medida', { medida: m.id, evento: 'empieza', grupo: m.grupo, tipo: m.tipo, adhesion: m.adhesion }, CAUSA);
}

export const sistemaConflictos: SystemDef<EstadoConflictos> = {
  id: 'conflictos',
  version: 1,
  dependeDe: ['sociedad', 'presupuesto', 'economia', 'fiscal', 'actores', 'ejecutivo', 'constitucion', 'provincias', 'calendario'],
  contenido: [{ tipo: 'conflictos.grupos', archivo: 'conflictos/grupos.yaml', esquema: esquemaGrupos }],
  variables: [
    { ruta: 'conflictos.pazSocial', tipo: 'numero', escribible: false, min: 0, max: 100, descripcion: 'Paz social: parte de la gobernabilidad' },
    { ruta: 'conflictos.grupos.*.malestar', tipo: 'numero', escribible: false, min: 0, max: 100, descripcion: 'Malestar de cada grupo de interés' },
  ],
  acciones: ACCIONES,
  suscripciones: {
    'ejecutivo.asuncion': (_s, ctx) => {
      if (con(ctx.estado).referencia) con(ctx.estado).referencia = medir(ctx.estado);
    },
  },
  tiposEfecto: [
    {
      op: 'anunciar_medida',
      esquema: () => z.object({ op: z.literal('anunciar_medida'), medida: z.record(z.string(), z.unknown()) }).strict(),
      verificar(e, rt) {
        const m = e.medida as unknown as Medida;
        if (!con(rt.state).grupos[m.grupo]) throw new EffectError(`anunciar_medida: grupo inexistente "${m.grupo}"`);
        if (medidaDe(rt.state, m.grupo)) throw new EffectError('anunciar_medida: ese grupo ya tiene una medida');
      },
      aplicar(e, causa, rt) {
        const m = structuredClone(e.medida) as unknown as Medida;
        m.id = rt.nextId('medida');
        con(rt.state).medidas[m.id] = m;
        rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'medida_anunciada', etiquetas: [m.grupo, m.tipo], actores: [m.convoca], datos: { medida: m.id, desde: m.desde }, importancia: 3, causa });
        rt.bus.emit({ nombre: 'conflictos.medida', datos: { medida: m.id, evento: 'anunciada', grupo: m.grupo, tipo: m.tipo, desde: m.desde }, dia: rt.today, causa });
      },
    },
    {
      op: 'conciliar_medida',
      esquema: () => z.object({ op: z.literal('conciliar_medida'), medida: z.string(), hasta: z.number().int() }).strict(),
      verificar(e, rt) {
        const m = con(rt.state).medidas[e.medida as string];
        if (!m || !abierta(m) || m.conciliada) throw new EffectError('conciliar_medida: ya no hay nada que conciliar');
      },
      aplicar(e, causa, rt) {
        const m = con(rt.state).medidas[e.medida as string]!;
        const dias = m.hasta - m.desde;
        for (const id of modificadores(m)) rt.modifiers.remove(id);
        // Once the term is over they can strike, with the notice the law asks for (Ley 25.877 art. 24.1).
        Object.assign(m, { etapa: 'conciliacion', conciliada: true, adhesion: null, desde: (e.hasta as number) + 5, hasta: (e.hasta as number) + 5 + dias } satisfies Partial<Medida>);
        rt.bus.emit({ nombre: 'conflictos.medida', datos: { medida: m.id, evento: 'conciliacion', grupo: m.grupo, tipo: m.tipo, hasta: e.hasta }, dia: rt.today, causa });
      },
    },
    {
      op: 'terminar_medida',
      esquema: () => z.object({ op: z.literal('terminar_medida'), medida: z.string(), fin: z.enum(['acuerdo', 'levantada', 'desalojo']) }).strict(),
      verificar(e, rt) {
        if (!con(rt.state).medidas[e.medida as string]) throw new EffectError(`terminar_medida: medida inexistente "${String(e.medida)}"`);
      },
      aplicar(e, causa, rt) {
        const m = con(rt.state).medidas[e.medida as string]!;
        if (!abierta(m)) return; // it ended while they were talking
        for (const id of modificadores(m)) rt.modifiers.remove(id);
        terminar(rt.state, m, e.fin as 'acuerdo', rt.today);
        rt.bus.emit({ nombre: 'conflictos.medida', datos: { medida: m.id, evento: e.fin, grupo: m.grupo, tipo: m.tipo }, dia: rt.today, causa });
      },
    },
    {
      op: 'firmar_tregua',
      esquema: () => z.object({ op: z.literal('firmar_tregua'), grupo: z.string(), hasta: z.number().int() }).strict(),
      verificar(e, rt) {
        if (!con(rt.state).grupos[e.grupo as string]) throw new EffectError(`firmar_tregua: grupo inexistente "${String(e.grupo)}"`);
      },
      aplicar(e, _causa, rt) {
        con(rt.state).grupos[e.grupo as string]!.tregua = e.hasta as number;
      },
    },
    {
      op: 'agraviar_grupo',
      esquema: () => z.object({ op: z.literal('agraviar_grupo'), grupo: z.string(), puntos: z.number().min(0).max(100), dias: z.number().int().min(1) }).strict(),
      verificar(e, rt) {
        if (!con(rt.state).grupos[e.grupo as string]) throw new EffectError(`agraviar_grupo: grupo inexistente "${String(e.grupo)}"`);
      },
      aplicar(e, _causa, rt) {
        const g = con(rt.state).grupos[e.grupo as string]!;
        g.agravios.push({ puntos: e.puntos as number, desde: rt.today, dias: e.dias as number });
        g.malestar = clamp(g.malestar + (e.puntos as number) / 2, 0, 100);
      },
    },
  ],
  estadoInicial: ({ contenido }) => ({
    grupos: Object.fromEntries((contenido['conflictos.grupos'] as DatosGrupos).grupos.map((g) => [g.id, { malestar: 30, tregua: null, ultima: null, agravios: [] }])), medidas: {}, referencia: null, pazSocial: 70,
  }),
  procesos: [
    {
      id: 'conflictos.dia',
      fase: 'sociedad',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const s = ctx.propio;
        const cal = calDe(ctx);
        if (!s.referencia) {
          s.referencia = medir(ctx.estado);
          incorporarFaltantes(ctx, CAUSA, (cargos) => cargos.some((c) => c.startsWith(ROL_DIRIGENTE)));
        }
        if (ctx.hoy % 7 === 0) {
          const hoy = medir(ctx.estado);
          const pres = titular(ctx.estado, 'presidente');
          const aprobacion = (ctx.estado.sociedad as EstadoSociedad).popularidad;
          for (const g of cal.grupos) {
            const e = (s.grupos[g.id] ??= { malestar: 30, tregua: null, ultima: null, agravios: [] });
            e.agravios = e.agravios.filter((a) => ctx.hoy - a.desde < a.dias);
            const d = dirigenteDe(ctx.estado, g.id);
            const meta = metaDeMalestar(cal.malestar, g.mira, s.referencia, hoy, d && pres && d !== pres ? opinionEntre(ctx.estado, d, pres, ctx.hoy) : 0, agravios(ctx.estado, g.id, ctx.hoy), aprobacion);
            e.malestar += cal.malestar.velocidad_semanal * (meta - e.malestar);
          }
        }
        for (const m of Object.values(s.medidas)) {
          if (m.etapa === 'en_curso' && ctx.hoy > m.hasta) {
            terminar(ctx.estado, m, 'cumplida', ctx.hoy);
            continue;
          }
          if (m.etapa === 'conciliacion' && ctx.hoy >= m.desde - 5) m.etapa = 'anunciada';
          if (m.etapa === 'anunciada' && ctx.hoy >= m.desde) empezar(ctx, m);
        }
        const pesos = cal.grupos.reduce((t, g) => t + g.peso, 0);
        const malestar = cal.grupos.reduce((t, g) => t + g.peso * s.grupos[g.id]!.malestar, 0) / pesos;
        const calle = Object.values(s.medidas).reduce((t, m) => t + (m.etapa === 'en_curso' ? cal.paz.medida * (m.adhesion ?? 0) * Math.min(1, (cal.grupos.find((g) => g.id === m.grupo)?.peso ?? 0) / (pesos / cal.grupos.length)) : 0), 0);
        s.pazSocial = clamp(100 - malestar - calle, 0, 100);
      },
    },
  ],
};

export * from './modelo';
