import {anioHistorico,historicoDe,provinciaHistoricaDisponible} from '../../core/regimen';
import type {GameState} from '../../core/state';
export type CategoriaTerritorial='provincia'|'capital_federal'|'estado_separado'|'territorio_nacional'|'frontera'|'fuera_jurisdiccion';
const nacionales=new Set(['chaco','formosa','misiones','la_pampa','neuquen','rio_negro','chubut','santa_cruz','tierra_del_fuego']);
/** Jurisdictional status on today's outline. For actual historical boundaries use IGN atlas. */
export function categoriaTerritorial(estado:GameState,hoy:number,id:string):CategoriaTerritorial{
 const h=historicoDe(estado);if(!h)return 'provincia';
 const y=anioHistorico(estado,hoy);
 if(id==='buenos_aires'&&h.ambito==='confederacion'&&y<1862)return 'estado_separado';
 if(id==='caba')return y>=1880?'capital_federal':'fuera_jurisdiccion';
 if(provinciaHistoricaDisponible(estado,hoy,id))return 'provincia';
 if(nacionales.has(id))return y>=1884?'territorio_nacional':'frontera';
 return 'fuera_jurisdiccion';
}
export function mapaHistoricoDe(anio:number):{corte:number;nombre:string}{
 if(anio<1852)return {corte:1825,nombre:'Provincias Unidas y espacios bajo dominio indígena (1825, referencia anterior)'};
 if(anio<1884)return {corte:1852,nombre:'Confederación y Estado de Buenos Aires (1852, referencia anterior a la organización territorial)'};
 if(anio<1943)return {corte:1884,nombre:'Organización de los territorios nacionales (1884)'};
 if(anio<1955)return {corte:1943,nombre:'República Argentina (1943)'};
 return {corte:1943,nombre:'República Argentina (1943, referencia anterior a la provincialización de 1951–1955)'};
}
