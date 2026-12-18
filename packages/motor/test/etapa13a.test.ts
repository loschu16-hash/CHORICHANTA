/** Etapa 13A: Argentina from 1835 (D-099). What is checked is that the chronology holds together; the facts were checked against sources. */
import { beforeAll, describe, expect, it } from 'vitest';
import { epocasDe, esquemaGobernantes, gobernantesDe, gobernantesDelAnio, huecos, PRIMER_ANIO, sistemasDelJuego, type ContentBundle } from '../src';
import { historiaDelAnio } from '../../vista/src/historia';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

const HOY = '2026-12-18';
let c: ContentBundle;
beforeAll(async () => {
  c = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
});

describe('cronología', () => {
  it('empieza con Rosas en 1835 y no trae a nadie de antes', () => {
    const g = gobernantesDe(c);
    expect(g.every((x) => x.desde >= `${PRIMER_ANIO}-01-01`)).toBe(true);
    expect(gobernantesDelAnio(c, 1835, HOY).map((x) => x.id)).toEqual(['rosas_1835']);
    expect(gobernantesDe(c).find((x) => x.id === 'rosas_1835')!.cargo).not.toMatch(/presidente/i);
  });
  it('todos los años, de 1835 a hoy, tienen quién gobierne', () => {
    for (let a = PRIMER_ANIO; a <= 2026; a++) expect(gobernantesDelAnio(c, a, HOY).length, String(a)).toBeGreaterThan(0);
  });
  it('los únicos huecos son de días, y cada uno está explicado', () => {
    const h = huecos(c, 0);
    expect(h.every((x) => (Date.parse(x.hasta) - Date.parse(x.desde)) / 86_400_000 <= 14)).toBe(true);
    // Each gap is the days a junta or a delegate held power: the record before or after it says so.
    const con = (f: string) => gobernantesDe(c).filter((g) => g.hasta === f || g.desde === f).some((g) => g.nota || g.discrepancia || g.ambito === 'nacion');
    for (const x of h) expect(con(x.desde) || con(x.hasta), `${x.desde} – ${x.hasta}`).toBe(true);
  });
  it('mientras coexistieron, la Confederación y el Estado de Buenos Aires son gobiernos distintos', () => {
    const ambitos = new Set(gobernantesDelAnio(c, 1855, HOY).map((g) => g.ambito));
    expect(ambitos).toEqual(new Set(['confederacion', 'estado_buenos_aires']));
    expect(gobernantesDelAnio(c, 1870, HOY).every((g) => g.ambito === 'nacion')).toBe(true);
  });
  it('los gobiernos de facto lo dicen, y en diciembre de 2001 hubo cinco', () => {
    for (const id of ['uriburu_1930', 'ramirez_1943', 'aramburu_1955', 'ongania_1966', 'videla_1976', 'bignone_1982']) expect(gobernantesDe(c).find((g) => g.id === id)!.tipo).toBe('de_facto');
    expect(gobernantesDelAnio(c, 2001, HOY).map((g) => g.nombre)).toEqual(['Fernando de la Rúa', 'Ramón Puerta', 'Adolfo Rodríguez Saá', 'Eduardo Camaño']);
    expect(gobernantesDe(c).filter((g) => g.hasta === null).map((g) => g.id)).toEqual(['milei_2023']);
  });
  it('prohibido: fechas al revés, ids repetidos o dos en el cargo hoy', () => {
    const base = gobernantesDe(c)[0]!;
    const probar = (gobernantes: unknown[]) => esquemaGobernantes().safeParse({ gobernantes }).success;
    expect(probar([base])).toBe(true);
    expect(probar([{ ...base, desde: '1900-01-01', hasta: '1899-01-01' }])).toBe(false);
    expect(probar([base, base])).toBe(false);
    expect(probar([{ ...base, hasta: null }, { ...base, id: 'otro', hasta: null }])).toBe(false);
  });
});

describe('cada año, con lo que existía', () => {
  it('en 1840 no hay Constitución, Congreso ni Banco Central, y Rosas no es presidente', () => {
    const v = historiaDelAnio(c, 1840, HOY);
    expect(v.instituciones).toEqual([]);
    expect(v.partidos.map((p) => p.nombre)).toEqual(['Partido Federal', 'Partido Unitario']);
    expect(v.gobernantes[0]!.jurisdiccion).toMatch(/Buenos Aires/);
  });
  it('el Banco Central aparece en 1935, el voto femenino en 1947 y La Libertad Avanza en 2021', () => {
    const tiene = (a: number, n: RegExp) => [...historiaDelAnio(c, a, HOY).instituciones, ...historiaDelAnio(c, a, HOY).partidos].some((x) => n.test(x.nombre));
    expect([tiene(1934, /Banco Central/), tiene(1935, /Banco Central/)]).toEqual([false, true]);
    expect([tiene(1946, /Voto femenino/), tiene(1947, /Voto femenino/)]).toEqual([false, true]);
    expect([tiene(2020, /Libertad Avanza/), tiene(2021, /Libertad Avanza/)]).toEqual([false, true]);
  });
  it('las fichas cortas también traen sus listas, aunque el contenido no las escriba', () => {
    const sinListas = { ...c, 'historia.gobernantes': { gobernantes: gobernantesDe(c).map((g) => ({ ...g, ideologia: { principal: g.ideologia.principal, efectiva: g.ideologia.efectiva } })) } };
    for (const a of [1835, 1855, 1976, 2001]) for (const g of historiaDelAnio(sinListas, a, HOY).gobernantes) expect([g.ideologia.secundarias, g.ideologia.base, g.ideologia.opositores].every(Array.isArray)).toBe(true);
  });
  it('un año fuera del rango se acomoda, y las fechas sin verificar lo avisan', () => {
    expect(historiaDelAnio(c, 1800, HOY).anio).toBe(1835);
    expect(historiaDelAnio(c, 3000, HOY).anio).toBe(2026);
    expect(historiaDelAnio(c, 2000, HOY).aVerificar).toBe(epocasDe(c).estado === 'a_verificar');
    expect(historiaDelAnio(c, 1859, HOY).gobernantes.some((g) => g.advertencias.length > 0)).toBe(true);
  });
});
