/**
 * Criticism with grounds (Etapa 14, D-101). Nobody criticises "the
 * Government" in general: someone criticises a decision, with arguments, the
 * grounds they cite, the evidence there is, the consequences they warn about
 * and what they propose instead. Opinions, rumours, accusations and proven
 * facts are kept apart; a rumour can be false, and whoever is accused can
 * answer, correct course or bring the data that disproves it.
 *
 * Three sources: a measure the legality checks flag (its grounds are the
 * articles the checks cite), a measure that goes against what the critic
 * believes (an opinion), and an accusation against an official (true or not,
 * according to what the official is like).
 *
 * Signals: criticas.critica, criticas.respuesta.
 */
import { z } from 'zod';
import type { Finding } from '../../core/actions';
import { type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { SignalHandler, SimContext, SystemDef } from '../../core/system';
import { EJES, type Eje } from '../comun/ideologia';
import { esPersonaReal, nombreConPartido, opinionEntre, personajes, presidenteActual } from '../comun/gobierno';
import { anioHistorico, historicoDe } from '../../core/regimen';
import { factorDificultad } from '../dificultad';
import { cumple, type DatosDoctrina } from '../doctrina';
import { ministros } from '../gabinete';

export const NIVELES_DE_PRUEBA = ['opinion', 'rumor', 'acusacion', 'sospecha', 'investigacion', 'evidencia', 'hecho'] as const;
export type NivelDePrueba = (typeof NIVELES_DE_PRUEBA)[number];
export const NOMBRE_PRUEBA: Record<NivelDePrueba, string> = {
  opinion: 'Es una opinión', rumor: 'Es un rumor', acusacion: 'Es una acusación sin pruebas presentadas', sospecha: 'Hay indicios',
  investigacion: 'Hay una investigación en curso', evidencia: 'Hay documentos', hecho: 'Es un hecho comprobado',
};

export interface Critica {
  id: string;
  dia: Day;
  quien: string;
  hacia: string;
  /** The decision it questions, in words. */
  decision: string;
  argumentos: string[];
  fundamentos: string[];
  prueba: NivelDePrueba;
  consecuencias: string;
  propuesta: string;
  /** Only for accusations: whether it is true. Nobody in the game knows it until it is answered. */
  verdadera: boolean | null;
  respuesta: string | null;
}
export interface EstadoCriticas {
  lista: Critica[];
  contador: number;
  /** Last day of an opinion criticism, and of an accusation. */
  ultimaOpinion: Day | null;
  ultimaAcusacion: Day | null;
}

const textos = z.array(z.string().min(1)).min(1);
export const esquemaCriticas = () =>
  z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      /** Whether measures the legality checks flag get criticised (tests of other systems turn it off). */
      legales: z.boolean().default(true),
      /** Days between two opinion criticisms, and between two accusations. */
      espera_opinion: z.number().int().positive(),
      espera_acusacion: z.number().int().positive(),
      /** Monthly chance of an accusation (difficulty moves it). */
      acusacion: z.number().min(0).max(1),
      /** An official is guilty with this chance per point of honesty below 50. */
      culpa_por_punto: z.number().min(0).max(0.05),
      /** Minimum ideological distance (−100..100 on the axis) for a measure to anger a critic. */
      choque: z.number().positive(),
      legal: z.object({ consecuencias: z.record(z.enum(['gris', 'ilegal', 'inconstitucional']), z.string().min(1)), propuesta: z.string().min(1) }).strict(),
      /** By axis and by which way the measure goes (+ towards the first pole: market, order, …). */
      opinion: z.record(z.enum(EJES), z.object({ mas: z.object({ argumentos: textos, consecuencias: z.string().min(1), propuesta: z.string().min(1) }).strict(), menos: z.object({ argumentos: textos, consecuencias: z.string().min(1), propuesta: z.string().min(1) }).strict() }).strict()),
      acusaciones: z.array(z.object({ id: z.string(), texto: z.string().min(1), consecuencias: z.string().min(1), desde: z.number().int().optional() }).strict()).min(1),
      respuestas: z.object({ defender: z.string(), rectificar: z.string(), desmentir: z.string(), ignorar: z.string() }).strict(),
    })
    .strict();
export type DatosCriticas = z.infer<ReturnType<typeof esquemaCriticas>>;

const CAUSA: Cause = { tipo: 'proceso', id: 'criticas.mes' };
const datos = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosCriticas>('criticas.datos');
const est = (estado: GameState) => estado.criticas as EstadoCriticas;
const roles = (estado: GameState, id: string) => estado.nucleo.actores[id]?.roles ?? [];
const gobierna = (estado: GameState, id: string) => roles(estado, id).some((r) => r === 'presidente' || r.startsWith('gobernador:'));

/** Opposition figures who would say it in public, the best known first. */
function voces(estado: GameState, hacia: string, hoy: Day): string[] {
  return Object.values(personajes(estado))
    .filter((p) => p.activo && p.id !== hacia && roles(estado, p.id).some((r) => r.startsWith('diputado:') || r.startsWith('senador:') || r.startsWith('gobernador:') || r.startsWith('periodista:') || r === 'vicepresidente') && opinionEntre(estado, p.id, hacia, hoy) < 0)
    .sort((a, b) => b.notoriedad - a.notoriedad || (a.id < b.id ? -1 : 1))
    .map((p) => p.id);
}

function registrar(ctx: SimContext, c: Omit<Critica, 'id' | 'dia' | 'respuesta'>): void {
  const d = datos(ctx);
  const id = `CR-${est(ctx.estado).contador + 1}`;
  const quien = nombreConPartido(ctx.estado, c.quien);
  const r = personajes(ctx.estado)[c.hacia]?.rasgos;
  const acusacion = c.verdadera !== null;
  const fundada = c.prueba === 'hecho' || c.prueba === 'evidencia';
  const resolver = (respuesta: string, efectos: Effect[]): Effect[] => [{ op: 'responder_critica', id, respuesta }, ...efectos, { op: 'senal', nombre: 'criticas.respuesta', datos: { id, quien: c.hacia, critico: c.quien, respuesta, decision: c.decision, verdadera: c.verdadera } }];
  // Defending with arguments works for those who master the subject.
  const defensa = r ? clamp((r.competencia - 55) / 30, -1, 1) - (fundada ? 0.6 : 0) : 0;
  const opciones = [
    { id: 'defender', texto: d.respuestas.defender, efectos: resolver('defender', [{ op: 'impacto_opinion', evento: 'conferencia', factor: clamp(defensa, -1.5, 1.2) }]), aportes: { imagen: clamp(defensa / 2, -0.4, 0.4) } },
    ...(!acusacion ? [{ id: 'rectificar', texto: d.respuestas.rectificar, efectos: resolver('rectificar', [{ op: 'impacto_opinion', evento: 'imprevisto_bien_resuelto', factor: fundada ? 0.8 : 0.3 }, { op: 'relacion', de: c.quien, hacia: c.hacia, valor: 8, texto: `Reconoció la crítica sobre: ${c.decision}`, dias: 365 } as Effect]), aportes: { estabilidad: 0.2, imagen: 0.05 } }] : []),
    ...(acusacion
      ? [{
          id: 'desmentir', texto: d.respuestas.desmentir,
          // The data only disprove what is false; trying with a true accusation makes it worse.
          efectos: resolver('desmentir', c.verdadera
            ? [{ op: 'impacto_opinion', evento: 'escandalo', factor: 0.8 }, { op: 'relacion', de: c.quien, hacia: c.hacia, valor: -10, texto: 'Le mintió en la cara', dias: 730 } as Effect]
            : [{ op: 'impacto_opinion', evento: 'desmentida' }, { op: 'sumar', ruta: `actores.personajes.${c.quien}.notoriedad`, valor: -3 } as Effect]),
          aportes: { imagen: 0.2 },
        }]
      : []),
    { id: 'ignorar', texto: d.respuestas.ignorar, efectos: resolver('ignorar', fundada || c.verdadera ? [{ op: 'impacto_opinion', evento: 'critica_fundada' }] : []), aportes: {} },
  ];
  const destinatario = gobierna(ctx.estado, c.hacia) ? c.hacia : presidenteActual(ctx.estado) ?? c.hacia;
  ctx.aplicar([
    { op: 'registrar_critica', critica: { ...c, id } },
    { op: 'hecho', tipo: 'critica', etiquetas: [c.prueba], actores: [c.quien, c.hacia], datos: { decision: c.decision }, importancia: fundada ? 3 : 2 },
    { op: 'senal', nombre: 'criticas.critica', datos: { id, quien: c.quien, hacia: c.hacia, decision: c.decision, prueba: c.prueba, argumento: c.argumentos[0] } },
    ...(ctx.estado.nucleo.actores[destinatario]
      ? [{
          op: 'decision', actor: destinatario, tipo: `critica:${id}`, titulo: `${quien} ${acusacion ? 'acusa' : 'cuestiona'}: ${c.decision}`,
          descripcion: [`Argumento: ${c.argumentos.join(' ')}`, c.fundamentos.length ? `Fundamentos: ${c.fundamentos.join('; ')}.` : '', `Pruebas: ${NOMBRE_PRUEBA[c.prueba]}.`, `Advierte: ${c.consecuencias}`, `Propone: ${c.propuesta}`].filter(Boolean).join(' '),
          opciones, vence_en_dias: 8, por_defecto: 'ignorar',
        } as Effect]
      : []),
  ], { tipo: 'proceso', id: 'criticas.mes' });
}

/** A measure the legality checks flagged: the critic cites the same articles. */
const alIrregular: SignalHandler = (s, ctx) => {
  const { accion, actor, veredicto } = s.datos as { accion: string; actor: string; veredicto: { nivel: string; hallazgos: Finding[] } };
  if (!datos(ctx).legales || !gobierna(ctx.estado, actor) || !['gris', 'ilegal', 'inconstitucional'].includes(veredicto.nivel)) return;
  const quien = voces(ctx.estado, actor, ctx.hoy)[0];
  if (!quien) return;
  const d = datos(ctx);
  const nombre = ctx.acciones().find((a) => a.id === accion)?.nombre ?? accion;
  const malos = veredicto.hallazgos.filter((h) => h.nivel !== 'legal');
  registrar(ctx, {
    quien, hacia: actor, decision: nombre,
    argumentos: malos.map((h) => h.motivo).slice(0, 2),
    fundamentos: [...new Set(malos.flatMap((h) => h.fuentes))].slice(0, 4),
    prueba: 'hecho',
    consecuencias: d.legal.consecuencias[veredicto.nivel as 'gris' | 'ilegal' | 'inconstitucional'],
    propuesta: d.legal.propuesta,
    verdadera: null,
  });
};

/** A measure against what the critic believes: an opinion, with the critic's own reasons. */
const alActuar: SignalHandler = (s, ctx) => {
  const { accion, actor, parametros, legalidad } = s.datos as { accion: string; actor: string; parametros: unknown; legalidad: string };
  if (!gobierna(ctx.estado, actor) || ['gris', 'ilegal', 'inconstitucional'].includes(legalidad)) return;
  const st = est(ctx.estado);
  const d = datos(ctx);
  if (st.ultimaOpinion !== null && ctx.hoy - st.ultimaOpinion < d.espera_opinion / factorDificultad(ctx.estado, 'presion')) return;
  const regla = ctx.contenido<DatosDoctrina>('doctrina.medidas').medidas.find((r) => r.accion === accion && cumple(r, parametros));
  if (!regla) return;
  const [eje, valor] = (Object.entries(regla.orientacion) as [Eje, number][]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0] ?? [];
  if (!eje || !valor) return;
  // Whoever is furthest on the other side of that axis, if far enough.
  const quien = voces(ctx.estado, actor, ctx.hoy).find((v) => -Math.sign(valor) * personajes(ctx.estado)[v]!.ideologia[eje] >= d.choque);
  if (!quien) return;
  const t = d.opinion[eje][valor > 0 ? 'mas' : 'menos'];
  const nombre = ctx.acciones().find((a) => a.id === accion)?.nombre ?? accion;
  st.ultimaOpinion = ctx.hoy;
  registrar(ctx, { quien, hacia: actor, decision: nombre, argumentos: [ctx.rng('criticas').pick(t.argumentos)], fundamentos: [], prueba: 'opinion', consecuencias: t.consecuencias, propuesta: t.propuesta, verdadera: null });
};

export const sistemaCriticas: SystemDef<EstadoCriticas> = {
  id: 'criticas',
  version: 1,
  dependeDe: ['actores', 'doctrina', 'gabinete', 'dificultad'],
  contenido: [{ tipo: 'criticas.datos', archivo: 'criticas/criticas.yaml', esquema: esquemaCriticas }],
  suscripciones: { 'nucleo.accionIrregular': alIrregular, 'nucleo.accionEjecutada': alActuar },
  tiposEfecto: [
    {
      op: 'registrar_critica',
      esquema: () => z.object({ op: z.literal('registrar_critica'), critica: z.record(z.string(), z.unknown()) }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const s = est(rt.state);
        s.contador++;
        s.lista = [...s.lista, { ...(e.critica as unknown as Critica), dia: rt.today, respuesta: null }].slice(-40);
      },
    },
    {
      op: 'responder_critica',
      esquema: () => z.object({ op: z.literal('responder_critica'), id: z.string(), respuesta: z.string() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const c = est(rt.state).lista.find((x) => x.id === e.id);
        if (c) c.respuesta = e.respuesta as string;
      },
    },
  ],
  estadoInicial: () => ({ lista: [], contador: 0, ultimaOpinion: null, ultimaAcusacion: null }),
  procesos: [
    {
      // An accusation against an official: true or not according to the official's honesty.
      id: 'criticas.mes',
      fase: 'eventos',
      frecuencia: { tipo: 'mensual', dia: 5 },
      ejecutar(ctx) {
        const d = datos(ctx);
        const s = ctx.propio;
        const pres = presidenteActual(ctx.estado);
        if (!pres || (s.ultimaAcusacion !== null && ctx.hoy - s.ultimaAcusacion < d.espera_acusacion)) return;
        if (!ctx.rngPropio.chance(clamp(d.acusacion * factorDificultad(ctx.estado, 'presion'), 0, 1))) return;
        const blancos = [pres, ...ministros(ctx.estado)].filter((x) => personajes(ctx.estado)[x]?.activo && !esPersonaReal(ctx.estado, x));
        if (blancos.length === 0) return;
        const hacia = ctx.rngPropio.pick(blancos.sort());
        const quien = voces(ctx.estado, hacia, ctx.hoy)[0];
        if (!quien) return;
        const anio = historicoDe(ctx.estado) ? anioHistorico(ctx.estado, ctx.hoy) : null;
        const a = ctx.rngPropio.pick(d.acusaciones.filter((x) => anio === null || anio >= (x.desde ?? 0)));
        const honestidad = personajes(ctx.estado)[hacia]!.rasgos.honestidad;
        const verdadera = ctx.rngPropio.chance(clamp((50 - honestidad) * d.culpa_por_punto, 0, 0.9));
        // A journalist brings documents more often than a politician, who often brings only a rumour.
        const periodista = roles(ctx.estado, quien).some((r) => r.startsWith('periodista:'));
        const prueba: NivelDePrueba = periodista ? (verdadera ? 'evidencia' : 'sospecha') : verdadera ? 'acusacion' : 'rumor';
        s.ultimaAcusacion = ctx.hoy;
        registrar(ctx, { quien, hacia, decision: a.texto.replace('{quien}', personajes(ctx.estado)[hacia]!.nombre), argumentos: [a.texto.replace('{quien}', personajes(ctx.estado)[hacia]!.nombre)], fundamentos: [], prueba, consecuencias: a.consecuencias, propuesta: 'Que la Justicia investigue y que el acusado dé explicaciones', verdadera });
      },
    },
  ],
};

export const criticasDe = (estado: GameState): Critica[] => (estado.criticas as EstadoCriticas | undefined)?.lista ?? [];
export { CAUSA as CAUSA_CRITICAS };
