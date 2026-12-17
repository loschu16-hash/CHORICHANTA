/**
 * Sistema `actores` (Etapa 2): fictional characters (D-012) with traits,
 * goals, ideology, roles and relations with memory, plus a basic utility AI
 * that acts through the same pipeline as the player (D-007, D-023).
 */
import { z } from 'zod';
import { weekday } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { EffectError } from '../../core/effects';
import type { Rng } from '../../core/rng';
import type { ActorSeed, Scenario } from '../../core/state';
import type { ProcessContext, SystemDef } from '../../core/system';
import { desplazar, EJES, ideologiaNeutral, type Ideologia } from '../comun/ideologia';
import type { DatosPartidos } from '../partidos';
import { pensar } from './ia';
import {
  diaDePensar, esquemaArquetipos, esquemaDatosEscenario, IDS_OBJETIVOS, RASGOS,
  type DatosActores, type DatosArquetipos, type EstadoActores, type Objetivo, type Personaje, type Rasgos,
} from './modelo';

/** Roles only one character can hold at a time. */
const EXCLUSIVOS = /^(presidente|vicepresidente|gobernador:.+|interventor:.+|jefe_gabinete|ministro:.+|presidente_provisional_senado|presidente_diputados|presidente_corte|dirigente:.+|periodista:.+)$/;

function notoriedadPorCargo(cargos: string[]): number {
  let n = 20;
  for (const c of cargos) {
    if (c === 'presidente') n = Math.max(n, 100);
    else if (c === 'vicepresidente') n = Math.max(n, 85);
    else if (c === 'gobernador:buenos_aires') n = Math.max(n, 80);
    else if (c.startsWith('gobernador:')) n = Math.max(n, 60);
    else if (c.startsWith('lider:')) n = Math.max(n, 55);
    else if (c.startsWith('senador:')) n = Math.max(n, 45);
    else if (c.startsWith('diputado:')) n = Math.max(n, 35);
  }
  return n;
}

/** A character from its content entry: what the entry leaves open comes from the party's line, the archetype and chance. */
export function armarPersonaje(
  d: DatosActores['personajes'][number], arq: DatosArquetipos['arquetipos'][number], partido: DatosPartidos['partidos'][number] | undefined,
  faccion: DatosPartidos['partidos'][number]['facciones'][number] | undefined, rng: Rng,
): Personaje {
  // Ideology: explicit axes win; the rest = party/faction line + individual variation.
  const linea: Ideologia = partido ? desplazar(partido.ideologia, faccion?.desvio) : ideologiaNeutral();
  const ideologia = { ...linea };
  for (const e of EJES) ideologia[e] = d.ideologia[e] ?? clamp(Math.round(linea[e] + rng.normal(0, 8)), -100, 100);
  const rasgos = {} as Rasgos;
  for (const r of RASGOS) rasgos[r] = d.rasgos[r] ?? clamp(Math.round(arq.rasgos[r] + rng.normal(0, 5)), 0, 100);
  const objetivos = {} as Record<Objetivo, number>;
  for (const o of IDS_OBJETIVOS) objetivos[o] = d.objetivos[o] ?? arq.objetivos[o] ?? 0;
  return {
    id: d.id, nombre: d.nombre, nacimiento: d.nacimiento, provincia: d.provincia, partido: d.partido, faccion: d.faccion ?? null, arquetipo: d.arquetipo, cargos: [...d.cargos],
    rasgos, objetivos, ideologia, notoriedad: d.notoriedad ?? notoriedadPorCargo(d.cargos), activo: true, diaPensar: diaDePensar(d.id), relaciones: {},
  };
}

/** Saves from before some characters existed: today's content adds those whose offices the caller cares about. */
export function incorporarFaltantes(ctx: ProcessContext<any>, causa: Cause, interesa: (cargos: string[]) => boolean): void {
  const { id } = ctx.estado.meta.escenario;
  const datos = ctx.contenido<Scenario[]>('nucleo.escenarios').find((e) => e.id === id)?.datos.actores as DatosActores | undefined;
  const { arquetipos } = ctx.contenido<DatosArquetipos>('actores.arquetipos');
  for (const d of datos?.personajes ?? []) {
    if ((ctx.estado.actores as EstadoActores).personajes[d.id] || !interesa(d.cargos)) continue;
    const arq = arquetipos.find((a) => a.id === d.arquetipo);
    if (arq) ctx.aplicar([{ op: 'incorporar_personaje', personaje: armarPersonaje(d, arq, undefined, undefined, ctx.rngPropio) }], causa);
  }
}

const CAUSA_IA: Cause = { tipo: 'proceso', id: 'actores.pensar' };

export const sistemaActores: SystemDef<EstadoActores> = {
  id: 'actores',
  version: 1,
  dependeDe: ['partidos'],
  contenido: [{ tipo: 'actores.arquetipos', archivo: 'actores/arquetipos.yaml', esquema: esquemaArquetipos }],
  esquemaEscenario: (h) => esquemaDatosEscenario(h),
  variables: [
    { ruta: 'actores.personajes.*.notoriedad', tipo: 'numero', escribible: true, min: 0, max: 100, descripcion: 'Cuánto lo conoce la gente' },
    { ruta: 'actores.personajes.*.activo', tipo: 'booleano', escribible: false, descripcion: 'Sigue en la vida política' },
    { ruta: 'actores.personajes.*.partido', tipo: 'texto', escribible: false },
    { ruta: 'actores.personajes.*.faccion', tipo: 'texto', escribible: false },
    { ruta: 'actores.personajes.*.arquetipo', tipo: 'texto', escribible: false, descripcion: 'Qué clase de político es' },
    { ruta: 'actores.personajes.*.provincia', tipo: 'texto', escribible: false },
    { ruta: 'actores.personajes.*.rasgos.*', tipo: 'numero', escribible: true, min: 0, max: 100 },
    { ruta: 'actores.personajes.*.objetivos.*', tipo: 'numero', escribible: true, min: 0, max: 1 },
    { ruta: 'actores.personajes.*.ideologia.*', tipo: 'numero', escribible: true, min: -100, max: 100 },
  ],

  tiposEfecto: [
    {
      // Leaves public life (a conviction that disqualifies them, 6C) or comes back.
      op: 'cambiar_actividad',
      esquema: () => z.object({ op: z.literal('cambiar_actividad'), personaje: z.string(), activo: z.boolean() }).strict(),
      verificar(e, rt) {
        if (!(rt.state.actores as EstadoActores).personajes[e.personaje as string]) throw new EffectError(`cambiar_actividad: personaje inexistente "${String(e.personaje)}"`);
      },
      aplicar(e, _causa, rt) {
        (rt.state.actores as EstadoActores).personajes[e.personaje as string]!.activo = e.activo as boolean;
      },
    },
    {
      // A character that enters the game after it started (6B: saves from before the justices existed).
      op: 'incorporar_personaje',
      esquema: () => z.object({ op: z.literal('incorporar_personaje'), personaje: z.record(z.string(), z.unknown()) }).strict(),
      verificar(e, rt) {
        if (rt.state.nucleo.actores[(e.personaje as unknown as Personaje).id]) throw new EffectError('incorporar_personaje: ya existe');
      },
      aplicar(e, causa, rt) {
        const p = structuredClone(e.personaje) as unknown as Personaje;
        (rt.state.actores as EstadoActores).personajes[p.id] = p;
        rt.state.nucleo.actores[p.id] = { id: p.id, nombre: p.nombre, tipo: 'persona', roles: [...p.cargos], controlador: 'ia' };
        rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'personaje_nuevo', etiquetas: [...p.cargos], actores: [p.id], importancia: 1, causa });
      },
    },
    {
      // A remembered reason to like or dislike someone (02-ARQUITECTURA §7).
      op: 'relacion',
      esquema: () =>
        z
          .object({
            op: z.literal('relacion'),
            de: z.string(),
            hacia: z.string(),
            valor: z.number().min(-100).max(100),
            texto: z.string().min(1),
            dias: z.number().int().min(1).optional(),
          })
          .strict(),
      verificar(e, rt) {
        const p = (rt.state.actores as EstadoActores | undefined)?.personajes ?? {};
        if (!p[e.de as string]) throw new EffectError(`relacion: personaje inexistente "${String(e.de)}"`);
        if (!p[e.hacia as string]) throw new EffectError(`relacion: personaje inexistente "${String(e.hacia)}"`);
        if (e.de === e.hacia) throw new EffectError('relacion: un personaje no puede tener un motivo consigo mismo');
      },
      aplicar(e, causa, rt) {
        const de = (rt.state.actores as EstadoActores).personajes[e.de as string] as Personaje;
        const lista = (de.relaciones[e.hacia as string] ??= []);
        lista.push({
          id: rt.nextId('motivo'),
          texto: e.texto as string,
          valor: e.valor as number,
          desde: rt.today,
          vence: e.dias === undefined ? null : rt.today + (e.dias as number),
        });
        rt.history.add({
          id: rt.nextId('hecho'),
          dia: rt.today,
          tipo: 'relacion',
          etiquetas: [(e.valor as number) >= 0 ? 'favor' : 'agravio'],
          actores: [e.de as string, e.hacia as string],
          datos: { texto: e.texto, valor: e.valor },
          importancia: Math.abs(e.valor as number) >= 30 ? 2 : 1,
          causa,
        });
      },
    },
  ],

  estadoInicial({ escenario, contenido, fechaInicio, rng }) {
    const estado: EstadoActores = { personajes: {} };
    const datos = escenario.datos.actores as DatosActores | undefined;
    if (!datos) return estado;
    const arquetipos = new Map((contenido['actores.arquetipos'] as DatosArquetipos).arquetipos.map((a) => [a.id, a]));
    const partidos = (escenario.datos.partidos as DatosPartidos | undefined)?.partidos ?? [];
    const partidoPorId = new Map(partidos.map((p) => [p.id, p]));
    const ocupados = new Map<string, string>();

    for (const d of datos.personajes) {
      const arq = arquetipos.get(d.arquetipo);
      if (!arq) throw new Error(`Personaje "${d.id}": arquetipo inexistente "${d.arquetipo}"`);
      const partido = d.partido ? partidoPorId.get(d.partido) : undefined;
      if (d.partido && !partido) throw new Error(`Personaje "${d.id}": partido inexistente "${d.partido}"`);
      const faccion = d.faccion ? partido?.facciones.find((f) => f.id === d.faccion) : undefined;
      if (d.faccion && !faccion) throw new Error(`Personaje "${d.id}": la facción "${d.faccion}" no es de su partido`);
      for (const c of d.cargos) {
        if (!EXCLUSIVOS.test(c)) continue;
        const otro = ocupados.get(c);
        if (otro) throw new Error(`El cargo "${c}" lo tienen dos personajes: ${otro} y ${d.id}`);
        ocupados.set(c, d.id);
      }

      estado.personajes[d.id] = armarPersonaje(d, arq, partido, faccion, rng);
    }

    // Party and faction leaders must exist and belong to the party.
    for (const p of partidos) {
      const lider = estado.personajes[p.lider];
      if (!lider || lider.partido !== p.id) throw new Error(`El líder "${p.lider}" del partido "${p.id}" no existe o no es de ese partido`);
      lider.cargos.push(`lider:${p.id}`);
      for (const f of p.facciones) {
        if (f.lider && estado.personajes[f.lider]?.faccion !== f.id) {
          throw new Error(`El líder "${f.lider}" de la facción "${f.id}" no existe o no pertenece a ella`);
        }
      }
    }

    let n = 0;
    for (const r of datos.relaciones) {
      const pares = r.reciproca ? [[r.de, r.hacia], [r.hacia, r.de]] : [[r.de, r.hacia]];
      for (const [de, hacia] of pares) {
        const lista = ((estado.personajes[de as string] as Personaje).relaciones[hacia as string] ??= []);
        lista.push({ id: `motivo-inicial-${++n}`, texto: r.texto, valor: r.valor, desde: fechaInicio, vence: r.dias ? fechaInicio + r.dias : null });
      }
    }
    return estado;
  },

  actoresIniciales({ escenario }, estado) {
    const jugador = escenario.parametros.jugador as string | undefined;
    if (jugador !== undefined && !estado.personajes[jugador]) throw new Error(`El jugador "${jugador}" no es un personaje del escenario`);
    return Object.values(estado.personajes).map(
      (p): ActorSeed => ({ id: p.id, nombre: p.nombre, tipo: 'persona', roles: [...p.cargos], controlador: p.id === jugador ? 'jugador' : 'ia' }),
    );
  },

  suscripciones: {
    // Characters' posts follow their roles (appointments, removals, succession).
    'nucleo.rolesCambiados': (s, ctx) => {
      const d = s.datos as { actor: string; agregados: string[]; quitados: string[] };
      const p = (ctx.estado.actores as EstadoActores).personajes[d.actor];
      if (!p) return;
      p.cargos = [...p.cargos.filter((c) => !d.quitados.includes(c)), ...d.agregados.filter((c) => !p.cargos.includes(c))];
    },
  },

  procesos: [
    {
      // Forgets expired motives once a week (memory fades, CON-03).
      id: 'actores.memoria',
      fase: 'actores',
      frecuencia: { tipo: 'semanal', dia_semana: 1 },
      ejecutar(ctx) {
        for (const p of Object.values(ctx.propio.personajes)) {
          for (const [otro, motivos] of Object.entries(p.relaciones)) {
            const vigentes = motivos.filter((m) => m.vence === null || m.vence > ctx.hoy);
            if (vigentes.length === 0) delete p.relaciones[otro];
            else if (vigentes.length !== motivos.length) p.relaciones[otro] = vigentes;
          }
        }
      },
    },
    {
      // Each AI character thinks once a week, on its own day (§8: not everyone every day).
      id: 'actores.pensar',
      fase: 'actores',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const hoy = weekday(ctx.hoy);
        const rng = ctx.rng('actores.ia');
        for (const p of Object.values(ctx.propio.personajes)) {
          if (!p.activo || p.diaPensar !== hoy) continue;
          if (ctx.estado.nucleo.actores[p.id]?.controlador !== 'ia') continue;
          const r = pensar(ctx, p, rng);
          if (r.accion || r.decisiones.length > 0) ctx.emitir('actores.penso', { personaje: p.id, ...r }, CAUSA_IA);
        }
      },
    },
  ],
};

export * from './modelo';
export { pensar, utilidad, riesgoLegal, UMBRAL_ACCION } from './ia';
