/** Fictional alternate scenario. Ordinary games keep their constitutional rules. */
import { esProvinciaEl, territoriosEl } from './jurisdicciones';
import { formatAR, formatISO, fromYMD, parseISO, toYMD, type Day } from './calendar';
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
  /** Since D-109: where the starting numbers come from. Older saves do not have it. */
  asuncion?: import('../sistemas/historia/asuncion').ArranqueDeAsuncion;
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
/**
 * Whether whoever governs holds all the power of the State (D-116): the de facto governments, in the whole country,
 * and Rosas, with the «suma del poder público», in Buenos Aires. While it lasts no institution limits, annuls or
 * delays what they sign. Money, society and what comes after still count.
 */
export const poderSupremo = (estado: GameState, hoy: Day): boolean => {
  if (!dictaduraVigente(estado, hoy)) return false;
  const h = historicoDe(estado);
  return !h || h.congreso === 'clausurado' || h.tipo === 'de_facto' || h.id === 'rosas_1835';
};
/** What only whoever holds that power can do. */
export const ACCIONES_SUPREMAS: readonly string[] = ['ejecutivo.acta_institucional', 'justicia.nombrar_juez', 'justicia.remover_juez'];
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
  const h=historicoDe(estado);
  return !h||esProvinciaEl(formatISO(diaHistorico(estado,hoy)),h.ambito,id);
}
export function corteHistoricaDisponible(estado:GameState,hoy:Day):boolean {
  return !historicoDe(estado)||(!gobiernoLocalHistorico(estado)&&diaHistorico(estado,hoy)>=parseISO('1863-01-15'));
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
/** Whether there are national territories, with governors appointed by the President (D-124). */
export const hayTerritorios = (estado: GameState, hoy: Day): boolean =>
  historicoDe(estado)?.ambito === 'nacion' && territoriosEl(formatISO(diaHistorico(estado, hoy))).length > 0;
export function motivoHistorico(estado:GameState,hoy:Day,id:string,params:unknown,instrumento?:string):string|null {
  if(id==='fiscal.aduana_historica'&&!gobiernoLocalHistorico(estado))return 'Solo disponible en los gobiernos históricos de Buenos Aires con aduana propia.';
  if(id==='historia.designar_gobernador'&&!hayTerritorios(estado,hoy))return 'No hay territorios nacionales en esta época.';
  if(!historicoDe(estado))return null;
  const f=diaHistorico(estado,hoy), p=(params??{}) as Record<string,unknown>;
  const antes=(fecha:string)=>f<parseISO(fecha);
  if(id.startsWith('provinciales.')&&!eleccionesProvincialesHistoricasDisponibles(estado,hoy))return 'El calendario electoral provincial moderno no corresponde a este régimen.';
  if(['ejecutivo.intervencion_federal','ejecutivo.finalizar_intervencion','ejecutivo.convocar_acuerdo_federal','ejecutivo.pedir_adhesion','ejecutivo.enviar_ley_convenio','fiscal.asignar_atn'].includes(id)&&gobiernoLocalHistorico(estado))return 'Una gobernación de Buenos Aires no ejerce las competencias federales de una presidencia.';
  if(['ejecutivo.convocar_acuerdo_federal','ejecutivo.pedir_adhesion','ejecutivo.enviar_ley_convenio','fiscal.asignar_atn'].includes(id)&&!coparticipacionHistoricaDisponible(estado,hoy))return 'El régimen de coparticipación federal moderno no existe en esta época.';
  if((id==='fiscal.acuerdo_fmi'||p.organismo==='fmi')&&antes('1956-09-20'))return 'Argentina todavía no es miembro del FMI.';
  if(['economia.fijar_tasa','economia.fijar_crawl','economia.cepo','economia.devaluar'].includes(id)&&antes('1935-01-01'))return 'No existe aún el Banco Central; estos instrumentos modernos no se simulan en esta etapa.';
  // Without a Congress the same measure is signed as a decree-law of its time (D-111).
  if(antes('1994-08-24')&&((instrumento==='dnu'&&!dictaduraVigente(estado,hoy))||id==='ejecutivo.informe_jgm'||id==='ejecutivo.vetar_parcial'||p.cargo==='jefe_gabinete'))return 'La herramienta constitucional moderna corresponde a la reforma de 1994.';
  if((gobiernoLocalHistorico(estado)||!corteHistoricaDisponible(estado,hoy))&&id.startsWith('justicia.'))return 'La justicia federal moderna no está constituida. Los tribunales provinciales o provisorios no se modelan todavía.';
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

/** The engine uses the existing executive role internally, but the playable authority is the
 * historical office and its jurisdiction. No modern national presidency is granted to a governor. */
export function perfilGobiernoHistorico(h:RegimenHistorico, congresoSuspendido=true) {
 const local=h.ambito==='buenos_aires'||h.ambito==='estado_buenos_aires';
 if(h.id==='rosas_1835')return {tipo:'rosismo',titulo:'Gobierno de Buenos Aires · Rosismo',jurisdiccion:'Provincia de Buenos Aires',legislativo:'Sin Congreso nacional; Sala de Representantes provincial',justicia:'Justicia provincial bajo concentración del poder',autoridad:'Gobernador con facultades extraordinarias y suma del poder público; representación exterior delegada.',economia:'Aduana y puerto de Buenos Aires; sin coparticipación nacional.',descripcion:'Rosas no fue presidente. Su influencia confederal dependía del control de la Aduana porteña, de las facultades extraordinarias y de alianzas con las provincias, que conservaron su autonomía.',acciones:['Administrar la Aduana porteña','Negociar con gobernadores autónomos','Administrar los recursos de Buenos Aires'],limites:['No hay presidencia ni Congreso nacionales','No puede intervenir federalmente otras provincias','Sin BCRA, Jefatura de Gabinete ni elecciones nacionales']};
 if(local)return {tipo:'provincial',titulo:h.ambito==='estado_buenos_aires'?'Estado de Buenos Aires':'Gobierno provincial de Buenos Aires',jurisdiccion:'Buenos Aires',legislativo:'Legislatura provincial (no simulada)',justicia:'Justicia provincial (no simulada)',autoridad:'Gobernación provincial, sin autoridad federal sobre las demás provincias.',economia:'Tesoro y aduana porteños; comercio y actividad provincial.',descripcion:'El gobierno porteño negocia con otras jurisdicciones, pero no es una presidencia nacional.',acciones:['Administrar la Aduana porteña','Negociar con otras provincias','Gestionar el Tesoro local'],limites:['Sin Congreso nacional propio','Sin facultad de intervención federal']};
 if(h.ambito==='confederacion')return {tipo:'confederacion',titulo:'Organización de la Confederación',jurisdiccion:'Provincias confederadas',legislativo:congresoSuspendido?'Congreso nacional aún no constituido':'Congreso de la Confederación',justicia:'Organización judicial federal en formación',autoridad:h.cargo,economia:'Ingresos de aduanas y comercio; sin reparto fiscal moderno.',descripcion:'La Confederación construye instituciones nacionales. Buenos Aires estuvo separada entre 1852 y 1861.',acciones:['Gestionar recursos confederados','Negociar con provincias','Organizar las instituciones habilitadas'],limites:['Buenos Aires separada durante el período correspondiente','Sin BCRA ni instrumentos modernos']};
 if(congresoSuspendido&&h.congreso==='clausurado')return {tipo:'de_facto',titulo:'Gobierno de facto',jurisdiccion:'República Argentina',legislativo:'Congreso clausurado',justicia:'Instituciones judiciales limitadas por la ruptura constitucional',autoridad:'Ejecutivo no constitucional; sin mandato democrático ordinario.',economia:'Administración económica con crisis de legitimidad y controles internacionales.',descripcion:'La ruptura constitucional suspende el Congreso y las elecciones. La vulneración de derechos no concede beneficios de juego.',acciones:['Administrar recursos y servicios','Consultar el Consejo de transición'],limites:['Sin legislación bicameral ni elecciones ordinarias','No se recompensa la represión']};
 return {tipo:h.tipo==='interino'||h.tipo==='provisional'?'transicion':'constitucional',titulo:h.tipo==='interino'||h.tipo==='provisional'?'Gobierno de transición':'Gobierno constitucional',jurisdiccion:'República Argentina',legislativo:congresoSuspendido?'Congreso no operativo al inicio':'Congreso nacional',justicia:'Justicia federal según la fecha histórica',autoridad:h.cargo,economia:'Tesoro nacional con instrumentos disponibles según la época.',descripcion:'El Ejecutivo está limitado por el marco institucional de la época. Las herramientas modernas aparecen solo cuando corresponde al modelo histórico.',acciones:['Negociar leyes con el Congreso','Administrar el gobierno','Gestionar relaciones exteriores'],limites:['Respeto de las competencias provinciales','Instrumentos institucionales dependientes de la fecha']};
}
export function gobiernoLocalHistorico(s:GameState):boolean {const h=historicoDe(s);return h?.ambito==='buenos_aires'||h?.ambito==='estado_buenos_aires';}
/** The current provincial-electoral model assumes modern parties and election calendars. */
export function eleccionesProvincialesHistoricasDisponibles(s:GameState,hoy:Day):boolean {
 return !historicoDe(s)||(!dictaduraVigente(s,hoy)&&anioHistorico(s,hoy)>=1912);
}
export function coparticipacionHistoricaDisponible(s:GameState,hoy:Day):boolean{
 return !historicoDe(s)||(!gobiernoLocalHistorico(s)&&anioHistorico(s,hoy)>=1935);
}
