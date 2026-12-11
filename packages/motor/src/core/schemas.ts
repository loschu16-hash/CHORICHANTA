/**
 * Zod schemas for effects and conditions written in content (D-011). They are
 * built against the live registries so that content touching an unknown or
 * read-only variable fails at load time with a clear message.
 */
import { z } from 'zod';
import { parseISO } from './calendar';
import { conditionPaths, type Condition } from './conditions';
import { BUILTIN_OPS, type Effect } from './effects';
import type { FactorRegistry, VariableRegistry } from './variables';

export interface SchemaRegistries {
  variables: VariableRegistry;
  factors: FactorRegistry;
  /** Schemas of effect types registered by systems, by op. */
  customEffects: Map<string, z.ZodType>;
}

export interface SchemaHelpers {
  efecto: z.ZodType<Effect>;
  efectos: z.ZodType<Effect[]>;
  condicion: z.ZodType<Condition>;
  /** 'YYYY-MM-DD' that is a real date. */
  fechaISO: z.ZodType<string>;
  /** Identifier: lowercase letters, digits and underscores. */
  id: z.ZodType<string>;
}

const scalar = z.union([z.number(), z.string(), z.boolean(), z.null()]);
const valueRef = z.object({ var: z.string() }).strict();
const comparable = z.union([scalar, valueRef]);
const oneOrMany = z.union([z.number().int(), z.array(z.number().int()).min(1)]);

export function buildSchemaHelpers(reg: SchemaRegistries): SchemaHelpers {
  const fechaISO = z.string().refine((s) => {
    try {
      parseISO(s);
      return true;
    } catch {
      return false;
    }
  }, 'fecha inválida (se espera AAAA-MM-DD)');

  const id = z.string().regex(/^[a-z0-9_]+$/, 'id inválido: solo minúsculas, números y guion bajo');

  // ---- Conditions (structure) -------------------------------------------
  const condShape: z.ZodType<Condition> = z.lazy(() =>
    z.union([
      z.object({ todas: z.array(condShape).min(1) }).strict(),
      z.object({ alguna: z.array(condShape).min(1) }).strict(),
      z.object({ no: condShape }).strict(),
      z.object({ siempre: z.boolean() }).strict(),
      z.object({ flag: z.string() }).strict(),
      z.object({ azar: z.number().min(0).max(1) }).strict(),
      z
        .object({
          var: z.string(),
          mayor: comparable.optional(),
          mayor_igual: comparable.optional(),
          menor: comparable.optional(),
          menor_igual: comparable.optional(),
          igual: comparable.optional(),
          distinto: comparable.optional(),
        })
        .strict()
        .refine(
          (c) => ['mayor', 'mayor_igual', 'menor', 'menor_igual', 'igual', 'distinto'].some((k) => k in c),
          'la condición sobre una variable necesita un comparador',
        ),
      z
        .object({
          historial: z
            .object({
              tipo: z.string().optional(),
              etiqueta: z.string().optional(),
              actor: z.string().optional(),
              ultimos_dias: z.number().int().positive().optional(),
              minimo: z.number().int().min(0).optional(),
              maximo: z.number().int().min(0).optional(),
            })
            .strict(),
        })
        .strict(),
      z
        .object({
          fecha: z
            .object({
              mes: oneOrMany.optional(),
              dia: oneOrMany.optional(),
              dia_semana: oneOrMany.optional(),
              desde: fechaISO.optional(),
              hasta: fechaISO.optional(),
            })
            .strict(),
        })
        .strict(),
      z
        .object({
          contar: z
            .object({
              en: z.string(),
              donde: condShape,
              minimo: z.number().int().min(0).optional(),
              maximo: z.number().int().min(0).optional(),
            })
            .strict(),
        })
        .strict(),
    ]),
  ) as z.ZodType<Condition>;

  const condicion = condShape.superRefine((cond, ctx) => {
    for (const path of conditionPaths(cond)) {
      if (path.startsWith('nucleo.flags.')) continue;
      if (!reg.variables.find(path)) {
        ctx.addIssue({ code: 'custom', message: `la condición lee una variable no registrada: "${path}"` });
      }
    }
  }) as z.ZodType<Condition>;

  // ---- Effects (structure) ----------------------------------------------
  const builtins: z.ZodType[] = [];
  const effShape: z.ZodType<Effect> = z.lazy(() => {
    if (builtins.length === 0) {
      builtins.push(
        z.object({ op: z.literal('fijar'), ruta: z.string(), valor: scalar }).strict(),
        z.object({ op: z.literal('sumar'), ruta: z.string(), valor: z.number() }).strict(),
        z.object({ op: z.literal('multiplicar'), ruta: z.string(), valor: z.number() }).strict(),
        z
          .object({
            op: z.literal('agendar'),
            en_dias: z.number().int().min(1),
            efectos: z.array(effShape).optional(),
            evento: z.string().optional(),
            senal: z.object({ nombre: z.string(), datos: z.unknown().optional() }).strict().optional(),
          })
          .strict()
          .refine((e) => e.efectos || e.evento || e.senal, 'agendar necesita efectos, evento o señal'),
        z
          .object({
            op: z.literal('modificador'),
            id: z.string(),
            clave: z.string(),
            valor: z.number(),
            dias: z.number().int().min(1).optional(),
          })
          .strict(),
        z.object({ op: z.literal('quitar_modificador'), id: z.string() }).strict(),
        z
          .object({
            op: z.literal('hecho'),
            tipo: z.string(),
            etiquetas: z.array(z.string()).optional(),
            actores: z.array(z.string()).optional(),
            datos: z.record(z.string(), z.unknown()).optional(),
            importancia: z.number().min(0).optional(),
          })
          .strict(),
        z.object({ op: z.literal('senal'), nombre: z.string(), datos: z.unknown().optional() }).strict(),
        z
          .object({
            op: z.literal('roles'),
            actor: z.string(),
            agregar: z.array(z.string()).optional(),
            quitar: z.array(z.string()).optional(),
          })
          .strict(),
        z
          .object({
            op: z.literal('decision'),
            actor: z.string(),
            tipo: z.string(),
            titulo: z.string(),
            descripcion: z.string().optional(),
            opciones: z
              .array(
                z
                  .object({
                    id: z.string(),
                    texto: z.string(),
                    efectos: z.array(effShape),
                    aportes: z.record(z.string(), z.number().min(-1).max(1)).optional(),
                  })
                  .strict(),
              )
              .min(1),
            vence_en_dias: z.number().int().min(1).optional(),
            por_defecto: z.string().optional(),
          })
          .strict(),
      );
    }
    const custom = [...reg.customEffects.values()];
    return z.union([...builtins, ...custom] as unknown as [z.ZodType, z.ZodType, ...z.ZodType[]]);
  }) as z.ZodType<Effect>;

  const efecto = effShape.superRefine((eff, ctx) => {
    for (const problem of effectProblems(eff, reg)) ctx.addIssue({ code: 'custom', message: problem });
  }) as z.ZodType<Effect>;

  return { efecto, efectos: z.array(efecto), condicion, fechaISO, id };
}

/** Semantic checks of an (already well-formed) effect tree. */
export function effectProblems(effect: Effect, reg: SchemaRegistries): string[] {
  const out: string[] = [];
  const walk = (e: Effect): void => {
    if (!BUILTIN_OPS.has(e.op)) {
      if (!reg.customEffects.has(e.op)) out.push(`tipo de efecto desconocido: "${e.op}"`);
      return;
    }
    if (e.op === 'fijar' || e.op === 'sumar' || e.op === 'multiplicar') {
      const path = e.ruta as string;
      const def = reg.variables.find(path);
      if (!def) out.push(`la variable "${path}" no está registrada`);
      else if (!def.escribible) out.push(`la variable "${path}" solo la modifica su sistema dueño (${def.dueno})`);
      else if (e.op !== 'fijar' && def.tipo !== 'numero') out.push(`"${e.op}" requiere una variable numérica: "${path}"`);
    } else if (e.op === 'modificador') {
      if (!reg.factors.has(e.clave as string)) out.push(`factor no registrado: "${String(e.clave)}"`);
    } else if (e.op === 'agendar') {
      for (const inner of (e.efectos as Effect[] | undefined) ?? []) walk(inner);
    } else if (e.op === 'decision') {
      const opciones = e.opciones as { id: string; efectos: Effect[] }[];
      const ids = new Set(opciones.map((o) => o.id));
      if (ids.size !== opciones.length) out.push('la decisión tiene opciones con id repetido');
      if (e.por_defecto !== undefined && !ids.has(e.por_defecto as string)) {
        out.push(`la opción por defecto "${String(e.por_defecto)}" no existe`);
      }
      for (const o of opciones) o.efectos.forEach(walk);
    }
  };
  walk(effect);
  return out;
}
