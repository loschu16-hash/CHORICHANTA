import type {GameState} from './state';

/** Structured, explicit effects attached to the freely written amendment. No NLP guesses. */
export const EFECTOS_REFORMA = {
 mandato_cuatro:{articulo:90, nombre:'Mandatos futuros de cuatro años'},
 mandato_seis:{articulo:90, nombre:'Mandatos futuros de seis años'},
 sin_reeleccion:{articulo:90,nombre:'Prohibir la reelección consecutiva'},
 una_reeleccion:{articulo:90,nombre:'Permitir una reelección consecutiva'},
 edad_treinta:{articulo:89,nombre:'Edad mínima presidencial: 30 años'},
 edad_treinta_cinco:{articulo:89,nombre:'Edad mínima presidencial: 35 años'},
 balotaje_mayoria:{articulo:97,nombre:'Exigir mayoría absoluta para ganar en primera vuelta'},
 balotaje_original:{articulo:97,nombre:'Restablecer el sistema de 45 % o 40 % con 10 puntos de diferencia'},
 veto_cinco:{articulo:80,nombre:'Plazo de promulgación y veto: cinco días hábiles'},
 veto_quince:{articulo:80,nombre:'Plazo de promulgación y veto: quince días hábiles'},
 veto_diez:{articulo:80,nombre:'Restablecer plazo de diez días hábiles'},
 insistencia_total:{articulo:83,nombre:'Insistencia: dos tercios de todos los miembros'},
 insistencia_emitidos:{articulo:83,nombre:'Insistencia: dos tercios de votos emitidos'},
 sin_dnu:{articulo:99,nombre:'Eliminar los decretos de necesidad y urgencia'},
 con_dnu:{articulo:99,nombre:'Restablecer los DNU con los controles ordinarios'},
} as const;
export type EfectoReforma=keyof typeof EFECTOS_REFORMA;
export const EFECTOS_REFORMA_IDS=Object.keys(EFECTOS_REFORMA) as [EfectoReforma,...EfectoReforma[]];
const grupos:Record<string,readonly EfectoReforma[]>={
 mandato:['mandato_cuatro','mandato_seis'],
 reeleccion:['sin_reeleccion','una_reeleccion'],
 edad:['edad_treinta','edad_treinta_cinco'],
 balotaje:['balotaje_mayoria','balotaje_original'],
 plazo:['veto_cinco','veto_quince','veto_diez'],
 insistencia:['insistencia_total','insistencia_emitidos'],
 dnu:['sin_dnu','con_dnu']
};
export function efectoVigente(estado:GameState,grupo:keyof typeof grupos):EfectoReforma|undefined{
 const reformas=(estado.congreso as {reformas?:{estado:string;efecto?:EfectoReforma;aprobada?:number}[]}|undefined)?.reformas??[];
 return [...reformas].reverse().filter(r=>r.estado==='aprobada'&&r.efecto&&grupos[grupo]?.includes(r.efecto)).sort((a,b)=>(b.aprobada??0)-(a.aprobada??0)).at(0)?.efecto;
}
export const plazoVeto=(estado:GameState)=>({veto_cinco:5,veto_quince:15,veto_diez:10}[efectoVigente(estado,'plazo') as 'veto_cinco'|'veto_quince'|'veto_diez']??10);
export const mayoriaInsistencia=(estado:GameState)=>efectoVigente(estado,'insistencia')==='insistencia_total'?'dos_tercios_total' as const:'dos_tercios' as const;
export const periodoReformado=(estado:GameState):4|6|undefined=>{const e=efectoVigente(estado,'mandato');return e==='mandato_cuatro'?4:e==='mandato_seis'?6:undefined;};
