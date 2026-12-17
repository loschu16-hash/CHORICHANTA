/**
 * Saved games as files (Etapa 12E, D-091). Two per game: `x.json` with the game
 * and `x.ficha.json` with what the start screen shows, so that listing does not
 * read every game. No Electron here: it is tested with plain Node.
 */
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Readable, and never two games in one file: Windows does not tell «Juan» from «juan». */
export function archivoDe(id) {
  const legible = id.normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50).toLowerCase();
  return `partida-${legible}-${createHash('sha256').update(id).digest('hex').slice(0, 10)}`;
}

/** Whole or not at all: if the power goes off halfway, the previous file is still there. */
async function escribirEntero(ruta, texto) {
  const temporal = `${ruta}.tmp`;
  await writeFile(temporal, texto, 'utf8');
  await rename(temporal, ruta);
}

const siFalta = (valor) => (err) => {
  if (err.code === 'ENOENT') return valor;
  throw err;
};

export class Partidas {
  #carpeta;
  /** One write at a time: two saves of the same game must not mix. */
  #turno = Promise.resolve();
  constructor(carpeta) { this.#carpeta = carpeta; }
  #en(hacer) {
    const r = this.#turno.then(hacer);
    this.#turno = r.catch(() => {});
    return r;
  }
  #ruta(id, fin) { return join(this.#carpeta, `${archivoDe(id)}${fin}`); }

  async listar() {
    const fichas = [];
    for (const f of (await readdir(this.#carpeta).catch(siFalta([]))).filter((x) => x.endsWith('.ficha.json'))) {
      // A damaged file does not hide the others.
      try { fichas.push(JSON.parse(await readFile(join(this.#carpeta, f), 'utf8'))); } catch { /* skipped */ }
    }
    return fichas.sort((a, b) => b.guardada - a.guardada);
  }
  leer(id) { return readFile(this.#ruta(id, '.json'), 'utf8').catch(siFalta(null)); }
  escribir(ficha, texto) {
    return this.#en(async () => {
      await mkdir(this.#carpeta, { recursive: true });
      await escribirEntero(this.#ruta(ficha.id, '.json'), texto);
      await escribirEntero(this.#ruta(ficha.id, '.ficha.json'), JSON.stringify(ficha));
    });
  }
  borrar(id) {
    return this.#en(async () => {
      await rm(this.#ruta(id, '.ficha.json'), { force: true });
      await rm(this.#ruta(id, '.json'), { force: true });
    });
  }
}

/** What the game asks for at `/partidas`; null if it asks for something else. */
export async function atenderPartidas(partidas, pedido) {
  const url = new URL(pedido.url);
  if (url.pathname !== '/partidas') return null;
  const id = url.searchParams.get('id');
  const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
  try {
    if (pedido.method === 'GET' && id === null) return json(await partidas.listar());
    if (pedido.method === 'GET') {
      const texto = await partidas.leer(id);
      return texto === null ? json(null, 404) : new Response(texto, { headers: { 'content-type': 'application/json' } });
    }
    if (pedido.method === 'POST') {
      const { ficha, texto } = await pedido.json();
      if (typeof ficha?.id !== 'string' || typeof texto !== 'string') return json('Falta la partida', 400);
      await partidas.escribir(ficha, texto);
      return json(true);
    }
    if (pedido.method === 'DELETE' && id !== null) {
      await partidas.borrar(id);
      return json(true);
    }
    return json('No se entiende el pedido', 400);
  } catch (err) {
    return json(String(err?.message ?? err), 500);
  }
}
