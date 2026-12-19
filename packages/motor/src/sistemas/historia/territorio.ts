import { formatISO } from '../../core/calendar';
import { esTerritorioEl, JURISDICCIONES } from '../../core/jurisdicciones';
import { diaHistorico, gobiernoLocalHistorico, historicoDe, provinciaHistoricaDisponible } from '../../core/regimen';
import type { GameState } from '../../core/state';

export type CategoriaTerritorial = 'provincia' | 'provincia_autonoma' | 'jurisdiccion_propia' | 'capital_federal' | 'estado_separado' | 'territorio_nacional' | 'frontera' | 'fuera_jurisdiccion';

/** Jurisdictional status, from the same table the engine uses for seats, taxes and governors (D-112). */
export function categoriaTerritorial(estado: GameState, hoy: number, id: string): CategoriaTerritorial {
  const h = historicoDe(estado);
  if (!h) return 'provincia';
  const provincia = provinciaHistoricaDisponible(estado, hoy, id);
  // Until 1880 the city was the capital of the province of Buenos Aires.
  if (id === 'caba') return provincia ? 'capital_federal' : categoriaTerritorial(estado, hoy, 'buenos_aires');
  if (id === 'buenos_aires' && h.ambito === 'confederacion' && !provincia) return 'estado_separado';
  if (id === 'buenos_aires' && gobiernoLocalHistorico(estado)) return 'jurisdiccion_propia';
  if (provincia) return gobiernoLocalHistorico(estado) ? 'provincia_autonoma' : 'provincia';
  if (JURISDICCIONES[id]?.territorio) return esTerritorioEl(formatISO(diaHistorico(estado, hoy)), id) ? 'territorio_nacional' : 'frontera';
  return 'fuera_jurisdiccion';
}

/**
 * Which line of effective control to draw over the outline. Approximate, and drawn for this game from the atlas
 * of the IGN: beyond it lived peoples no government of Buenos Aires or of the Confederation ruled.
 */
export function fronteraDe(fecha: string): 'f1835' | 'f1852' | 'f1876' | 'f1879' | 'f1884' | null {
  return fecha < '1852-01-01' ? 'f1835' : fecha < '1876-01-01' ? 'f1852' : fecha < '1879-06-01' ? 'f1876' : fecha < '1884-10-16' ? 'f1879' : fecha < '1911-12-31' ? 'f1884' : null;
}

export function mapaHistoricoDe(anio: number): { corte: number; nombre: string } {
  if (anio < 1852) return { corte: 1825, nombre: 'Provincias Unidas del Río de la Plata (1825–1852)' };
  if (anio < 1884) return { corte: 1852, nombre: 'Confederación y Estado de Buenos Aires (1852–1861; referencia para 1862–1883)' };
  if (anio < 1943) return { corte: 1884, nombre: 'República Argentina (1884–1943)' };
  if (anio < 1955) return { corte: 1943, nombre: 'República Argentina (1943–1954)' };
  if (anio < 1990) return { corte: 1955, nombre: 'República Argentina (1955–1990)' };
  return { corte: 0, nombre: 'República Argentina · jurisdicciones contemporáneas' };
}
