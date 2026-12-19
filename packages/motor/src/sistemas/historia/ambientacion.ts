import { esProvinciaEl } from '../../core/jurisdicciones';
import { ambientarGabinete } from './gabinetes';
import { condicionesIniciales, informesHeredados } from './asuncion';
import { parteNacion, type CalibracionFiscal, type DatosCoparticipacion } from '../fiscal/modelo';
import { z } from 'zod';
import type { ContentBundle } from '../../core/system';
import type { Scenario } from '../../core/state';
import type { RegimenHistorico } from '../../core/regimen';
import { epocasDe, doctrinaDe, escenariosHistoricosDe, type Gobernante } from './index';
import type { DatosEconomia } from '../economia/modelo';
import type { DatosSectores } from '../sectores/modelo';
import type { DatosInstrumento } from '../fiscal/deuda';

const n = z.number();
const dia = n.int().min(1).max(364), pct = n.min(0).max(50), efecto = n.min(0).max(20);
export const esquemaAmbientacion = () => z.object({ estado:z.literal('a_calibrar'), respuestas:z.object({
  dias:z.object({produccion:dia,obras:dia,ingresos:dia,coyuntura:dia}).strict(), duracion:z.object({normal:dia,obras:dia,coyuntura:dia}).strict(),
  coyuntura:z.object({apoyo:pct,recorte:pct,alivio:n.min(0).max(1),confianza:efecto}).strict(), produccion:z.object({apoyo:pct,inversion:efecto,recorte:pct,confianza:efecto}).strict(),
  obras:z.object({apoyo:pct,inversion:efecto,recorte:pct,freno:efecto}).strict(), ingresos:z.object({apoyo:pct,consumo:efecto,recorte:pct,freno:efecto}).strict(),
}).strict(), perfiles:z.array(z.object({
  desde:z.number().int(), nombre:z.string(), inflacion:n.min(-5).max(100), tasa:n.min(0).max(1000), brecha:n.min(0).max(500), actividad:n.min(-30).max(30),
  desempleo:n.min(0).max(60), pobreza:n.min(0).max(100), confianza:n.min(0).max(100), riesgo:n.positive(), reservas:n.positive(),
  ingreso:n.positive(), gasto:n.positive(), deuda:n.nonnegative(), agro:n.min(0).max(.7), industria:n.min(0).max(.5), retenciones:n.min(0).max(100), aranceles:n.min(0).max(100), tema:z.string(),
}).strict()).min(1), coyunturas:z.array(z.object({anio:z.number().int(),nombre:z.string(),contexto:z.string(),factor:z.enum(['exportaciones','impulsoInversion','confianza','produccion','presionInflacionaria']),shock:z.number(),partida:z.string()}).strict()).default([]) }).strict().superRefine((d,c)=>{if(d.perfiles[0]?.desde!==1835 || d.perfiles.some((p,i)=>i>0 && p.desde<=d.perfiles[i-1]!.desde))c.addIssue({code:'custom',message:'Perfiles históricos deben comenzar en 1835 y estar ordenados'});});
type Catalogo = z.infer<ReturnType<typeof esquemaAmbientacion>>;
export type PerfilEpoca = Catalogo['perfiles'][number];
export const respuestasDe=(c:ContentBundle):Catalogo['respuestas']=>(c['historia.ambientacion'] as Catalogo).respuestas;
export const coyunturasDe=(c:ContentBundle):Catalogo['coyunturas']=>(c['historia.ambientacion'] as Catalogo).coyunturas;
export const perfilEpoca = (c:ContentBundle, y:number) => (c['historia.ambientacion'] as Catalogo).perfiles.filter(p=>p.desde<=y).at(-1)!;

export function monedaHistorica(fecha:string): string {
  if(fecha<'1881-11-05')return 'Monedas provinciales, pesos fuertes y papel moneda';
  if(fecha<'1970-01-01')return 'Peso moneda nacional (m$n)';
  if(fecha<'1983-06-01')return 'Peso ley 18.188 ($ ley)';
  if(fecha<'1985-06-15')return 'Peso argentino ($a)';
  if(fecha<'1992-01-01')return 'Austral (A)';
  return 'Peso argentino ($)';
}

export interface ContextoHistorico {
  perfil: string; tema: string; moneda: string; ideologia: string;
  instituciones: string[]; partidos: string[]; dirigentes: string[]; oposicion: string[];
  economia: string; social: string; internacional: string;
}
export function contextoHistorico(c:ContentBundle,g:Gobernante):ContextoHistorico {
  const y=Number(g.desde.slice(0,4)), p=perfilEpoca(c,y), e=epocasDe(c);
  const ficha=escenariosHistoricosDe(c).find(s=>s.gobernante===g.id);
  const d=doctrinaDe(c,g.id);
  const vigente=(x:{desde:number;hasta?:number|undefined})=>x.desde<=y&&(x.hasta===undefined||x.hasta>=y);
  return { perfil:p.nombre,tema:p.tema,moneda:monedaHistorica(g.desde),ideologia:g.ideologia.principal,
    instituciones:e.instituciones.filter(vigente).map(x=>x.nombre),partidos:e.partidos.filter(vigente).map(x=>x.nombre),
    dirigentes:[...new Set([g.nombre,...(ficha?.dirigentes??[]),...(ficha?.gobernadores??[])])],oposicion:ficha?.oposicion??g.ideologia.opositores??[],
    economia:ficha?.contexto_economico??d?.modelo_economico??p.tema,social:ficha?.contexto_social??g.ideologia.contexto??d?.base??'',
    internacional:ficha?.internacional??d?.internacional??'' };
}

/** Stable internal IDs keep the existing model working. Party labels are historical
 * where the archive has a match; the remaining slots are fictional political groups. */
export function ambientarEscenario(escenario:Scenario,c:ContentBundle,g:Gobernante,h:RegimenHistorico):void {
  const y=Number(g.desde.slice(0,4)), epoca=perfilEpoca(c,y);
  const datos=escenario.datos;
  const e=datos.economia as DatosEconomia;
  // What the term inherited (D-109) replaces the estimate of its era, figure by figure.
  const a=condicionesIniciales(c,g.id), pbiUSD=e.pbi_nominal_anual/e.cambio.oficial;
  const inflacion=a.inflacion?.mensual??epoca.inflacion, expectativa=a.inflacion?.expectativa??epoca.inflacion;
  const p={...epoca,inflacion,
    // The policy rate keeps the real rate the era profile assumed.
    tasa:a.inflacion?Math.max(0,epoca.tasa+12*(expectativa-epoca.inflacion)):epoca.tasa,
    reservas:a.reservasPBI?a.reservasPBI.valor/100*pbiUSD/e.reservas:epoca.reservas,
    deuda:a.deudaPBI?.valor??epoca.deuda,
    desempleo:a.social.desempleo?.valor??epoca.desempleo, pobreza:a.social.pobreza?.valor??epoca.pobreza};
  const econ:DatosEconomia={...e, politica:{tasa_politica:p.tasa,crawl_mensual:a.inflacion?.ritmoCambiario??Math.max(0,p.inflacion*.6),cepo:y>=1931&&p.brecha>15},
    precios:{inflacion_mensual:p.inflacion,expectativa}, cambio:{...e.cambio,brecha:p.brecha,atraso_inicial:Math.min(50,p.brecha/2)},
    reservas:e.reservas*p.reservas, actividad:{brecha_producto:p.actividad}, trabajo:{desempleo:p.desempleo},
    social:{pobreza:p.pobreza,indigencia:a.social.indigencia?.valor??p.pobreza*.22},mercado:{confianza:p.confianza,riesgo_pais:p.riesgo},
    flujos:{...e.flujos,demanda_reprimida:y<1931?0:e.flujos.demanda_reprimida}, };
  datos.economia=econ;
  const f=datos.fiscal as {politica:Record<string,number>;recaudacion_mensual:Record<string,number>;gasto_mensual:Record<string,number>;deuda:DatosInstrumento[]};
  const unidad=e.pbi_nominal_anual/1200;
  const repartir=(total:number, pesos:Record<string,number>)=>Object.fromEntries(Object.entries(pesos).map(([k,v])=>[k,Math.round(total*v)]));
  const impuestos=y<1932?{iva:0,ganancias:0,debitos_creditos:0,seguridad_social:0,otros:1}:y<1975?{iva:0,ganancias:.35,debitos_creditos:0,seguridad_social:.24,otros:.41}:y<2001?{iva:.40,ganancias:.25,debitos_creditos:0,seguridad_social:.25,otros:.10}:{iva:.32,ganancias:.23,debitos_creditos:.07,seguridad_social:.27,otros:.11};
  const gasto=y<1930?{jubilaciones:.01,programas_sociales:.06,salarios:.31,subsidios:.04,transferencias_corrientes:.12,capital:.26,otros:.20}:{jubilaciones:.27,programas_sociales:.10,salarios:.22,subsidios:.09,transferencias_corrientes:.08,capital:.10,otros:.14};
  const recaudacion=repartir(unidad*p.ingreso,impuestos);
  const instrumentos=f.deuda.filter(x=>(x.acreedor!=='fmi'||g.desde>='1956-09-20')&&(x.acreedor!=='organismos'||y>=1959));
  const pesosDeuda=instrumentos.reduce((s,x)=>s+x.capital*(x.moneda==='USD'?e.cambio.oficial:1),0);
  const deuda=instrumentos.map(x=>({...x,capital:x.capital*e.pbi_nominal_anual*p.deuda/100/pesosDeuda,nombre:x.id==='bonos_usd'?'Deuda externa con acreedores privados (simulada)':x.id==='intra_sector_publico'?'Obligaciones con el sector público (simuladas)':x.nombre,tasa:x.tasa_politica?p.tasa:x.tasa}));
  // Spending that leaves the documented result, given what the Treasury collects after sharing with the provinces.
  const cal=c['fiscal.calibracion'] as CalibracionFiscal, copa=c['fiscal.coparticipacion'] as DatosCoparticipacion;
  const reparte=h.ambito!=='buenos_aires'&&h.ambito!=='estado_buenos_aires'&&y>=1935;
  const neto=cal.tributos.reduce((s,t)=>{
    const bruto=t.base==='exportaciones'?p.retenciones/100*e.comercio.exportaciones_base*e.cambio.oficial:t.base==='importaciones'?p.aranceles/100*e.comercio.importaciones_base*e.cambio.oficial:recaudacion[t.id]??0;
    return s+bruto*(reparte?1-t.coparticipable*(1-parteNacion(copa)):1);
  },0);
  const interes=deuda.reduce((s,x)=>s+(x.moneda==='USD'?x.capital*e.cambio.oficial*x.tasa/100:0),0)/12;
  const total=a.resultado?Math.max(0,neto-a.resultado.valor*unidad-(a.resultado.clase==='financiero'?interes:0)):unidad*p.gasto;
  const gastos=repartir(total,gasto);
  const social=(i:'desempleo'|'pobreza'|'indigencia',valor:number,unidad:string)=>({[i]:a.social[i]?{origen:'observado' as const,valor,unidad,periodo:a.social[i]!.periodo}:{origen:'estimado' as const,valor:Math.round(valor*10)/10,unidad}});
  const escala={...(a.dolar?{dolar:a.dolar.valor/e.cambio.oficial}:{}),...(a.reservasUSD!==null?{reservas:a.reservasUSD/(e.reservas*p.reservas)}:{})};
  h.asuncion={...(Object.keys(escala).length?{escala}:{}),motor:{
    inflacion:a.inflacion?{origen:'observado',valor:inflacion,unidad:'% mensual',periodo:a.inflacion.periodo}:{origen:'estimado',valor:inflacion,unidad:'% mensual'},
    reservas:a.reservasPBI?{origen:'observado',valor:a.reservasPBI.valor,unidad:'% del PBI',periodo:a.reservasPBI.periodo}:{origen:'estimado',valor:Math.round(p.reservas*e.reservas/pbiUSD*1000)/10,unidad:'% del PBI'},
    deuda:a.deudaPBI?{origen:'observado',valor:a.deudaPBI.valor,unidad:'% del PBI',periodo:a.deudaPBI.periodo}:{origen:'estimado',valor:p.deuda,unidad:'% del PBI'},
    resultado_fiscal:a.resultado?{origen:'observado',valor:a.resultado.valor,unidad:`% del PBI, ${a.resultado.clase}`,periodo:a.resultado.periodo}:{origen:'estimado',valor:Math.round((neto-total)/unidad*10)/10,unidad:'% del PBI, primario'},
    ...social('desempleo',p.desempleo,'% de la población activa'),...social('pobreza',p.pobreza,'% de las personas'),...social('indigencia',econ.social.indigencia,'% de las personas'),
    ...(a.dolar?{dolar:{origen:'observado' as const,valor:a.dolar.valor,unidad:'pesos por dólar',periodo:a.dolar.periodo}}:{}),
  }};
  datos.fiscal={...f,politica:{...f.politica,retenciones:p.retenciones,aranceles:p.aranceles,financiamiento_bcra:y<1935?.2:.1},
    recaudacion_mensual:recaudacion,gasto_mensual:gastos,
    deuda};
  const pre=datos.presupuesto as {vigente:Record<string,unknown>;proyecto?:Record<string,unknown>};
  datos.presupuesto={...pre,vigente:{...pre.vigente,norma:'Presupuesto inicial simulado',creditos:Object.fromEntries(Object.entries(gastos).map(([k,v])=>[k,v*12]))},
    ...(pre.proyecto?{proyecto:{...pre.proyecto,inflacion_proyectada:Math.min(1000,Math.max(0,p.inflacion*12)),creditos:Object.fromEntries(Object.entries(gastos).map(([k,v])=>[k,v*12*(1+Math.max(0,p.inflacion)*.12)]))}}:{})};
  const sectors=datos.sectores as DatosSectores;
  const mix={agro:p.agro,energia_mineria:.04,industria:p.industria,construccion:.04,comercio:.12,servicios:1-p.agro-p.industria-.20};
  datos.sectores={...sectors,participacion:mix,empleo:{...mix},empresas:sectors.empresas.filter(x=>y>=1990||(x.id!=='litio_puna'&&(y>=1950||x.id==='siderurgica_litoral'||x.id==='electrica_metropolitana')&&(y>=1880)))};
  // Discard fictional 2027 statistical releases; fresh reports derive from this economy.
  datos.informacion={...(datos.informacion as object),publicaciones:informesHeredados(c,h)};
  const partidos=datos.partidos as {partidos:{id:string;nombre:string;sigla:string;ambito:string;descripcion:string;ideologia:unknown;facciones:{nombre:string;descripcion?:string}[]}[];coaliciones:{nombre:string}[]};
  const otros=contextoHistorico(c,g).partidos.filter(x=>!g.partido||!x.toLowerCase().includes(g.partido.toLowerCase())&&!g.partido.toLowerCase().includes(x.toLowerCase()));
  const suplentes=['Oposición institucional','Agrupación territorial','Sector reformista','Sector conservador','Representantes del trabajo'];
  let i=0;
  datos.partidos={...partidos,partidos:partidos.partidos.map(x=>{
    const nombre=x.id==='arc'?(g.partido??'Sector de gobierno'):x.ambito==='nacional'?(otros[i]??suplentes[i]??'Agrupación opositora'):(x.id==='mpf'?'Representantes del sur':x.id==='fcor'?'Representantes de Córdoba':'Representantes del norte');
    if(x.id!=='arc'&&x.ambito==='nacional')i++;
    return {...x,nombre,sigla:nombre.split(/\s+/).map(s=>s[0]).join('').slice(0,8),descripcion:'Representación política de simulación; integrantes ficticios.',...(x.id==='arc'&&doctrinaDe(c,g.id)?{ideologia:doctrinaDe(c,g.id)!.ejes}:{}),facciones:x.facciones.map((fac,j)=>({...fac,nombre:'Corriente '+(j+1)+' de '+nombre,descripcion:'Agrupamiento ficticio para simular intereses.'}))};
  }),coaliciones:partidos.coaliciones.map(x=>({...x,nombre:'Acuerdo de gobierno (simulado)'}))};
  const actores=datos.actores as {personajes:{id:string;nombre:string;descripcion?:string}[]};
  datos.actores={...actores,personajes:actores.personajes.map(a=>a.id===escenario.parametros.jugador?a:{...a,descripcion:'Personaje ficticio de la partida; no representa a una figura histórica.'})};
  // Only provinces have a governor of their own and legislators (D-112): whoever held those posts in a territory has none.
  const provincia=(id:string)=>esProvinciaEl(g.desde,g.ambito,id);
  const gente=datos.actores as {personajes:{cargos:string[]}[]};
  datos.actores={...gente,personajes:gente.personajes.map(a=>({...a,cargos:a.cargos.filter(c=>{const m=/^(?:gobernador|diputado|senador):(.+)$/.exec(c);return !m||provincia(m[1]!);})}))};
  const prov=datos.provincias as {gobiernos:Record<string,unknown>};
  datos.provincias={...prov,gobiernos:Object.fromEntries(Object.entries(prov.gobiernos).filter(([id])=>provincia(id)))};
  // The underlying constitutional system is still an abstraction; don't inherit the 2027 emergency.
  datos.constitucion={...(datos.constitucion as object),emergencias:[]};
  ambientarGabinete(escenario,c,g);
  h.contexto=contextoHistorico(c,g);
  if(h.congreso!=='nacional')h.contexto.instituciones=h.contexto.instituciones.filter(x=>x!=='Congreso Nacional');
}
