/**
 * Sistema `inteligencia` (D-122): reserved reports for whoever governs. They speak of what is really going on in the
 * simulation —a minister who wants to leave, a governor about to break, a strike, a conspiracy, the reserves— but each
 * source has its own record: some get it right, some make it up or name the wrong person. The report says how sure it is,
 * never whether it is true; checking it takes one meeting and some days. Nothing in the engine believes them.
 *
 * Reports accuse nobody of a crime, and about people who existed they only speak of politics (D-108).
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { dictaduraVigente } from '../../core/regimen';
import type { GameState } from '../../core/state';
import type { ProcessContext, SystemDef } from '../../core/system';
import { agendaLibre, conRol, nombreConPartido, personajes, presidenteActual, usarAgenda } from '../comun/gobierno';
import type { EstadoConflictos } from '../conflictos';
import type { DatosGrupos } from '../conflictos/modelo';
import type { EstadoControl } from '../control';
import type { EstadoEconomia } from '../economia';
import { descontento, ministros, type DatosGabinete } from '../gabinete';
import type { EstadoProvincias, ServicioProvincias } from '../provincias';

export const TEMAS = ['gabinete', 'gobernador', 'protesta', 'conspiracion', 'reservas', 'precios', 'oposicion'] as const;
export type TemaInforme = (typeof TEMAS)[number];
export const NIVELES_INFORME = ['confirmado', 'indicio', 'rumor', 'especulacion'] as const;
export interface Informe {
  id: string;
  dia: Day;
  tema: TemaInforme;
  fuente: string;
  titulo: string;
  texto: string;
  /** Nobody knows it until it is checked. */
  cierto: boolean;
  verificando: Day | null;
  /** What the check found, or null. */
  resultado: 'cierto' | 'falso' | null;
}
export interface EstadoInteligencia { informes: Informe[]; contador: number; reservas: number | null }

const tema = z.object({ titulo: z.string().min(1), texto: z.string().min(1), ver: z.string() }).strict();
export const esquemaInteligencia = () =>
  z
    .object({
      estado: z.enum(['a_calibrar', 'calibrado']),
      por_mes: z.object({ maximo: z.number().int().min(0).max(5), probabilidad: z.number().min(0).max(1) }).strict(),
      archivo_dias: z.number().int().positive(), verificar_dias: z.number().int().positive(),
      fuentes: z.array(z.object({ id: z.string(), nombre: z.string().min(1), nivel: z.enum(NIVELES_INFORME), acierta: z.number().min(0).max(1), temas: z.array(z.enum(TEMAS)).min(1) }).strict()).min(1),
      umbrales: z.object({ descontento: z.number(), alineamiento: z.number(), malestar: z.number(), tension: z.number(), caida_reservas: z.number(), expectativa: z.number() }).strict(),
      temas: z.record(z.enum(TEMAS), tema), niveles: z.record(z.enum(NIVELES_INFORME), z.string().min(1)),
    })
    .strict();
export type DatosInteligencia = z.infer<ReturnType<typeof esquemaInteligencia>>;

const CAUSA: Cause = { tipo: 'proceso', id: 'inteligencia.mes' };
const datos = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosInteligencia>('inteligencia.datos');
export const informesDe = (estado: GameState): Informe[] => (estado.inteligencia as EstadoInteligencia | undefined)?.informes ?? [];

interface Blanco { quien?: string; donde?: string; que?: string }
/** Who it could be about: those of whom it is true, and everybody else it could wrongly name. */
function blancos(ctx: ProcessContext<EstadoInteligencia>, t: TemaInforme, pres: string): { ciertos: Blanco[]; falsos: Blanco[] } {
  const u = datos(ctx).umbrales;
  const e = ctx.estado;
  const partir = <T>(xs: T[], es: (x: T) => boolean, a: (x: T) => Blanco) => ({ ciertos: xs.filter(es).map(a), falsos: xs.filter((x) => !es(x)).map(a) });
  const nombre = (id: string) => nombreConPartido(e, id);
  const solo = (cierto: boolean) => ({ ciertos: cierto ? [{}] : [], falsos: cierto ? [] : [{}] });
  switch (t) {
    case 'gabinete': {
      const k = ctx.contenido<DatosGabinete>('gabinete.datos');
      return partir(ministros(e).filter((m) => m !== pres), (m) => descontento(e, ctx.hoy, pres, m, k).valor >= u.descontento, (m) => ({ quien: nombre(m) }));
    }
    case 'gobernador': {
      const prov = ctx.servicio<ServicioProvincias>('provincias');
      return partir(Object.entries((e.provincias as EstadoProvincias).jurisdicciones).filter(([, j]) => j.gobernador && j.gobernador !== pres && !j.intervencion), ([, j]) => j.alineamiento < u.alineamiento, ([id, j]) => ({ quien: nombre(j.gobernador!), donde: prov.get(id).nombre }));
    }
    case 'protesta': {
      const g = ctx.contenido<DatosGrupos>('conflictos.grupos').grupos;
      const c = (e.conflictos as EstadoConflictos).grupos;
      return partir(g.filter((x) => c[x.id]), (x) => c[x.id]!.malestar >= u.malestar, (x) => ({ que: x.nombre }));
    }
    case 'conspiracion': return solo((e.control as EstadoControl | undefined)?.conspiracion ? (e.control as EstadoControl).conspiracion.tension >= u.tension : false);
    case 'reservas': {
      const hoy = (e.economia as EstadoEconomia).externo.reservas;
      const antes = ctx.propio.reservas ?? hoy;
      return solo(antes > 0 && (100 * (antes - hoy)) / antes >= u.caida_reservas);
    }
    case 'precios': return solo((e.economia as EstadoEconomia).precios.expectativa >= u.expectativa);
    case 'oposicion': {
      if (dictaduraVigente(e, ctx.hoy)) return { ciertos: [], falsos: [] };
      const suyo = personajes(e)[pres]?.partido;
      const otros = [...conRol(e, 'diputado:'), ...conRol(e, 'senador:')].filter((id) => personajes(e)[id]?.partido !== suyo);
      const fuertes = [...otros].sort((a, b) => personajes(e)[b]!.notoriedad - personajes(e)[a]!.notoriedad || (a < b ? -1 : 1)).slice(0, 2);
      return partir(otros, (id) => fuertes.includes(id), (id) => ({ quien: nombre(id) }));
    }
  }
}

function mes(ctx: ProcessContext<EstadoInteligencia>): void {
  const pres = presidenteActual(ctx.estado);
  const s = ctx.propio;
  const d = datos(ctx);
  if (!pres || ctx.estado.nucleo.actores[pres]?.controlador !== 'jugador') return;
  s.informes = s.informes.filter((i) => ctx.hoy - i.dia < d.archivo_dias);
  const usados = new Set<TemaInforme>(s.informes.filter((i) => ctx.hoy - i.dia < 60).map((i) => i.tema));
  for (let k = 0; k < d.por_mes.maximo; k++) {
    if (!ctx.rngPropio.chance(d.por_mes.probabilidad)) continue;
    const f = ctx.rngPropio.pick(d.fuentes);
    const posibles = f.temas.filter((t) => !usados.has(t));
    if (posibles.length === 0) continue;
    const t = ctx.rngPropio.pick(posibles);
    const { ciertos, falsos } = blancos(ctx, t, pres);
    // A good source with nothing true to tell keeps quiet; a bad one tells something anyway.
    const acierta = ctx.rngPropio.chance(f.acierta);
    const de = acierta ? ciertos : falsos;
    if (de.length === 0) continue;
    const b = ctx.rngPropio.pick(de);
    const escribir = (x: string) => x.replace('{quien}', b.quien ?? '').replace('{donde}', b.donde ?? '').replace('{que}', b.que ?? '');
    usados.add(t);
    const informe: Informe = { id: `IR-${++s.contador}`, dia: ctx.hoy, tema: t, fuente: f.id, titulo: escribir(d.temas[t]!.titulo), texto: escribir(d.temas[t]!.texto), cierto: acierta, verificando: null, resultado: null };
    s.informes.push(informe);
    ctx.emitir('inteligencia.informe', { id: informe.id, titulo: informe.titulo, nivel: d.niveles[f.nivel] }, CAUSA);
  }
  s.reservas = (ctx.estado.economia as EstadoEconomia).externo.reservas;
}

function dia(ctx: ProcessContext<EstadoInteligencia>): void {
  for (const i of ctx.propio.informes) {
    if (i.verificando === null || ctx.hoy < i.verificando) continue;
    i.verificando = null;
    i.resultado = i.cierto ? 'cierto' : 'falso';
    ctx.emitir('inteligencia.verificado', { id: i.id, titulo: i.titulo, cierto: i.cierto }, CAUSA);
  }
}

const ACCIONES: ActionDef<any>[] = [{
  id: 'inteligencia.verificar',
  sistema: 'inteligencia',
  nombre: 'Verificar un informe reservado',
  descripcion: 'Le pedís a tu gente que lo confirme por otro lado. Usa una reunión de la semana y tarda unos días. El resultado dice si era cierto cuando llegó.',
  roles: ['presidente'],
  parametros: z.object({ informe: z.string() }).strict(),
  disponible(ctx, _a, p: { informe: string }) {
    const i = informesDe(ctx.estado).find((x) => x.id === p.informe);
    if (!i) return ['Ese informe ya no está'];
    if (i.resultado) return ['Ya se verificó'];
    if (i.verificando !== null) return ['Ya lo están verificando'];
    return agendaLibre(ctx.estado) > 0 ? [] : ['No quedan reuniones esta semana'];
  },
  ejecutar: (ctx, _a, p: { informe: string }) => [usarAgenda, { op: 'verificar_informe', informe: p.informe, dias: datos(ctx).verificar_dias }],
}];

export const sistemaInteligencia: SystemDef<EstadoInteligencia> = {
  id: 'inteligencia',
  version: 1,
  dependeDe: ['actores', 'gabinete', 'provincias', 'conflictos', 'control', 'economia', 'ejecutivo', 'congreso'],
  contenido: [{ tipo: 'inteligencia.datos', archivo: 'inteligencia/informes.yaml', esquema: esquemaInteligencia }],
  acciones: ACCIONES,
  tiposEfecto: [{
    op: 'verificar_informe',
    esquema: () => z.object({ op: z.literal('verificar_informe'), informe: z.string(), dias: z.number().int().positive() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      const i = informesDe(rt.state).find((x) => x.id === e.informe);
      if (i) i.verificando = rt.today + (e.dias as number);
    },
  }],
  estadoInicial: () => ({ informes: [], contador: 0, reservas: null }),
  procesos: [
    { id: 'inteligencia.dia', fase: 'cierre', frecuencia: { tipo: 'diaria' }, ejecutar: dia },
    { id: 'inteligencia.mes', fase: 'cierre', frecuencia: { tipo: 'mensual', dia: 12 }, ejecutar: mes },
  ],
};
