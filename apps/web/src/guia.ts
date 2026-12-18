/** What the guide for a first game says, and whether the player still wants it (12D). */

/** What the player can have done already; the desk notes it down. */
export type Hecho = 'mirar' | 'contar' | 'medida' | 'tiempo' | 'decidir';
export interface Paso { hecho: Hecho; titulo: string; texto: string; /** Section it sends to, and how the button names it: 'al Congreso'. */ seccion?: string; boton?: string }

const MEDIDA = { hecho: 'medida', seccion: 'gobernar', boton: 'a Gobierno' } as const;
const TIEMPO: Paso = { hecho: 'tiempo', titulo: 'Poné a correr el tiempo', texto: 'Con los botones de arriba, o con la barra espaciadora. Se detiene solo cuando algo te necesita.' };
const DECIDIR: Paso = { hecho: 'decidir', titulo: 'Contestá lo que llegue al Escritorio', texto: 'Cada papel dice cuándo vence y qué pasa si no contestás. No contestar también es una decisión, y muy argentina.' };

/** Where to look first depends on the office. */
export function pasosDe(jugador: { gobierna: boolean; cargo: string }, modo: string): Paso[] {
  if (modo === 'campania') return [
    { hecho: 'mirar', titulo: 'Mirá cómo viene la pelea', texto: 'En Elecciones te postulás, y ahí mismo se ve quién tiene más fuerza en tu espacio.', seccion: 'elecciones', boton: 'a Elecciones' },
    { ...MEDIDA, titulo: 'Postulate y pedí apoyos', texto: 'Tu espacio lleva un solo candidato. Cada dirigente apoya a uno, y los gobernadores valen doble.' }, TIEMPO, DECIDIR,
  ];
  if (jugador.gobierna) return [
    { hecho: 'mirar', titulo: 'Mirá qué país recibís', texto: 'Arriba están los números que más importan. En Economía están los gráficos, y cada perilla se puede cambiar.', seccion: 'economia', boton: 'a Economía' },
    { hecho: 'contar', titulo: 'Contá los votos', texto: 'Las leyes necesitan el Congreso. Ahí se ve cuántos votos tenés y cuántos te faltan.', seccion: 'congreso', boton: 'al Congreso' },
    { ...MEDIDA, titulo: 'Tomá una medida', texto: 'Antes de firmar, el juego te dice si es legal. Podés hacerla igual: después te la discute la Justicia.' }, TIEMPO, DECIDIR,
  ];
  if (/^(Diputados|Senado) /.test(jugador.cargo)) return [
    { hecho: 'mirar', titulo: 'Mirá qué se está por votar', texto: 'En el Congreso están los proyectos. Tocá uno para ver quién está a favor y quién en contra.', seccion: 'congreso', boton: 'al Congreso' },
    { ...MEDIDA, titulo: 'Presentá algo o salí a hablar', texto: 'Podés presentar un proyecto, buscarle votos o hablar del Gobierno en los medios para que te conozcan.' }, TIEMPO,
    { ...DECIDIR, texto: 'Antes de cada votación te preguntan qué votás. Si no contestás, figurás ausente.' },
  ];
  return [
    { hecho: 'mirar', titulo: 'Mirá cómo está tu provincia', texto: 'Arriba están tu gestión y tu caja, y al costado, en «Los números», los servicios. En Provincias la comparás con las demás.', seccion: 'provincias', boton: 'a Provincias' },
    { ...MEDIDA, titulo: 'Hacé una obra o pedí plata', texto: 'Las obras mejoran tu imagen y vacían la caja. La Nación puede ayudarte, si le das algo a cambio.' }, TIEMPO, DECIDIR,
  ];
}

export const SIGNIFICADOS: [string, string][] = [
  ['Cepo', 'El límite para comprar dólares. Cuida las reservas, y agranda la diferencia con el dólar paralelo.'],
  ['Brecha', 'Cuánto más caro está el dólar paralelo que el oficial. Cuando se agranda, los precios la siguen.'],
  ['Riesgo país', 'Cuánto desconfían de que el país pague. Muy alto quiere decir que nadie te presta.'],
  ['DNU', 'Un decreto que vale como una ley. El Congreso lo puede voltear, pero tienen que rechazarlo las dos Cámaras.'],
  ['Quórum', 'Cuántos legisladores tienen que estar sentados para que una sesión valga: más de la mitad.'],
  ['Comisión y dictamen', 'Por donde pasa un proyecto antes de votarse. Sin dictamen, llega al recinto solo con dos tercios.'],
  ['Coparticipación', 'Los impuestos nacionales que se reparten entre la Nación y las provincias. Nadie está conforme con su parte.'],
  ['ATN', 'Plata que la Nación puede mandarle a una provincia cuando quiere. Y cuando necesita votos.'],
  ['Segunda vuelta', 'Se vota de nuevo entre los dos primeros, si nadie pasó el 45 %, o el 40 % con más de diez puntos de ventaja.'],
];

const CLAVE = 'chorichanta:guia';
/** Without storage (private window), the guide simply shows up every time. */
export function quiereGuia(): boolean {
  try { return localStorage.getItem(CLAVE) !== 'no'; } catch { return true; }
}
export function elegirGuia(quiere: boolean): void {
  try { localStorage.setItem(CLAVE, quiere ? 'si' : 'no'); } catch { /* it will show up again */ }
}
