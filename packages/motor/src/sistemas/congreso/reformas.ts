import {EFECTOS_REFORMA,EFECTOS_REFORMA_IDS,type EfectoReforma} from '../../core/constitucion-vigente';
import {toYMD} from '../../core/calendar';
import {z} from 'zod';
import type {ActionDef} from '../../core/actions';
import {EffectError} from '../../core/effects';
import {dictaduraVigente, historicoDe, anioHistorico, poderSupremo} from '../../core/regimen';
import type {ProcessContext, ProcessDef, SystemDef} from '../../core/system';
import {legislar,motivosParaLegislar,type Proyecto} from './legislativo';
import type {EstadoCongreso} from './index';
import type {EstadoElecciones} from '../elecciones';
import {dhondt} from '../comun/electoral';

export const ARTICULOS_COMUNES=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33];
/** One dictated without a Convention by whoever held all the power says so (D-116). */
export interface Reforma {
 deFacto?:true;
 proyecto:string; articulo:number; texto:string; motivo:string; declarada:number;
 eleccion:number; convencion:number; estado:'convocada'|'elegida'|'aprobada'|'rechazada';
 delegados?:Record<string,number>; votos?:{si:number;no:number}; aprobada?:number; efecto?:EfectoReforma;
}
export const esquemaReformas=()=>z.object({estado:z.string(),dias_eleccion:z.number().int().min(1),dias_convencion:z.number().int().min(1),convencionales:z.number().int().min(1)}).strict().refine(d=>d.dias_convencion>d.dias_eleccion,'La Convención se reúne después de elegirla');
export type DatosReformas=z.infer<ReturnType<typeof esquemaReformas>>;
type Params={articulo:number;texto:string;motivo:string;efecto?:EfectoReforma};
const ley=(p:Params)=>({titulo:'Declaración de necesidad de reforma del artículo '+p.articulo,clave:'reforma_articulo_'+p.articulo,materias:['reforma_constitucional'],orientacion:{institucional:20},camara:'diputados' as const});
const CAUSA={tipo:'proceso' as const,id:'congreso.convencion'};
export const ACCION_REFORMA:ActionDef<Params>={
 id:'congreso.proponer_reforma',sistema:'congreso',nombre:'Proponer una reforma constitucional',
 descripcion:'CN art. 30: escribí el nuevo texto de un artículo. Primero ambas Cámaras deben declarar la necesidad con dos tercios de todos sus miembros. Luego una Convención simulada decide. Elegí además una consecuencia reglada si corresponde al artículo. Si se aprueba, cambia la simulación; el texto libre se conserva íntegro.',
 roles:['presidente','diputado:*','senador:*'],
 parametros:z.object({articulo:z.number().int().min(1).max(129),texto:z.string().trim().min(20).max(4000),motivo:z.string().trim().min(5).max(1000),efecto:z.enum(EFECTOS_REFORMA_IDS).optional()}).strict(),
 disponible(ctx,actor,p){
  if(p.efecto&&EFECTOS_REFORMA[p.efecto].articulo!==p.articulo)return ['La consecuencia elegida no corresponde al artículo.'];
  if(dictaduraVigente(ctx.estado,ctx.hoy))return ['No existe Congreso habilitado para declarar la necesidad de reforma.'];
  if(historicoDe(ctx.estado)&&anioHistorico(ctx.estado,ctx.hoy)<1994&&!ARTICULOS_COMUNES.includes(p.articulo))return ['La numeración de este artículo pertenece al texto de 1994; en esta etapa solo están disponibles los artículos históricos comunes.'];
  const c=ctx.estado.congreso as EstadoCongreso;
  if(c.reformas?.some(x=>x.articulo===p.articulo&&(x.estado==='convocada'||x.estado==='elegida')))return ['Hay una Convención pendiente para este artículo.'];
  return motivosParaLegislar(ctx,ley(p),toYMD(ctx.hoy).y,actor);
 },
 encuadre:()=>({instrumento:'ley',materias:['reforma_constitucional']}),
 ejecutar(ctx,actor,p){return legislar(ctx,actor,'congreso.proponer_reforma',p,ley(p)).map(e=>({...e,fundamentacion:(p.texto+'\n\nFundamentos: '+p.motivo).slice(0,2000)}));}
};
export function declararReforma(ctx:ProcessContext<EstadoCongreso>,p:Proyecto){
 const x=p.partes[0]!.params as Params, d=ctx.contenido<DatosReformas>('congreso.reformas');
 p.etapa='resuelto';p.plazoPromulgacion=null;p.insistencia=false;
 const r:Reforma={proyecto:p.id,articulo:x.articulo,texto:x.texto,motivo:x.motivo,declarada:ctx.hoy,eleccion:ctx.hoy+d.dias_eleccion,convencion:ctx.hoy+d.dias_convencion,estado:'convocada',...(x.efecto?{efecto:x.efecto}:{})};
 (ctx.propio.reformas??=[]).push(r);
 ctx.aplicar([{op:'hecho',tipo:'reforma_declarada',etiquetas:[p.id],actores:[p.autor],datos:{titulo:p.titulo,articulo:x.articulo,convencion:r.convencion},importancia:5}],CAUSA);
}
/** A simplified election of convention delegates, using current electoral preferences.
 * Delegate votes reflect actual positions in the two recorded floor votes; no automatic constitutional amendment. */
export const PROCESO_REFORMA:ProcessDef<EstadoCongreso>={
 id:'congreso.convencion',fase:'instituciones',frecuencia:{tipo:'diaria'},ejecutar(ctx){
 if(dictaduraVigente(ctx.estado,ctx.hoy))return;
 for(const r of ctx.propio.reformas??[]){
  const p=ctx.propio.proyectos[r.proyecto];if(!p)continue;
  if(r.estado==='convocada'&&ctx.hoy>=r.eleccion){
   const base=(ctx.estado.elecciones as EstadoElecciones).base;
   const votos:Record<string,number>={};
   for(const v of Object.values(base))for(const [partido,n] of Object.entries(v))votos[partido]=(votos[partido]??0)+n;
   r.delegados=dhondt(votos,ctx.contenido<DatosReformas>('congreso.reformas').convencionales,0,0);r.estado='elegida';
   ctx.aplicar([{op:'hecho',tipo:'convencion_elegida',etiquetas:[p.id],actores:[],datos:{titulo:'Elección de convencionales (simulada)',delegados:r.delegados},importancia:4}],CAUSA);
  }
  if(r.estado==='elegida'&&ctx.hoy>=r.convencion){
   let si=0,no=0;
   for(const [partido,n] of Object.entries(r.delegados??{})){
    let favor=0,total=0;
    for(const v of p.votaciones.filter(v=>v.instancia==='recinto'))for(const [bloque,x] of Object.entries(v.porBloque))if(ctx.propio.bloques[bloque]?.partido===partido){favor+=x[0];total+=x[0]+x[1]+x[2]+x[3];}
    const afirmativos=total?Math.round(n*favor/total):0;si+=afirmativos;no+=n-afirmativos;
   }
   r.votos={si,no};r.estado=2*si>si+no?'aprobada':'rechazada';
   if(r.estado==='aprobada')r.aprobada=ctx.hoy;
   ctx.aplicar([{op:'hecho',tipo:'convencion_resuelta',etiquetas:[p.id,r.estado],actores:[],datos:{titulo:'Reforma constitucional '+r.estado,articulo:r.articulo,si,no,...(r.estado==='aprobada'&&r.efecto?{efecto:EFECTOS_REFORMA[r.efecto].nombre}:{})},importancia:5}],CAUSA);
  }
 }
 }};

/** An institutional act changes the Constitution the day it is signed (D-116). */
export const EFECTO_DICTAR_REFORMA:NonNullable<SystemDef<EstadoCongreso>['tiposEfecto']>[number]={
 op:'dictar_reforma',
 esquema:()=>z.object({op:z.literal('dictar_reforma'),articulo:z.number().int(),texto:z.string(),motivo:z.string(),efecto:z.enum(EFECTOS_REFORMA_IDS).optional()}).strict(),
 verificar(_e,rt){if(!poderSupremo(rt.state,rt.today))throw new EffectError('dictar_reforma: hay instituciones en funciones');},
 aplicar(e,_causa,rt){
  const c=rt.state.congreso as EstadoCongreso;
  (c.reformas??=[]).push({proyecto:rt.nextId('acta'),articulo:e.articulo as number,texto:e.texto as string,motivo:e.motivo as string,declarada:rt.today,eleccion:rt.today,convencion:rt.today,estado:'aprobada',aprobada:rt.today,deFacto:true,...(e.efecto?{efecto:e.efecto as EfectoReforma}:{})});
 }
};
