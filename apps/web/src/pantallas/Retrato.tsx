/** The small copies that `npm run arte` makes of arte/retratos; whoever has none shows initials. */
const RETRATOS = import.meta.glob('../arte/retratos/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const POR_ID = new Map(Object.entries(RETRATOS).map(([ruta, url]) => [ruta.slice(ruta.lastIndexOf('/') + 1, ruta.lastIndexOf('.')), url]));

const iniciales = (nombre: string) => {
  const partes = nombre.replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean);
  return `${partes[0]?.[0] ?? '?'}${partes.length > 1 ? partes.at(-1)![0] : ''}`;
};

/** Decorative: the name is always written next to it. */
export function Retrato({ id, nombre }: { id: string; nombre: string }) {
  const url = POR_ID.get(id);
  return url ? <img className="retrato" src={url} alt="" loading="lazy" /> : <span className="retrato" aria-hidden="true">{iniciales(nombre)}</span>;
}
