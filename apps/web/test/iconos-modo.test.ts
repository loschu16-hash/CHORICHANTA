/** Every game mode has an icon of its own, and it does not depend on who plays it (D-109). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sistemasDelJuego } from '@chorichanta/motor';
import { modos } from '@chorichanta/vista';
import { hayIcono, iconoDeModo } from '../src/pantallas/Icono';

describe('íconos de los modos', () => {
  it('cada modo tiene el suyo, y ninguno se repite', async () => {
    const { bundle } = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
    const ids = modos(bundle).map((m) => m.id);
    expect(ids.length).toBeGreaterThan(5);
    for (const id of ids) expect(hayIcono(`modo_${id}`), id).toBe(true);
    expect(new Set(ids.map(iconoDeModo)).size).toBe(ids.length);
    expect(iconoDeModo('uno_nuevo')).toBe('modo_libre');
  });
  it('la lista usa el ícono del modo; los retratos quedan en la ficha y en el selector', () => {
    const codigo = readFileSync(new URL('../src/pantallas/Inicio.tsx', import.meta.url), 'utf8');
    const lista = codigo.slice(codigo.indexOf('Escenarios de juego'), codigo.indexOf('nueva-detalle'));
    expect(lista).toContain('iconoDeModo(m.id)');
    expect(lista).not.toContain('Retrato');
    expect(lista).toContain('aria-pressed');
    expect(codigo.slice(codigo.indexOf('nueva-detalle')).match(/<Retrato/g)!.length).toBe(2);
  });
});
