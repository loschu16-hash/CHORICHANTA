import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ_PROYECTO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RAIZ_CONTENIDO = join(RAIZ_PROYECTO, 'content');
