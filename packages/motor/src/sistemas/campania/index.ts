import { fechaPresidencial } from '../elecciones';
import { dictaduraVigente, fechaTexto } from '../../core/regimen';
/**
 * The presidential campaign (Etapa 12C, D-089): who backs whom inside each
 * space, the money, the rallies, the ads, the promises and the debates. What it
 * moves is a push on each formula's vote, district by district, that
 * `elecciones` reads on election day. Rivals campaign with the same actions.
 *
 * Dates from the Código Electoral Nacional: the campaign lasts from sixty days
 * to forty-eight hours before (art. 64 bis, Ley 27.781); ads on radio and TV,
 * the last thirty-five days (art. 64 ter); two debates between twenty and seven
 * days before, and another one ten days or less before the run-off (art. 64
 * nonies). Whoever misses a debate loses their ad time (art. 64 septies).
 *
 * Signals: campania.debate.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Actor } from '../../core/actors';
import { toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { EffectError, type Effect, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessContext, SimContext, SystemDef } from '../../core/system';
import type { EstadoActores } from '../actores';
import { diaDeElecciones, espacioDe, PAIS, siSeVotaraHoy, type EstadoElecciones } from '../elecciones';
import { enVeda, sondear } from '../encuestas';
import { promesaDe, type DatosPalabra, type EstadoPalabra } from '../palabra';
import { opinionEntre } from '../provincias/dinamica';
import type { EstadoProvincias } from '../provincias';

export * from './avales';

export const ESTILOS = ['propuestas', 'ataque', 'prudente', 'faltar'] as const;
export type EstiloDebate = (typeof ESTILOS)[number];
export type EtapaCampania = 'ninguna' | 'interna' | 'campania' | 'balotaje';

export interface EstadoCampania {
  /** What the player is in the middle of. */
  etapa: EtapaCampania;
  /** Who backs each person to head their space's formula: backer → candidate. */
  avales: Record<string, string>;
  /** Candidate → district (or PAIS) → push on their vote, in logs. It fades. */
  empuje: Record<string, Record<string, number>>;
  /** Candidate → millions of pesos left. */
  caja: Record<string, number>;
  /** Candidates who already got the public money. */
  con_aporte: string[];
  promesas: Record<string, string[]>;
  /** The next debate: how each one prepared. */
  debate: { dia: Day; estilos: Record<string, EstiloDebate> } | null;
  /** Candidates who lost their ad time for missing a debate. */
  sin_aire: string[];
  /** Voting intention by formula (0..100), as the polls see it. */
  sondeos: { dia: Day; votos: Record<string, number> }[];
}

const n = z.number();
export const esquemaCampania = () => z
  .object({
    estado: z.enum(['a_calibrar', 'calibrado']),
    olvido_semanal: n.min(0).max(1),
    tope: z.object({ provincia: n.positive(), pais: n.positive() }).strict(),
    aval: z.object({ espera: n.int(), base: n, por_notoriedad: n, con_territorio: n, rechazo: n.int() }).strict(),
    aporte_publico: n.min(0),
    acto: z.object({ espera: n.int(), costo: n, empuje: n }).strict(),
    aviso: z.object({ espera: n.int(), costo: n, propuesta: n, contra: n, rebote: n }).strict(),
    promesa: z.object({ espera: n.int(), empuje: n, maximo: n.int() }).strict(),
    recaudar: z.object({ espera: n.int(), militancia: n, empresarios: n, en_negro: n, costo_empresarios: n }).strict(),
    debate: z.object({ dias_antes: z.array(n.int().min(7).max(20)).length(2), dias_antes_balotaje: n.int().min(1).max(10), peso: n, faltar: n }).strict(),
    sondeo: z.object({ muestra: n.int().positive() }).strict(),
  })
  .strict();
export type DatosCampania = z.infer<ReturnType<typeof esquemaCampania>>;

const DIAS_AVISOS = 35;
const CAUSA: Cause = { tipo: 'proceso', id: 'campania.dia' };
const calDe = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosCampania>('campania.calibracion');
const cam = (estado: GameState) => estado.campania as EstadoCampania;
const el = (estado: GameState) => estado.elecciones as EstadoElecciones;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const acto = () => ({ instrumento: 'acto_politico' as const, materias: ['electoral'] });
const formulaDe = (estado: GameState, id: string) => el(estado).formulas.find((f) => f.presidente === id);

/** Day of the next vote for President, if the lists are already closed. */
export function proximoVoto(estado: GameState, hoy: Day): Day | null {
  const e = el(estado);
  if (e.balotaje) return e.balotaje.fecha;
  const dia = fechaPresidencial(estado,hoy);
  return e.formulas.length > 0 && !e.electos.formula && hoy <= dia ? dia : null;
}
/** Candidates still in the race (in the run-off, two). */
export const enCarrera = (estado: GameState): string[] => el(estado).formulas.filter((f) => !el(estado).balotaje || el(estado).balotaje!.finalistas.includes(f.id)).map((f) => f.presidente);

function porQueNo(ctx: SimContext, actor: Pick<Actor, 'id'>): string[] {
  const dia = proximoVoto(ctx.estado, ctx.hoy);
  if (dia === null) return ['Todavía no hay candidaturas oficiales, o la elección ya pasó'];
  if (!enCarrera(ctx.estado).includes(actor.id)) return ['Solo para quien es candidato a presidente'];
  // 48 hours before the polls open: the last day is Friday.
  return ctx.hoy >= dia - 1 ? ['Rige la veda: no se puede hacer campaña (CEN art. 64 bis)'] : [];
}
function descanso(ctx: SimContext, actor: Actor, tipo: string, dias: number): string[] {
  const u = ctx.historial.last({ tipo, actor: actor.id });
  return u && ctx.hoy - u.dia < dias ? [`Es muy pronto: se puede de nuevo el ${fechaTexto(ctx.estado, u.dia + dias)}`] : [];
}
const alcanza = (ctx: SimContext, id: string, costo: number) => ((cam(ctx.estado).caja[id] ?? 0) >= costo ? [] : ['No alcanza la plata de la campaña']);
const anotar = (actor: Actor, tipo: string, etiquetas: string[], importancia = 2): Effect => ({ op: 'hecho', tipo, etiquetas, actores: [actor.id], importancia });
const empujar = (candidato: string, provincia: string, puntos: number): Effect => ({ op: 'empuje_campania', candidato, provincia, puntos });
const rasgo = (estado: GameState, id: string, r: 'carisma' | 'competencia') => per(estado)[id]!.rasgos[r] / 100;

/** Where a rally is worth the most: many people, and not visited much. */
function provinciasQueRinden(ctx: SimContext, id: string): string[] {
  const e = cam(ctx.estado).empuje[id] ?? {};
  const gente = (estado: GameState, p: string) => Object.values((estado.poblacion as { jurisdicciones: Record<string, { estratos: Record<string, { personas: number }> }> }).jurisdicciones[p]?.estratos ?? {}).reduce((s, x) => s + x.personas, 0);
  const valor = (p: string) => gente(ctx.estado, p) * (1 - (e[p] ?? 0) / calDe(ctx).tope.provincia);
  return Object.keys((ctx.estado.provincias as EstadoProvincias).jurisdicciones).sort((a, b) => valor(b) - valor(a) || a.localeCompare(b));
}

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'campania.pedir_aval',
    sistema: 'campania',
    nombre: 'Pedir apoyo para tu candidatura',
    descripcion: 'Tu espacio lleva una sola fórmula, y la encabeza quien junta más fuerza. Cada dirigente apoya a uno solo. Los gobernadores y los jefes de partido valen doble.',
    roles: ['*'],
    etiquetas: ['electoral', 'negociacion'],
    parametros: z.object({ a: z.string() }).strict(),
    disponible(ctx, actor, p: { a: string }) {
      const otro = per(ctx.estado)[p.a];
      const mio = espacioDe(ctx.estado, actor.id);
      const pedido = ctx.historial.last({ tipo: 'pedido_de_aval', actor: actor.id, etiqueta: p.a });
      return [
        ...(el(ctx.estado).postulados.includes(actor.id) ? [] : ['Primero hay que postularse a presidente']),
        ...(otro?.activo && p.a !== actor.id && mio && espacioDe(ctx.estado, p.a) === mio ? [] : ['Tiene que ser otro dirigente de tu espacio']),
        ...(el(ctx.estado).postulados.includes(p.a) ? ['También se postula'] : []),
        ...(cam(ctx.estado).avales[p.a] === actor.id ? ['Ya te apoya'] : cam(ctx.estado).avales[p.a] ? ['Ya apoya a otra persona'] : []),
        ...(pedido && ctx.hoy - pedido.dia < calDe(ctx).aval.rechazo ? ['Ya se lo pediste hace poco'] : []), ...descanso(ctx, actor, 'pedido_de_aval', calDe(ctx).aval.espera),
      ];
    },
    encuadre: acto,
    ejecutar(ctx, actor, p: { a: string }) {
      const opinion = opinionEntre(ctx.estado, p.a, actor.id, ctx.hoy) / 100;
      const misma = per(ctx.estado)[p.a]!.faccion !== null && per(ctx.estado)[p.a]!.faccion === per(ctx.estado)[actor.id]!.faccion;
      return [
        anotar(actor, 'pedido_de_aval', [p.a], 1),
        {
          op: 'decision', actor: p.a, tipo: 'pedido_de_aval', titulo: `${per(ctx.estado)[actor.id]!.nombre} te pide que apoyes su candidatura a presidente`,
          opciones: [
            {
              id: 'apoyar', texto: 'Dar el apoyo',
              aportes: { liderazgo_partido: clamp(opinion + (misma ? 0.35 : 0) + 0.5 * (per(ctx.estado)[actor.id]!.notoriedad / 100) - 0.3, -1, 1), ascenso: clamp(0.5 * opinion + (misma ? 0.2 : 0), -1, 1) },
              efectos: [{ op: 'avalar', quien: p.a, candidato: actor.id }],
            },
            { id: 'esperar', texto: 'Decir que es muy temprano para hablar de nombres', aportes: {}, efectos: [] },
          ],
          vence_en_dias: 8, por_defecto: 'esperar',
        },
      ];
    },
  },
  {
    id: 'campania.recaudar',
    sistema: 'campania',
    nombre: 'Juntar plata para la campaña',
    descripcion: 'La militancia pone poco. Los empresarios ponen más, y se nota de quién sos amigo. El sobre es el que más trae, y es un delito que puede aparecer años después.',
    roles: ['*'],
    etiquetas: ['electoral'],
    parametros: z.object({ origen: z.enum(['militancia', 'empresarios', 'en_negro']) }).strict(),
    disponible: (ctx, actor) => [
      ...(proximoVoto(ctx.estado, ctx.hoy) === null && el(ctx.estado).postulados.includes(actor.id) ? [] : porQueNo(ctx, actor)), ...descanso(ctx, actor, 'recaudacion_de_campania', calDe(ctx).recaudar.espera),
    ],
    encuadre: acto,
    ejecutar(ctx, actor, p: { origen: 'militancia' | 'empresarios' | 'en_negro' }) {
      const k = calDe(ctx).recaudar;
      return [
        { op: 'caja_campania', candidato: actor.id, monto: k[p.origen] }, anotar(actor, 'recaudacion_de_campania', p.origen === 'en_negro' ? [] : [p.origen], 1),
        ...(p.origen === 'empresarios' ? [empujar(actor.id, PAIS, -k.costo_empresarios)] : []),
        ...(p.origen === 'en_negro' ? [{ op: 'registrar_ilicito' as const, personaje: actor.id, monto: k.en_negro, grande: true }] : []),
      ];
    },
    ia: { candidatos: (ctx, actor) => (porQueNo(ctx, actor).length > 0 || (cam(ctx.estado).caja[actor.id] ?? 0) > calDe(ctx).aviso.costo ? [] : [{ params: { origen: 'empresarios' }, aportes: { ascenso: 0.8, reeleccion: 0.8, imagen: 0 } }, { params: { origen: 'militancia' }, aportes: { ascenso: 0.6, reeleccion: 0.6, imagen: 0.1 } }]) },
  },
  {
    id: 'campania.acto',
    sistema: 'campania',
    nombre: 'Hacer un acto en una provincia',
    descripcion: 'Escenario, banderas y choripán. Suma votos en esa provincia, y cada acto más en el mismo lugar rinde menos. El carisma ayuda.',
    roles: ['*'],
    etiquetas: ['electoral'],
    parametros: z.object({ provincia: z.string() }).strict(),
    disponible: (ctx, actor, p: { provincia: string }) => [
      ...porQueNo(ctx, actor), ...((ctx.estado.provincias as EstadoProvincias).jurisdicciones[p.provincia] ? [] : ['Esa provincia no existe']), ...descanso(ctx, actor, 'acto_de_campania', calDe(ctx).acto.espera), ...alcanza(ctx, actor.id, calDe(ctx).acto.costo),
    ],
    encuadre: acto,
    ejecutar(ctx, actor, p: { provincia: string }) {
      const k = calDe(ctx).acto;
      return [{ op: 'caja_campania', candidato: actor.id, monto: -k.costo }, empujar(actor.id, p.provincia, k.empuje * (0.5 + rasgo(ctx.estado, actor.id, 'carisma'))), anotar(actor, 'acto_de_campania', [p.provincia])];
    },
    ia: { candidatos: (ctx, actor) => (porQueNo(ctx, actor).length > 0 ? [] : provinciasQueRinden(ctx, actor.id).slice(0, 2).map((provincia) => ({ params: { provincia }, aportes: { ascenso: 0.9, reeleccion: 0.9, imagen: 0.2 } }))) },
  },
  {
    id: 'campania.aviso',
    sistema: 'campania',
    nombre: 'Sacar un aviso en radio y televisión',
    descripcion: 'Solo los últimos 35 días. Una propuesta suma en todo el país. Un aviso en contra le saca más al otro, pero algo te salpica, y el otro no se olvida.',
    roles: ['*'],
    etiquetas: ['electoral', 'medios'],
    parametros: z.object({ tono: z.enum(['propuesta', 'contra']), contra: z.string().optional() }).strict(),
    disponible(ctx, actor, p: { tono: string; contra?: string }) {
      const dia = proximoVoto(ctx.estado, ctx.hoy);
      return [
        ...porQueNo(ctx, actor), ...(dia !== null && ctx.hoy < dia - DIAS_AVISOS ? [`Los avisos empiezan el ${fechaTexto(ctx.estado, dia - DIAS_AVISOS)} (CEN art. 64 ter)`] : []),
        ...(cam(ctx.estado).sin_aire.includes(actor.id) ? ['Perdiste el espacio de publicidad por faltar al debate (CEN art. 64 septies)'] : []),
        ...(p.tono === 'contra' && (!p.contra || p.contra === actor.id || !enCarrera(ctx.estado).includes(p.contra)) ? ['Falta decir contra qué candidato'] : []),
        ...descanso(ctx, actor, 'aviso_de_campania', calDe(ctx).aviso.espera), ...alcanza(ctx, actor.id, calDe(ctx).aviso.costo),
      ];
    },
    encuadre: acto,
    ejecutar(ctx, actor, p: { tono: 'propuesta' | 'contra'; contra?: string }) {
      const k = calDe(ctx).aviso;
      return [
        { op: 'caja_campania', candidato: actor.id, monto: -k.costo }, anotar(actor, 'aviso_de_campania', [p.tono, ...(p.tono === 'contra' ? [p.contra!] : [])]),
        ...(p.tono === 'propuesta'
          ? [empujar(actor.id, PAIS, k.propuesta)]
          : [empujar(p.contra!, PAIS, -k.contra), empujar(actor.id, PAIS, -k.rebote), { op: 'relacion' as const, de: p.contra!, hacia: actor.id, valor: -20, texto: 'Le hizo un aviso en contra', dias: 730 }]),
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        if (porQueNo(ctx, actor).length > 0) return [];
        const aportes = { ascenso: 1, reeleccion: 1 };
        const rival = enCarrera(ctx.estado).filter((x) => x !== actor.id).sort((a, b) => intencionDe(ctx.estado, b) - intencionDe(ctx.estado, a) || a.localeCompare(b))[0];
        return [{ params: { tono: 'propuesta' }, aportes: { ...aportes, imagen: 0.2 } }, ...(rival && intencionDe(ctx.estado, rival) > intencionDe(ctx.estado, actor.id) ? [{ params: { tono: 'contra', contra: rival }, aportes: { ...aportes, estabilidad: -0.2 } }] : [])];
      },
    },
  },
  {
    id: 'campania.prometer',
    sistema: 'campania',
    nombre: 'Hacer una promesa de campaña',
    descripcion: 'Suma votos hoy. Si ganás, la gente te la reclama al año de asumir, con el número en la mano.',
    roles: ['*'],
    etiquetas: ['electoral'],
    parametros: z.object({ promesa: z.string() }).strict(),
    disponible: (ctx, actor, p: { promesa: string }) => [
      ...porQueNo(ctx, actor), ...(opcionesDePromesa(ctx).some((o) => o.id === p.promesa) ? [] : ['Esa promesa no existe']),
      ...((cam(ctx.estado).promesas[actor.id] ?? []).includes(p.promesa) ? ['Ya lo prometiste'] : []), ...((cam(ctx.estado).promesas[actor.id] ?? []).length >= calDe(ctx).promesa.maximo ? ['Nadie te cree una promesa más'] : []),
      ...descanso(ctx, actor, 'promesa_de_campania', calDe(ctx).promesa.espera),
    ],
    encuadre: acto,
    ejecutar: (ctx, actor, p: { promesa: string }) => [{ op: 'prometer_en_campania', candidato: actor.id, promesa: p.promesa }, empujar(actor.id, PAIS, calDe(ctx).promesa.empuje), anotar(actor, 'promesa_de_campania', [p.promesa])],
    ia: { candidatos: (ctx, actor) => (porQueNo(ctx, actor).length > 0 ? [] : opcionesDePromesa(ctx).map((o) => ({ params: { promesa: o.id }, aportes: { ascenso: 0.7, reeleccion: 0.7, estabilidad: (-0.3 * per(ctx.estado)[actor.id]!.rasgos.honestidad) / 100 } }))) },
  },
];
const opcionesDePromesa = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosPalabra>('palabra.datos').promesas.opciones;
const intencionDe = (estado: GameState, candidato: string): number => cam(estado).sondeos.at(-1)?.votos[formulaDe(estado, candidato)?.id ?? ''] ?? 0;

// ---------------------------------------------------------------- effects

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };
const existe = (x: unknown, rt: { state: GameState }) => {
  const e = x as { op: string; candidato: string };
  if (!per(rt.state)[e.candidato]) throw new EffectError(`${e.op}: personaje inexistente "${e.candidato}"`);
};
const TIPOS_EFECTO: TipoEfecto[] = [
  {
    op: 'avalar', esquema: () => z.object({ op: z.literal('avalar'), quien: z.string(), candidato: z.string() }).strict(), verificar: existe,
    aplicar: (e, _c, rt) => void (cam(rt.state).avales[e.quien as string] = e.candidato as string),
  },
  {
    // Raw: `elecciones` softens it towards the cap when it counts votes.
    op: 'empuje_campania', esquema: () => z.object({ op: z.literal('empuje_campania'), candidato: z.string(), provincia: z.string().default(PAIS), puntos: z.number() }).strict(), verificar: existe,
    aplicar(e, _c, rt) {
      const mio = (cam(rt.state).empuje[e.candidato as string] ??= {});
      const donde = (e.provincia as string | undefined) ?? PAIS;
      mio[donde] = (mio[donde] ?? 0) + (e.puntos as number);
    },
  },
  {
    op: 'caja_campania', esquema: () => z.object({ op: z.literal('caja_campania'), candidato: z.string(), monto: z.number() }).strict(), verificar: existe,
    aplicar(e, _c, rt) {
      const { caja } = cam(rt.state);
      caja[e.candidato as string] = Math.max(0, (caja[e.candidato as string] ?? 0) + (e.monto as number));
    },
  },
  {
    op: 'prometer_en_campania', esquema: () => z.object({ op: z.literal('prometer_en_campania'), candidato: z.string(), promesa: z.string() }).strict(), verificar: existe,
    aplicar: (e, _c, rt) => void (cam(rt.state).promesas[e.candidato as string] ??= []).push(e.promesa as string),
  },
  { op: 'cerrar_campania', esquema: () => z.object({ op: z.literal('cerrar_campania') }).strict(), verificar() {}, aplicar: (_e, _c, rt) => void Object.assign(cam(rt.state), nuevo()) },
  {
    op: 'preparar_debate', esquema: () => z.object({ op: z.literal('preparar_debate'), candidato: z.string(), estilo: z.enum(ESTILOS) }).strict(), verificar: existe,
    aplicar(e, _c, rt) {
      const d = cam(rt.state).debate;
      if (d) d.estilos[e.candidato as string] = e.estilo as EstiloDebate;
    },
  },
];

// ---------------------------------------------------------------- debates

const DIAS_PREPARACION = 6;

function convocarDebate(ctx: ProcessContext<EstadoCampania>, dia: Day): void {
  const candidatos = enCarrera(ctx.estado);
  ctx.propio.debate = { dia, estilos: {} };
  const opcion = (c: string, id: EstiloDebate, texto: string, aporte: number) => ({ id, texto, aportes: { ascenso: aporte, reeleccion: aporte }, efectos: [{ op: 'preparar_debate' as const, candidato: c, estilo: id }] });
  ctx.aplicar(
    candidatos.map((c): Effect => ({
      op: 'decision', actor: c, tipo: 'debate', titulo: `Debate presidencial del ${fechaTexto(ctx.estado, dia)}: cómo vas a ir`,
      descripcion: `Van ${candidatos.map((x) => per(ctx.estado)[x]!.nombre).join(', ')}. Ir con propuestas premia al que sabe. Ir al ataque premia al que tiene carisma, y puede salir muy bien o muy mal. Si faltás, queda tu atril vacío y perdés los avisos.`,
      opciones: [
        opcion(c, 'propuestas', 'Con propuestas y una carpeta', 0.2 + 0.6 * rasgo(ctx.estado, c, 'competencia')), opcion(c, 'ataque', 'Al ataque, con una frase ensayada', 0.2 + 0.6 * rasgo(ctx.estado, c, 'carisma')),
        opcion(c, 'prudente', 'A no decir nada que sea noticia', 0.45), opcion(c, 'faltar', 'No ir', -0.5),
      ],
      vence_en_dias: DIAS_PREPARACION - 1, por_defecto: 'prudente',
    })),
    CAUSA,
  );
}

function debatir(ctx: ProcessContext<EstadoCampania>): void {
  const s = ctx.propio;
  const { estilos } = s.debate!;
  s.debate = null;
  const k = calDe(ctx).debate;
  const rng = ctx.rngPropio;
  const puntajes = enCarrera(ctx.estado).map((id) => {
    const estilo = estilos[id] ?? 'prudente';
    const azar = rng.normal();
    const nota = estilo === 'propuestas' ? 0.15 + 0.75 * rasgo(ctx.estado, id, 'competencia') + 0.12 * azar
      : estilo === 'ataque' ? 0.1 + 0.8 * rasgo(ctx.estado, id, 'carisma') + 0.3 * azar
      : estilo === 'prudente' ? 0.5 + 0.05 * azar : k.faltar;
    return { id, estilo, nota };
  });
  const media = puntajes.reduce((t, x) => t + x.nota, 0) / puntajes.length;
  const gano = [...puntajes].sort((a, b) => b.nota - a.nota || a.id.localeCompare(b.id))[0]!;
  s.sin_aire.push(...puntajes.filter((x) => x.estilo === 'faltar' && !s.sin_aire.includes(x.id)).map((x) => x.id));
  ctx.aplicar(
    [
      ...puntajes.map((x) => empujar(x.id, PAIS, k.peso * (x.nota - media))),
      ...puntajes.filter((x) => x.estilo !== 'faltar').map((x): Effect => ({ op: 'sumar', ruta: `actores.personajes.${x.id}.notoriedad`, valor: 3 })),
      { op: 'hecho', tipo: 'debate_presidencial', etiquetas: [`gano:${gano.id}`], actores: puntajes.map((x) => x.id), datos: { estilos: Object.fromEntries(puntajes.map((x) => [x.id, x.estilo])) }, importancia: 4 },
    ],
    CAUSA,
  );
  ctx.emitir('campania.debate', { gano: gano.id, faltaron: puntajes.filter((x) => x.estilo === 'faltar').map((x) => x.id) }, CAUSA);
}

// ---------------------------------------------------------------- system

const nuevo = (): EstadoCampania => ({ etapa: 'ninguna', avales: {}, empuje: {}, caja: {}, con_aporte: [], promesas: {}, debate: null, sin_aire: [], sondeos: [] });

function dia(ctx: ProcessContext<EstadoCampania>): void {
  if (dictaduraVigente(ctx.estado, ctx.hoy)) return;
  const s = ctx.propio;
  const e = el(ctx.estado);
  const yo = Object.values(ctx.estado.nucleo.actores).find((a) => a.controlador === 'jugador')?.id;
  const voto = proximoVoto(ctx.estado, ctx.hoy);
  const corre = !!yo && voto !== null && enCarrera(ctx.estado).includes(yo);
  s.etapa = corre ? (e.balotaje ? 'balotaje' : 'campania') : yo && e.postulados.includes(yo) ? 'interna' : 'ninguna';
  if (voto === null) return;
  const k = calDe(ctx);

  // The public money reaches every formula alike, once (⚠ the law splits part of it by past votes).
  for (const c of enCarrera(ctx.estado)) if (!s.con_aporte.includes(c)) { s.con_aporte.push(c); s.caja[c] = (s.caja[c] ?? 0) + k.aporte_publico; }

  if (s.debate && ctx.hoy >= s.debate.dia) debatir(ctx);
  const debates = e.balotaje ? [k.debate.dias_antes_balotaje] : k.debate.dias_antes;
  if (debates.some((d) => ctx.hoy === voto - d - DIAS_PREPARACION)) convocarDebate(ctx, ctx.hoy + DIAS_PREPARACION);

  if ((voto - ctx.hoy) % 7 === 0 && ctx.hoy < voto) {
    for (const c of Object.values(s.empuje)) for (const p of Object.keys(c)) c[p]! *= 1 - k.olvido_semanal;
    if (!enVeda(ctx.estado, ctx.hoy, ctx.contenido<{ veda_dias: number }>('encuestas.encuestadoras').veda_dias)) {
      const real = siSeVotaraHoy(ctx);
      const visto = Object.fromEntries(Object.entries(real).map(([f, x]) => [f, sondear(x, k.sondeo.muestra, ctx.rngPropio)]));
      const total = Object.values(visto).reduce((t, x) => t + x, 0);
      s.sondeos.push({ dia: ctx.hoy, votos: Object.fromEntries(Object.entries(visto).map(([f, x]) => [f, Math.round((1000 * x) / total) / 10])) });
    }
  }
}

export const sistemaCampania: SystemDef<EstadoCampania> = {
  id: 'campania',
  version: 1,
  // It also uses the promises of `palabra`, which runs later (it depends on `eventos`, and `eventos` on this).
  dependeDe: ['actores', 'partidos', 'provincias', 'poblacion', 'elecciones', 'encuestas', 'justicia'],
  contenido: [{ tipo: 'campania.calibracion', archivo: 'campania/calibracion.yaml', esquema: () => esquemaCampania() }],
  variables: [{ ruta: 'campania.etapa', tipo: 'texto', escribible: false, descripcion: 'En qué está el jugador: ninguna, interna, campania o balotaje' }],
  acciones: ACCIONES,
  tiposEfecto: TIPOS_EFECTO,
  estadoInicial: nuevo,
  suscripciones: {
    // On 10 December it is over. Whoever won takes their promises along, and is asked for them a year later.
    'elecciones.recambio'(senal, ctx) {
      const gano = (senal.datos as { presidente: string | null }).presidente;
      if(!gano&&(ctx.estado.elecciones as EstadoElecciones).calendarioHistorico)return;
      const promesas = (gano && cam(ctx.estado).promesas[gano]) || [];
      const ya = (ctx.estado.palabra as EstadoPalabra).promesas.filter((p) => p.quien === gano).map((p) => p.id);
      ctx.aplicar([...promesas.filter((id) => !ya.includes(id)).map((id) => promesaDe(ctx, gano!, id)), { op: 'cerrar_campania' }], CAUSA);
    },
  },
  procesos: [{ id: 'campania.dia', fase: 'instituciones', frecuencia: { tipo: 'diaria' }, ejecutar: dia }],
};
