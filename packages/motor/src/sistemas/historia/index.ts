import { esquemaAsunciones } from './asuncion';
import { provincializar } from './provincializacion';
import { ACCIONES_TERRITORIOS, TIPOS_EFECTO_TERRITORIOS, vencerGobernadores, type EstadoHistoria } from './territorios';
import { esquemaGabinetes } from './gabinetes';
import { esquemaIndicadoresHistoricos } from './indicadores';
/**
 * Argentina from 1835 to today, to look up (Etapa 13A, D-099): who held the
 * executive, under what regime and with which ideas, and which parties and
 * institutions existed each year. It is content only: nothing in a game reads
 * it yet. The scenarios of other times (13C onwards) will start from it.
 */
import { z } from 'zod';
import { episodioHistorico } from './episodios';
import { esquemaAmbientacion } from './ambientacion';
import { esquemaIdeologia } from '../comun/ideologia';
import type { ContentBundle, SystemDef } from '../../core/system';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const texto = z.string().min(1);
export const AMBITOS = ['buenos_aires', 'confederacion', 'estado_buenos_aires', 'nacion'] as const;
export const TIPOS_DE_GOBIERNO = ['constitucional', 'de_facto', 'provisional', 'interino'] as const;

const ficha = z
  .object({
    principal: texto,
    secundarias: z.array(texto).default([]),
    declarada: texto.optional(),
    efectiva: texto,
    contexto: texto.optional(),
    base: z.array(texto).default([]),
    aliados: z.array(texto).default([]),
    opositores: z.array(texto).default([]),
    contradicciones: texto.optional(),
  })
  .strict();

const gobernante = z
  .object({
    id: z.string().regex(/^[a-z0-9_]+$/),
    nombre: texto,
    cargo: texto,
    ambito: z.enum(AMBITOS),
    desde: fecha,
    /** null: still in office. */
    hasta: fecha.nullable(),
    tipo: z.enum(TIPOS_DE_GOBIERNO),
    regimen: texto,
    partido: texto.optional(),
    termino: texto,
    nota: texto.optional(),
    /** Where the sources read do not agree. */
    discrepancia: texto.optional(),
    /** What was not in the sources read. */
    a_verificar: texto.optional(),
    ideologia: ficha,
  })
  .strict()
  .refine((g) => g.hasta === null || g.desde <= g.hasta, 'termina antes de empezar');

export const esquemaGobernantes = () =>
  z
    .object({ gobernantes: z.array(gobernante).min(1) })
    .strict()
    .superRefine((d, ctx) => {
      const ids = new Set<string>();
      for (const g of d.gobernantes) {
        if (ids.has(g.id)) ctx.addIssue({ code: 'custom', message: `gobernante repetido: "${g.id}"` });
        ids.add(g.id);
      }
      if (d.gobernantes.filter((g) => g.hasta === null).length > 1) ctx.addIssue({ code: 'custom', message: 'solo puede haber uno en el cargo hoy' });
    });

const anio = z.number().int().min(1800).max(2100);
const periodo = { id: z.string().regex(/^[a-z0-9_]+$/), nombre: texto, desde: anio, hasta: anio.optional() };
const enOrden = (x: { desde: number; hasta?: number | undefined }) => x.hasta === undefined || x.desde <= x.hasta;
export const esquemaEpocas = () =>
  z
    .object({
      estado: z.enum(['a_verificar', 'verificado']),
      partidos: z.array(z.object({ ...periodo, idea: texto }).strict().refine(enOrden, 'termina antes de empezar')),
      instituciones: z.array(z.object({ ...periodo, nota: texto.optional() }).strict().refine(enOrden, 'termina antes de empezar')),
      hechos: z.array(z.object({ anio, texto }).strict()),
    })
    .strict();

const lista = z.array(texto);
export const TIPOS_DE_MEDIO = ['diario', 'radio', 'tv', 'digital', 'redes'] as const;
export const esquemaDoctrinas = () =>
  z
    .object({
      estado: z.enum(['a_verificar', 'verificado']),
      doctrinas: z.array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9_]+$/), nombre: texto, gobiernos: z.array(z.string()).min(1),
            modelo_economico: texto, estado: texto, instituciones: texto, internacional: texto, base: texto,
            aliados: lista, opositores: lista, prioridades: lista, contradicciones: texto,
            /** An estimate for the simulation (D-021), not a historical datum. */
            ejes: esquemaIdeologia,
          })
          .strict(),
      ),
      medios: z.array(z.object({ tipo: z.enum(TIPOS_DE_MEDIO), desde: anio, nota: texto }).strict()),
    })
    .strict()
    .superRefine((d, ctx) => {
      const vistos = new Set<string>();
      for (const x of d.doctrinas) for (const g of x.gobiernos) {
        if (vistos.has(g)) ctx.addIssue({ code: 'custom', message: `gobierno en dos doctrinas: "${g}"` });
        vistos.add(g);
      }
    });
export type Doctrina = z.infer<ReturnType<typeof esquemaDoctrinas>>['doctrinas'][number];
export type DatosDoctrinas = z.infer<ReturnType<typeof esquemaDoctrinas>>;
export const doctrinasDe = (contenido: ContentBundle): DatosDoctrinas => (contenido['historia.doctrinas'] as DatosDoctrinas | undefined) ?? { estado: 'a_verificar', doctrinas: [], medios: [] };
export const doctrinaDe = (contenido: ContentBundle, gobernante: string): Doctrina | null => doctrinasDe(contenido).doctrinas.find((d) => d.gobiernos.includes(gobernante)) ?? null;
/** The kinds of media that existed that year (no television in 1850). */
export const mediosDelAnio = (contenido: ContentBundle, anio: number) => doctrinasDe(contenido).medios.filter((m) => m.desde <= anio);

export const esquemaEscenariosHistoricos = () =>
  z
    .object({
      estado: z.enum(['a_verificar', 'verificado']),
      escenarios: z.array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9_]+$/), nombre: texto, fecha, gobernante: z.string(), instituciones: z.array(z.string()),
            dirigentes: lista, gobernadores: lista, oposicion: lista, contexto_economico: texto, contexto_social: texto, internacional: texto,
            conflictos: lista, acontecimientos: lista,
            /** Playable once the engine has the institutions of each period (coordinated with the regimes system). */
            jugable: z.boolean(), nota: texto.optional(),
          })
          .strict(),
      ),
    })
    .strict();
export type EscenarioHistorico = z.infer<ReturnType<typeof esquemaEscenariosHistoricos>>['escenarios'][number];
export const escenariosHistoricosDe = (contenido: ContentBundle): EscenarioHistorico[] => (contenido['historia.escenarios'] as { escenarios: EscenarioHistorico[] } | undefined)?.escenarios ?? [];

export type Gobernante = z.infer<ReturnType<typeof esquemaGobernantes>>['gobernantes'][number];
export type Epocas = z.infer<ReturnType<typeof esquemaEpocas>>;
export const PRIMER_ANIO = 1835;

export const gobernantesDe = (contenido: ContentBundle): Gobernante[] => (contenido['historia.gobernantes'] as { gobernantes: Gobernante[] }).gobernantes;
export const epocasDe = (contenido: ContentBundle): Epocas => contenido['historia.epocas'] as Epocas;

/** Who held office at some point of that year, in order; `hoy` ('2026-12-18') closes the ones still in office. */
export function gobernantesDelAnio(contenido: ContentBundle, anio: number, hoy: string): Gobernante[] {
  const [inicio, fin] = [`${anio}-01-01`, `${anio}-12-31`];
  return gobernantesDe(contenido).filter((g) => g.desde <= fin && (g.hasta ?? hoy) >= inicio).sort((a, b) => a.desde.localeCompare(b.desde) || a.ambito.localeCompare(b.ambito));
}

/** Days with nobody registered in charge (the jurisdiction of each moment), longer than `minimo`: to be explained by a note. */
export function huecos(contenido: ContentBundle, minimo: number): { desde: string; hasta: string }[] {
  const dia = (f: string) => Date.parse(`${f}T00:00:00Z`) / 86_400_000;
  // Before Caseros, Buenos Aires; afterwards, whoever led the Confederation or the Nation.
  const centrales = gobernantesDe(contenido).filter((g) => g.ambito !== 'estado_buenos_aires').sort((a, b) => a.desde.localeCompare(b.desde));
  const out: { desde: string; hasta: string }[] = [];
  let hasta = centrales[0]!.hasta!;
  for (const g of centrales.slice(1)) {
    if (dia(g.desde) - dia(hasta) > minimo) out.push({ desde: hasta, hasta: g.desde });
    if (g.hasta === null || g.hasta > hasta) hasta = g.hasta ?? '9999-12-31';
  }
  return out;
}

export const sistemaHistoria: SystemDef<EstadoHistoria> = {
  id: 'historia',
  version: 1,
  contenido: [
    { tipo: 'historia.gobernantes', archivo: 'historia/gobernantes.yaml', esquema: () => esquemaGobernantes() },
    { tipo: 'historia.epocas', archivo: 'historia/epocas.yaml', esquema: () => esquemaEpocas() },
    { tipo: 'historia.doctrinas', archivo: 'historia/doctrinas.yaml', esquema: () => esquemaDoctrinas() },
    { tipo: 'historia.escenarios', archivo: 'historia/escenarios.yaml', esquema: () => esquemaEscenariosHistoricos() },
    { tipo:'historia.indicadores',archivo:'historia/indicadores.yaml',esquema:()=>esquemaIndicadoresHistoricos() },
    { tipo:'historia.asunciones',archivo:'historia/asunciones.yaml',esquema:()=>esquemaAsunciones() },
    { tipo:'historia.gabinetes', archivo:'historia/gabinetes.yaml', esquema:()=>esquemaGabinetes() },
    { tipo:'historia.ambientacion', archivo:'historia/ambientacion.yaml', esquema:()=>esquemaAmbientacion() },
  ],
  acciones: ACCIONES_TERRITORIOS,
  tiposEfecto: TIPOS_EFECTO_TERRITORIOS,
  estadoInicial: () => ({}),
  procesos:[{id:'historia.territorios',fase:'calendario',frecuencia:{tipo:'diaria'},ejecutar:vencerGobernadores},{id:'historia.provincializacion',fase:'calendario',frecuencia:{tipo:'diaria'},ejecutar:provincializar},{id:'historia.episodios',fase:'cierre',frecuencia:{tipo:'diaria'},ejecutar:episodioHistorico}],
};
