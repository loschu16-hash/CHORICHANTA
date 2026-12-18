import { fechaAR } from './fechas';
import { type Simulation } from '@chorichanta/motor';

export interface RegistroPartida { id: string; fecha: string; clase: string; titulo: string; actores: string[]; detalle?: string }
export interface ArchivoPartida { total: number; pagina: number; registros: RegistroPartida[] }
const CLASES: Record<string,string> = {
  proyecto_presentado:'Leyes', ley_promulgada:'Leyes', veto:'Veto', veto_parcial:'Veto', decreto:'Decretos', decreto_sin_refrendo:'Decretos',
  fundamento_remocion:'Gabinete', recorte_gasto:'Economía', resolucion_transicion:'Instituciones', decision_de_facto:'Instituciones', asuncion_presidencial:'Instituciones',
  remocion_funcionario:'Gabinete', renuncia_funcionario:'Gabinete', presupuesto_aprobado:'Economía', plan_presupuestario_de_facto:'Economía', acuerdo_fmi:'Economía',
};
export function archivoPartida(sim: Simulation, busqueda = '', pagina = 0): ArchivoPartida {
  const q = busqueda.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').trim();
  const todos = sim.history.query().filter(f => f.tipo in CLASES).map(f => {
    const d = f.datos ?? {};
    const actores = f.actores.map(id => sim.state.nucleo.actores[id]?.nombre ?? id);
    const titulo = String(d.titulo ?? CLASES[f.tipo] + ' · ' + f.tipo.replaceAll('_',' '));
    const detalle = [typeof d.motivo === 'string' ? d.motivo : '', typeof d.resumen === 'string' ? d.resumen : '', typeof d.ahorroMensualEstimado === 'number' ? 'Ahorro mensual estimado al decidir: $ ' + Math.round(d.ahorroMensualEstimado).toLocaleString('es-AR') + ' millones' : ''].filter(Boolean).join(' · ');
    return { id:f.id, fecha:fechaAR(sim, f.dia), clase:CLASES[f.tipo]!, titulo, actores, ...(detalle ? {detalle} : {}) };
  }).filter(r => !q || [r.fecha,r.clase,r.titulo,...r.actores,r.detalle??''].join(' ').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').includes(q));
  const p = Math.max(0, Math.min(Math.floor(pagina), Math.max(0, Math.ceil(todos.length/30)-1)));
  return {total:todos.length,pagina:p,registros:todos.slice(p*30,p*30+30)};
}
