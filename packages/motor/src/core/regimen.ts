/** Fictional alternate scenario. Ordinary games keep their constitutional rules. */
import { formatAR, fromYMD, parseISO, toYMD, type Day } from './calendar';
import type { GameState } from './state';
export const RETORNO_DEMOCRATICO = fromYMD(2029, 3, 1);
export type PasoTransicion = 'observacion' | 'dialogo' | 'garantias' | 'convocatoria';
export interface ConsejoRegimen {
  pasos: Partial<Record<PasoTransicion, { dia: Day; motivo: string }>>;
  retorno: Day;
  completado: boolean;
}
export const nuevoConsejo = (): ConsejoRegimen => ({ pasos: {}, retorno: RETORNO_DEMOCRATICO, completado: false });
export const consejoDe = (estado: GameState): ConsejoRegimen =>
  (estado.modos as { consejo?: ConsejoRegimen } | undefined)?.consejo ?? nuevoConsejo();
/** Historical identity and institutional context; the economic model is an alternate simulation. */
export interface RegimenHistorico {
  id: string; nombre: string; cargo: string; partido: string | null; desde: string; hasta: string | null;
  tipo: string; regimen: string; ambito: string;
  congreso: 'nacional' | 'sin_congreso' | 'clausurado';
  apertura?: string;
  contexto?: import('../sistemas/historia/ambientacion').ContextoHistorico;
}
export const historicoDe = (estado: GameState): RegimenHistorico | undefined =>
  (estado.modos as { historico?: RegimenHistorico } | undefined)?.historico;
/** Days between the engine's calendar and the historical one: 0 outside a historical game. */
export function desfaseHistorico(estado: GameState): number {
  const h = historicoDe(estado);
  return h ? parseISO(h.desde) - estado.meta.fechaInicio : 0;
}
export function diaHistorico(estado: GameState, hoy: Day): Day {
  return hoy + desfaseHistorico(estado);
}
/** A day as the player reads it ('dd/mm/aaaa'): the historical date in a historical game. */
export function fechaTexto(estado: GameState, dia: Day): string {
  return formatAR(diaHistorico(estado, dia));
}
/** True when ordinary legislative/electoral machinery must not operate. Also covers pre-national scenarios, without calling them dictatorships in the UI. */
export const dictaduraVigente = (estado: GameState, hoy: Day): boolean => {
  const h = historicoDe(estado);
  if (h?.congreso === 'sin_congreso') return !h.apertura || diaHistorico(estado,hoy) < parseISO(h.apertura);
  if (h?.congreso === 'clausurado') return hoy < consejoDe(estado).retorno;
  return (estado.modos as { modo?: string } | undefined)?.modo === 'dictadura' && hoy < consejoDe(estado).retorno;
};
/** What only exists with a sitting Congress and elections. The engine refuses it and the menu hides it
 * while dictaduraVigente; besides, the engine refuses any measure framed as a law. */
export const SISTEMAS_CON_CONGRESO: readonly string[] = ['congreso', 'elecciones', 'campania'];
export const ACCIONES_CON_CONGRESO: readonly string[] = [
  'ejecutivo.vetar_parcial', 'ejecutivo.pedir_apoyo', 'ejecutivo.discurso_apertura', 'ejecutivo.informe_jgm', 'ejecutivo.enviar_ley_convenio', 'presupuesto.presentar_proyecto',
];
export const requiereCongreso = (a: { id: string; sistema: string }): boolean => SISTEMAS_CON_CONGRESO.includes(a.sistema) || ACCIONES_CON_CONGRESO.includes(a.id);
export const consejoDisponible = (estado: GameState, hoy: Day): boolean =>
  dictaduraVigente(estado,hoy) && historicoDe(estado)?.congreso !== 'sin_congreso';

/** Date-dependent availability; the real legal check still runs for permitted actions.
 * Before formal institutions exist, modern actions are not silently offered. */
export const anioHistorico = (estado:GameState,hoy:Day):number => toYMD(diaHistorico(estado,hoy)).y;
export function formatoHistoricoDisponible(estado:GameState,hoy:Day,formato:string):boolean {
  if(!historicoDe(estado))return true;
  const f=diaHistorico(estado,hoy);
  return f>=parseISO(({radio:'1920-08-27',television:'1951-10-17',portal:'1995-01-01',streaming:'2010-01-01'} as Record<string,string>)[formato]??'1800-01-01');
}
export function entidadHistoricaDisponible(estado:GameState,hoy:Day,id:string):boolean {
  if(!historicoDe(estado))return true;
  const f=diaHistorico(estado,hoy);
  return f>=parseISO(({fmi:'1956-09-20',banco_mundial:'1956-01-01',bid:'1959-01-01',onu:'1945-10-24',oea:'1948-01-01',union_europea:'1993-11-01'} as Record<string,string>)[id]??'1800-01-01');
}
export function provinciaHistoricaDisponible(estado:GameState,hoy:Day,id:string):boolean {
  const h=historicoDe(estado);if(!h)return true;
  if(h.ambito==='confederacion'&&diaHistorico(estado,hoy)<parseISO('1861-12-12')&&id==='buenos_aires')return false;
  const f=diaHistorico(estado,hoy);
  return f>=parseISO(({caba:'1880-09-21',chaco:'1951-08-08',la_pampa:'1951-08-08',misiones:'1953-12-10',formosa:'1955-06-28',neuquen:'1955-06-28',rio_negro:'1955-06-28',chubut:'1955-06-28',santa_cruz:'1955-06-28',tierra_del_fuego:'1990-04-26',jujuy:'1834-11-18'} as Record<string,string>)[id]??'1800-01-01');
}
export function corteHistoricaDisponible(estado:GameState,hoy:Day):boolean {
  return !historicoDe(estado)||diaHistorico(estado,hoy)>=parseISO('1863-01-15');
}
export function ministerioHistoricoDisponible(estado:GameState,hoy:Day,cargo:string):boolean {
  const h=historicoDe(estado);if(!h)return true;
  const y=anioHistorico(estado,hoy);
  if(cargo==='jefe_gabinete')return y>=1995;
  const id=cargo.replace(/^ministro:/,'');
  const carteras=(estado.ejecutivo as {ministerios?:Record<string,unknown>}|undefined)?.ministerios;
  if(carteras)return Object.hasOwn(carteras,id);
  if(h.ambito==='buenos_aires'||h.ambito==='estado_buenos_aires')return ['economia','relaciones_exteriores','defensa','interior'].includes(id);
  if(y<1898)return ['interior','economia','relaciones_exteriores','defensa','justicia'].includes(id);
  if(y<1949)return !['salud','capital_humano','seguridad'].includes(id);
  return id!=='capital_humano'||y>=2023;
}
export function motivoHistorico(estado:GameState,hoy:Day,id:string,params:unknown,instrumento?:string):string|null {
  if(!historicoDe(estado))return null;
  const f=diaHistorico(estado,hoy), p=(params??{}) as Record<string,unknown>;
  const antes=(fecha:string)=>f<parseISO(fecha);
  if((id==='fiscal.acuerdo_fmi'||p.organismo==='fmi')&&antes('1956-09-20'))return 'Argentina todavía no es miembro del FMI.';
  if(['economia.fijar_tasa','economia.fijar_crawl','economia.cepo','economia.devaluar'].includes(id)&&antes('1935-01-01'))return 'No existe aún el Banco Central; estos instrumentos modernos no se simulan en esta etapa.';
  if(antes('1994-08-24')&&(instrumento==='dnu'||id==='ejecutivo.informe_jgm'||id==='ejecutivo.vetar_parcial'||p.cargo==='jefe_gabinete'))return 'La herramienta constitucional moderna corresponde a la reforma de 1994.';
  if(!corteHistoricaDisponible(estado,hoy)&&id.startsWith('justicia.'))return 'La justicia federal moderna no está constituida. Los tribunales provinciales o provisorios no se modelan todavía.';
  if(typeof p.cargo==='string'&&(p.cargo==='jefe_gabinete'||p.cargo.startsWith('ministro:'))&&!ministerioHistoricoDisponible(estado,hoy,p.cargo))return 'Esta cartera ministerial no existe en el escenario histórico.';
  if(['buenos_aires','estado_buenos_aires'].includes(historicoDe(estado)!.ambito)&&typeof p.provincia==='string'&&p.provincia!=='buenos_aires'&&['fiscal.asignar_atn','ejecutivo.intervencion_federal','ejecutivo.finalizar_intervencion'].includes(id))return 'El gobernador de Buenos Aires no controla las otras provincias.';
  if(antes('1920-08-27')&&id==='medios.cadena_nacional')return 'La radiodifusión todavía no existe.';
  if(antes('1935-01-01')&&['fiscal.asignar_atn','ejecutivo.enviar_ley_convenio'].includes(id))return 'Este régimen de coparticipación y aportes no corresponde a la época.';
  if((p.tributo==='iva'&&antes('1975-01-01'))||(p.tributo==='ganancias'&&antes('1932-01-01'))||(p.tributo==='debitos_creditos'&&antes('2001-01-01')))return 'Ese tributo todavía no forma parte del sistema fiscal.';
  for(const k of ['pais','destino','organismo'])if(typeof p[k]==='string'&&!entidadHistoricaDisponible(estado,hoy,p[k] as string))return 'La entidad internacional todavía no existe o Argentina no participa.';
  if(typeof p.provincia==='string'&&!provinciaHistoricaDisponible(estado,hoy,p.provincia))return 'El territorio aún no constituye una provincia.';
  if(typeof p.tratado==='string'&&antes('1991-01-01'))return 'Este catálogo de tratados corresponde al marco internacional posterior a 1991.';
  return null;
}
