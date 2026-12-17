/** Saved games as files (Etapa 12E, D-091), asked for the way the game does. */
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AlmacenArchivos } from '../../web/src/motor/almacen';
import { archivoDe, atenderPartidas, Partidas } from '../src/partidas.mjs';

let raiz: string;
let carpeta: string;
let almacen: AlmacenArchivos;
const ficha = (id: string, guardada = 1) => ({ id, nombre: id, fecha: 'viernes 10 de diciembre de 2027', guardada });
beforeEach(async () => {
  raiz = await mkdtemp(join(tmpdir(), 'chorichanta-'));
  carpeta = join(raiz, 'partidas');
  const partidas = new Partidas(carpeta);
  almacen = new AlmacenArchivos('chorichanta://juego/partidas', async (donde, opciones) => (await atenderPartidas(partidas, new Request(donde as string, opciones)))!);
});
afterEach(() => rm(raiz, { recursive: true, force: true }));

describe('partidas en archivos', () => {
  it('sin ninguna, la lista está vacía y pedir una no falla', async () => {
    expect(await almacen.listar()).toEqual([]);
    expect(await almacen.leer('nada')).toBeNull();
    await almacen.borrar('nada');
  });
  it('guarda, lista de la más nueva a la más vieja, lee, reemplaza y borra', async () => {
    await almacen.escribir(ficha('vieja', 1), '{"a":"ñandú"}');
    await almacen.escribir(ficha('automatica:campania:x1', 2), '{"b":2}');
    expect((await almacen.listar()).map((x) => x.id)).toEqual(['automatica:campania:x1', 'vieja']);
    expect(await almacen.leer('vieja')).toBe('{"a":"ñandú"}');
    await almacen.escribir(ficha('vieja', 3), '{"a":2}');
    expect(await almacen.leer('vieja')).toBe('{"a":2}');
    expect(await almacen.listar()).toHaveLength(2);
    await almacen.borrar('vieja');
    expect((await almacen.listar()).map((x) => x.id)).toEqual(['automatica:campania:x1']);
    expect(await readdir(carpeta)).toHaveLength(2);
  });
  it('un nombre no puede salirse de la carpeta ni pisar a otro', async () => {
    const ids = ['../../afuera', 'C:\\Windows\\x', 'Juan', 'juan', 'a/b', 'a-b', '¿¡!?', 'con', 'x'.repeat(300)];
    for (const id of ids) await almacen.escribir(ficha(id), JSON.stringify(id));
    for (const id of ids) expect(await almacen.leer(id)).toBe(JSON.stringify(id));
    expect(await readdir(raiz)).toEqual(['partidas']);
    expect(new Set(ids.map((x) => archivoDe(x).toLowerCase())).size).toBe(ids.length);
    for (const id of ids) expect(archivoDe(id)).toMatch(/^[a-z0-9-]{1,80}$/);
  });
  it('un archivo roto no esconde a los demás, y un guardado a medias no cuenta', async () => {
    await almacen.escribir(ficha('buena'), '{}');
    await writeFile(join(carpeta, 'partida-rota.ficha.json'), '{"id": ');
    await writeFile(join(carpeta, 'partida-x.json.tmp'), 'mitad');
    expect((await almacen.listar()).map((x) => x.id)).toEqual(['buena']);
  });
  it('dos guardados seguidos de la misma partida no se mezclan: queda el último', async () => {
    await Promise.all([1, 2, 3, 4, 5].map((n) => almacen.escribir(ficha('a', n), String(n).repeat(50_000))));
    expect(await almacen.leer('a')).toBe('5'.repeat(50_000));
    expect((await almacen.listar())[0]!.guardada).toBe(5);
  });
  it('si no se puede escribir, el juego se entera', async () => {
    await writeFile(carpeta, 'acá hay un archivo, no una carpeta');
    await expect(almacen.escribir(ficha('a'), '{}')).rejects.toThrow(/No se pudo usar la carpeta/);
  });
  it('lo que no es de partidas no lo contesta', async () => {
    expect(await atenderPartidas(new Partidas(carpeta), new Request('chorichanta://juego/index.html'))).toBeNull();
    expect((await atenderPartidas(new Partidas(carpeta), new Request('chorichanta://juego/partidas', { method: 'PUT' })))!.status).toBe(400);
  });
});
