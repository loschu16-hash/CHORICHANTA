/** The guided game (D-094): what is told, where to look, and what the player has to do to go on. */

/** Something the player does for real; the lesson goes on by itself when it happens. */
export type Espera = { seccion: string } | 'medida' | 'tiempo' | 'papel' | 'decidir';
export interface Leccion {
  titulo: string;
  texto: string[];
  /** CSS selector of what is being talked about: it gets outlined. */
  mira?: string;
  espera?: Espera;
  /** What to do, when there is something to do. */
  consigna?: string;
  /** A shortcut to a form, for whoever does not find it. */
  abre?: { nombre: string; accion: string };
}

const pestana = (id: string) => `nav [data-seccion="${id}"]`;

export const LECCIONES: Leccion[] = [
  { titulo: 'Felicitaciones, ganaste', texto: ['Sos Martín Echeverry y hoy asumís la Presidencia. Se trata de llegar al final del mandato sin que te echen, y de dejar el país mejor de como lo recibiste. O, por lo menos, entero.', 'Te explico cada cosa mientras la hacés. Son unos cinco minutos.'] },
  { titulo: 'El tiempo lo manejás vos', mira: '.fecha, .reloj', texto: ['Acá están la fecha y la velocidad. Ahora está en pausa: no pasa nada hasta que lo pongas en marcha.', 'También podés usar la barra espaciadora para pausar y las teclas 1, 2 y 3 para la velocidad.'] },
  { titulo: 'Cuatro años, en una línea', mira: '.mandato', texto: ['La marca amarilla es hoy. Las azules son las elecciones: en 2029 se renueva medio Congreso y en 2031 te juegás la reelección.'] },
  { titulo: 'Cómo está el país', mira: '.indicadores', texto: ['Los números que mira todo el mundo: si te quieren, los precios, el dólar, la deuda. En rojo, lo que está mal.', 'Son los datos que se publican, y salen con atraso, como en la vida. Los precios de este mes los vas a saber el mes que viene.'] },
  { titulo: 'Qué pasó', mira: '.novedades', texto: ['Las noticias del día: leyes, encuestas, paros, peleas. Lo que hiciste vos y lo que te hicieron.'] },
  { titulo: 'Vamos a la economía', mira: pestana('economia'), espera: { seccion: 'economia' }, consigna: 'Tocá «Economía».', texto: ['Cada pestaña es una parte del Gobierno. Empecemos por la que más duele.'] },
  { titulo: 'Las perillas', texto: ['Arriba, lo que podés mover: la tasa de interés, el dólar, los impuestos. Abajo, los gráficos para ver si funcionó.', 'Nada es gratis: subir la tasa frena los precios y también a las empresas. Y casi todo tarda meses en notarse.'] },
  { titulo: 'Ahora, el Congreso', mira: pestana('congreso'), espera: { seccion: 'congreso' }, consigna: 'Tocá «Congreso».', texto: ['Las leyes no salen porque sí. Vamos a contar votos.'] },
  { titulo: 'Te faltan votos', mira: '.hemiciclo', texto: ['Cada punto es una banca. Tu partido, la UCR, se partió: una mitad gobierna con vos y la otra se opone. La Libertad Avanza tiene un acuerdo con tu Gobierno, pero nadie firmó que dure.', 'Para sesionar hace falta que se siente más de la mitad. Los votos se consiguen: con plata para las provincias, con favores o cambiando la ley.'] },
  { titulo: 'A gobernar', mira: pestana('gobernar'), espera: { seccion: 'gobernar' }, consigna: 'Tocá «Gobernar».', texto: ['Acá está todo lo que podés hacer, ordenado por tema.'] },
  { titulo: 'Tu primera medida', espera: 'medida', abre: { nombre: 'Llevame al discurso', accion: 'palabra.discurso' }, consigna: 'Elegí un tono y tocá «Hacerlo». O hacé otra cosa, si ya te sentís con poder.',
    texto: ['Antes de firmar, el juego te dice si es legal. Si no lo es, podés hacerla igual: después aparecen la Justicia y los que se enojan.', 'Empecemos por algo fácil: hablarle al país.'] },
  { titulo: 'Volvé al Escritorio', mira: pestana('escritorio'), espera: { seccion: 'escritorio' }, consigna: 'Tocá «Escritorio».', texto: ['Es tu lugar: ahí llega lo que tenés que firmar.'] },
  { titulo: 'Que corra el tiempo', mira: '.reloj', espera: 'tiempo', consigna: 'Tocá «Normal», o la barra espaciadora.', texto: ['Ya hablaste. Veamos qué contestan.'] },
  { titulo: 'Esperá, que algo va a pasar', mira: '.reloj', espera: 'papel', consigna: 'Dejá correr los días. Si te aburrís, subí la velocidad.', texto: ['Siempre pasa algo. Cuando algo te necesita, el tiempo se detiene solo.'] },
  { titulo: 'Tu primer problema', mira: '.expediente', espera: 'decidir', consigna: 'Elegí una de las opciones.', texto: ['Arriba dice cuándo vence, y en las opciones está marcado lo que pasa si no contestás.', 'No hay respuesta correcta. Todas le caen bien a alguien y mal a otro.'] },
  { titulo: 'Cómo se gana y cómo se pierde', mira: '.objetivos', texto: ['Cada modo tiene sus objetivos, con una fecha en la que se miden.', 'Se pierde de tres formas: en las elecciones, si el Congreso junta los dos tercios para un juicio político, o renunciando. Lo que más te cuida es que la gente llegue a fin de mes.'] },
  { titulo: 'Guardar', mira: '.partida', texto: ['El juego guarda solo el primer día de cada mes y cuando salís. También podés guardar cuando quieras, antes de hacer una locura.', 'En «Sonido» está el volumen de la música y de los clicks.'] },
  { titulo: 'Ya sabés lo que sabe cualquier presidente', texto: ['Podés seguir con esta partida, que arrancó con la economía ordenada, o volver al inicio y elegir otra vida: gobernador, diputado, candidato, o un país en llamas.', 'Si no entendés una palabra, al final del Escritorio está «Ver los primeros pasos», con nueve explicadas.'] },
];

export interface Situacion { seccion: string; hechas: number; velocidad: number; papeles: number; decididas: number }
/** Whether what the lesson asks for has happened since it was opened (`antes`). */
export function cumplida(espera: Espera | undefined, antes: Situacion, ahora: Situacion): boolean {
  if (!espera) return false;
  if (typeof espera === 'object') return ahora.seccion === espera.seccion;
  switch (espera) {
    case 'medida': return ahora.hechas > antes.hechas;
    case 'tiempo': return ahora.velocidad > 0;
    case 'papel': return ahora.papeles > 0;
    case 'decidir': return ahora.decididas > antes.decididas;
  }
}
