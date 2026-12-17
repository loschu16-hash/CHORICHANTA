/** Names that changed with D-093, for the games saved before: id → what it is called now. Only the migrations use it. */
export const PARTIDOS_D093: Record<string, { nombre: string; sigla: string }> = {
  fl: { nombre: 'La Libertad Avanza', sigla: 'LLA' }, arc: { nombre: 'Unión Cívica Radical', sigla: 'UCR' }, mnp: { nombre: 'Peronismo', sigla: 'PJ' }, iut: { nombre: 'Troskos', sigla: 'TROSKOS' },
};
export const FACCIONES_D093: Record<string, string> = {
  mnp_orga: 'Unión por la Patria', arc_palomas: 'Radicales del Gobierno', arc_halcones: 'Radicales con peluca', arc_boinas: 'UCR opositora',
};
