import { consejoDe, nuevoConsejo, type ConsejoRegimen, type RegimenHistorico } from '../../core/regimen';
import { gobernantesDe, doctrinaDe, type Gobernante } from '../historia';
import { ambientarEscenario } from '../historia/ambientacion';
import { ACCIONES_CONSEJO, EFECTOS_CONSEJO, esquemaTransicion, expedienteDeFacto, type DatosTransicion } from './consejo';
import type { EstadoConstitucion } from '../constitucion/modelo';
import { calcularLegitimidad } from '../constitucion/modelo';
/**
 * Game modes (Etapa 12A, D-086): who the player is, how the country starts and
 * what there is to achieve. A mode is data (content/modos/modos.yaml): a change
 * over the scenario, which then goes through the same validation as any other.
 *
 * Signals: modos.objetivo.
 */
import { z } from 'zod';
import { roleMatches } from '../../core/actors';
import { parseISO } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import type { Condition } from '../../core/conditions';
import { Simulation, type SimulationConfig } from '../../core/simulation';
import type { GameState, Scenario } from '../../core/state';
import type { ContentBundle, SystemDef } from '../../core/system';
import type { EstadoActores } from '../actores';
import type { EstadoElecciones } from '../elecciones';
import type { EstadoFiscal } from '../fiscal/modelo';
import type { EstadoProvincias } from '../provincias';

/** What no office nor single variable tells: the player's province is governed by their party, or has its accounts in order; or they head a formula. */
const LOGROS = ['provincia_propia', 'provincia_en_orden', 'candidato_a_presidente'] as const;
/** The option of every setting that leaves the scenario as it is. */
export const DE_SIEMPRE = 'de_siempre';
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export function esquemaModos(h: { id: z.ZodType<string>; condicion: z.ZodType<Condition> }) {
  const roles = z.array(z.string().min(1)).min(1);
  /** System id → data that replaces the scenario's, key by key. */
  const cambios = z.record(h.id, z.record(z.string(), z.unknown())).default({});
  return z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      modos: z
        .array(
          z
            .object({
              id: h.id,
              nombre: z.string().min(1),
              descripcion: z.string().min(1),
              dificultad: z.enum(['para aprender', 'baja', 'media', 'alta', 'muy alta', 'la que elijas']),
              personaje: h.id.optional(),
              elige: z.object({ roles, sin_cargo: z.boolean().default(false), partidos: z.array(h.id).min(1).optional() }).strict().optional(),
              cambios,
              personajes: z.record(h.id, z.record(z.string(), z.unknown())).default({}),
              adelantar: fecha.optional(),
              /** It works, but there is still little to do in it: not offered to the player yet. */
              en_obra: z.boolean().default(false),
              /** The player chooses how the country starts (12D), and sets their own goals. */
              a_medida: z.boolean().default(false),
              objetivos: z
                .array(
                  z
                    .object({ texto: z.string().min(1), al: fecha, rol: z.union([z.string(), roles]).optional(), condicion: h.condicion.optional(), logro: z.enum(LOGROS).optional() })
                    .strict()
                    .refine((o) => [o.rol, o.condicion, o.logro].filter((x) => x !== undefined).length === 1, 'un objetivo se mide por `rol`, por `condicion` o por `logro`: uno de los tres'),
                ),
            })
            .strict()
            .refine((m) => m.a_medida || m.objetivos.length > 0, 'solo un modo `a_medida` puede no tener objetivos')
            .refine((m) => (m.personaje === undefined) !== (m.elige === undefined), 'un modo tiene `personaje` o `elige`: uno de los dos'),
        )
        .min(1),
      ajustes: z.array(
        z
          .object({
            id: h.id,
            nombre: z.string().min(1),
            opciones: z
              .array(z.object({ id: h.id, texto: z.string().min(1), cambios, factores: z.record(z.string(), z.number().positive()).default({}), votos: z.record(h.id, z.number().positive()).default({}) }).strict())
              .refine((o) => o.some((x) => x.id === DE_SIEMPRE), `falta la opción \`${DE_SIEMPRE}\``),
          })
          .strict(),
      ),
    })
    .strict();
}
export type CatalogoModos = z.infer<ReturnType<typeof esquemaModos>>;
export type Modo = CatalogoModos['modos'][number];

export interface EstadoModos {
  modo: string;
  /** Objective (its position in the mode) → whether it was met, once its day has passed. */
  resultados: Record<string, boolean>;
  consejo?: ConsejoRegimen;
  historico?: RegimenHistorico;
}

export const MODO_POR_DEFECTO = 'presidente';
const CAUSA: Cause = { tipo: 'proceso', id: 'modos.objetivos' };

type DatosPersonaje = { id: string; nombre: string; cargos?: string[]; partido?: string | null };
const escenarioBase = (contenido: ContentBundle): Scenario => (contenido['nucleo.escenarios'] as Scenario[])[0]!;
const personajesDe = (e: Scenario) => (e.datos.actores as { personajes: DatosPersonaje[] }).personajes;

export const buscarModo = (contenido: ContentBundle, id: string): Modo => {
  const m = (contenido['modos.catalogo'] as CatalogoModos).modos.find((x) => x.id === id);
  if (!m) throw new Error(`Modo inexistente: "${id}"`);
  return m;
};

/** Who can be played in a mode, from the scenario as that mode leaves it. */
const PRESIDENTES_ELEGIBLES=['martin_echeverry','mauro','harina','ale'] as const;
const eligePresidente=(modo:string)=>modo==='presidente'||modo==='dictadura'||modo==='crisis';
export function elegibles(contenido: ContentBundle, modo: Modo): DatosPersonaje[] {
  const personajes = personajesDe(escenarioBase(contenido)).map((p) => ({ ...p, ...modo.personajes?.[p.id] }) as DatosPersonaje);
  if(eligePresidente(modo.id))return PRESIDENTES_ELEGIBLES.flatMap(id=>{const p=personajes.find(x=>x.id===id);return p?[{...p,cargos:['presidente']}]:[];});
  if (modo.personaje) return personajes.filter((p) => p.id === modo.personaje);
  const e = modo.elige!;
  return personajes.filter((p) => {
    if (e.partidos && !e.partidos.includes(p.partido ?? '')) return false;
    const cargos = (p.cargos ?? []).filter((c) => !c.startsWith('lider:'));
    return cargos.length === 0 ? (e.sin_cargo ?? false) : e.roles.some((r) => cargos.some((c) => roleMatches(r, c)));
  });
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** The change wins; objects are merged key by key, and lists are replaced whole. */
function mezclar(base: unknown, cambio: unknown): unknown {
  if (!esObjeto(base) || !esObjeto(cambio)) return cambio;
  return { ...base, ...Object.fromEntries(Object.entries(cambio).map(([k, v]) => [k, k in base ? mezclar(base[k], v) : v])) };
}

/** Multiplies the numbers at a path ('fiscal.deuda.*.capital'). A path that leads nowhere is a mistake in the content. */
function multiplicar(x: unknown, [clave, ...resto]: string[], factor: number): unknown {
  if (clave === undefined) {
    if (typeof x !== 'number') throw new Error('modos: un factor tiene que apuntar a un número');
    return x * factor;
  }
  const claves = clave === '*' ? Object.keys(x as object) : [clave];
  const copia = (Array.isArray(x) ? [...x] : { ...(x as object) }) as Record<string, unknown>;
  for (const k of claves) {
    if (!(k in copia)) throw new Error(`modos: no existe "${k}" en el escenario`);
    copia[k] = multiplicar(copia[k], resto, factor);
  }
  return copia;
}

type DatosCongreso = { elecciones: { anio: number; votos: Record<string, Record<string, number>> }[] };
/** Some parties got more (or fewer) votes, up to four out of five between them; the others share what is left as they did. */
function conVotos(congreso: DatosCongreso, factores: Record<string, number>): DatosCongreso {
  const suma = (v: Record<string, number>) => Object.values(v).reduce((s, x) => s + x, 0);
  const reparto = (votos: Record<string, number>) => {
    const tocados = Object.fromEntries(Object.entries(votos).filter(([p]) => p in factores).map(([p, v]) => [p, v * factores[p]!]));
    const antes = Object.keys(tocados).reduce((s, p) => s + votos[p]!, 0);
    const otros = suma(votos) - antes;
    if (antes === 0 || otros === 0) return votos;
    const ahora = Math.min(suma(tocados), 0.8 * suma(votos));
    return Object.fromEntries(Object.entries(votos).map(([p, v]) => [p, p in tocados ? (tocados[p]! * ahora) / suma(tocados) : (v * (suma(votos) - ahora)) / otros]));
  };
  return { ...congreso, elecciones: congreso.elecciones.map((e) => ({ ...e, votos: Object.fromEntries(Object.entries(e.votos).map(([d, v]) => [d, reparto(v)])) })) };
}

/** The scenario as the mode starts it, played by `personaje` (or the mode's own). `elegidos`: setting → option, only where the player decides how the country starts. */
export function escenarioDe(contenido: ContentBundle, idModo: string, personaje?: string, elegidos: Record<string, string> = {}, dificultad?: string): Scenario {
  const modo = buscarModo(contenido, idModo);
  const base = escenarioBase(contenido);
  const quien = personaje ?? modo.personaje;
  if (!quien || !elegibles(contenido, modo).some((p) => p.id === quien)) throw new Error(`"${quien ?? ''}" no se puede jugar en el modo "${modo.nombre}"`);
  const datos: Record<string, unknown> = { ...base.datos };
  for (const [sistema, cambio] of Object.entries(modo.cambios ?? {})) datos[sistema] = mezclar(datos[sistema], cambio);
  if (!modo.a_medida && Object.keys(elegidos).length > 0) throw new Error(`El modo "${modo.nombre}" no se arma a medida`);
  const opciones = Object.entries(elegidos).map(([ajuste, opcion]) => {
    const o = (contenido['modos.catalogo'] as CatalogoModos).ajustes.find((a) => a.id === ajuste)?.opciones.find((x) => x.id === opcion);
    if (!o) throw new Error(`No existe el ajuste "${ajuste}: ${opcion}"`);
    return o;
  });
  for (const o of opciones) {
    for (const [sistema, cambio] of Object.entries(o.cambios ?? {})) datos[sistema] = mezclar(datos[sistema], cambio);
    for (const [ruta, factor] of Object.entries(o.factores ?? {})) Object.assign(datos, multiplicar(datos, ruta.split('.'), factor));
    if (Object.keys(o.votos ?? {}).length > 0) datos.congreso = conVotos(datos.congreso as DatosCongreso, o.votos);
  }
  const actores = datos.actores as { personajes: DatosPersonaje[] };
  datos.actores = { ...actores, personajes: actores.personajes.map((p) => {
    const q={...p,...modo.personajes?.[p.id]} as DatosPersonaje;
    if(eligePresidente(idModo)&&quien!=='martin_echeverry'){
      if(q.id===quien)return {...q,cargos:['presidente'],notoriedad:100};
      if(q.id==='martin_echeverry')return {...q,cargos:(q.cargos??[]).filter(c=>c!=='presidente')};
    }
    return q;
  }) };
  return { ...base, datos, parametros: { ...base.parametros, jugador: quien, modo: idModo, ...(opciones.length > 0 ? { ajustes: elegidos } : {}), ...(dificultad ? { dificultad } : {}) } };
}

/** The 1854 Congress was first seated in October. Guido's government closed it later in 1962;
 * this scenario represents the institutional situation of that government as a whole. */
export function regimenHistorico(g: Gobernante): RegimenHistorico {
  const sin = g.ambito === 'buenos_aires' || g.ambito === 'estado_buenos_aires' || g.desde < '1854-10-22';
  const clausurado = g.tipo === 'de_facto' || g.id === 'guido_1962';
  const congreso = sin ? 'sin_congreso' : clausurado ? 'clausurado' : 'nacional';
  return { id:g.id,nombre:g.nombre,cargo:g.cargo,partido:g.partido ?? null,desde:g.desde,hasta:g.hasta,tipo:g.tipo,regimen:g.regimen,ambito:g.ambito,congreso,
    ...(g.id === 'urquiza_1854' ? { apertura:'1854-10-22' } : {}) };
}

/** Starts a game in a mode. If the mode begins later, the country plays itself until that day. */
export function crearPartida(config: SimulationConfig, o: { modo?: string; personaje?: string | undefined; semilla?: string | undefined; ajustes?: Record<string, string> | undefined; dificultad?: string | undefined; historico?: string | undefined }): Simulation {
  const g = o.historico ? gobernantesDe(config.contenido).find(x => x.id === o.historico) : undefined;
  if (o.historico && !g) throw new Error('Gobernante histórico inexistente');
  const h = g ? regimenHistorico(g) : undefined;
  const idModo = h ? (h.congreso === 'clausurado' ? 'dictadura' : 'presidente') : o.modo ?? MODO_POR_DEFECTO;
  const escenario = escenarioDe(config.contenido, idModo, h ? undefined : o.personaje, h ? undefined : o.ajustes, o.dificultad);
  if (h) {
    escenario.parametros = { ...escenario.parametros, historico: h };
    const actores = escenario.datos.actores as { personajes: DatosPersonaje[] };
    const doctrina = doctrinaDe(config.contenido,h.id);
    escenario.datos.actores = { ...actores, personajes: actores.personajes.map(p => p.id === escenario.parametros.jugador ? { ...p, nombre:h.nombre, ...(doctrina ? { ideologia: doctrina.ejes } : {}) } : p) };
    ambientarEscenario(escenario,config.contenido,g!,h);
  }
  const sim = Simulation.create(config, { escenario, ...(o.semilla ? { semilla: o.semilla } : {}) });
  const { adelantar } = buscarModo(config.contenido, idModo);
  if (adelantar) {
    const yo = sim.playerActors()[0]!;
    yo.controlador = 'ia';
    sim.advance(parseISO(adelantar) - sim.today, { detenerEnDecision: false });
    yo.controlador = 'jugador';
  }
  return sim;
}

/** Whether an objective would be met if it were measured today. */
export function cumpleHoy(estado: GameState, evaluar: (c: Condition) => boolean, o: Modo['objetivos'][number]): boolean {
  if (o.condicion) return evaluar(o.condicion);
  const yo = Object.values(estado.nucleo.actores).find((a) => a.controlador === 'jugador');
  if (yo && o.logro) {
    if (o.logro === 'candidato_a_presidente') return (estado.elecciones as EstadoElecciones).formulas.some((f) => f.presidente === yo.id);
    const p = (estado.actores as EstadoActores).personajes[yo.id]!;
    return o.logro === 'provincia_propia' ? (estado.provincias as EstadoProvincias).jurisdicciones[p.provincia]?.partido === p.partido : !(estado.fiscal as EstadoFiscal).provincias[p.provincia]?.desequilibrio;
  }
  return !!yo && [o.rol!].flat().some((r) => yo.roles.some((c) => roleMatches(r, c)));
}

export const sistemaModos: SystemDef<EstadoModos> = {
  id: 'modos',
  version: 2,
  migraciones: { 1: (viejo) => ({ ...(viejo as EstadoModos), ...((viejo as EstadoModos).modo === 'dictadura' ? { consejo: nuevoConsejo() } : {}) }) },
  acciones: ACCIONES_CONSEJO,
  tiposEfecto: EFECTOS_CONSEJO,
  dependeDe: ['actores', 'economia', 'elecciones', 'provinciales'],
  contenido: [{ tipo: 'modos.catalogo', archivo: 'modos/modos.yaml', esquema: (h) => esquemaModos(h as never) }, {tipo:'modos.transicion',archivo:'modos/transicion.yaml',esquema:esquemaTransicion}],
  // A game saved before this stage was the presidency.
  estadoInicial: ({ escenario }) => {
    const h = escenario.parametros.historico as RegimenHistorico | undefined;
    return { modo: (escenario.parametros.modo as string | undefined) ?? MODO_POR_DEFECTO, resultados: {},
      ...(h ? { historico: h } : {}), ...(escenario.parametros.modo === 'dictadura' ? { consejo: { ...nuevoConsejo(), ...(h ? { retorno: parseISO('9999-12-31') } : {}) } } : {}) };
  },
  procesos: [
    {
      id: 'modos.objetivos',
      fase: 'cierre',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const { modo, resultados } = ctx.propio;
        if (modo === 'dictadura') {
          if (ctx.hoy === ctx.estado.meta.fechaInicio) ctx.emitir('modos.regimen', { texto: 'Ruptura del orden constitucional: el Congreso queda suspendido. Organismos de derechos humanos denuncian la crisis institucional.' }, CAUSA);
          const dias = ctx.hoy - ctx.estado.meta.fechaInicio;
          expedienteDeFacto(ctx, dias);
          const episodios: Record<number, string> = {
            30: 'Organizaciones civiles denuncian censura y restricciones de derechos. La ausencia de controles democráticos profundiza la crisis.',
            90: 'Familias y organismos de derechos humanos reclaman verdad y justicia ante las violaciones de derechos fundamentales.',
            180: 'Crece el reclamo social e internacional por el restablecimiento de las garantías constitucionales.',
          };
          if (ctx.hoy < consejoDe(ctx.estado).retorno && episodios[dias]) ctx.emitir('modos.regimen', { texto: episodios[dias] }, CAUSA);
          const consejo = ctx.propio.consejo ??= nuevoConsejo();
          if (ctx.hoy === consejo.retorno && !consejo.completado) {
            consejo.completado = true;
            const constitucion = ctx.estado.constitucion as EstadoConstitucion;
            // Transitional legitimacy, not a fictional electoral mandate. Preserve all recorded breaches.
            constitucion.legitimidadOrigen = Math.max(constitucion.legitimidadOrigen, ctx.contenido<DatosTransicion>('modos.transicion').legitimidad_transicion);
            constitucion.legitimidad = calcularLegitimidad(constitucion, ctx.hoy);
            ctx.emitir('modos.retorno', {}, CAUSA);
            ctx.emitir('modos.regimen', { texto: 'Comienza la transición democrática: vuelven las sesiones legislativas y el calendario electoral. Las responsabilidades anteriores no desaparecen.' }, CAUSA);
          }
        }
        if (ctx.propio.historico) return; // No objectives dated in the fictional 2027–2031 term.
        for (const [i, o] of buscarModo({ 'modos.catalogo': ctx.contenido('modos.catalogo') }, modo).objetivos.entries()) {
          if (resultados[i] !== undefined || ctx.hoy < parseISO(o.al)) continue;
          const cumplido = cumpleHoy(ctx.estado, ctx.evaluar, o);
          resultados[i] = cumplido;
          ctx.emitir('modos.objetivo', { texto: o.texto, cumplido }, CAUSA);
        }
      },
    },
  ],
};
