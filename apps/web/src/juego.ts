/** The interface's side of the worker: the last notice of each kind, as React state. */
import { useEffect, useReducer, useRef } from 'react';
import type { Hecho, Resumen } from '@chorichanta/vista';
import type { Aviso, FichaPartida, Pedido, Velocidad } from './motor/protocolo';

/** Facts kept on screen; the whole history stays in the engine. */
export const MAX_HECHOS = 400;

export interface EstadoJuego {
  partidas: FichaPartida[] | null;
  resumen: Resumen | null;
  hechos: Hecho[];
  velocidad: Velocidad;
  pausa: string | null;
  mensaje: { texto: string; error: boolean } | null;
}
export const INICIAL: EstadoJuego = { partidas: null, resumen: null, hechos: [], velocidad: 0, pausa: null, mensaje: null };

export function reducir(e: EstadoJuego, a: Aviso | { tipo: 'cerrar_mensaje' }): EstadoJuego {
  switch (a.tipo) {
    case 'partidas':
      return { ...e, partidas: a.partidas };
    case 'empieza':
      return { ...INICIAL, partidas: e.partidas, resumen: a.resumen, mensaje: a.advertencias.length ? { texto: a.advertencias.join(' '), error: false } : null };
    case 'termina':
      return { ...INICIAL, partidas: e.partidas };
    case 'cuadro':
      return {
        ...e, resumen: a.resumen, velocidad: a.velocidad,
        hechos: a.hechos.length ? [...[...a.hechos].reverse(), ...e.hechos].slice(0, MAX_HECHOS) : e.hechos,
        pausa: a.pausa,
      };
    case 'guardada':
      return { ...e, mensaje: { texto: `Se guardó "${a.nombre}"`, error: false } };
    case 'error':
      return { ...e, mensaje: { texto: a.mensaje, error: true } };
    case 'cerrar_mensaje':
      return { ...e, mensaje: null };
  }
}

export function useJuego() {
  const [estado, despachar] = useReducer(reducir, INICIAL);
  const worker = useRef<Worker | null>(null);
  useEffect(() => {
    const w = new Worker(new URL('./motor/worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Aviso>) => despachar(e.data);
    w.onerror = (e) => despachar({ tipo: 'error', mensaje: `El motor del juego se detuvo: ${e.message}` });
    worker.current = w;
    w.postMessage({ tipo: 'listar' } satisfies Pedido);
    return () => w.terminate();
  }, []);
  // Good news goes away by itself; errors wait to be read.
  const { mensaje } = estado;
  useEffect(() => {
    if (!mensaje || mensaje.error) return;
    const t = setTimeout(() => despachar({ tipo: 'cerrar_mensaje' }), 6000);
    return () => clearTimeout(t);
  }, [mensaje]);
  return {
    estado,
    pedir: (p: Pedido) => worker.current?.postMessage(p),
    cerrarMensaje: () => despachar({ tipo: 'cerrar_mensaje' }),
  };
}
export type Pedir = (p: Pedido) => void;
