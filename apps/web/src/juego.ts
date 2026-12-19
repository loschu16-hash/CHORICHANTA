/** The interface's side of the worker: the last notice of each kind, as React state. */
import { useEffect, useReducer, useRef } from 'react';
import { quiereEscenas } from './recordado';
import type { InformeVista, LibroVista, EscenaVotacion, OrdenVista, ReciboVista, EnsayoVista, ArchivoPartida, AnioVista, Propuesta, BalanceVista, DiarioVista, EleccionesVista, JusticiaVista, MundoVista, Catalogo, Congreso, EconomiaVista, Examen, Hecho, Integrante, ModoVista, PresupuestoVista, ProvinciaVista, ProyectoDetalle, Resumen, SociedadVista } from '@chorichanta/vista';
import type { Aviso, FichaPartida, Pedido, Velocidad } from './motor/protocolo';

/** Facts kept on screen; the whole history stays in the engine. */
export const MAX_HECHOS = 400;

export interface EstadoJuego {
  partidas: FichaPartida[] | null;
  modos: ModoVista[] | null;
  historia: AnioVista | null;
  propuestas: Propuesta[];
  ordenes: OrdenVista[];
  glosario: Record<string, { nombre: string; explica: string }>;
  /** What was just confirmed: it stays until it is closed or something else is confirmed (D-118). */
  recibo: ReciboVista | null;
  /** Votes waiting to be watched, the oldest first (D-120). */
  votaciones: EscenaVotacion[];
  resumen: Resumen | null;
  hechos: Hecho[];
  velocidad: Velocidad;
  pausa: string | null;
  mensaje: { texto: string; error: boolean } | null;
  catalogo: Catalogo | null;
  examen: Examen | null;
  ensayo: { accion: string; datos: EnsayoVista } | null;
  gabinete: Integrante[] | null;
  congreso: Congreso | null;
  proyecto: ProyectoDetalle | null;
  provincias: ProvinciaVista[] | null;
  economia: EconomiaVista | null;
  presupuesto: PresupuestoVista | null;
  sociedad: SociedadVista | null;
  diario: DiarioVista | null;
  justicia: JusticiaVista | null;
  mundo: MundoVista | null;
  elecciones: EleccionesVista | null;
  balance: BalanceVista | null;
  archivo: ArchivoPartida | null;
  informes: InformeVista[];
  libro: LibroVista | null;
  /** Grows every time something may have changed: what depends on the game is asked again. */
  cuadros: number;
  /** Actions done so far in this session. */
  hechas: number;
}
export const INICIAL: EstadoJuego = { partidas: null, modos: null, historia: null, propuestas: [], ordenes: [], glosario: {}, recibo: null, votaciones: [], informes: [], libro: null, resumen: null, hechos: [], velocidad: 0, pausa: null, mensaje: null, catalogo: null, examen: null, ensayo: null, gabinete: null, congreso: null, proyecto: null, provincias: null, economia: null, presupuesto: null, sociedad: null, diario: null, justicia: null, mundo: null, elecciones: null, balance: null, archivo: null, cuadros: 0, hechas: 0 };

export function reducir(e: EstadoJuego, a: Aviso | { tipo: 'cerrar_mensaje' } | { tipo: 'cerrar_examen' } | { tipo: 'cerrar_recibo' } | { tipo: 'cerrar_votacion'; todas?: boolean }): EstadoJuego {
  switch (a.tipo) {
    case 'partidas':
      return { ...e, partidas: a.partidas };
    case 'modos':
      return { ...e, modos: a.modos };
    case 'historia':
      return { ...e, historia: a.historia };
    case 'empieza':
      return { ...INICIAL, glosario: e.glosario, partidas: e.partidas, modos: e.modos, historia: e.historia, resumen: a.resumen, mensaje: a.advertencias.length ? { texto: a.advertencias.join(' '), error: false } : null };
    case 'termina':
      return { ...INICIAL, glosario: e.glosario, partidas: e.partidas, modos: e.modos, historia: e.historia };
    case 'cuadro':
      return {
        ...e, resumen: a.resumen, velocidad: a.velocidad,
        hechos: a.hechos.length ? [...[...a.hechos].reverse(), ...e.hechos].slice(0, MAX_HECHOS) : e.hechos,
        pausa: a.pausa, cuadros: e.cuadros + 1, votaciones: a.votaciones ? [...e.votaciones, ...a.votaciones] : e.votaciones,
      };
    case 'guardada':
      return { ...e, mensaje: { texto: `Se guardó "${a.nombre}"`, error: false } };
    case 'error':
      return { ...e, mensaje: { texto: a.mensaje, error: true } };
    case 'catalogo':
      return { ...e, catalogo: a.catalogo, propuestas: a.propuestas, ordenes: a.ordenes };
    case 'glosario':
      return { ...e, glosario: a.glosario };
    case 'cerrar_votacion':
      return { ...e, votaciones: a.todas ? [] : e.votaciones.slice(1) };
    case 'cerrar_recibo':
      return { ...e, recibo: null };
    case 'examen':
      return { ...e, examen: a.examen };
    case 'ensayo':
      return { ...e, ensayo: { accion: a.accion, datos: a.ensayo } };
    case 'gabinete':
      return { ...e, gabinete: a.gabinete };
    case 'congreso':
      return { ...e, congreso: a.congreso };
    case 'provincias':
      return { ...e, provincias: a.provincias };
    case 'economia':
      return { ...e, economia: a.economia };
    case 'presupuesto':
      return { ...e, presupuesto: a.presupuesto };
    case 'sociedad':
      return { ...e, sociedad: a.sociedad };
    case 'diario':
      return { ...e, diario: a.diario };
    case 'justicia':
      return { ...e, justicia: a.justicia };
    case 'mundo':
      return { ...e, mundo: a.mundo };
    case 'elecciones':
      return { ...e, elecciones: a.elecciones };
    case 'archivo_partida':
      return {...e, archivo:a.archivo};
    case 'informes':
      return { ...e, informes: a.informes };
    case 'libro':
      return { ...e, libro: a.libro };
    case 'balance':
      return { ...e, balance: a.balance };
    case 'proyecto':
      return { ...e, proyecto: a.proyecto };
    case 'hecha':
      return { ...e, examen: null, hechas: e.hechas + 1, recibo: a.recibo, mensaje: a.recibo ? null : { texto: `Hecho: ${a.nombre.charAt(0).toLowerCase()}${a.nombre.slice(1)}`, error: false } };
    case 'cerrar_examen':
      return { ...e, examen: null, ensayo: null };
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
    w.postMessage({ tipo: 'modos' } satisfies Pedido);
    if (!quiereEscenas()) w.postMessage({ tipo: 'escenas', ver: false } satisfies Pedido);
    w.postMessage({ tipo: 'listar' } satisfies Pedido);
    // The desktop program calls this before closing its window: true once saved, false if it could not and the player was told.
    window.chorichantaCerrar = () =>
      new Promise((ok) => {
        w.addEventListener('message', (e: MessageEvent<Aviso>) => {
          if (e.data.tipo === 'termina') ok(true);
          if (e.data.tipo === 'error') ok(false);
        });
        w.postMessage({ tipo: 'salir' } satisfies Pedido);
      });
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
    cerrarExamen: () => despachar({ tipo: 'cerrar_examen' }),
    cerrarVotacion: (todas = false) => despachar({ tipo: 'cerrar_votacion', todas }),
    cerrarRecibo: () => despachar({ tipo: 'cerrar_recibo' }),
    cerrarMensaje: () => despachar({ tipo: 'cerrar_mensaje' }),
  };
}
export type Pedir = (p: Pedido) => void;
