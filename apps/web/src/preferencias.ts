export interface Preferencias { camara: boolean }
const KEY = 'chorichanta:preferencias';
export function leerPreferencias(): Preferencias {
  const defecto = typeof matchMedia !== 'undefined' ? !matchMedia('(prefers-reduced-motion: reduce)').matches : true;
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {camara: typeof p?.camara === 'boolean' ? p.camara : defecto};
  } catch { return {camara:defecto}; }
}
export function guardarPreferencias(p: Preferencias): void {
  try { localStorage.setItem(KEY,JSON.stringify(p)); } catch { /* sesión sin persistencia */ }
}
