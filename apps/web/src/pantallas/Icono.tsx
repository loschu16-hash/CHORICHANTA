/** Line icons drawn for the game, all on the same 24 × 24 grid. Decorative: the name is always written next to them. */
const TRAZOS: Record<string, string> = {
  archivo: 'M3 6h7l2 2h9v12H3zM7 13h10M7 16h8',
  // One per game mode (content/modos/modos.yaml): it stands for the mode, whoever is chosen to play it.
  modo_introduccion: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM16 8l-2.500 5.500L8 16l2.500-5.500zM12 3v1.800M12 19.200V21',
  modo_presidente: 'M12 10a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM4 21c0-5 3-8 8-8s8 3 8 8zM7.300 14.800l6 6.200M10.600 13.200l7.500 7.800',
  modo_crisis: 'M5 20h14v-2.500H5zM7.500 17.500V13a4.500 4.500 0 0 1 9 0v4.500M12 12.500v5M12 3v2.500M4.800 5.800l1.800 1.800M19.200 5.800l-1.800 1.800M2.500 12h2M19.500 12h2',
  modo_alternativa: 'M12 21v-6.500M12 14.500C12 10 6 10.500 6 4M12 14.500c0-4.500 6-4 6-10.500M3.300 6.700 6 4l2.700 2.700M15.300 6.700 18 4l2.700 2.700',
  modo_gobernador: 'M8 3l7 .5 1 3.500 3.500 1.500-.5 5-3.500 1.500-.5 3.500-4 2.500-2-4-4-1.500 1-4.500L5 8.500zM11.500 13a1.800 1.800 0 1 0 0-3.600 1.800 1.800 0 0 0 0 3.600Z',
  modo_legislador: 'M2.6 18h.8M3.8000000000000003 13.5h.8M7.1 10.2h.8M11.6 9h.8M16.1 10.2h.8M19.400000000000002 13.5h.8M20.6 18h.8M6.8 18h.8M8.2 14.6h.8M11.6 13.2h.8M15 14.6h.8M16.400000000000002 18h.8M10.200 21v-3.500h3.600V21z',
  modo_campania: 'M3.500 11.500h17v9h-17zM8 11.500v-8h8v8M10.500 6h3M10.500 8.500h3M8.500 11.500h7M9 16h6',
  modo_dictadura: 'M3 9l9-5.500L21 9zM5 9v11M19 9v11M3 20.500h18M8.500 13.500h7V18h-7zM10 13.500V12.300a2 2 0 0 1 4 0v1.200',
  modo_libre: 'M5.500 3.500v5M5.500 12.500v8M12 3.500v9M12 16.500v4M18.500 3.500v3M18.500 10.500v10M3.500 10.500h4M10 14.500h4M16.500 8.500h4',
  escritorio: 'M3 10h18M5 10v9M19 10v9M9 10V6h6v4M14 10v5h5',
  gobernar: 'M4 20h9M14.5 4.5l5 5L10 19H5v-5zM12 7l5 5',
  gabinete: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11ZM3 20c0-3.6 2.6-6 6-6s6 2.4 6 6M16 5a3 3 0 0 1 0 6M17 14c2.500.4 4 2.700 4 6',
  congreso: 'M3 20h18M4 17h16M6 17v-6M10 17v-6M14 17v-6M18 17v-6M4 11h16M6 11a6 6 0 0 1 12 0M12 5V3',
  provincias: 'M9 4 3 6.500v13.500l6-2.500 6 2.500 6-2.500V4l-6 2.500zM9 4v13.500M15 6.500V20',
  economia: 'M4 20V4M4 20h16M7 15l4-4 3 3 6-7M20 11V7h-4',
  sociedad: 'M12 20s-7.500-4.600-7.500-10A4.200 4.200 0 0 1 12 7.400 4.200 4.200 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10Z',
  diario: 'M4 5h13v14H5.500A1.500 1.500 0 0 1 4 17.500zM17 9h3v8.500a1.500 1.500 0 0 1-3 0M7 9h7M7 12.500h7M7 16h4',
  justicia: 'M12 4v16M7 20h10M5 7h14M5 7l-2.500 6a2.700 2.700 0 0 0 5 0zM19 7l-2.500 6a2.700 2.700 0 0 0 5 0z',
  mundo: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3.500 6 3.500 9s-.5 6-3.500 9c-3-3-3.500-6-3.500-9S9 6 12 3Z',
  elecciones: 'M4 11h16v9H4zM8 11V4h8v7M10 7.500l1.500 1.500L14.500 6M9 14.500h6',
  aprobacion: 'M7 11v9H4v-9zM7 12l4-8c1.800 0 2.600 1.200 2.200 3L12.700 10H19a1.600 1.600 0 0 1 1.600 2l-1.500 6.500A2 2 0 0 1 17 20H7',
  gobernabilidad: 'M12 3 5 6v5.500c0 4.500 3 7.500 7 9.500 4-2 7-5 7-9.500V6zM9 12l2 2 4-4.500',
  ipc: 'M4 5h2.500l2 10h9l2-7H7.500M10 19.500h.01M16 19.500h.01',
  oficial: 'M12 3v18M16.500 7.500C16 6 14.300 5.300 12 5.300c-2.600 0-4.300 1.100-4.300 3C7.700 12.800 17 10.700 17 15.500c0 2-1.900 3.200-5 3.200-2.700 0-4.600-.9-5.200-2.700',
  reservas: 'M4 8h16v11H4zM7 8V5.500h10V8M12 16a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z',
  riesgo: 'M12 4 2.500 20h19zM12 10v5M12 17.500h.01',
  caja: 'M4 8h16v11H4zM7 8V5.500h10V8M12 16a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z',
  gestion: 'M4 20h16M6 20v-7h3.500v7M10.500 20V8H14v12M15 20V4h3.500v16',
  conocido: 'M12 4l2.500 5 5.500.8-4 3.900.9 5.500L12 16.600 7.100 19.200l.9-5.500-4-3.900 5.500-.8z',
  trato: 'M3 12l4-4 4 3 3-3 7 5-4 5-3-2-3 3-4-3z',
};
export const hayIcono = (id: string) => id in TRAZOS;
/** The icon of a game mode; one added without its own drawing gets the free mode's. */
export const iconoDeModo = (modo: string) => (hayIcono(`modo_${modo}`) ? `modo_${modo}` : 'modo_libre');
export function Icono({ id }: { id: string }) {
  return <svg className="icono" viewBox="0 0 24 24" aria-hidden="true"><path d={TRAZOS[id] ?? ''} /></svg>;
}
