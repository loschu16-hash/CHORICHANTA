/** The wide pictures, made small by `npm run arte` from arte/escenas (D-096). */
const URLS = import.meta.glob('../arte/escenas/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const ESCENAS: Record<string, string | undefined> = Object.fromEntries(Object.entries(URLS).map(([ruta, url]) => [ruta.slice(ruta.lastIndexOf('/') + 1, ruta.lastIndexOf('.')), url]));
/** As a background; without the picture, the colour underneath is enough. */
export const fondo = (id: string): React.CSSProperties => (ESCENAS[id] ? { backgroundImage: `url(${ESCENAS[id]})` } : {});
