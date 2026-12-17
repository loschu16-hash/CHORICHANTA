/** Where games are kept (D-004): IndexedDB here, files in the desktop version, memory in the tests. */
import type { FichaPartida } from './protocolo';

export interface Almacen {
  listar(): Promise<FichaPartida[]>;
  leer(id: string): Promise<string | null>;
  escribir(ficha: FichaPartida, texto: string): Promise<void>;
  borrar(id: string): Promise<void>;
}

export class AlmacenMemoria implements Almacen {
  private readonly datos = new Map<string, { ficha: FichaPartida; texto: string }>();
  async listar(): Promise<FichaPartida[]> {
    return [...this.datos.values()].map((x) => x.ficha).sort((a, b) => b.guardada - a.guardada);
  }
  async leer(id: string): Promise<string | null> {
    return this.datos.get(id)?.texto ?? null;
  }
  async escribir(ficha: FichaPartida, texto: string): Promise<void> {
    this.datos.set(ficha.id, { ficha, texto });
  }
  async borrar(id: string): Promise<void> {
    this.datos.delete(id);
  }
}

const pedido = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((ok, mal) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });

/** The list and the texts are kept apart, so that listing does not read every game. */
export class AlmacenIndexedDB implements Almacen {
  private base: Promise<IDBDatabase> | null = null;

  private abrir(): Promise<IDBDatabase> {
    if (!this.base) {
      const r = indexedDB.open('chorichanta', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('fichas', { keyPath: 'id' });
        r.result.createObjectStore('textos');
      };
      this.base = pedido(r);
      // A failed opening must not be remembered: the next attempt tries again.
      this.base.catch(() => (this.base = null));
    }
    return this.base;
  }

  async listar(): Promise<FichaPartida[]> {
    const t = (await this.abrir()).transaction('fichas');
    return (await pedido(t.objectStore('fichas').getAll() as IDBRequest<FichaPartida[]>)).sort((a, b) => b.guardada - a.guardada);
  }
  async leer(id: string): Promise<string | null> {
    const t = (await this.abrir()).transaction('textos');
    return ((await pedido(t.objectStore('textos').get(id))) as string | undefined) ?? null;
  }
  private async cambiar(hacer: (t: IDBTransaction) => void): Promise<void> {
    const t = (await this.abrir()).transaction(['fichas', 'textos'], 'readwrite');
    const fin = new Promise<void>((ok, mal) => {
      t.oncomplete = () => ok();
      t.onerror = t.onabort = () => mal(t.error);
    });
    hacer(t);
    await fin;
  }
  escribir(ficha: FichaPartida, texto: string): Promise<void> {
    return this.cambiar((t) => {
      t.objectStore('fichas').put(ficha);
      t.objectStore('textos').put(texto, ficha.id);
    });
  }
  borrar(id: string): Promise<void> {
    return this.cambiar((t) => {
      t.objectStore('fichas').delete(id);
      t.objectStore('textos').delete(id);
    });
  }
}
