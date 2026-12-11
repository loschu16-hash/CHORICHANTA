/**
 * Sistema `exterior` (Etapa 2: estructura). Real countries and international
 * organizations (content/exterior), with fictional heads of government and the
 * starting relation set by the scenario (D-012). Diplomacy, trade and global
 * markets arrive in Etapa 8.
 */
import { z } from 'zod';
import type { ContentBundle, SystemDef } from '../../core/system';
import { esquemaIdeologia, type Ideologia } from '../comun/ideologia';

function esquemaCatalogo(h: { id: z.ZodType<string> }) {
  return z
    .object({
      fuentes: z.record(z.string(), z.string()),
      entidades: z
        .array(
          z
            .object({
              id: h.id,
              nombre: z.string().min(1),
              tipo: z.enum(['pais', 'organismo']),
              region: z.string().min(1),
              /** Blocs and forums it belongs to (Mercosur, G20, BRICS, OTAN, OCDE, UE...). */
              bloques: z.array(z.string()).default([]),
              limitrofe: z.boolean().default(false),
              verificar: z.string().optional(),
            })
            .strict(),
        )
        .min(1),
    })
    .strict();
}
export type CatalogoExterior = z.infer<ReturnType<typeof esquemaCatalogo>>;

function esquemaDatosEscenario() {
  return z
    .object({
      entidades: z.record(
        z.string(),
        z
          .object({
            relacion: z.number().min(-100).max(100),
            /** Fictional head of government or of the organization. */
            conduccion: z.object({ nombre: z.string().min(1), cargo: z.string().min(1), ideologia: esquemaIdeologia.optional() }).strict(),
          })
          .strict(),
      ),
    })
    .strict();
}
type DatosEscenarioExterior = z.infer<ReturnType<typeof esquemaDatosEscenario>>;

export interface EntidadExterior {
  /** −100 (hostility) .. 100 (strategic partnership). */
  relacion: number;
  conduccion: { nombre: string; cargo: string; ideologia: Ideologia | null };
}

export interface EstadoExterior {
  entidades: Record<string, EntidadExterior>;
}

export const sistemaExterior: SystemDef<EstadoExterior> = {
  id: 'exterior',
  version: 1,
  contenido: [{ tipo: 'exterior.catalogo', archivo: 'exterior/catalogo.yaml', esquema: esquemaCatalogo }],
  esquemaEscenario: () => esquemaDatosEscenario(),
  variables: [
    { ruta: 'exterior.entidades.*.relacion', tipo: 'numero', escribible: true, min: -100, max: 100, descripcion: 'Relación con la Argentina' },
  ],
  servicio: (contenido: ContentBundle) => contenido['exterior.catalogo'] as CatalogoExterior,

  estadoInicial({ escenario, contenido }) {
    const catalogo = contenido['exterior.catalogo'] as CatalogoExterior;
    const datos = escenario.datos.exterior as DatosEscenarioExterior | undefined;
    const estado: EstadoExterior = { entidades: {} };
    if (!datos) return estado;
    const ids = new Set(catalogo.entidades.map((e) => e.id));
    for (const [id, e] of Object.entries(datos.entidades)) {
      if (!ids.has(id)) throw new Error(`exterior.yaml: entidad inexistente en el catálogo: "${id}"`);
      estado.entidades[id] = { relacion: e.relacion, conduccion: { ...e.conduccion, ideologia: e.conduccion.ideologia ?? null } };
    }
    const faltan = [...ids].filter((id) => !estado.entidades[id]);
    if (faltan.length > 0) throw new Error(`exterior.yaml: faltan datos de ${faltan.join(', ')}`);
    return estado;
  },
};
