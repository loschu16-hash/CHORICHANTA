import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, runnerImport, type Plugin } from 'vite';

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const CONTENIDO = fileURLToPath(new URL('../../content', import.meta.url));
const ID = 'virtual:contenido';

/** The YAML of content/, already read and validated, as one module: the browser never parses YAML. */
function contenido(): Plugin {
  return {
    name: 'chorichanta:contenido',
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    async load(id) {
      if (id !== `\0${ID}`) return;
      const cargador = await runnerImport<typeof import('./src/motor/leer-contenido')>(fileURLToPath(new URL('./src/motor/leer-contenido.ts', import.meta.url)));
      const r = await cargador.module.leerContenido(CONTENIDO);
      if (r.problemas.length > 0) this.error('El contenido tiene problemas. Corré `npm run contenido`.');
      for (const a of r.archivos) this.addWatchFile(`${CONTENIDO}/${a}`);
      // JSON inside a string is faster to parse than a JavaScript object of this size.
      return `export default JSON.parse(${JSON.stringify(JSON.stringify({ bundle: r.bundle, hash: r.hash }))});`;
    },
    handleHotUpdate({ file, server }) {
      if (!relative(CONTENIDO, file).startsWith(`..${sep}`) && file.endsWith('.yaml')) server.ws.send({ type: 'full-reload' });
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [contenido()],
  worker: { format: 'es', plugins: () => [contenido()] },
  // Saved games belong to the address, port included: on another port they would seem lost.
  server: { port: 5173, strictPort: true, fs: { allow: [RAIZ] } },
  build: { outDir: 'build', emptyOutDir: true, chunkSizeWarningLimit: 3000 },
});
