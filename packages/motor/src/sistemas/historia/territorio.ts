import {anioHistorico,historicoDe,provinciaHistoricaDisponible,gobiernoLocalHistorico} from '../../core/regimen';
import type {GameState} from '../../core/state';
export type CategoriaTerritorial='provincia'|'provincia_autonoma'|'jurisdiccion_propia'|'capital_federal'|'estado_separado'|'territorio_nacional'|'frontera'|'fuera_jurisdiccion';
const nacionales=new Set(['chaco','formosa','misiones','la_pampa','neuquen','rio_negro','chubut','santa_cruz','tierra_del_fuego']);
/** Jurisdictional status on today's outline. For actual historical boundaries use IGN atlas. */
export function categoriaTerritorial(estado:GameState,hoy:number,id:string):CategoriaTerritorial{
 const h=historicoDe(estado);if(!h)return 'provincia';
 const y=anioHistorico(estado,hoy);
 if(id==='buenos_aires'&&h.ambito==='confederacion'&&!provinciaHistoricaDisponible(estado,hoy,id))return 'estado_separado';
 if(id==='buenos_aires'&&gobiernoLocalHistorico(estado))return 'jurisdiccion_propia';
 if(id==='caba')return provinciaHistoricaDisponible(estado,hoy,id)?'capital_federal':'fuera_jurisdiccion';
 if(provinciaHistoricaDisponible(estado,hoy,id))return gobiernoLocalHistorico(estado)?'provincia_autonoma':'provincia';
 if(nacionales.has(id))return y>=1884?'territorio_nacional':'frontera';
 return 'fuera_jurisdiccion';
}
export function mapaHistoricoDe(anio:number):{corte:number;nombre:string}{
 if(anio<1852)return {corte:1825,nombre:'Provincias Unidas del Río de la Plata (1825–1852)'};
 if(anio<1884)return {corte:1852,nombre:'Confederación y Estado de Buenos Aires (1852–1861; referencia para 1862–1883)'};
 if(anio<1943)return {corte:1884,nombre:'República Argentina (1884–1943)'};
 if(anio<1955)return {corte:1943,nombre:'República Argentina (1943–1954)'};
 if(anio<1990)return {corte:1955,nombre:'República Argentina (1955–1990)'};
 return {corte:0,nombre:'República Argentina · jurisdicciones contemporáneas'};
}
