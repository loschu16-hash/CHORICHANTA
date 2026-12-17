/** Only for Vite's configuration (runs in Node, never in the browser). */
import { sistemasDelJuego } from '@chorichanta/motor';
import { cargarContenido, type ResultadoCarga } from '../../../../tools/lib/cargar-contenido';

export const leerContenido = (raiz: string): Promise<ResultadoCarga> => cargarContenido(raiz, sistemasDelJuego());
