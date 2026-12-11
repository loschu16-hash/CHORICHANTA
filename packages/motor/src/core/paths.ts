/**
 * Dotted-path access into the plain-object game state.
 * Paths look like `economia.reservasBrutas` or `provincias.cordoba.alineamiento`.
 */

const cache = new Map<string, readonly string[]>();

export function splitPath(path: string): readonly string[] {
  let parts = cache.get(path);
  if (!parts) {
    if (path.length === 0) throw new Error('Ruta vacía');
    parts = path.split('.');
    if (parts.some((p) => p.length === 0)) throw new Error(`Ruta mal formada: "${path}"`);
    cache.set(path, parts);
  }
  return parts;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Reads a path; returns undefined if any segment is missing. */
export function getPath(root: unknown, path: string): unknown {
  let cur: unknown = root;
  for (const part of splitPath(path)) {
    if (!isObject(cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

export function hasPath(root: unknown, path: string): boolean {
  const parts = splitPath(path);
  let cur: unknown = root;
  for (const part of parts) {
    if (!isObject(cur) || !(part in cur)) return false;
    cur = cur[part];
  }
  return true;
}

/**
 * Writes a path. Every parent must already exist (no silent creation of
 * structure); only the final key may be new.
 */
export function setPath(root: unknown, path: string, value: unknown): void {
  const parts = splitPath(path);
  let cur: unknown = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i] as string;
    if (!isObject(cur) || !isObject(cur[part])) {
      throw new Error(`No existe la ruta "${parts.slice(0, i + 1).join('.')}" (al escribir "${path}")`);
    }
    cur = cur[part];
  }
  if (!isObject(cur)) throw new Error(`No se puede escribir "${path}"`);
  cur[parts[parts.length - 1] as string] = value;
}

/** Pattern match where `*` matches exactly one segment. */
export function matchesPattern(pattern: string, path: string): boolean {
  const p = splitPath(pattern);
  const q = splitPath(path);
  if (p.length !== q.length) return false;
  for (let i = 0; i < p.length; i++) {
    if (p[i] !== '*' && p[i] !== q[i]) return false;
  }
  return true;
}
