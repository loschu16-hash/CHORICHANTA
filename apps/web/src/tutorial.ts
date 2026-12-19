/** The guided game (D-094): what is told, where to look, and what the player has to do to go on. */

/** Something the player does for real; the lesson goes on by itself when it happens. */
export type Espera = { seccion: string } | { lado: string } | 'medida' | 'tiempo' | 'papel' | 'decidir';
/** The sums of a country in the smallest size (D-124): nothing here touches the game. */
export interface Salida { id: string; nombre: string; recauda: number; gasta: number; cubre: string; cuesta: string }
export const EJERCICIO: { recauda: number; gasta: number; salidas: Salida[] } = {
  recauda: 100, gasta: 110,
  salidas: [
    { id: 'recortar', nombre: 'Gastar 10 menos', recauda: 100, gasta: 100, cubre: 'Las cuentas cierran.', cuesta: 'Alguien deja de cobrar algo: un sueldo, una obra, un remedio. Y suele salir a la calle.' },
    { id: 'impuestos', nombre: 'Cobrar 10 más', recauda: 110, gasta: 110, cubre: 'Las cuentas cierran.', cuesta: 'Lo paga la gente o las empresas, que gastan y producen menos. Subir un impuesto pasa por el Congreso.' },
    { id: 'prestado', nombre: 'Pedir 10 prestados', recauda: 100, gasta: 110, cubre: 'El déficit sigue: lo tapa la deuda.', cuesta: 'Hay que devolver los 10, con intereses. Si te presta el FMI, además te pide metas.' },
    { id: 'emitir', nombre: 'Imprimir 10', recauda: 100, gasta: 110, cubre: 'El déficit sigue: lo tapan billetes nuevos.', cuesta: 'Más billetes para las mismas cosas empujan los precios. Lo paga, sobre todo, el que cobra en pesos.' },
  ],
};

export const CAPITULOS = ['Para empezar', 'La pantalla', 'La economía', 'El Congreso', 'Las provincias', 'La gente', 'Gobernar', 'A jugar', 'Ganar y perder'] as const;
export interface Leccion {
  capitulo: number;
  titulo: string;
  texto: string[];
  /** CSS selector of what is being talked about: it is lit, and the card points at it. */
  mira?: string;
  espera?: Espera;
  /** What to do, when there is something to do. */
  consigna?: string;
  /** The sums to play with, inside the card. */
  ejercicio?: true;
  /** A shortcut to a form, for whoever does not find it. */
  abre?: { nombre: string; accion: string };
}

const pestana = (id: string) => `.secciones [data-seccion="${id}"]`;
const dato = (id: string) => `.tira [data-dato="${id}"]`;
const ir = (capitulo: number, id: string, nombre: string, titulo: string, texto: string): Leccion => ({ capitulo, titulo, texto: [texto], mira: pestana(id), espera: { seccion: id }, consigna: `Tocá «${nombre}».` });

export const LECCIONES: Leccion[] = [
  { capitulo: 0, titulo: 'Felicitaciones, ganaste', texto: ['Sos Martín Echeverry y hoy asumís la Presidencia. Se trata de llegar al final del mandato sin que te echen, y de dejar el país mejor de como lo recibiste. O, por lo menos, entero.', 'Te voy a mostrar cada parte de la pantalla, y después gobernamos juntos. Lo que está iluminado es de lo que hablamos.'] },
  { capitulo: 1, titulo: 'Este sos vos', mira: '.quien', texto: ['Tu nombre y tu cargo. En otros modos podés ser gobernador, diputado o candidato, y acá vas a ver otra cara.'] },
  { capitulo: 1, titulo: 'El tiempo lo manejás vos', mira: '.fecha, .reloj', texto: ['La fecha y la velocidad. Ahora está en pausa: no pasa nada hasta que lo pongas en marcha.', 'También sirven la barra espaciadora, para pausar, y las teclas 1, 2 y 3.'] },
  { capitulo: 1, titulo: 'Cuatro años, en una línea', mira: '.mandato', texto: ['La marca amarilla es hoy. Las otras dos son las elecciones: en 2029 se renueva medio Congreso, y en 2031 te jugás la reelección.'] },
  { capitulo: 1, titulo: 'Cuánto te quieren', mira: dato('aprobacion'), texto: ['Tu aprobación, según las encuestas. Con más de 45 te respetan. Con menos de 30, hasta los tuyos se sacan la foto con otro.', 'Todavía no hay encuestas: hoy empezaste.'] },
  { capitulo: 1, titulo: 'Cuánto podés hacer', mira: dato('gobernabilidad'), texto: ['La gobernabilidad suma tus votos en el Congreso, los gobernadores que te acompañan y la paz en la calle. Baja quiere decir que te va a costar todo.'] },
  { capitulo: 1, titulo: 'Los precios', mira: dato('ipc'), texto: ['La inflación del último mes que se publicó. Es lo que más pesa en lo que la gente piensa de vos.', 'Sale con atraso, como en la vida: la de este mes la vas a saber el mes que viene.'] },
  { capitulo: 1, titulo: 'Los dólares', mira: `${dato('oficial')}, ${dato('reservas')}, ${dato('riesgo')}`, texto: ['Cuánto sale el dólar, cuántos le quedan al Banco Central y cuánto desconfían de que pagues.', 'Si se acaban las reservas, se termina la fiesta. Si algo está mal, acá se pone en rojo.'] },
  { capitulo: 1, titulo: 'Qué pasó', mira: '.lado', texto: ['Las noticias: leyes, encuestas, paros, peleas. Lo que hiciste vos y lo que te hicieron.'] },
  { capitulo: 1, titulo: 'Todos los números', mira: '.lado .pestanas', espera: { lado: 'numeros' }, consigna: 'Tocá «Los números».', texto: ['Si querés más detalle que el de arriba, está acá al lado.'] },
  { capitulo: 1, titulo: 'Con su historia', mira: '.indicadores', texto: ['Cada número dice de dónde sale y, cuando hay datos, dibuja cómo viene. Podés cambiar entre esto y las noticias cuando quieras.'] },
  { capitulo: 1, titulo: 'El menú', mira: '.secciones', texto: ['Todo el juego está en estas once secciones: tu despacho, el poder y el país. Vamos a recorrer las importantes.'] },
  ir(2, 'economia', 'Economía', 'Empecemos por la que duele', 'Es donde se ganan y se pierden los gobiernos.'),
  { capitulo: 2, titulo: 'Las perillas', mira: '.perillas', texto: ['Esto es lo que podés mover: la tasa de interés, el dólar, el cepo. Cada una tiene su botón para cambiarla.', 'Nada es gratis. Subir la tasa frena los precios, y también a las empresas.'] },
  { capitulo: 2, titulo: 'Los gráficos', mira: '.graficos', texto: ['Para ver si funcionó. Pasá el mouse por arriba y te dice el valor de cada mes.', 'Paciencia: casi todo tarda meses en notarse.'] },
  { capitulo: 2, titulo: 'Una cuenta para practicar', ejercicio: true, texto: ['Un país recauda 100 y gasta 110. Le faltan 10: eso es el déficit. Probá las cuatro salidas. No cambian tu partida.', 'Todas cuestan algo. Ninguna es la correcta: depende de a quién le cae y de lo que aguantes.'] },
  ir(3, 'congreso', 'Congreso', 'Ahora, los votos', 'Las leyes no salen porque sí.'),
  { capitulo: 3, titulo: 'Cada punto es una banca', mira: '.hemiciclo', texto: ['De izquierda a derecha, por lo que piensan, y con el color de cada partido: rojo la UCR, violeta La Libertad Avanza, amarillo el PRO, azul Unión por la Patria, celeste el Peronismo.', 'Tu partido, la UCR, se sienta junto y vota dividido: la mitad te acompaña y la otra mitad te hace la vida imposible.'] },
  { capitulo: 3, titulo: 'Contá siempre', mira: 'main .bloques', texto: ['Quién tiene cuántos y quién los conduce. «Con acuerdo» quiere decir que suelen acompañarte, no que te deban nada.', 'Para sesionar hace falta que se siente más de la mitad. Los votos se consiguen con plata para las provincias, con favores o cambiando la ley.'] },
  { capitulo: 3, titulo: 'Si no te gusta una ley', mira: 'main .bloques', texto: ['Podés vetarla, entera o en parte, en los diez días hábiles que siguen a la sanción. Si no hacés nada, queda promulgada.', 'El Congreso puede insistir con dos tercios en cada cámara. Entonces la ley sale igual, y se nota que perdiste.'] },
  ir(4, 'provincias', 'Provincias', 'Los dueños del interior', 'Veinticuatro gobernadores, y casi todos te quieren pedir algo.'),
  { capitulo: 4, titulo: 'El mapa', mira: '.provincias .mapa', texto: ['Azul, te llevás bien. Rojo, no. Tocá una provincia para ver quién la gobierna y cómo están sus cuentas.', 'Los gobernadores influyen en cómo votan sus diputados y senadores. Un buen trato con ellos vale más que un discurso.'] },
  { capitulo: 4, titulo: 'Esto no lo decidís vos', mira: '.provincias', texto: ['Las escuelas, los hospitales y la policía de cada provincia son de la provincia. Vos podés mandar plata, negociar o hacer leyes nacionales.', 'Lo mismo con la Justicia: podés proponer jueces, no dictar sentencias. Cuando algo no es tuyo, el juego te dice de quién es.'] },
  ir(5, 'sociedad', 'Sociedad', 'La gente', 'Los que te votaron, y los que no.'),
  { capitulo: 5, titulo: 'No todos viven lo mismo', mira: 'main .datos', texto: ['Cuánto te aprueba cada sector, por qué, y quiénes están por salir a la calle. La misma medida le puede gustar a uno y fundir a otro.'] },
  ir(6, 'gobernar', 'Gobierno', 'Y ahora, a gobernar', 'Todo lo que podés hacer está acá, ordenado por tema.'),
  { capitulo: 6, titulo: 'Buscá lo que quieras hacer', mira: '.gobernar .arriba', texto: ['Escribí «dólar», «paro» o «embajador» y aparecen las medidas. Al lado dice cuántas reuniones te quedan esta semana: negociar lleva tiempo.'] },
  { capitulo: 6, titulo: 'Tu primera medida', mira: '.acto, .gobernar', espera: 'medida', abre: { nombre: 'Llevame al discurso', accion: 'palabra.discurso' }, consigna: 'Tocá «Llevame al discurso», elegí un tono y después «Confirmar medida».',
    texto: ['Empecemos por algo fácil: hablarle al país.', 'Antes de firmar, el juego te dice si es legal. Si no lo es, podés hacerla igual: después aparecen la Justicia y los que se enojan.'] },
  { capitulo: 6, titulo: 'Antes y después', mira: '.recibo', texto: ['Cada medida deja un recibo: qué cambió hoy, qué falta y para cuándo. «Ver qué cambia» te muestra lo mismo antes de confirmar.', 'Si la medida necesita una ley, el recibo dice «En trámite»: todavía no cambió nada.'] },
  ir(7, 'escritorio', 'Escritorio', 'Volvé a tu escritorio', 'Es donde llega lo que tenés que firmar.'),
  { capitulo: 7, titulo: 'Que corra el tiempo', mira: '.reloj', espera: 'tiempo', consigna: 'Tocá «Normal», o la barra espaciadora.', texto: ['Ya hablaste. Veamos qué contestan.'] },
  { capitulo: 7, titulo: 'Esperá, que algo va a pasar', mira: '.reloj', espera: 'papel', consigna: 'Dejá correr los días. Si te aburrís, subí la velocidad.', texto: ['Siempre pasa algo. Cuando algo te necesita, el tiempo se detiene solo.'] },
  { capitulo: 7, titulo: 'Tu primer problema', mira: '.expediente', espera: 'decidir', consigna: 'Elegí una de las opciones.', texto: ['Arriba dice cuándo vence, y entre las opciones está marcado lo que pasa si no contestás.', 'No hay respuesta correcta. Todas le caen bien a alguien y mal a otro.'] },
  { capitulo: 8, titulo: 'Tus objetivos', mira: '.objetivos', texto: ['Cada modo tiene los suyos, con la fecha en la que se miden. Acá ves cómo venís.'] },
  { capitulo: 8, titulo: 'Cómo se pierde', texto: ['De tres formas: en las elecciones, si el Congreso junta los dos tercios para un juicio político, o renunciando.', 'Tres consejos: mirá las reservas, no te pelees con todos a la vez, y mandá el presupuesto en septiembre.'] },
  { capitulo: 8, titulo: 'Guardar', mira: '.partida', texto: ['El juego guarda solo el primer día de cada mes y cuando salís. También podés guardar cuando quieras, antes de hacer una locura.', 'En «Sonido» está el volumen de la música y de los clicks.'] },
  { capitulo: 8, titulo: 'Ya sabés lo que sabe cualquier presidente', texto: ['Podés seguir con esta partida, que arrancó con la economía ordenada, o volver al inicio y elegir otra vida: gobernador, diputada, candidato, o un país en llamas.', 'Si no entendés una palabra, al final del Escritorio está «Ver los primeros pasos», con nueve explicadas.'] },
];

export interface Situacion { seccion: string; lado: string; hechas: number; velocidad: number; papeles: number; decididas: number }
/** Whether what the lesson asks for has happened since it was opened (`antes`). */
export function cumplida(espera: Espera | undefined, antes: Situacion, ahora: Situacion): boolean {
  if (!espera) return false;
  if (typeof espera === 'object') return 'lado' in espera ? ahora.lado === espera.lado : ahora.seccion === espera.seccion;
  switch (espera) {
    case 'medida': return ahora.hechas > antes.hechas;
    case 'tiempo': return ahora.velocidad > 0;
    case 'papel': return ahora.papeles > 0;
    case 'decidir': return ahora.decididas > antes.decididas;
  }
}
