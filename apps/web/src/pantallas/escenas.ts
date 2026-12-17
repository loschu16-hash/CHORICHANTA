/** The pictures that `npm run arte` makes small from arte/ (D-096, D-098), and what each one is for. */
const porNombre = (urls: Record<string, string>): Record<string, string | undefined> => Object.fromEntries(Object.entries(urls).map(([ruta, url]) => [ruta.slice(ruta.lastIndexOf('/') + 1, ruta.lastIndexOf('.')), url]));
export const ESCENAS = porNombre(import.meta.glob('../arte/escenas/*.jpg', { eager: true, query: '?url', import: 'default' }));
export const LOGOS = porNombre(import.meta.glob('../arte/medios/*.png', { eager: true, query: '?url', import: 'default' }));
export const EMBLEMAS = porNombre(import.meta.glob('../arte/partidos/*.png', { eager: true, query: '?url', import: 'default' }));
/** As a background; without the picture, the colour underneath is enough. */
export const fondo = (id: string | undefined): React.CSSProperties => (id && ESCENAS[id] ? { backgroundImage: `url(${ESCENAS[id]})` } : {});

/** Scene → the events it illustrates. */
const DE_QUE: Record<string, string[]> = {
  apagon: ['apagon', 'falta_gas'],
  asado: ['foto_del_asado', 'cam_asado', 'gob_fiesta'],
  campo: ['tractores_en_la_ruta', 'el_campo_no_olvida'],
  carpincho: ['carpincho', 'carpincho_candidato'],
  congreso: ['presidente_de_camara_se_duerme', 'leg_microfono', 'leg_ministerio', 'leg_canje', 'ley_con_errata'],
  cumbre: ['silla_de_la_cumbre', 'traductor', 'tratado_extraviado'],
  dengue: ['dengue'],
  dolar: ['dolar_de_domingo', 'los_cinco_vivos', 'token_presidencial', 'token_en_cero', 'gobernador_rebelde'],
  escandalo: ['audio_filtrado', 'perito_de_voces', 'ministro_en_vivo', 'himno_olvidado', 'influencer_de_ministerio', 'vuelo_del_ministro', 'vice_por_su_cuenta', 'cam_audio', 'cam_encuesta_amiga', 'promesa_en_remera'],
  facultades: ['toma_de_facultades', 'gob_docentes'],
  fondo: ['mision_del_fondo', 'ministros_peleados', 'ministro_se_quiere_ir', 'y_mi_embajada', 'tramite_de_tramites', 'gob_intendentes', 'gob_foto'],
  futbol: ['copa_2028', 'campeones', 'presidente_mufa', 'partido_del_centenario', 'cam_famoso'],
  incendios: ['incendios'],
  inundacion: ['inundacion', 'obras_prometidas'],
  justicia: ['juez_en_la_platea', 'espia_en_bicicleta', 'lancha_del_sindicalista', 'cam_valija'],
  sequia: ['sequia', 'llovio'],
  supermercado: ['remarcacion', 'gondolas_vacias', 'saqueos'],
  victoria: ['cam_jingle', 'cam_pacto'],
};
const DE_EVENTO = new Map(Object.entries(DE_QUE).flatMap(([escena, eventos]) => eventos.map((e) => [e, escena])));
/** Scene for other kinds of decision, by how their type starts. */
const DE_TIPO: Record<string, string> = { voto: 'congreso', cafe_de_pasillo: 'congreso', interpelacion: 'congreso', reunificar: 'congreso', conflicto: 'cumbre', cumbre: 'cumbre', invitacion: 'cumbre', posicion: 'cumbre', procesado: 'justicia', indemnizacion: 'justicia', pregunta: 'escandalo', debate: 'victoria', oferta_cargo: 'fondo', pedido_de_fondos: 'fondo' };
export const EVENTOS_CON_ESCENA = [...DE_EVENTO.keys()];
export function escenaDe(tipo: string): string | undefined {
  const [clase, evento = ''] = tipo.split(':') as [string, string?];
  return clase === 'evento' ? DE_EVENTO.get(evento) : DE_TIPO[clase];
}
