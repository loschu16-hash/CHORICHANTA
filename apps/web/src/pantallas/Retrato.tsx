/** The small copies that `npm run arte` makes of arte/retratos; whoever has none shows initials. */
const RETRATOS = import.meta.glob('../arte/retratos/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const POR_ID = new Map(Object.entries(RETRATOS).map(([ruta, url]) => [ruta.slice(ruta.lastIndexOf('/') + 1, ruta.lastIndexOf('.')), url]));

const iniciales = (nombre: string) => {
  const partes = nombre.replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean);
  return `${partes[0]?.[0] ?? '?'}${partes.length > 1 ? partes.at(-1)![0] : ''}`;
};

/** Decorative: the name is always written next to it. */
export function Retrato({ id, nombre }: { id: string; nombre: string }) {
  const historicos: Record<string,string> = {
    'Juan Manuel de Rosas':'rosas','Justo José de Urquiza':'urquiza','Bartolomé Mitre':'mitre',
    'Domingo Faustino Sarmiento':'sarmiento','Nicolás Avellaneda':'avellaneda','Julio Argentino Roca':'roca',
    'Hipólito Yrigoyen':'yrigoyen','Juan Domingo Perón':'peron','Raúl Alfonsín':'alfonsin',
    'Carlos Saúl Menem':'menem','Fernando de la Rúa':'delarua','Eduardo Duhalde':'duhalde',
    'Néstor Kirchner':'nestor','Cristina Fernández de Kirchner':'cristina','Mauricio Macri':'macri',
    'Alberto Fernández':'alberto','Javier Milei':'milei','Jorge Rafael Videla':'videla',
    "Vicente López y Planes":"vicente_lopez_y_planes",
    "Manuel Guillermo Pinto":"manuel_guillermo_pinto",
    "Valentín Alsina":"valentin_alsina",
    "Pastor Obligado":"pastor_obligado",
    "Felipe Llavallol":"felipe_llavallol",
    "Santiago Derqui":"santiago_derqui",
    "Juan Esteban Pedernera":"juan_esteban_pedernera",
    "Miguel Juárez Celman":"miguel_juarez_celman",
    "Carlos Pellegrini":"carlos_pellegrini",
    "Luis Sáenz Peña":"luis_saenz_pena",
    "José Evaristo Uriburu":"jose_evaristo_uriburu",
    "Manuel Quintana":"manuel_quintana",
    "José Figueroa Alcorta":"jose_figueroa_alcorta",
    "Roque Sáenz Peña":"roque_saenz_pena",
    "Victorino de la Plaza":"victorino_de_la_plaza",
    "Marcelo Torcuato de Alvear":"marcelo_torcuato_de_alvear",
    "José Félix Uriburu":"jose_felix_uriburu",
    "Agustín Pedro Justo":"agustin_pedro_justo",
    "Roberto Marcelino Ortiz":"roberto_marcelino_ortiz",
    "Ramón Castillo":"ramon_castillo",
    "Arturo Rawson":"arturo_rawson",
    "Pedro Pablo Ramírez":"pedro_pablo_ramirez",
    "Edelmiro Julián Farrell":"edelmiro_julian_farrell",
    "Eduardo Lonardi":"eduardo_lonardi",
    "Pedro Eugenio Aramburu":"pedro_eugenio_aramburu",
    "Arturo Frondizi":"arturo_frondizi",
    "José María Guido":"jose_maria_guido",
    "Arturo Umberto Illia":"arturo_umberto_illia",
    "Juan Carlos Onganía":"juan_carlos_ongania",
    "Roberto Marcelo Levingston":"roberto_marcelo_levingston",
    "Alejandro Agustín Lanusse":"alejandro_agustin_lanusse",
    "Héctor José Cámpora":"hector_jose_campora",
    "Raúl Alberto Lastiri":"raul_alberto_lastiri",
    "María Estela Martínez de Perón":"maria_estela_martinez_de_peron",
    "Roberto Eduardo Viola":"roberto_eduardo_viola",
    "Leopoldo Fortunato Galtieri":"leopoldo_fortunato_galtieri",
    "Reynaldo Benito Bignone":"reynaldo_benito_bignone",
    "Ramón Puerta":"ramon_puerta",
    "Adolfo Rodríguez Saá":"adolfo_rodriguez_saa",
    "Eduardo Camaño":"eduardo_camano",
  };
  const historico = historicos[nombre];
  const url = historico ? POR_ID.get('historico_'+historico) : id.startsWith('hist_min_') || id === 'martin_echeverry' && nombre !== 'Martín Echeverry' ? undefined : POR_ID.get(id);
  return url ? <img className="retrato" src={url} alt="" loading="lazy" /> : <span className="retrato" aria-hidden="true">{iniciales(nombre)}</span>;
}
