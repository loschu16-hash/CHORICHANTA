import {z} from 'zod';
import type {ContentBundle} from '../../core/system';
export const esquemaIndicadoresHistoricos=()=>z.object({
  fuentes:z.array(z.object({id:z.string(),nombre:z.string(),edicion:z.string(),url:z.url()}).strict()),
  datos:z.array(z.object({anio:z.number().int().min(1835).max(2100),indicador:z.enum(['pbi_real','ipc_dic']),valor:z.number(),fuente:z.string()}).strict()),
}).strict().superRefine((c,ctx)=>{
  const ids=new Set(c.fuentes.map(f=>f.id)), vistos=new Set<string>();
  for(const d of c.datos){
    if(!ids.has(d.fuente))ctx.addIssue({code:'custom',message:'Fuente estadística desconocida: '+d.fuente});
    const clave=d.anio+':'+d.indicador;
    if(vistos.has(clave))ctx.addIssue({code:'custom',message:'Indicador histórico duplicado: '+clave});
    vistos.add(clave);
  }
});
export type IndicadorHistorico=z.infer<ReturnType<typeof esquemaIndicadoresHistoricos>>['datos'][number];
export function indicadoresHistoricos(contenido:ContentBundle,anio:number){
  const c=contenido['historia.indicadores'] as z.infer<ReturnType<typeof esquemaIndicadoresHistoricos>>|undefined;
  if(!c)return [];
  return c.datos.filter(d=>d.anio===anio).map(d=>({...d,nombre:d.indicador==='pbi_real'?'Variación anual del PBI real':'Inflación interanual de diciembre',referencia:c.fuentes.find(f=>f.id===d.fuente)!}));
}
