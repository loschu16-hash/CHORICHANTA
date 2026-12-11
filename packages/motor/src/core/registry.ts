/**
 * Builds the registries declared by a set of systems (variables, factors,
 * effect types, content schemas) and validates content against them. Used by
 * the simulation and by the content tool, so both apply the same rules.
 */
import { z } from 'zod';
import type { EffectTypeDef } from './effects';
import { buildSchemaHelpers, type SchemaHelpers } from './schemas';
import type { ContentBundle, ContentDef, SystemDef } from './system';
import { FactorRegistry, VariableRegistry } from './variables';

export const RESERVED_IDS = new Set(['meta', 'nucleo', 'agenda']);

export interface Registries {
  variables: VariableRegistry;
  factors: FactorRegistry;
  effectTypes: Map<string, EffectTypeDef>;
  helpers: SchemaHelpers;
  contentDefs: (ContentDef & { sistema: string })[];
  /** Systems sorted so that dependencies come first. */
  ordered: SystemDef<any>[];
}

export function orderSystems(systems: readonly SystemDef<any>[]): SystemDef<any>[] {
  const byId = new Map<string, SystemDef<any>>();
  for (const s of systems) {
    if (RESERVED_IDS.has(s.id)) throw new Error(`Id de sistema reservado: "${s.id}"`);
    if (byId.has(s.id)) throw new Error(`Sistema registrado dos veces: "${s.id}"`);
    byId.set(s.id, s);
  }
  const out: SystemDef<any>[] = [];
  const state = new Map<string, 'visitando' | 'listo'>();
  const visit = (s: SystemDef<any>, trail: string[]): void => {
    const st = state.get(s.id);
    if (st === 'listo') return;
    if (st === 'visitando') throw new Error(`Dependencia circular entre sistemas: ${[...trail, s.id].join(' → ')}`);
    state.set(s.id, 'visitando');
    for (const dep of s.dependeDe ?? []) {
      const d = byId.get(dep);
      if (!d) throw new Error(`El sistema "${s.id}" depende de "${dep}", que no está registrado`);
      visit(d, [...trail, s.id]);
    }
    state.set(s.id, 'listo');
    out.push(s);
  };
  for (const s of systems) visit(s, []);
  return out;
}

/** Base schema of a scenario (the `indice.yaml` of its folder plus `datos`). */
export function scenarioSchema(h: SchemaHelpers) {
  return z
    .object({
      id: h.id,
      nombre: z.string().min(1),
      descripcion: z.string().optional(),
      fecha_inicio: h.fechaISO,
      semilla: z.string().optional(),
      parametros: z.record(z.string(), z.unknown()).default({}),
      actores: z
        .array(
          z
            .object({
              id: z.string().min(1),
              nombre: z.string().min(1),
              tipo: z.enum(['persona', 'institucion']),
              roles: z.array(z.string().min(1)),
              controlador: z.enum(['jugador', 'ia']),
            })
            .strict(),
        )
        .default([]),
      datos: z.record(z.string(), z.unknown()).default({}),
    })
    .strict();
}

/** Content type owned by the engine itself: scenarios (one folder each). */
export function coreContentDefs(): (ContentDef & { sistema: string })[] {
  return [
    {
      sistema: 'nucleo',
      tipo: 'nucleo.escenarios',
      archivo: 'escenarios/',
      carpetas: true,
      esquema: (h) =>
        z
          .array(scenarioSchema(h))
          .superRefine((list, ctx) => {
            const seen = new Set<string>();
            for (const s of list) {
              if (seen.has(s.id)) ctx.addIssue({ code: 'custom', message: `escenario repetido: "${s.id}"` });
              seen.add(s.id);
            }
          }),
    },
  ];
}

export function buildRegistries(systems: readonly SystemDef<any>[]): Registries {
  const ordered = orderSystems(systems);
  const variables = new VariableRegistry();
  const factors = new FactorRegistry();
  const effectTypes = new Map<string, EffectTypeDef>();
  const customEffects = new Map<string, z.ZodType>();

  variables.register({
    ruta: 'nucleo.flags.*',
    tipo: 'libre',
    dueno: 'nucleo',
    escribible: true,
    descripcion: 'Marcas de contenido (eventos, cadenas narrativas)',
  });

  for (const s of ordered) {
    for (const v of s.variables ?? []) {
      if (v.ruta.split('.')[0] !== s.id) {
        throw new Error(`El sistema "${s.id}" declara la variable "${v.ruta}" fuera de su porción del estado`);
      }
      variables.register({ ...v, dueno: s.id });
    }
    for (const f of s.factores ?? []) factors.register({ ...f, dueno: s.id });
  }

  const helpers = buildSchemaHelpers({ variables, factors, customEffects });

  for (const s of ordered) {
    for (const t of s.tiposEfecto ?? []) {
      if (effectTypes.has(t.op)) throw new Error(`Tipo de efecto registrado dos veces: "${t.op}"`);
      effectTypes.set(t.op, { op: t.op, dueno: s.id, verificar: t.verificar, aplicar: t.aplicar });
      customEffects.set(t.op, t.esquema(helpers));
    }
  }

  const contentDefs = [...coreContentDefs()];
  for (const s of ordered) {
    for (const c of s.contenido ?? []) {
      if (!c.tipo.startsWith(`${s.id}.`)) {
        throw new Error(`El tipo de contenido "${c.tipo}" debe empezar con "${s.id}."`);
      }
      contentDefs.push({ ...c, sistema: s.id });
    }
  }

  return { variables, factors, effectTypes, helpers, contentDefs, ordered };
}

export interface ContentProblem {
  tipo: string;
  archivo: string;
  ruta: (string | number)[];
  mensaje: string;
}

export class ContentValidationError extends Error {
  constructor(readonly problemas: ContentProblem[]) {
    super(
      `Contenido inválido (${problemas.length} problema${problemas.length === 1 ? '' : 's'}):\n` +
        problemas.map((p) => `  - [${p.archivo}] ${p.ruta.join('.') || '(raíz)'}: ${p.mensaje}`).join('\n'),
    );
  }
}

const issuePath = (path: PropertyKey[]): (string | number)[] => path.map((p) => (typeof p === 'symbol' ? String(p) : p));

/**
 * Validates the per-system data of an already well-formed scenario
 * (`escenario.datos[sistema]`) and replaces it with the normalized result.
 */
function validateScenarioData(escenario: { datos: Record<string, unknown> }, reg: Registries, prefijo: (string | number)[]): ContentProblem[] {
  const problemas: ContentProblem[] = [];
  const conDatos = new Set<string>();
  for (const s of reg.ordered) {
    if (!s.esquemaEscenario) continue;
    conDatos.add(s.id);
    const r = s.esquemaEscenario(reg.helpers).safeParse(escenario.datos[s.id]);
    if (r.success) {
      if (r.data !== undefined) escenario.datos[s.id] = r.data;
    } else {
      for (const issue of r.error.issues) {
        const mensaje = escenario.datos[s.id] === undefined ? `faltan los datos del sistema "${s.id}" (${s.id}.yaml)` : issue.message;
        problemas.push({ tipo: 'nucleo.escenarios', archivo: 'escenarios/', ruta: [...prefijo, 'datos', s.id, ...issuePath(issue.path)], mensaje });
      }
    }
  }
  for (const clave of Object.keys(escenario.datos)) {
    if (!conDatos.has(clave)) {
      problemas.push({ tipo: 'nucleo.escenarios', archivo: 'escenarios/', ruta: [...prefijo, 'datos', clave], mensaje: `ningún sistema lee datos de escenario llamados "${clave}"` });
    }
  }
  return problemas;
}

/** Validates a single scenario object (core fields and per-system data). */
export function validateScenario(raw: unknown, reg: Registries): { escenario?: unknown; problemas: ContentProblem[] } {
  const r = scenarioSchema(reg.helpers).safeParse(raw);
  if (!r.success) {
    return {
      problemas: r.error.issues.map((i) => ({ tipo: 'nucleo.escenarios', archivo: 'escenarios/', ruta: issuePath(i.path), mensaje: i.message })),
    };
  }
  const problemas = validateScenarioData(r.data, reg, []);
  return problemas.length > 0 ? { problemas } : { escenario: r.data, problemas };
}

/** Validates (and normalizes, applying schema defaults) a content bundle. */
export function validateContent(bundle: ContentBundle, reg: Registries): { contenido: ContentBundle; problemas: ContentProblem[] } {
  const contenido: ContentBundle = {};
  const problemas: ContentProblem[] = [];
  for (const def of reg.contentDefs) {
    const raw = bundle[def.tipo];
    if (raw === undefined) {
      if (!def.opcional) problemas.push({ tipo: def.tipo, archivo: def.archivo, ruta: [], mensaje: 'falta este contenido' });
      continue;
    }
    const result = def.esquema(reg.helpers).safeParse(raw);
    if (result.success) {
      contenido[def.tipo] = result.data;
      if (def.tipo === 'nucleo.escenarios') {
        (result.data as { datos: Record<string, unknown> }[]).forEach((esc, i) => problemas.push(...validateScenarioData(esc, reg, [i])));
      }
    } else {
      for (const issue of result.error.issues) {
        problemas.push({
          tipo: def.tipo,
          archivo: def.archivo,
          ruta: issue.path.map((p) => (typeof p === 'symbol' ? String(p) : p)),
          mensaje: issue.message,
        });
      }
    }
  }
  return { contenido, problemas };
}
