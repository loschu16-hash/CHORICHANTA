import { toYMD } from '../../core/calendar';
import { diaHistorico, historicoDe } from '../../core/regimen';
import type { ProcessContext } from '../../core/system';
import type { Effect } from '../../core/effects';
import type { Cause } from '../../core/cause';
import { perfilEpoca, coyunturasDe } from './ambientacion';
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
  const registro=(titulo:string,detalle:string):Effect=>({op:'hecho',tipo:'episodio_historico',etiquetas:['historia'],actores:[actor.id],datos:{titulo,detalle},importancia:3});
  const mod=(id:string,clave:string,valor:number,dias=60):Effect=>({op:'modificador',id:`historia.${id}.${ctx.hoy}`,clave:`economia.${clave}`,valor,dias});
  // Annual reference to the real chronology, explicitly not forced in alternate history.
  const dia=toYMD(fecha);
  if((dia.m===1&&dia.d===1)||elapsed===0){
    const hechos=ctx.contenido<Epocas>('historia.epocas').hechos.filter(x=>x.anio===y);
    for(const x of hechos){ ctx.aplicar([registro('Referencia de la historia real',x.texto)],CAUSA); }
    if(hechos.length)ctx.emitir('historia.contexto',{texto:`Archivo histórico de ${y}: ${hechos.length} referencias disponibles. Tu historia puede seguir otro rumbo.`},CAUSA);
  }
  // Exogenous pressure historically inspired. Trigger dates are deliberately simulated.
  const choque=coyunturasDe({'historia.ambientacion':ctx.contenido('historia.ambientacion')}).find(x=>x.anio===y);
  if(choque && (elapsed===14 || dia.m===1&&dia.d===15&&elapsed>14)){
    const ya=ctx.historial.query({tipo:'episodio_historico'}).some(x=>x.datos?.titulo===choque.nombre);
    if(!ya){
      const apoyo='Reforzar la partida de respuesta (+8 % de gasto programado)';
      const prudencia='Priorizar estabilidad fiscal: recortar otras partidas (−5 %)';
      ctx.aplicar([registro(choque.nombre,choque.contexto),mod('coyuntura',choque.factor,choque.shock,90),{op:'decision',actor:actor.id,tipo:'historia:coyuntura',titulo:choque.nombre,descripcion:choque.contexto+' — Coyuntura de historia alternativa.',vence_en_dias:10,por_defecto:'mantener',opciones:[
        {id:'apoyo',texto:apoyo,efectos:[{op:'recomponer_partida',partida:choque.partida,porcentaje:8},mod('respuesta',choque.factor,-choque.shock*.35,60),registro(choque.nombre,apoyo)]},
        {id:'prudencia',texto:prudencia,efectos:[{op:'recomponer_partida',partida:'otros',porcentaje:-5},mod('confianza','confianza',2),registro(choque.nombre,prudencia)]},
        {id:'mantener',texto:'Conservar el plan vigente',efectos:[registro(choque.nombre,'Se conserva el plan vigente')]}
      ]}],CAUSA);
      ctx.emitir('historia.contexto',{texto:choque.nombre},CAUSA);
    }
  }
  // Three distinct dossiers during the first months of every government, then every year.
  const ciclo=elapsed%365;
  if(ciclo!==3&&ciclo!==42&&ciclo!==100)return;
  const exportador=perfil.agro>=.25;
  const titulo=ciclo===3?(exportador?'Reclamos de productores y comerciantes':'El gabinete presenta su diagnóstico económico'):ciclo===42?'Demandas de inversión y transporte':'Negociación de ingresos y cuentas públicas';
  const descripcion=ciclo===3?`Prioridad de la época: ${perfil.tema}. Los productores solicitan alivio y el Tesoro advierte sobre los recursos. Elegí una respuesta de gobierno en la simulación alternativa.`:ciclo===42?'Necesitás infraestructura y capacidad productiva. El gasto adicional tiene un costo, pero postergarlo también afecta la inversión.':'El gabinete propone una revisión de gastos y salarios. Cada alternativa cambia el presupuesto y la demanda en el modelo.';
  const opcion=(id:string,texto:string,efectos:Effect[])=>({id,texto,efectos:[...efectos,registro(titulo,texto)]});
  let opciones;
  if(ciclo===3) opciones=[opcion('apoyo','Impulsar la producción mediante obras y asistencia (+5 % inversión pública programada)',[{op:'recomponer_partida',partida:'capital',porcentaje:5},mod('produccion','impulsoInversion',2)]),opcion('prudencia','Priorizar cuentas públicas: reprogramar gastos no esenciales (−5 %)',[{op:'recomponer_partida',partida:'otros',porcentaje:-5},mod('prudencia','confianza',2)]),opcion('mantener','Mantener las partidas existentes',[])];
  else if(ciclo===42) opciones=[opcion('obras','Reforzar infraestructura (+8 % de gasto de capital)',[{op:'recomponer_partida',partida:'capital',porcentaje:8},mod('obras','impulsoInversion',3,90)]),opcion('aplazar','Aplazar obras (−5 % de gasto de capital)',[{op:'recomponer_partida',partida:'capital',porcentaje:-5},mod('aplazar','impulsoInversion',-2)]),opcion('mantener','Continuar el programa vigente',[])];
  else opciones=[opcion('ingresos','Recomponer salarios públicos (+5 % de gasto salarial)',[{op:'recomponer_partida',partida:'salarios',porcentaje:5},mod('salarios','impulsoConsumo',2)]),opcion('austeridad','Reprogramar otros gastos (−5 %)',[{op:'recomponer_partida',partida:'otros',porcentaje:-5},mod('austeridad','impulsoConsumo',-1)]),opcion('mantener','No modificar los créditos por ahora',[])];
  ctx.aplicar([registro(titulo,descripcion),{op:'decision',actor:actor.id,tipo:'historia:expediente',titulo,descripcion,opciones,vence_en_dias:10,por_defecto:'mantener'}],CAUSA);
  ctx.emitir('historia.contexto',{texto:titulo},CAUSA);
}
