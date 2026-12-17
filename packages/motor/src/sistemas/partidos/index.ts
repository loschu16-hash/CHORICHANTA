/**
 * Sistema `partidos` (Etapa 2: estructura). Fictional parties (D-012) with
 * ideology, identities, factions and coalitions. Their internal life (cohesion,
 * internas, alliances) is in dinamica.ts (Etapa 5C5).
 */
import { FACCIONES_D093, PARTIDOS_D093 } from './nombres';
import { z } from 'zod';
import type { Day } from '../../core/calendar';
import type { SystemDef } from '../../core/system';
import { desplazar, esquemaIdeologia, esquemaIdeologiaParcial, type Ideologia } from '../comun/ideologia';
import { ACCIONES_PARTIDOS, PROCESOS_PARTIDOS, TIPOS_EFECTO_PARTIDOS, VIDA_INTERNA } from './dinamica';

function esquemaDatos(h: { id: z.ZodType<string> }) {
  const faccion = z
    .object({
      id: h.id,
      nombre: z.string().min(1),
      /** Character id; validated by the `actores` system. */
      lider: z.string().optional(),
      /** Internal weight; the weights of a party add up to 1. */
      peso: z.number().min(0).max(1),
      /** Ideological deviation from the party line. */
      desvio: esquemaIdeologiaParcial.default({}),
      descripcion: z.string().optional(),
    })
    .strict();

  const partido = z
    .object({
      id: h.id,
      nombre: z.string().min(1),
      sigla: z.string().min(1),
      ambito: z.enum(['nacional', 'provincial']),
      /** For provincial parties: where they compete. */
      provincias: z.array(z.string()).default([]),
      ideologia: esquemaIdeologia,
      /** Political traditions (peronismo, radicalismo, ...): what voters and members identify with. */
      identidades: z.array(z.string()).default([]),
      lider: z.string(),
      cohesion: z.number().min(0).max(100),
      facciones: z.array(faccion).min(1),
      descripcion: z.string().optional(),
    })
    .strict()
    .superRefine((p, ctx) => {
      const suma = p.facciones.reduce((s, f) => s + f.peso, 0);
      if (Math.abs(suma - 1) > 0.001) ctx.addIssue({ code: 'custom', message: `los pesos de las facciones de "${p.id}" suman ${suma}, no 1` });
      if (p.ambito === 'provincial' && p.provincias.length === 0) ctx.addIssue({ code: 'custom', message: `el partido provincial "${p.id}" no indica provincias` });
    });

  const coalicion = z.object({ id: h.id, nombre: z.string().min(1), partidos: z.array(z.string()).min(2) }).strict();

  return z
    .object({ partidos: z.array(partido).min(1), coaliciones: z.array(coalicion).default([]) })
    .strict()
    .superRefine((d, ctx) => {
      const ids = new Set<string>();
      const facciones = new Set<string>();
      for (const p of d.partidos) {
        if (ids.has(p.id)) ctx.addIssue({ code: 'custom', message: `partido repetido: "${p.id}"` });
        // Reserved: they are keys of the Congress summary (congreso.resumen.<cámara>.total / .oficialismo).
        if (p.id === 'total' || p.id === 'oficialismo') ctx.addIssue({ code: 'custom', message: `"${p.id}" es un id reservado` });
        ids.add(p.id);
        for (const f of p.facciones) {
          if (facciones.has(f.id)) ctx.addIssue({ code: 'custom', message: `facción repetida: "${f.id}"` });
          facciones.add(f.id);
        }
      }
      const enCoalicion = new Set<string>();
      for (const c of d.coaliciones) {
        for (const p of c.partidos) {
          if (!ids.has(p)) ctx.addIssue({ code: 'custom', message: `la coalición "${c.id}" incluye un partido inexistente: "${p}"` });
          if (enCoalicion.has(p)) ctx.addIssue({ code: 'custom', message: `el partido "${p}" está en más de una coalición` });
          enCoalicion.add(p);
        }
      }
    });
}

export type DatosPartidos = z.infer<ReturnType<typeof esquemaDatos>>;

export interface Faccion {
  id: string;
  nombre: string;
  lider: string | null;
  peso: number;
  ideologia: Ideologia;
}

export interface Partido {
  id: string;
  nombre: string;
  sigla: string;
  ambito: 'nacional' | 'provincial';
  provincias: string[];
  ideologia: Ideologia;
  identidades: string[];
  lider: string;
  cohesion: number;
  /** Cohesion of the party's own character, towards which it tends (5C5). */
  cohesionBase: number;
  facciones: Record<string, Faccion>;
  /** Internal election called, or null; and the day of the last one. */
  interna: { retador: string; fecha: Day } | null;
  ultimaInterna: Day | null;
  coalicion: string | null;
}

export interface EstadoPartidos {
  partidos: Record<string, Partido>;
  coaliciones: Record<string, { id: string; nombre: string; partidos: string[] }>;
}

/** Parties in the same coalition as `partido` (including itself). */
export function aliados(estado: EstadoPartidos, partido: string): string[] {
  const c = estado.partidos[partido]?.coalicion;
  return c ? (estado.coaliciones[c]?.partidos ?? [partido]) : [partido];
}

export const sistemaPartidos: SystemDef<EstadoPartidos> = {
  id: 'partidos',
  version: 3,
  migraciones: {
    // D-093: the national parties changed names.
    2: (viejo) => {
      const v = viejo as EstadoPartidos;
      const partidos = Object.fromEntries(
        Object.entries(v.partidos).map(([k, p]) => [k, { ...p, ...PARTIDOS_D093[k], facciones: Object.fromEntries(Object.entries(p.facciones).map(([i, f]) => [i, { ...f, nombre: FACCIONES_D093[i] ?? f.nombre }])) }]),
      );
      return { ...v, partidos };
    },
    // Etapa 5C5: cohesion that moves, internal elections.
    1: (viejo) => {
      const v = viejo as EstadoPartidos;
      const partidos = Object.fromEntries(Object.entries(v.partidos).map(([k, p]) => [k, { ...p, cohesionBase: p.cohesion, interna: null, ultimaInterna: null }]));
      return { ...v, partidos };
    },
  },
  acciones: ACCIONES_PARTIDOS,
  tiposEfecto: TIPOS_EFECTO_PARTIDOS,
  procesos: PROCESOS_PARTIDOS,
  esquemaEscenario: (h) => esquemaDatos(h),
  variables: [
    { ruta: 'partidos.partidos.*.cohesion', tipo: 'numero', escribible: true, min: 0, max: 100, descripcion: 'Cohesión interna del partido' },
    { ruta: 'partidos.partidos.*.facciones.*.peso', tipo: 'numero', escribible: true, min: 0, max: 1, descripcion: 'Peso interno de la facción' },
    { ruta: 'partidos.partidos.*.lider', tipo: 'texto', escribible: false, descripcion: 'Personaje que lidera el partido' },
    { ruta: 'partidos.partidos.*.coalicion', tipo: 'texto', escribible: false, descripcion: 'Coalición a la que pertenece' },
  ],

  estadoInicial({ escenario, fechaInicio, rng }) {
    const datos = escenario.datos.partidos as DatosPartidos | undefined;
    const estado: EstadoPartidos = { partidos: {}, coaliciones: {} };
    if (!datos) return estado;
    for (const c of datos.coaliciones) estado.coaliciones[c.id] = { ...c, partidos: [...c.partidos] };
    for (const p of datos.partidos) {
      estado.partidos[p.id] = {
        id: p.id,
        nombre: p.nombre,
        sigla: p.sigla,
        ambito: p.ambito,
        provincias: [...p.provincias],
        ideologia: { ...p.ideologia },
        identidades: [...p.identidades],
        lider: p.lider,
        cohesion: p.cohesion,
        cohesionBase: p.cohesion,
        interna: null,
        // ⚠ The scenario does not say when each party last chose its leaders: some day of the two years before.
        ultimaInterna: fechaInicio - rng.int(0, VIDA_INTERNA.diasEntreInternas),
        coalicion: datos.coaliciones.find((c) => c.partidos.includes(p.id))?.id ?? null,
        facciones: Object.fromEntries(
          p.facciones.map((f) => [
            f.id,
            { id: f.id, nombre: f.nombre, lider: f.lider ?? null, peso: f.peso, ideologia: desplazar(p.ideologia, f.desvio) },
          ]),
        ),
      };
    }
    return estado;
  },
};

export * from './dinamica';
