/**
 * npm run contenido — validates everything under content/ against the
 * schemas and variable registries of the game's systems.
 */
import { sistemasDelJuego } from '@chorichanta/motor';
import { cargarContenido } from './lib/cargar-contenido';
import { RAIZ_CONTENIDO } from './lib/rutas';

const r = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());

console.log(`Contenido de CHORICHANTA (hash ${r.hash})`);
for (const a of r.archivos) console.log(`  · ${a}`);
for (const a of r.sinUso) console.log(`  ⚠ sin uso (ningún sistema lo lee): ${a}`);

if (r.problemas.length > 0) {
  console.error(`\n✗ ${r.problemas.length} problema(s):`);
  for (const p of r.problemas) console.error(`  - [${p.archivo}] ${p.ruta.join('.') || '(raíz)'}: ${p.mensaje}`);
  process.exit(1);
}
console.log('\n✓ Contenido válido.');
