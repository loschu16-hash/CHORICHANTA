/** Figures and periods as people write them. */

/** Millions of pesos → '$1,2 billones'. */
export const mill = (x: number | undefined) => (x === undefined ? 's/d' : `${x < 0 ? '−' : ''}$${(Math.abs(x) / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 2 })} billones`);
export const pct = (x: number | undefined) => (x === undefined ? 's/d' : `${x.toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`);

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** '2028-01' → 'enero de 2028'; '2028-T1' → 'trimestre 1 de 2028'; '2028-S1' → 'semestre 1 de 2028'. */
export function periodo(id: string): string {
  const [anio, p] = id.split('-') as [string, string];
  if (p.startsWith('T')) return `trimestre ${p.slice(1)} de ${anio}`;
  if (p.startsWith('S')) return `semestre ${p.slice(1)} de ${anio}`;
  return `${MESES[Number(p) - 1]} de ${anio}`;
}
