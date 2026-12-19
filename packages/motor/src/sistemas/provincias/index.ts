/**
 * Sistema `provincias` (Etapa 2: estructura). The 24 jurisdictions with real,
 * verified base data (content/provincias) and their government in the
 * scenario. Provincial autonomy and finances arrive in Etapas 3 and 4.
 */
import { esProvinciaEl } from '../../core/jurisdicciones';
import type { RegimenHistorico } from '../../core/regimen';
import { z } from 'zod';
import { clamp } from '../../core/dmath';
import type { ContentBundle, SystemDef } from '../../core/system';
import { afinidad } from '../comun/ideologia';
import type { DatosActores } from '../actores/modelo';
import type { DatosPartidos } from '../partidos';
import { ACCIONES_GOBERNADORES, PROCESOS_PROVINCIAS, TIPOS_EFECTO_PROVINCIAS } from './dinamica';

export const REGIONES = ['metropolitana', 'bonaerense', 'centro', 'noa', 'nea', 'cuyo', 'patagonia'] as const;
export type Region = (typeof REGIONES)[number];

function esquemaJurisdicciones(h: { id: z.ZodType<string> }) {
  const jurisdiccion = z
    .object({
      id: h.id,
      nombre: z.string().min(1),
      tipo: z.enum(['provincia', 'ciudad_autonoma']),
      capital: z.string().min(1),
      /** Game regionalization (used for scenario data such as votes). */
      region: z.enum(REGIONES),
      poblacion: z.number().int().positive(),
      superficie_km2: z.number().positive(),
      legislatura: z
        .object({
          tipo: z.enum(['unicameral', 'bicameral']),
          diputados: z.number().int().positive(),
          senadores: z.number().int().positive().optional(),
          renovacion: z.string().min(1),
        })
        .strict()
        .refine((l) => (l.tipo === 'bicameral') === (l.senadores !== undefined), 'solo las legislaturas bicamerales tienen senadores'),
      /** National deputies (Ley 22.847). */
      diputados_nacionales: z.number().int().positive(),
      /** Seats renewed by election year pattern: key = a year, repeats every 4 years. */
      renovacion_diputados: z.record(z.string().regex(/^\d{4}$/), z.number().int().positive()),
      /** A year in which this district elected national senators (repeats every 6 years). */
      senado_desde: z.number().int(),
      recursos: z.array(z.string()).default([]),
    })
    .strict()
    .refine(
      (j) => Object.values(j.renovacion_diputados).reduce((s, n) => s + n, 0) === j.diputados_nacionales,
      'la renovación por bienio no suma el total de diputados del distrito',
    );

  return z
    .object({ fuentes: z.record(z.string(), z.string()), jurisdicciones: z.array(jurisdiccion).length(24) })
    .strict()
    .superRefine((d, ctx) => {
      const ids = new Set(d.jurisdicciones.map((j) => j.id));
      if (ids.size !== 24) ctx.addIssue({ code: 'custom', message: 'hay ids de jurisdicción repetidos' });
      const dip = d.jurisdicciones.reduce((s, j) => s + j.diputados_nacionales, 0);
      if (dip !== 257) ctx.addIssue({ code: 'custom', message: `los diputados nacionales suman ${dip}, no 257 (Ley 22.847)` });
      const grupos = new Map<number, number>();
      for (const j of d.jurisdicciones) grupos.set(j.senado_desde % 6, (grupos.get(j.senado_desde % 6) ?? 0) + 1);
      if ([...grupos.values()].some((n) => n !== 8) || grupos.size !== 3) {
        ctx.addIssue({ code: 'custom', message: 'el Senado debe renovarse por tercios: tres grupos de 8 distritos (CN art. 56)' });
      }
    });
}
export type DatosJurisdicciones = z.infer<ReturnType<typeof esquemaJurisdicciones>>;
export type DatosJurisdiccion = DatosJurisdicciones['jurisdicciones'][number];

function esquemaDatosEscenario() {
  return z
    .object({
      gobiernos: z.record(
        z.string(),
        z
          .object({
            /** Character id (must hold the role gobernador:<id>). */
            gobernador: z.string(),
            /** Initial alignment with the national government; computed if omitted. */
            alineamiento: z.number().min(-100).max(100).optional(),
            /** Terms in a row, the current one included (7D); 1 if omitted. */
            mandato: z.number().int().min(1).max(8).optional(),
          })
          .strict(),
      ),
    })
    .strict();
}
type DatosEscenarioProvincias = z.infer<ReturnType<typeof esquemaDatosEscenario>>;

export interface GobiernoProvincial {
  gobernador: string | null;
  partido: string | null;
  /** −100 (open conflict) .. 100 (fully aligned) with the national government. */
  alineamiento: number;
  /** Federal intervention in force (CN art. 6). Since version 2. */
  intervencion: Intervencion | null;
}

export interface Intervencion {
  interventor: string;
  desde: number;
  norma: string;
  gobernadorDesplazado: string | null;
  partidoDesplazado: string | null;
  alineamientoPrevio: number;
}

export interface EstadoProvincias {
  jurisdicciones: Record<string, GobiernoProvincial>;
}

/** Read-only access to the real data of the jurisdictions. */
export class ServicioProvincias {
  private readonly porId: Map<string, DatosJurisdiccion>;
  constructor(readonly datos: DatosJurisdicciones) {
    this.porId = new Map(datos.jurisdicciones.map((j) => [j.id, j]));
  }
  get(id: string): DatosJurisdiccion {
    const j = this.porId.get(id);
    if (!j) throw new Error(`Jurisdicción inexistente: "${id}"`);
    return j;
  }
  ids(): string[] {
    return this.datos.jurisdicciones.map((j) => j.id);
  }
  todas(): readonly DatosJurisdiccion[] {
    return this.datos.jurisdicciones;
  }
  /** Deputies this district elects in a given year (CN art. 50, renewal by halves). */
  diputadosQueRenueva(id: string, anio: number): number {
    const j = this.get(id);
    for (const [base, n] of Object.entries(j.renovacion_diputados)) {
      if ((((anio - Number(base)) % 4) + 4) % 4 === 0) return n;
    }
    return 0;
  }
  /** Whether this district elects senators in a given year (CN art. 56, renewal by thirds). */
  eligeSenadores(id: string, anio: number): boolean {
    const j = this.get(id);
    return (((anio - j.senado_desde) % 6) + 6) % 6 === 0;
  }
}

function servicio(contenido: ContentBundle): ServicioProvincias {
  return new ServicioProvincias(contenido['provincias.jurisdicciones'] as DatosJurisdicciones);
}

export const sistemaProvincias: SystemDef<EstadoProvincias> = {
  id: 'provincias',
  version: 2,
  migraciones: {
    // v1 → v2: federal interventions (Etapa 3).
    1: (viejo) => {
      const v = viejo as { jurisdicciones: Record<string, Omit<GobiernoProvincial, 'intervencion'>> };
      return { jurisdicciones: Object.fromEntries(Object.entries(v.jurisdicciones).map(([k, g]) => [k, { ...g, intervencion: null }])) };
    },
  },
  dependeDe: ['partidos', 'actores'],
  tiposEfecto: TIPOS_EFECTO_PROVINCIAS,
  acciones: ACCIONES_GOBERNADORES,
  procesos: PROCESOS_PROVINCIAS,
  suscripciones: {
    // The governor left the province (President, Vice, convicted): the deputy governor takes over the next day (`provinciales`, 7D).
    'ejecutivo.dejoLaGobernacion': (s, ctx) => {
      const { personaje, provincia } = s.datos as { personaje: string; provincia: string };
      const j = (ctx.estado.provincias as EstadoProvincias).jurisdicciones[provincia];
      if (j?.gobernador === personaje) j.gobernador = null;
    },
  },
  contenido: [{ tipo: 'provincias.jurisdicciones', archivo: 'provincias/jurisdicciones.yaml', esquema: esquemaJurisdicciones }],
  esquemaEscenario: () => esquemaDatosEscenario(),
  variables: [
    { ruta: 'provincias.jurisdicciones.*.alineamiento', tipo: 'numero', escribible: true, min: -100, max: 100, descripcion: 'Alineamiento con el Gobierno nacional' },
    { ruta: 'provincias.jurisdicciones.*.gobernador', tipo: 'texto', escribible: false },
    { ruta: 'provincias.jurisdicciones.*.partido', tipo: 'texto', escribible: false },
  ],
  servicio,

  estadoInicial({ escenario, contenido }) {
    const srv = servicio(contenido);
    const estado: EstadoProvincias = { jurisdicciones: {} };
    const datos = escenario.datos.provincias as DatosEscenarioProvincias | undefined;
    for (const id of srv.ids()) estado.jurisdicciones[id] = { gobernador: null, partido: null, alineamiento: 0, intervencion: null };
    if (!datos) return estado;

    const personajes = new Map(((escenario.datos.actores as DatosActores | undefined)?.personajes ?? []).map((p) => [p.id, p]));
    const partidos = new Map(((escenario.datos.partidos as DatosPartidos | undefined)?.partidos ?? []).map((p) => [p.id, p]));
    const coalicion = (pid: string | null) =>
      pid ? ((escenario.datos.partidos as DatosPartidos | undefined)?.coaliciones.find((c) => c.partidos.includes(pid))?.id ?? null) : null;
    const presidente = [...personajes.values()].find((p) => p.cargos.includes('presidente'));
    // Provincial parties must name real jurisdictions.
    for (const p of partidos.values()) {
      for (const id of p.provincias) {
        if (!srv.ids().includes(id)) throw new Error(`partidos.yaml: el partido "${p.id}" nombra una jurisdicción inexistente: "${id}"`);
      }
    }

    for (const [id, g] of Object.entries(datos.gobiernos)) {
      srv.get(id); // throws if the jurisdiction does not exist
      const gob = personajes.get(g.gobernador);
      if (!gob || !gob.cargos.includes(`gobernador:${id}`)) {
        throw new Error(`Provincia "${id}": "${g.gobernador}" no es un personaje con el cargo gobernador:${id}`);
      }
      estado.jurisdicciones[id] = {
        gobernador: gob.id,
        partido: gob.partido,
        alineamiento: g.alineamiento ?? alineamientoInicial(gob.partido, presidente?.partido ?? null, partidos, coalicion),
        intervencion: null,
      };
    }
    // In a historical game, a national territory has no governor of its own (D-112).
    const h = escenario.parametros.historico as RegimenHistorico | undefined;
    const sinGobierno = srv.ids().filter((id) => !estado.jurisdicciones[id]?.gobernador && (!h || esProvinciaEl(h.desde, h.ambito, id)));
    if (sinGobierno.length > 0) throw new Error(`Jurisdicciones sin gobierno en el escenario: ${sinGobierno.join(', ')}`);
    return estado;
  },
};

/**
 * Starting alignment: same party 60, same coalition 40, otherwise driven by
 * ideological affinity between the two parties (−30..30).
 */
function alineamientoInicial(
  partidoGob: string | null,
  partidoPres: string | null,
  partidos: Map<string, DatosPartidos['partidos'][number]>,
  coalicion: (p: string | null) => string | null,
): number {
  if (!partidoGob || !partidoPres) return 0;
  if (partidoGob === partidoPres) return 60;
  const c = coalicion(partidoGob);
  if (c && c === coalicion(partidoPres)) return 40;
  const a = partidos.get(partidoGob);
  const b = partidos.get(partidoPres);
  if (!a || !b) return 0;
  return clamp(Math.round((afinidad(a.ideologia, b.ideologia) - 0.5) * 60), -30, 30);
}
