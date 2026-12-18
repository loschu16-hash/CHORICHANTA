import {repartirEnteros,historicoDe,type EstadoPoblacion,type EstadoEconomia,type Simulation} from '@chorichanta/motor';
import {fechaAR} from './fechas';

export interface PoblacionVista {
  total: number;
  fecha: string;
  referenciaHistorica: boolean;
  grupos: {id:string;nombre:string;personas:number;porcentaje:number}[];
  detalleMedios: {nombre:string;personas:number;porcentaje:number}[];
}
/**
 * Estimación diaria del modelo: la pobreza incluye indigencia, por lo que se
 * resta para no contar dos veces. Los no pobres conservan la proporción relativa
 * de los estratos censales del escenario. No modifica el motor ni sus encuestas.
 */
export function poblacionActual(sim:Simulation): PoblacionVista|null {
  const p=sim.state.poblacion as EstadoPoblacion, e=sim.state.economia as EstadoEconomia;
  const cantidades:Record<string,number>={};
  for(const j of Object.values(p.jurisdicciones))for(const [id,v] of Object.entries(j.estratos)) cantidades[id]=(cantidades[id]??0)+v.personas;
  const total=Object.values(cantidades).reduce((a,b)=>a+b,0);
  if(!total)return null;
  const indigencia=Math.min(e.social.pobreza,e.social.indigencia)/100;
  const pobreza=e.social.pobreza/100-indigencia;
  const noPobres=1-indigencia-pobreza;
  const baseNoPobres=(cantidades.vulnerable??0)+(cantidades.media??0)+(cantidades.acomodada??0);
  if(!baseNoPobres)return null;
  const n=repartirEnteros(total,{indigencia,pobreza,vulnerable:noPobres*(cantidades.vulnerable??0)/baseNoPobres,media:noPobres*(cantidades.media??0)/baseNoPobres,acomodada:noPobres*(cantidades.acomodada??0)/baseNoPobres});
  const grupo=(id:string,nombre:string,personas:number)=>({id,nombre,personas,porcentaje:personas/total*100});
  return {total,fecha:fechaAR(sim,sim.today),referenciaHistorica:!!historicoDe(sim.state),grupos:[
    grupo('indigencia','En situación de indigencia',n.indigencia!),
    grupo('pobreza','Pobreza no indigente',n.pobreza!),
    grupo('medios','Ingresos medios',n.vulnerable!+n.media!),
    grupo('altos','Ingresos altos',n.acomodada!),
  ],detalleMedios:[grupo('vulnerable','No pobres vulnerables',n.vulnerable!),grupo('media','Ingresos medios consolidados',n.media!)]};
}
