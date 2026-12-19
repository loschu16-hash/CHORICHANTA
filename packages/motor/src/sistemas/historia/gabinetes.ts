import {z} from 'zod';
import type {Scenario} from '../../core/state';
import type {ContentBundle} from '../../core/system';
import type {DatosEjecutivo} from '../ejecutivo/modelo';
import type {DatosActores} from '../actores/modelo';
import type {Gobernante} from './index';
import {MINISTRO_HISTORICO} from '../comun/gobierno';

export const esquemaGabinetes=()=>z.object({
 fuentes:z.array(z.string().url()).min(1),
 gabinetes:z.record(z.string(),z.record(z.string(),z.string().min(1).nullable()))
}).strict();
type Catalogo=z.infer<ReturnType<typeof esquemaGabinetes>>;
const nombres:Record<string,string>={agricultura:'Agricultura',marina:'Marina',obras_publicas:'Obras Públicas',educacion:'Educación',ciencia:'Ciencia y Tecnología',desarrollo_social:'Desarrollo Social',planificacion:'Planificación Federal',trabajo:'Trabajo',bienestar_social:'Bienestar Social'};

export function ambientarGabinete(s:Scenario,c:ContentBundle,g:Gobernante):void{
 const catalogo=c['historia.gabinetes'] as Catalogo|undefined;
 const data=catalogo?.gabinetes[g.id]??{};
 const e=structuredClone(s.datos.ejecutivo as DatosEjecutivo);
 s.datos.ejecutivo=e;
 const a=structuredClone(s.datos.actores as DatosActores);
 s.datos.actores=a;
 const y=Number(g.desde.slice(0,4));
 const local=g.ambito==='buenos_aires'||g.ambito==='estado_buenos_aires';
 const disponible=(id:string)=>local?['economia','defensa','interior','relaciones_exteriores'].includes(id):y<1898?['economia','defensa','interior','justicia','relaciones_exteriores'].includes(id):id==='capital_humano'?y>=2023:id==='salud'?y>=1949:id==='seguridad'?y>=2010:true;
 const anteriores=[...a.personajes];
 const ministerios=e.ministerios.filter(m=>disponible(m.id));
 for(const id of Object.keys(data))if(id!=='jefatura'&&!ministerios.some(m=>m.id===id))ministerios.push({id,nombre:nombres[id]??id,titular:null});
 // An actual ministry, not a fictional post from 2027. Keep undocumented slots explicitly simulated.
 const roles=new Set([...ministerios.map(m=>'ministro:'+m.id),...(y>=1995?['jefe_gabinete']:[])]);
 a.personajes=a.personajes.map(p=>({...p,cargos:p.cargos.filter(r=>r!=='jefe_gabinete'&&!r.startsWith('ministro:')||roles.has(r))}));
 const asignar=(id:string,rol:string,titular:string|null):string|null=>{
   if(!Object.hasOwn(data,id))return titular;
   const nombre=data[id];
   const base=anteriores.find(p=>p.id===titular)??anteriores.find(p=>p.id==='lucas_bergman');
   if(titular)a.personajes=a.personajes.map(p=>p.id===titular?{...p,cargos:p.cargos.filter(r=>r!==rol)}:p);
   if(!nombre||!base)return null;
   const nuevo=MINISTRO_HISTORICO+id+'_'+g.id;
   const {faccion:_,...plantilla}=base;
   a.personajes.push({...plantilla,id:nuevo,nombre,partido:null,cargos:[rol],descripcion:'Titular histórico documentado durante este gobierno. Edad, trayectoria política y comportamiento son simulados.'});
   return nuevo;
 };
 e.ministerios=ministerios.map(m=>({...m,titular:asignar(m.id,'ministro:'+m.id,m.titular)}));
 e.jefatura_de_gabinete={...e.jefatura_de_gabinete,titular:y>=1995?asignar('jefatura','jefe_gabinete',e.jefatura_de_gabinete.titular):null};
}
