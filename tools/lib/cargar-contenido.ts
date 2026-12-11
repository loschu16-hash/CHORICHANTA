/**
 * Loads content/ (YAML) according to the content types the systems declare,
 * validates it with the same registries the simulation uses, and reports
 * problems with the file they come from.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { buildRegistries, validateContent, type ContentBundle, type ContentProblem, type SystemDef } from '@chorichanta/motor';
import { parse, YAMLParseError } from 'yaml';

export interface ResultadoCarga {
  /** Raw bundle, ready for SimulationConfig.contenido. */
  bundle: ContentBundle;
  hash: string;
  archivos: string[];
  problemas: ContentProblem[];
  /** YAML files under content/ that no system reads. */
  sinUso: string[];
}

const esYaml = (f: string): boolean => f.endsWith('.yaml') || f.endsWith('.yml');
const posix = (p: string): string => p.split(sep).join('/');

async function listarYaml(dir: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (d: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(d, e.name);
      if (e.isDirectory()) await walk(full);
      else if (esYaml(e.name)) out.push(full);
    }
  };
  await walk(dir);
  return out;
}

async function leerYaml(raiz: string, archivo: string): Promise<{ data?: unknown; problema?: ContentProblem }> {
  const rel = posix(relative(raiz, archivo));
  let text: string;
  try {
    text = await readFile(archivo, 'utf8');
  } catch (err) {
    // A missing file is reported once, by validateContent ("falta este contenido").
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
    return { problema: { tipo: '', archivo: rel, ruta: [], mensaje: 'no se pudo leer el archivo' } };
  }
  try {
    return { data: parse(text) };
  } catch (err) {
    const pos = err instanceof YAMLParseError && err.linePos ? ` (línea ${err.linePos[0].line})` : '';
    return { problema: { tipo: '', archivo: rel, ruta: [], mensaje: `YAML inválido${pos}: ${(err as Error).message.split('\n')[0]}` } };
  }
}

export async function cargarContenido(raiz: string, sistemas: SystemDef<any>[]): Promise<ResultadoCarga> {
  const reg = buildRegistries(sistemas);
  const bundle: ContentBundle = {};
  const problemas: ContentProblem[] = [];
  const usados = new Set<string>();
  /** For directory types: which file each merged array item came from. */
  const origenes = new Map<string, string[]>();
  /** Single-file types whose file was already reported as unreadable. */
  const yaReportados = new Set<string>();

  for (const def of reg.contentDefs) {
    if (def.archivo.endsWith('/')) {
      const archivos = await listarYaml(join(raiz, def.archivo));
      const items: unknown[] = [];
      const origen: string[] = [];
      for (const a of archivos) {
        usados.add(a);
        const { data, problema } = await leerYaml(raiz, a);
        if (problema) {
          problemas.push({ ...problema, tipo: def.tipo });
          continue;
        }
        const lista = Array.isArray(data) ? data : [data];
        for (const item of lista) {
          items.push(item);
          origen.push(posix(relative(raiz, a)));
        }
      }
      if (archivos.length > 0 || !def.opcional) bundle[def.tipo] = items;
      origenes.set(def.tipo, origen);
    } else {
      const archivo = join(raiz, def.archivo);
      usados.add(archivo);
      const { data, problema } = await leerYaml(raiz, archivo);
      if (problema) {
        // A file that exists but cannot be read or parsed is an error even if optional.
        problemas.push({ ...problema, tipo: def.tipo });
        yaReportados.add(def.tipo);
        continue;
      }
      if (data !== undefined) bundle[def.tipo] = data;
    }
  }

  const { problemas: deValidacion } = validateContent(bundle, reg);
  for (const p of deValidacion) {
    if (yaReportados.has(p.tipo) && p.ruta.length === 0) continue; // same file, already reported
    const origen = origenes.get(p.tipo);
    const indice = p.ruta[0];
    if (origen && typeof indice === 'number' && origen[indice]) {
      problemas.push({ ...p, archivo: origen[indice] as string, ruta: p.ruta.slice(1) });
    } else problemas.push(p);
  }

  const todos = await listarYaml(raiz);
  const sinUso = todos.filter((a) => !usados.has(a)).map((a) => posix(relative(raiz, a)));
  const hash = createHash('sha256').update(JSON.stringify(bundle)).digest('hex').slice(0, 16);

  return { bundle, hash, archivos: [...usados].map((a) => posix(relative(raiz, a))).sort(), problemas, sinUso };
}
