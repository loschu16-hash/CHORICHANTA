/** Messages between the interface and the engine's worker. */
import type { InformeVista, LibroVista, EscenaVotacion, OrdenVista, ReciboVista, EnsayoVista, ArchivoPartida, AnioVista, Propuesta, BalanceVista, DiarioVista, EleccionesVista, JusticiaVista, MundoVista, Catalogo, Congreso, EconomiaVista, Examen, Hecho, Integrante, ModoVista, Params, PresupuestoVista, ProvinciaVista, ProyectoDetalle, Resumen, SociedadVista } from '@chorichanta/vista';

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
  | { tipo: 'modos' }
  | { tipo: 'historia'; anio: number }
  | { tipo: 'nueva'; semilla: string; historico?: string; modo?: string; personaje?: string; ajustes?: Record<string, string>; dificultad?: string }
  | { tipo: 'cargar'; id: string }
  | { tipo: 'guardar'; nombre: string }
  | { tipo: 'borrar'; id: string }
  | { tipo: 'salir' }
  | { tipo: 'velocidad'; velocidad: Velocidad }
  | { tipo: 'un_dia' }
  /** Whether the clock stops to show the votes. */
  | { tipo: 'escenas'; ver: boolean }
  | { tipo: 'decidir'; decision: string; opcion: string }
  | { tipo: 'catalogo' }
  | { tipo: 'examinar'; accion: string; params: Params }
  /** What it would change, worked out on a copy of the game. */
  | { tipo: 'ensayar'; accion: string; params: Params }
  /** `aceptarRiesgo`: the player saw that it is not clearly legal, and does it anyway. */
  | { tipo: 'actuar'; accion: string; params: Params; aceptarRiesgo: boolean; /** The same one twice is done once (D-118). */ clave?: string }
  | { tipo: 'gabinete' }
  | { tipo: 'congreso' }
  | { tipo: 'proyecto'; id: string }
  | { tipo: 'provincias' }
  | { tipo: 'economia' }
  | { tipo: 'presupuesto' }
  | { tipo: 'sociedad' }
  | { tipo: 'diario' }
  | { tipo: 'justicia' }
  | { tipo: 'mundo' }
  | { tipo: 'elecciones' }
  | { tipo: 'archivo_partida'; busqueda: string; pagina: number }
  | { tipo: 'balance' }
  | { tipo: 'informes' }
  | { tipo: 'libro' };

export type Aviso =
  | { tipo: 'partidas'; partidas: FichaPartida[] }
  | { tipo: 'modos'; modos: ModoVista[] }
  | { tipo: 'historia'; historia: AnioVista }
  /** A game starts: whatever was shown before no longer applies. */
  | { tipo: 'empieza'; resumen: Resumen; advertencias: string[] }
  | { tipo: 'termina' }
  | { tipo: 'cuadro'; resumen: Resumen; hechos: Hecho[]; velocidad: Velocidad; pausa: string | null; /** Votes of the day, to be watched (D-120). */ votaciones?: EscenaVotacion[] }
  | { tipo: 'guardada'; nombre: string }
  | { tipo: 'catalogo'; catalogo: Catalogo; propuestas: Propuesta[]; ordenes: OrdenVista[] }
  | { tipo: 'glosario'; glosario: Record<string, { nombre: string; explica: string }> }
  | { tipo: 'examen'; examen: Examen }
  | { tipo: 'ensayo'; accion: string; ensayo: EnsayoVista }
  | { tipo: 'hecha'; nombre: string; recibo: ReciboVista | null }
  | { tipo: 'gabinete'; gabinete: Integrante[] }
  | { tipo: 'congreso'; congreso: Congreso }
  | { tipo: 'proyecto'; proyecto: ProyectoDetalle }
  | { tipo: 'provincias'; provincias: ProvinciaVista[] }
  | { tipo: 'economia'; economia: EconomiaVista }
  | { tipo: 'presupuesto'; presupuesto: PresupuestoVista }
  | { tipo: 'sociedad'; sociedad: SociedadVista }
  | { tipo: 'diario'; diario: DiarioVista }
  | { tipo: 'justicia'; justicia: JusticiaVista }
  | { tipo: 'mundo'; mundo: MundoVista }
  | { tipo: 'elecciones'; elecciones: EleccionesVista }
  | { tipo: 'archivo_partida'; archivo: ArchivoPartida }
  | { tipo: 'balance'; balance: BalanceVista | null }
  | { tipo: 'informes'; informes: InformeVista[] }
  | { tipo: 'libro'; libro: LibroVista }
  | { tipo: 'error'; mensaje: string };
