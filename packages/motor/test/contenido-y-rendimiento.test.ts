import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Simulation, sistemasDelJuego, type SystemDef } from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sistemaPrueba } from './fixtures';

describe('carga de contenido', () => {
  it('reporta errores con el archivo de origen y archivos sin uso', async () => {
    const raiz = await mkdtemp(join(tmpdir(), 'chorichanta-'));
    await mkdir(join(raiz, 'escenarios', 'a'), { recursive: true });
    await mkdir(join(raiz, 'eventos'));
    await writeFile(join(raiz, 'escenarios', 'a', 'indice.yaml'), 'id: a\nnombre: A\nfecha_inicio: "2027-12-10"\n');
    // Datos de un sistema que no existe en esta configuración → error con su archivo.
    await writeFile(join(raiz, 'escenarios', 'a', 'fantasma.yaml'), 'x: 1\n');
    // Los datos de los sistemas no pueden ir dentro de indice.yaml.
    await mkdir(join(raiz, 'escenarios', 'b'));
    await writeFile(join(raiz, 'escenarios', 'b', 'indice.yaml'), 'id: b\nnombre: B\nfecha_inicio: "2027-12-10"\ndatos: { prueba: 1 }\n');
    await writeFile(join(raiz, 'eventos', 'bien.yaml'), '- id: ok\n  efectos: [{ op: sumar, ruta: prueba.nivel, valor: 1 }]\n');
    await writeFile(join(raiz, 'eventos', 'mal.yaml'), '- id: roto\n  efectos: [{ op: sumar, ruta: prueba.nivell, valor: 1 }]\n');
    await writeFile(join(raiz, 'suelto.yaml'), 'x: 1\n');
    await writeFile(join(raiz, 'eventos', 'sintaxis.yaml'), 'a: [1, 2\n');

    const conEventos: SystemDef<object> = {
      ...(sistemaPrueba as unknown as SystemDef<object>),
      contenido: [
        {
          tipo: 'prueba.eventos',
          archivo: 'eventos/',
          esquema: (h) => z.array(z.object({ id: h.id, efectos: h.efectos }).strict()),
        },
        { tipo: 'prueba.datos', archivo: 'datos.yaml', esquema: () => z.object({}) }, // no existe
      ],
    };
    const r = await cargarContenido(raiz, [conEventos]);
    expect(r.sinUso).toEqual(['suelto.yaml']);
    const textos = r.problemas.map((p) => `${p.archivo}: ${p.mensaje}`);
    expect(textos.some((t) => t.startsWith('eventos/mal.yaml') && t.includes('prueba.nivell'))).toBe(true);
    expect(textos.some((t) => t.startsWith('eventos/sintaxis.yaml') && t.includes('YAML inválido'))).toBe(true);
    expect(textos.some((t) => t.startsWith('eventos/bien.yaml'))).toBe(false);
    expect(textos).toContain('escenarios/a/fantasma.yaml: ningún sistema lee datos de escenario llamados "fantasma"');
    expect(textos.some((t) => t.startsWith('escenarios/b/indice.yaml: los datos de cada sistema van en su propio archivo'))).toBe(true);
    // Un archivo faltante se informa una sola vez.
    expect(r.problemas.filter((p) => p.tipo === 'prueba.datos')).toEqual([
      { tipo: 'prueba.datos', archivo: 'datos.yaml', ruta: [], mensaje: 'falta este contenido' },
    ]);
  });
});

describe('rendimiento (objetivo D-001: ≤ 5 ms por día)', () => {
  it('un mandato completo (1.461 días) con los sistemas actuales', async () => {
    const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
    const sim = Simulation.create(
      { sistemas: [...sistemasDelJuego(), sistemaPrueba], contenido: carga.bundle },
      { escenario: 'asuncion_2027' },
    );
    const t0 = performance.now();
    sim.advance(1461);
    const msPorDia = (performance.now() - t0) / 1461;
    expect(msPorDia).toBeLessThan(5);
    // The default timeout (5 s) is shorter than the objective itself (1461 days × 5 ms).
  }, 15_000);
});
