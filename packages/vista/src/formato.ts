/** Figures and periods as people write them. */

/** Millions of pesos → '$1,2 billones'. */
export const mill = (x: number | undefined) => (x === undefined ? 's/d' : `${x < 0 ? '−' : ''}$${(Math.abs(x) / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 2 })} billones`);
/** Millions of pesos → '$820 millones', '$45 mil millones' or '$1,2 billones', whichever reads best. */
export function plata(x: number): string {
  const a = Math.abs(x);
  const f = (n: number, decimales: number) => n.toLocaleString('es-AR', { maximumFractionDigits: decimales });
  const texto = a >= 1e6 ? `${f(a / 1e6, 2)} billones` : a >= 1e4 ? `${f(a / 1e3, 0)} mil millones` : a >= 1e3 ? `${f(a / 1e3, 1)} mil millones` : `${f(a, 0)} millones`;
  return `${x < 0 ? '−' : ''}$${texto}`;
}
export const pct = (x: number | undefined) => (x === undefined ? 's/d' : `${x.toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`);

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** '2028-01' → 'enero de 2028'; '2028-T1' → 'trimestre 1 de 2028'; '2028-S1' → 'semestre 1 de 2028'. */
export function periodo(id: string): string {
  const [anio, p] = id.split('-') as [string, string];
  if (p.startsWith('T')) return `trimestre ${p.slice(1)} de ${anio}`;
  if (p.startsWith('S')) return `semestre ${p.slice(1)} de ${anio}`;
  return `${MESES[Number(p) - 1]} de ${anio}`;
}
