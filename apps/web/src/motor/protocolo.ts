/** Messages between the interface and the engine's worker. */
import type { Hecho, Resumen } from '@chorichanta/vista';

/** Days per second of each speed; 0 is paused. */
export const VELOCIDADES = [0, 1, 4, 15] as const;
export type Velocidad = 0 | 1 | 2 | 3;

export interface FichaPartida {
  id: string;
  nombre: string;
  /** Date inside the game. */
  fecha: string;
  /** When it was saved (ms). */
  guardada: number;
}

export type Pedido =
  | { tipo: 'listar' }
  | { tipo: 'nueva'; semilla: string }
  | { tipo: 'cargar'; id: string }
  | { tipo: 'guardar'; nombre: string }
  | { tipo: 'borrar'; id: string }
  | { tipo: 'salir' }
  | { tipo: 'velocidad'; velocidad: Velocidad }
  | { tipo: 'un_dia' }
  | { tipo: 'decidir'; decision: string; opcion: string };

export type Aviso =
  | { tipo: 'partidas'; partidas: FichaPartida[] }
  /** A game starts: whatever was shown before no longer applies. */
  | { tipo: 'empieza'; resumen: Resumen; advertencias: string[] }
  | { tipo: 'termina' }
  | { tipo: 'cuadro'; resumen: Resumen; hechos: Hecho[]; velocidad: Velocidad; pausa: string | null }
  | { tipo: 'guardada'; nombre: string }
  | { tipo: 'error'; mensaje: string };
