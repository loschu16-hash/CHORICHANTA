import { toYMD } from '../../core/calendar';
import { diaHistorico, historicoDe } from '../../core/regimen';
import type { ProcessContext } from '../../core/system';
import type { Effect } from '../../core/effects';
import type { Cause } from '../../core/cause';
import { perfilEpoca, coyunturasDe, respuestasDe } from './ambientacion';
import type { Epocas } from './index';

const CAUSA:Cause={tipo:'proceso',id:'historia.episodios'};
/** Counterfactual pressure, not a claim that the historical executive took these decisions. */
export function episodioHistorico(ctx:ProcessContext<Record<string,never>>):void {
  const h=historicoDe(ctx.estado);
  if(!h?.contexto)return; // Existing historical saves without the new calibration stay intact.
  const actor=Object.values(ctx.estado.nucleo.actores).find(a=>a.controlador==='jugador'&&a.roles.includes('presidente'));
  if(!actor)return;
  const elapsed=ctx.hoy-ctx.estado.meta.fechaInicio, fecha=diaHistorico(ctx.estado,ctx.hoy);
  const y=toYMD(fecha).y;
  const perfil=perfilEpoca({'historia.ambientacion':ctx.contenido('historia.ambientacion')},y);
  const r=respuestasDe({'historia.ambientacion':ctx.contenido('historia.ambientacion')});
  const registro=(titulo:string,detalle:string):Effect=>({op:'hecho',tipo:'episodio_historico',etiquetas:['historia'],actores:[actor.id],datos:{titulo,detalle},importancia:3});
  const mod=(id:string,clave:string,valor:number,dias=r.duracion.normal):Effect=>({op:'modificador',id:`historia.${id}.${ctx.hoy}`,clave:`economia.${clave}`,valor,dias});
  // Annual reference to the real chronology, explicitly not forced in alternate history.
  const dia=toYMD(fecha);
  if((dia.m===1&&dia.d===1)||elapsed===0){
    const hechos=ctx.contenido<Epocas>('historia.epocas').hechos.filter(x=>x.anio===y);
    for(const x of hechos){ ctx.aplicar([registro('Referencia de la historia real',x.texto)],CAUSA); }
    if(hechos.length)ctx.emitir('historia.contexto',{texto:`Archivo histórico de ${y}: ${hechos.length} referencias disponibles. Tu historia puede seguir otro rumbo.`},CAUSA);
  }
  // Exogenous pressure historically inspired. Trigger dates are deliberately simulated.
  const choque=coyunturasDe({'historia.ambientacion':ctx.contenido('historia.ambientacion')}).find(x=>x.anio===y);
  if(choque && (elapsed===r.dias.coyuntura || dia.m===1&&dia.d===15&&elapsed>r.dias.coyuntura)){
    const ya=ctx.historial.query({tipo:'episodio_historico'}).some(x=>x.datos?.titulo===choque.nombre);
    if(!ya){
      const apoyo=`Reforzar la partida de respuesta (+${r.coyuntura.apoyo} % de gasto programado)`;
      const prudencia=`Priorizar estabilidad fiscal: recortar otras partidas (−${r.coyuntura.recorte} %)`;
      ctx.aplicar([registro(choque.nombre,choque.contexto),mod('coyuntura',choque.factor,choque.shock,r.duracion.coyuntura),{op:'decision',actor:actor.id,tipo:'historia:coyuntura',titulo:choque.nombre,descripcion:choque.contexto+' — Coyuntura de historia alternativa.',vence_en_dias:10,por_defecto:'mantener',opciones:[
        {id:'apoyo',texto:apoyo,efectos:[{op:'recomponer_partida',partida:choque.partida,porcentaje:r.coyuntura.apoyo},mod('respuesta',choque.factor,-choque.shock*r.coyuntura.alivio),registro(choque.nombre,apoyo)]},
        {id:'prudencia',texto:prudencia,efectos:[{op:'recomponer_partida',partida:'otros',porcentaje:-r.coyuntura.recorte},mod('confianza','confianza',r.coyuntura.confianza),registro(choque.nombre,prudencia)]},
        {id:'mantener',texto:'Conservar el plan vigente',efectos:[registro(choque.nombre,'Se conserva el plan vigente')]}
      ]}],CAUSA);
      ctx.emitir('historia.contexto',{texto:choque.nombre},CAUSA);
    }
  }
  // Three distinct dossiers during the first months of every government, then every year.
  const ciclo=elapsed%365;
  const {produccion:d1,obras:d2,ingresos:d3}=r.dias;
  if(ciclo!==d1&&ciclo!==d2&&ciclo!==d3)return;
  const exportador=perfil.agro>=.25;
  const titulo=ciclo===d1?(exportador?'Reclamos de productores y comerciantes':'El gabinete presenta su diagnóstico económico'):ciclo===d2?'Demandas de inversión y transporte':'Negociación de ingresos y cuentas públicas';
  const descripcion=ciclo===d1?`Prioridad de la época: ${perfil.tema}. Los productores solicitan alivio y el Tesoro advierte sobre los recursos. Elegí una respuesta de gobierno en la simulación alternativa.`:ciclo===d2?'Necesitás infraestructura y capacidad productiva. El gasto adicional tiene un costo, pero postergarlo también afecta la inversión.':'El gabinete propone una revisión de gastos y salarios. Cada alternativa cambia el presupuesto y la demanda en el modelo.';
  const opcion=(id:string,texto:string,efectos:Effect[])=>({id,texto,efectos:[...efectos,registro(titulo,texto)]});
  let opciones;
  if(ciclo===d1) opciones=[opcion('apoyo',`Impulsar la producción mediante obras y asistencia (+${r.produccion.apoyo} % inversión pública programada)`,[{op:'recomponer_partida',partida:'capital',porcentaje:r.produccion.apoyo},mod('produccion','impulsoInversion',r.produccion.inversion)]),opcion('prudencia',`Priorizar cuentas públicas: reprogramar gastos no esenciales (−${r.produccion.recorte} %)`,[{op:'recomponer_partida',partida:'otros',porcentaje:-r.produccion.recorte},mod('prudencia','confianza',r.produccion.confianza)]),opcion('mantener','Mantener las partidas existentes',[])];
  else if(ciclo===d2) opciones=[opcion('obras',`Reforzar infraestructura (+${r.obras.apoyo} % de gasto de capital)`,[{op:'recomponer_partida',partida:'capital',porcentaje:r.obras.apoyo},mod('obras','impulsoInversion',r.obras.inversion,r.duracion.obras)]),opcion('aplazar',`Aplazar obras (−${r.obras.recorte} % de gasto de capital)`,[{op:'recomponer_partida',partida:'capital',porcentaje:-r.obras.recorte},mod('aplazar','impulsoInversion',-r.obras.freno)]),opcion('mantener','Continuar el programa vigente',[])];
  else opciones=[opcion('ingresos',`Recomponer salarios públicos (+${r.ingresos.apoyo} % de gasto salarial)`,[{op:'recomponer_partida',partida:'salarios',porcentaje:r.ingresos.apoyo},mod('salarios','impulsoConsumo',r.ingresos.consumo)]),opcion('austeridad',`Reprogramar otros gastos (−${r.ingresos.recorte} %)`,[{op:'recomponer_partida',partida:'otros',porcentaje:-r.ingresos.recorte},mod('austeridad','impulsoConsumo',-r.ingresos.freno)]),opcion('mantener','No modificar los créditos por ahora',[])];
  ctx.aplicar([registro(titulo,descripcion),{op:'decision',actor:actor.id,tipo:'historia:expediente',titulo,descripcion,opciones,vence_en_dias:10,por_defecto:'mantener'}],CAUSA);
  ctx.emitir('historia.contexto',{texto:titulo},CAUSA);
}
