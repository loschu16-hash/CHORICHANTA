import { fechaAR } from './fechas';
import { type Fact, type Simulation } from '@chorichanta/motor';

export interface RegistroPartida { id: string; fecha: string; clase: string; titulo: string; actores: string[]; detalle?: string }
export interface ArchivoPartida { total: number; pagina: number; registros: RegistroPartida[] }
/** Kinds of facts that have no title of their own: told from who and where (D-123). */
const TITULOS: Record<string, (sim: Simulation, f: Fact) => string> = {
  acefalia: (s, f) => `${quien(s, f, 0)} queda a cargo de la Presidencia`, acefalia_total: () => 'La Presidencia queda vacante', asuncion_presidencial: (s, f) => `Asume la Presidencia ${quien(s, f, 0)}`,
  elecciones_presidenciales: () => 'Elecciones presidenciales', elecciones_legislativas: () => 'Elecciones legislativas', recambio_legislativo: () => 'Se renueva el Congreso', default: () => 'El país deja de pagar la deuda',
  reestructuracion_deuda: () => 'Se reestructura la deuda', devaluacion: () => 'Devaluación', estado_de_sitio: () => 'Se declara el estado de sitio', intervencion_federal: (s, f) => `Intervención federal a ${donde(s, f)}`,
  medida_de_fuerza: () => 'Medida de fuerza', represion: () => 'Represión de una protesta', conflicto_diplomatico: () => 'Conflicto diplomático', visita_oficial: () => 'Visita oficial', embajador_designado: (_s, f) => `Nuevo embajador: ${f.etiquetas[0] ?? ''}`.replaceAll('_', ' '),
  renuncia_en_gabinete: (s, f) => `Renuncia en el Gabinete: ${quien(s, f, 0)}`, causa_penal: (s, f) => `Causa penal: ${quien(s, f, 0)} (${f.etiquetas[2] ?? ''})`, juez_corte: (s, f) => `Corte Suprema: ${quien(s, f, 0)} (${(f.etiquetas[0] ?? '').replaceAll('_', ' ')})`,
  critica: (s, f) => `${quien(s, f, 0)} cuestiona: ${String((f.datos as { decision?: string } | undefined)?.decision ?? 'una decisión')}`, acuerdo_con_un_grupo: () => 'Acuerdo con un grupo en conflicto', autoridad_de_camara: (s, f) => `Nueva autoridad en el Congreso: ${quien(s, f, 0)}`,
};
const quien = (s: Simulation, f: Fact, i: number) => s.state.nucleo.actores[f.actores[i] ?? '']?.nombre ?? 'Sin nombre';
const donde = (s: Simulation, f: Fact) => (s.contenido['provincias.jurisdicciones'] as { jurisdicciones: { id: string; nombre: string }[] }).jurisdicciones.find((j) => f.etiquetas.includes(j.id))?.nombre ?? 'una provincia';
/** The title of a fact, in words; empty if there is nothing to tell. */
export function tituloDelHecho(sim: Simulation, f: Fact): string {
  const d = (f.datos ?? {}) as Record<string, unknown>;
  const propio = [d.titulo, d.texto, d.resumen].find((x) => typeof x === 'string' && x) as string | undefined;
  return propio ?? TITULOS[f.tipo]?.(sim, f) ?? '';
}
export const CLASES: Record<string,string> = {
  acefalia:'Presidencia', acefalia_total:'Presidencia', salud_presidencial:'Presidencia', elecciones_presidenciales:'Elecciones', elecciones_legislativas:'Elecciones', recambio_legislativo:'Elecciones', autoridad_de_camara:'Congreso',
  default:'Economía', reestructuracion_deuda:'Economía', devaluacion:'Economía', ley_con_otra_tasa:'Leyes', reforma_declarada:'Constitución', convencion_elegida:'Constitución', convencion_resuelta:'Constitución', acta_institucional:'Constitución', constitucion_promulgada:'Constitución', rendicion_en_malvinas:'Historia', juicio_a_las_juntas:'Justicia', sin_autoamnistia:'Instituciones', denuncia_internacional:'Instituciones', gobernador_territorial:'Provincias', organizacion_nacional:'Constitución', fin_de_la_proscripcion:'Instituciones',
  estado_de_sitio:'Instituciones', juez_corte:'Justicia', juez_removido:'Justicia', causa_penal:'Justicia', expediente:'Justicia', conspiracion:'Crisis', renuncia_en_gabinete:'Gabinete', intervencion_federal:'Provincias', gobernador_rompe:'Provincias', nueva_provincia:'Provincias',
  medida_de_fuerza:'Conflictos', represion:'Conflictos', acuerdo_con_un_grupo:'Conflictos', critica:'Opiniones', conflicto_diplomatico:'Mundo', visita_oficial:'Mundo', embajador_designado:'Mundo', acontecimiento:'Acontecimientos', episodio_historico:'Historia', hito_historico:'Historia', hito_evitado:'Historia',
  proyecto_presentado:'Leyes', ley_promulgada:'Leyes', veto:'Veto', veto_parcial:'Veto', decreto:'Decretos', decreto_sin_refrendo:'Decretos',
  fundamento_remocion:'Gabinete', recorte_gasto:'Economía', resolucion_transicion:'Instituciones', decision_de_facto:'Instituciones', asuncion_presidencial:'Instituciones',
  remocion_funcionario:'Gabinete', renuncia_funcionario:'Gabinete', presupuesto_aprobado:'Economía', plan_presupuestario_de_facto:'Economía', acuerdo_fmi:'Economía',
};
export function archivoPartida(sim: Simulation, busqueda = '', pagina = 0): ArchivoPartida {
  const q = busqueda.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').trim();
  const todos = sim.history.query().filter(f => f.tipo in CLASES).map(f => {
    const d = f.datos ?? {};
    const actores = f.actores.map(id => sim.state.nucleo.actores[id]?.nombre ?? id);
    const titulo = tituloDelHecho(sim, f) || CLASES[f.tipo] + ' · ' + f.tipo.replaceAll('_',' ');
    const detalle = [typeof d.motivo === 'string' ? d.motivo : '', typeof d.resumen === 'string' ? d.resumen : '', typeof d.ahorroMensualEstimado === 'number' ? 'Ahorro mensual estimado al decidir: $ ' + Math.round(d.ahorroMensualEstimado).toLocaleString('es-AR') + ' millones' : ''].filter(Boolean).join(' · ');
    return { id:f.id, fecha:fechaAR(sim, f.dia), clase:CLASES[f.tipo]!, titulo, actores, ...(detalle ? {detalle} : {}) };
  }).filter(r => !q || [r.fecha,r.clase,r.titulo,...r.actores,r.detalle??''].join(' ').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').includes(q));
  const p = Math.max(0, Math.min(Math.floor(pagina), Math.max(0, Math.ceil(todos.length/30)-1)));
  return {total:todos.length,pagina:p,registros:todos.slice(p*30,p*30+30)};
}
