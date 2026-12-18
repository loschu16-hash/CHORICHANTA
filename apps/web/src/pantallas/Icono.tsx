/** Line icons drawn for the game, all on the same 24 × 24 grid. Decorative: the name is always written next to them. */
const TRAZOS: Record<string, string> = {
  archivo: 'M3 6h7l2 2h9v12H3zM7 13h10M7 16h8',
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
export function Icono({ id }: { id: string }) {
  return <svg className="icono" viewBox="0 0 24 24" aria-hidden="true"><path d={TRAZOS[id] ?? ''} /></svg>;
}
