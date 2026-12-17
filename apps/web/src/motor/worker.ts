/** The engine's thread (D-001): the screen never waits for a day to be simulated. */
import contenido from 'virtual:contenido';
import { sistemasDelJuego } from '@chorichanta/motor';
import { AlmacenArchivos, AlmacenIndexedDB } from './almacen';
import { Mesa } from './mesa';
import type { Aviso, Pedido } from './protocolo';

const hilo = globalThis as unknown as { postMessage(a: Aviso): void; onmessage: ((e: MessageEvent<Pedido>) => void) | null };

const mesa = new Mesa(
  { sistemas: sistemasDelJuego(), contenido: contenido.bundle, hashContenido: contenido.hash },
  {
    almacen: location.protocol === 'chorichanta:' ? new AlmacenArchivos() : new AlmacenIndexedDB(),
    avisar: (a) => hilo.postMessage(a),
    esperar: (ms, hacer) => {
      const t = setTimeout(hacer, ms);
      return () => clearTimeout(t);
    },
    ahora: () => Date.now(),
  },
);
hilo.onmessage = (e) => void mesa.recibir(e.data);
