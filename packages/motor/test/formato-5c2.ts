/**
 * Test helper: rewrites the bills of a saved game to the shape they had before the Etapa 5C3 (one measure,
 * stored on the bill itself), so the migration tests start from a faithful old save.
 */
export function aFormato5C2(guardado: { estado: { congreso: { proyectos: Record<string, any> } } }): void {
  for (const p of Object.values(guardado.estado.congreso.proyectos)) {
    p.params = p.partes[0].params;
    p.orientacion = p.partes[0].orientacion;
    for (const k of ['partes', 'original', 'redaccion']) delete p[k];
  }
}
