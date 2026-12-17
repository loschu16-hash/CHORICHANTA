/** Apart from the rest so that the screen can name them without loading the engine. */
export const AREAS = {
  calendario: 'Calendario',
  gobierno: 'Gobierno',
  congreso: 'Congreso',
  justicia: 'Justicia',
  elecciones: 'Elecciones y partidos',
  economia: 'Economía',
  calle: 'Calle',
  provincias: 'Provincias',
  mundo: 'Mundo',
  medios: 'Medios',
  palabra: 'Dichos',
  alarma: 'Urgente',
  personajes: 'Movidas de otros',
} as const;
export type Area = keyof typeof AREAS;
