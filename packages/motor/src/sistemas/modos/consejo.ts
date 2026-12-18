import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { EffectError } from '../../core/effects';
import { consejoDe, consejoDisponible, nuevoConsejo, type PasoTransicion } from '../../core/regimen';
import type { SimContext, SystemDef } from '../../core/system';
import type { EstadoModos } from './index';

export const PASOS_CONSEJO: { id: PasoTransicion; nombre: string; descripcion: string; previo?: PasoTransicion; espera: number }[] = [
  { id: 'observacion', nombre: 'Abrir una comisión independiente de observación', descripcion: 'Admitir la investigación de las violaciones de derechos humanos, preservar archivos y permitir el acceso de organismos civiles. No concede inmunidad.', espera: 0 },
  { id: 'dialogo', nombre: 'Convocar una mesa de diálogo civil', descripcion: 'Abrir conversaciones públicas con organizaciones civiles, autoridades provinciales y representantes democráticos.', previo: 'observacion', espera: 7 },
  { id: 'garantias', nombre: 'Restablecer garantías civiles', descripcion: 'Adoptar un compromiso público de libertad de prensa, asociación y protección de los derechos fundamentales.', previo: 'dialogo', espera: 7 },
  { id: 'convocatoria', nombre: 'Acordar el retorno a la democracia', descripcion: 'Fijar la reapertura de las instituciones en un plazo de 30 días, sin alterar el calendario electoral ordinario. No borra responsabilidades anteriores.', previo: 'garantias', espera: 7 },
];

export const ACCIONES_CONSEJO: ActionDef<any>[] = PASOS_CONSEJO.map(p => ({
  id: 'modos.' + p.id, sistema: 'modos', nombre: p.nombre, descripcion: p.descripcion,
  roles: ['presidente'],
  parametros: z.object({ motivo: z.string().trim().min(5).max(800) }).strict(),
  disponible(ctx) {
    if (!consejoDisponible(ctx.estado, ctx.hoy)) return ['Solo durante el gobierno de facto'];
    const c = consejoDe(ctx.estado);
    if (c.pasos[p.id]) return ['Ya se registró esta resolución'];
    if (p.previo) {
      const previo = c.pasos[p.previo];
      if (!previo) return ['Primero: ' + PASOS_CONSEJO.find(x => x.id === p.previo)!.nombre];
      if (ctx.hoy < previo.dia + p.espera) return ['La etapa de consulta necesita ' + (previo.dia + p.espera - ctx.hoy) + ' días más'];
    }
    return [];
  },
  ejecutar(_ctx, actor, params: { motivo: string }) {
    return [{ op: 'resolucion_transicion', paso: p.id, motivo: params.motivo, actor: actor.id }];
  },
}));

export const EFECTOS_CONSEJO: NonNullable<SystemDef<EstadoModos>['tiposEfecto']> = [{
  op: 'resolucion_transicion',
  esquema: () => z.object({ op: z.literal('resolucion_transicion'), paso: z.enum(['observacion','dialogo','garantias','convocatoria']), motivo: z.string().min(5).max(800), actor: z.string() }).strict(),
  verificar(e, rt) {
    if (!consejoDisponible(rt.state, rt.today)) throw new EffectError('No rige el gobierno de facto');
    const c = consejoDe(rt.state);
    const p = PASOS_CONSEJO.find(x => x.id === e.paso);
    if (!p || c.pasos[p.id] || (p.previo && (!c.pasos[p.previo] || rt.today < c.pasos[p.previo]!.dia + p.espera))) throw new EffectError('La resolución aún no está disponible');
  },
  aplicar(e, causa, rt) {
    const modo = rt.state.modos as EstadoModos;
    const c = modo.consejo ??= nuevoConsejo();
    const p = PASOS_CONSEJO.find(x => x.id === e.paso)!;
    c.pasos[p.id] = { dia: rt.today, motivo: String(e.motivo) };
    if (p.id === 'convocatoria') c.retorno = Math.min(c.retorno, rt.today + 30);
    rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'resolucion_transicion', etiquetas: [p.id], actores: [String(e.actor)], datos: { titulo: p.nombre, motivo: e.motivo }, importancia: 4, causa });
    rt.bus.emit({ nombre: 'modos.regimen', dia: rt.today, causa, datos: { texto: p.nombre + '. ' + p.descripcion } });
  },
}];


// Decisions authored for this fictional scenario. Not an operational model of repression.
export function expedienteDeFacto(ctx: SimContext, dias: number): void {
  if (!consejoDisponible(ctx.estado, ctx.hoy)) return;
  const actor = Object.values(ctx.estado.nucleo.actores).find(x=>x.roles.includes('presidente'));
  if (!actor) return;
  const causa = { tipo:'proceso' as const, id:'modos.expedientes' };
  const hecho = (titulo:string, motivo:string) => ({op:'hecho',tipo:'decision_de_facto',etiquetas:['consejo'],actores:[actor.id],datos:{titulo,motivo},importancia:3});
  if (dias === 10) ctx.aplicar([{
    op:'decision', actor:actor.id, tipo:'regimen:servicios', titulo:'El gabinete advierte dificultades de financiamiento',
    descripcion:'Los precios subieron y los servicios básicos sufren. Una recomposición aumenta el gasto mensual; si los créditos se agotan puede generar deuda flotante. Una reducción en obra pública abarata el gasto a costa de actividad. Podés mantener los créditos actuales.',
    vence_en_dias:5,por_defecto:'mantener',opciones:[
      {id:'asistencia',texto:'Recomponer programas sociales (+5 % mensual)',efectos:[{op:'recomponer_partida',partida:'programas_sociales',porcentaje:5},hecho('Plan de asistencia','Aumento del ritmo de gasto social en 5 %')]},
      {id:'obras',texto:'Reprogramar obra pública (−5 % mensual)',efectos:[{op:'recomponer_partida',partida:'capital',porcentaje:-5},hecho('Reprogramación de obras','Reducción del ritmo de gasto de capital en 5 %')]},
      {id:'mantener',texto:'Mantener los niveles de gasto',efectos:[hecho('Continuidad de partidas','No se modifica el gasto programado')]},
    ],
  }],causa);
  if (dias === 45) ctx.aplicar([{
    op:'decision',actor:actor.id,tipo:'regimen:observadores',titulo:'Organismos civiles solicitan acceso independiente',
    descripcion:'Las denuncias de vulneraciones de derechos requieren una investigación. La respuesta se registra públicamente y no elimina la responsabilidad del Estado.',
    vence_en_dias:7,por_defecto:'sin_respuesta',opciones:[
      {id:'colaborar',texto:'Ofrecer colaboración y preservar los archivos',efectos:[
        hecho('Colaboración con observadores','Se ofrece colaboración independiente y preservación de archivos')]},
      {id:'sin_respuesta',texto:'No formalizar una respuesta por ahora',efectos:[hecho('Solicitud civil pendiente','No se formaliza respuesta: persiste el reclamo por esclarecimiento')]},
    ],
  }],causa);
  if (dias === 80) ctx.aplicar([{
    op:'decision',actor:actor.id,tipo:'regimen:cuentas',titulo:'Revisión del gasto en energía y transporte',
    descripcion:'El equipo económico propone revisar el gasto. Una reducción del subsidio puede disminuir el déficit pero afecta al financiamiento de servicios; mantenerlo implica sostener el costo fiscal.',
    vence_en_dias:5,por_defecto:'mantener',opciones:[
      {id:'reducir',texto:'Reducir subsidios programados un 5 %',efectos:[{op:'recomponer_partida',partida:'subsidios',porcentaje:-5},hecho('Revisión de subsidios','Reducción mensual programada del 5 %')]},
      {id:'mantener',texto:'Mantener los subsidios actuales',efectos:[hecho('Continuidad de subsidios','No se modifica el gasto programado')]},
    ],
  }],causa);
}
