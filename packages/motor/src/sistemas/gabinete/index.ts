/**
 * The cabinet is not a choir (Etapa 14, D-101). Each month the ministers who
 * have reasons — they think badly of the President, their ideas are far from
 * what the Government does, their ambition does not fit — make it known: one
 * disagrees in public, one leaks, two quarrel, one threatens to resign, and one
 * who already threatened and was ignored, resigns. The reasons come from the
 * simulation (opinions with memory, ideology, traits), never from a die alone.
 *
 * The President can keep the minister (a commitment of six months of support),
 * accept the resignation, back one side of a quarrel or mediate.
 *
 * Signals: gabinete.amenaza, gabinete.renuncia, gabinete.interna, gabinete.desacuerdo, gabinete.filtracion.
 */
import { fechaTexto } from '../../core/regimen';
import { z } from 'zod';
import { type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { applyEffects, type Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { ProcessContext, SystemDef } from '../../core/system';
import { distancia, type Ideologia } from '../comun/ideologia';
import { conRol, nombreConPartido, opinionEntre, personajes, presidenteActual, usarAgenda } from '../comun/gobierno';
import { factorDificultad } from '../dificultad';
import { ideologiaEfectiva, type EstadoDoctrina } from '../doctrina';

export interface EstadoGabinete {
  /** Minister → day of their last threat (ignored threats turn into resignations). */
  amenazas: Record<string, Day>;
  /** Minister → last day they made trouble, so that nobody does it every month. */
  ultimo: Record<string, Day>;
  /** What happened, newest last. */
  crisis: { dia: Day; tipo: string; quienes: string[]; texto: string }[];
}

export const esquemaGabinete = () =>
  z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      /** Discontent (0..1) from which a minister threatens to resign, and from which they disagree in public. */
      amenaza: z.number().min(0).max(1),
      desacuerdo: z.number().min(0).max(1),
      /** Opinion (−100..100) at which a minister is fully discontent, and two ministers quarrel below this mutual opinion. */
      opinion_minima: z.number().negative(),
      rivalidad: z.number().negative(),
      /** Ideological distance (0..1) from what the Government does that adds discontent, and how much. */
      distancia: z.number().min(0).max(1),
      peso_ideas: z.number().min(0).max(1),
      /** Days a minister stays quiet after making trouble, and days an ignored threat lasts. */
      calma: z.number().int().positive(),
      ultimatum: z.number().int().positive(),
      /** Monthly chance of a crisis when there are reasons for one (difficulty moves it). */
      chance: z.number().min(0).max(1),
      /** Months of public support promised to keep a minister. */
      respaldo_dias: z.number().int().positive(),
    })
    .strict();
export type DatosGabinete = z.infer<ReturnType<typeof esquemaGabinete>>;

const CAUSA: Cause = { tipo: 'proceso', id: 'gabinete.mes' };
const datos = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosGabinete>('gabinete.datos');

export const cargoDe = (estado: GameState, id: string): string | null =>
  estado.nucleo.actores[id]?.roles.find((r) => r.startsWith('ministro:') || r === 'jefe_gabinete') ?? null;
export const ministros = (estado: GameState): string[] => [...conRol(estado, 'ministro:'), ...conRol(estado, 'jefe_gabinete')];

/** What the Government does, or what the President says when it has not done enough to tell. */
function rumbo(estado: GameState, pres: string): Ideologia {
  const declarada = personajes(estado)[pres]!.ideologia;
  const efectiva = ideologiaEfectiva((estado.doctrina as EstadoDoctrina | undefined)?.huellas[pres], 2.5);
  return { ...declarada, ...efectiva };
}

/** 0..1, and why: whatever a minister would say if asked. */
export function descontento(estado: GameState, hoy: Day, pres: string, m: string, d: DatosGabinete): { valor: number; razones: string[] } {
  const p = personajes(estado)[m];
  if (!p) return { valor: 0, razones: [] };
  const razones: string[] = [];
  const op = opinionEntre(estado, m, pres, hoy);
  // Distrust alone is enough to want to leave; different ideas alone, to say so in public. Together, they add up.
  const desconfianza = clamp(-op / -d.opinion_minima, 0, 1);
  if (op < 0) razones.push('no confía en el presidente');
  const dist = distancia(p.ideologia, rumbo(estado, pres));
  const ideas = dist > d.distancia ? clamp((dist - d.distancia) / d.distancia, 0, 1) * d.peso_ideas : 0;
  if (ideas > 0) razones.push('no está de acuerdo con el rumbo del Gobierno');
  let v = 1 - (1 - desconfianza) * (1 - ideas);
  if (p.rasgos.ambicion > 70 && p.objetivos.ascenso && p.objetivos.ascenso > 0.5) {
    v += 0.1;
    razones.push('tiene sus propias aspiraciones');
  }
  // Loyalty holds people in place.
  v *= 1 - p.rasgos.lealtad / 250;
  return { valor: clamp(v, 0, 1), razones };
}

/** Checked the day it happens: the minister may have gone meanwhile. */
const renuncia = (_estado: GameState, m: string, texto: string): Effect[] => [{ op: 'renunciar_ministro', quien: m, texto }];
function efectosDeRenuncia(estado: GameState, m: string, texto: string): Effect[] {
  const cargo = cargoDe(estado, m);
  if (!cargo) return [];
  return [
    { op: 'dejar_cargo', cargo, motivo: 'renuncia' },
    { op: 'impacto_opinion', evento: 'renuncia_en_gabinete' },
    { op: 'hecho', tipo: 'renuncia_en_gabinete', etiquetas: [cargo], actores: [m], datos: { texto }, importancia: 4 },
    { op: 'registrar_crisis', tipo: 'renuncia', quienes: [m], texto },
    { op: 'senal', nombre: 'gabinete.renuncia', datos: { quien: m, cargo, texto } },
  ];
}

function mes(ctx: ProcessContext<EstadoGabinete>): void {
  const pres = presidenteActual(ctx.estado);
  if (!pres || !personajes(ctx.estado)[pres]) return;
  const d = datos(ctx);
  const s = ctx.propio;
  const lista = ministros(ctx.estado).filter((m) => m !== pres);
  const calmos = (m: string) => s.ultimo[m] === undefined || ctx.hoy - s.ultimo[m]! >= d.calma;
  // Ignored threats come due first: whoever said they would go, goes.
  for (const m of lista) {
    const desde = s.amenazas[m];
    if (desde === undefined || ctx.hoy - desde < 25) continue;
    delete s.amenazas[m];
    if (ctx.hoy - desde > d.ultimatum || descontento(ctx.estado, ctx.hoy, pres, m, d).valor < d.amenaza) continue;
    s.ultimo[m] = ctx.hoy;
    ctx.aplicar(renuncia(ctx.estado, m, `${nombreConPartido(ctx.estado, m)} renunció: había avisado y nadie lo escuchó`), CAUSA);
    return;
  }
  if (!ctx.rngPropio.chance(clamp(d.chance * factorDificultad(ctx.estado, 'presion'), 0, 1))) return;
  const motivos = lista.filter(calmos).map((m) => ({ m, ...descontento(ctx.estado, ctx.hoy, pres, m, d) })).sort((a, b) => b.valor - a.valor || (a.m < b.m ? -1 : 1));
  // Two ministers who cannot stand each other.
  const rivales: [string, string][] = [];
  for (const [i, a] of lista.entries()) for (const b of lista.slice(i + 1)) if (calmos(a) && calmos(b) && opinionEntre(ctx.estado, a, b, ctx.hoy) < d.rivalidad && opinionEntre(ctx.estado, b, a, ctx.hoy) < d.rivalidad) rivales.push([a, b]);
  const peor = motivos[0];
  if (peor && peor.valor >= d.amenaza) return amenazar(ctx, pres, peor.m, peor.razones, d);
  if (rivales.length > 0) return disputa(ctx, pres, ctx.rngPropio.pick(rivales));
  if (peor && peor.valor >= d.desacuerdo) {
    const p = personajes(ctx.estado)[peor.m]!;
    s.ultimo[peor.m] = ctx.hoy;
    // The vain say it into a microphone; the dishonest say it off the record.
    const tipo = p.rasgos.honestidad < 40 ? 'filtracion' : 'desacuerdo';
    const texto = tipo === 'filtracion'
      ? `Un ministro filtró a la prensa lo que se discute en el Gabinete: ${peor.razones.join(' y ') || 'hay malestar'}`
      : `${nombreConPartido(ctx.estado, peor.m)} marcó en público su diferencia: ${peor.razones.join(' y ') || 'no está cómodo'}`;
    ctx.aplicar([
      { op: 'impacto_opinion', evento: 'interna_de_gabinete', factor: tipo === 'filtracion' ? 0.6 : 1 },
      { op: 'hecho', tipo: `gabinete_${tipo}`, actores: [peor.m], datos: { texto }, importancia: 2 },
      { op: 'registrar_crisis', tipo, quienes: [peor.m], texto },
      { op: 'senal', nombre: `gabinete.${tipo}`, datos: { quien: peor.m, texto } },
    ], CAUSA);
  }
}

function amenazar(ctx: ProcessContext<EstadoGabinete>, pres: string, m: string, razones: string[], d: DatosGabinete): void {
  const s = ctx.propio;
  s.ultimo[m] = ctx.hoy;
  s.amenazas[m] = ctx.hoy;
  const cargo = cargoDe(ctx.estado, m)!;
  const quien = nombreConPartido(ctx.estado, m);
  const porque = razones.join(', ') || 'está cansado';
  ctx.aplicar([
    { op: 'registrar_crisis', tipo: 'amenaza', quienes: [m], texto: `${quien} amenaza con renunciar` },
    { op: 'senal', nombre: 'gabinete.amenaza', datos: { quien: m, cargo, porque } },
    {
      op: 'decision', actor: pres, tipo: `gabinete:amenaza:${m}`, titulo: `${quien} amenaza con renunciar`,
      descripcion: `Dice que ${porque}. Si lo retenés, te comprometés a respaldarlo en público ${Math.round(d.respaldo_dias / 30)} meses: echarlo antes es romper tu palabra. Si no contestás, se va en unas semanas.`,
      opciones: [
        {
          id: 'retener', texto: 'Llamarlo, darle respaldo y retenerlo',
          efectos: [
            usarAgenda, { op: 'relacion', de: m, hacia: pres, valor: 18, texto: 'Lo retuvo y lo respaldó', dias: 365 }, { op: 'olvidar_amenaza', quien: m },
            { op: 'comprometer', autor: pres, destinatario: m, tipo: 'respaldo', objetivo: `No echar a ${personajes(ctx.estado)[m]!.nombre} hasta el ${fechaTexto(ctx.estado, ctx.hoy + d.respaldo_dias)}`, plazo_dias: d.respaldo_dias, recursos: 'Tu respaldo público', si_incumple: 'Su espacio lo toma como una traición', cumple: { accion: 'ejecutivo.remover_cargo', params: { cargo } }, modo: 'no_hacer', publico: false },
          ],
          aportes: { estabilidad: 0.4 },
        },
        { id: 'aceptar', texto: 'Aceptarle la renuncia', efectos: [{ op: 'olvidar_amenaza', quien: m }, ...renuncia(ctx.estado, m, `Le aceptaron la renuncia a ${quien}`)], aportes: { estabilidad: -0.2, imagen: 0.05 } },
        { id: 'ignorar', texto: 'No darle importancia', efectos: [{ op: 'relacion', de: m, hacia: pres, valor: -10, texto: 'Ni le contestó', dias: 365 }], aportes: {} },
      ],
      vence_en_dias: 10, por_defecto: 'ignorar',
    },
  ], CAUSA);
}

function disputa(ctx: ProcessContext<EstadoGabinete>, pres: string, [a, b]: [string, string]): void {
  const s = ctx.propio;
  s.ultimo[a] = ctx.hoy;
  s.ultimo[b] = ctx.hoy;
  const na = nombreConPartido(ctx.estado, a);
  const nb = nombreConPartido(ctx.estado, b);
  const respaldo = (gana: string, pierde: string): Effect[] => [
    { op: 'relacion', de: gana, hacia: pres, valor: 10, texto: 'Le dio la razón en la interna', dias: 365 },
    { op: 'relacion', de: pierde, hacia: pres, valor: -15, texto: 'Le quitó el respaldo en la interna', dias: 540 },
  ];
  ctx.aplicar([
    { op: 'registrar_crisis', tipo: 'interna', quienes: [a, b], texto: `${na} y ${nb} se pelean` },
    {
      op: 'decision', actor: pres, tipo: `gabinete:interna:${a}:${b}`, titulo: `${na} y ${nb} no se soportan`,
      descripcion: 'Se pisan las competencias y ya se pasan facturas por los diarios. Si lo dejás correr, la pelea se ve, y el Gabinete pierde autoridad.',
      opciones: [
        { id: 'a', texto: `Darle la razón a ${personajes(ctx.estado)[a]!.nombre}`, efectos: respaldo(a, b), aportes: { estabilidad: 0.1 } },
        { id: 'b', texto: `Darle la razón a ${personajes(ctx.estado)[b]!.nombre}`, efectos: respaldo(b, a), aportes: { estabilidad: 0.1 } },
        {
          id: 'mediar', texto: 'Sentarlos a los dos y que arreglen',
          efectos: [usarAgenda, { op: 'relacion', de: a, hacia: b, valor: 12, texto: 'Hicieron las paces en Olivos', dias: 365 }, { op: 'relacion', de: b, hacia: a, valor: 12, texto: 'Hicieron las paces en Olivos', dias: 365 }],
          aportes: { estabilidad: 0.3 },
        },
        {
          id: 'dejar', texto: 'Dejar que se arreglen solos',
          efectos: [
            { op: 'impacto_opinion', evento: 'interna_de_gabinete' }, { op: 'relacion', de: a, hacia: b, valor: -8, texto: 'La interna salió en los diarios', dias: 365 }, { op: 'relacion', de: b, hacia: a, valor: -8, texto: 'La interna salió en los diarios', dias: 365 },
            { op: 'senal', nombre: 'gabinete.interna', datos: { a, b, texto: `${na} y ${nb} se pelean en público` } },
          ],
          aportes: {},
        },
      ],
      vence_en_dias: 10, por_defecto: 'dejar',
    },
  ], CAUSA);
}

export const sistemaGabinete: SystemDef<EstadoGabinete> = {
  id: 'gabinete',
  version: 1,
  dependeDe: ['actores', 'ejecutivo', 'doctrina', 'compromisos', 'dificultad'],
  contenido: [{ tipo: 'gabinete.datos', archivo: 'gabinete/gabinete.yaml', esquema: esquemaGabinete }],
  tiposEfecto: [
    {
      op: 'renunciar_ministro',
      esquema: () => z.object({ op: z.literal('renunciar_ministro'), quien: z.string(), texto: z.string() }).strict(),
      verificar() {},
      aplicar(e, causa, rt) {
        applyEffects(rt, efectosDeRenuncia(rt.state, e.quien as string, e.texto as string), causa, 'gabinete');
      },
    },
    {
      op: 'registrar_crisis',
      esquema: () => z.object({ op: z.literal('registrar_crisis'), tipo: z.string(), quienes: z.array(z.string()), texto: z.string() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const s = rt.state.gabinete as EstadoGabinete;
        s.crisis = [...s.crisis, { dia: rt.today, tipo: e.tipo as string, quienes: e.quienes as string[], texto: e.texto as string }].slice(-40);
      },
    },
    {
      op: 'olvidar_amenaza',
      esquema: () => z.object({ op: z.literal('olvidar_amenaza'), quien: z.string() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        delete (rt.state.gabinete as EstadoGabinete).amenazas[e.quien as string];
      },
    },
  ],
  estadoInicial: () => ({ amenazas: {}, ultimo: {}, crisis: [] }),
  procesos: [{ id: 'gabinete.mes', fase: 'eventos', frecuencia: { tipo: 'mensual', dia: 15 }, ejecutar: mes }],
};
