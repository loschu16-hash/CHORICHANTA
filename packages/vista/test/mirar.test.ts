/** Etapa 10F: the press, the courts, the world, elections and the end of a presidency (D-081). */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  serialize, Simulation, sistemasDelJuego,
  type ContentBundle, type EstadoActores, type EstadoDiplomacia, type EstadoElecciones, type EstadoJusticia, type EstadoMedios, type Votos,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { balance, diario, elecciones, examinar, justicia, mundo, resumir, ultimaEleccion, type Accion } from '../src';

const PRES = 'martin_echeverry';
let contenido: ContentBundle;
beforeAll(async () => {
  contenido = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
});
const crear = (dias: number, ia = false, semilla = 'a1') => {
  const sim = Simulation.create({ sistemas: sistemasDelJuego(), contenido }, { escenario: 'asuncion_2027', semilla });
  if (ia) sim.state.nucleo.actores[PRES]!.controlador = 'ia';
  sim.advance(dias, { detenerEnDecision: false });
  return sim;
};
const suma = (v: Votos) => Object.values(v).reduce((s, x) => s + x, 0);
const ROTO = /undefined|NaN|\[object/;

describe('se puede mirar todo, todo el mandato', () => {
  it('sin datos rotos ni cambiar la partida, y cada botón abre su formulario', () => {
    const sim = crear(1);
    const acciones: Accion[] = [];
    for (let i = 0; i < 7; i++) {
      const antes = serialize(sim);
      const [d, j, m, e] = [diario(sim), justicia(sim), mundo(sim), elecciones(sim)];
      expect(serialize(sim)).toBe(antes);
      expect(JSON.stringify([d, j, m, e])).not.toMatch(ROTO);
      expect(d.medios).toHaveLength(6);
      expect(m.paises.filter((p) => p.esPais)).toHaveLength(12);
      for (const x of [...d.puede, ...j.puede, ...j.penales.flatMap((c) => c.puede), ...m.puede, ...m.paises.flatMap((p) => p.puede), ...m.tratados.flatMap((t) => t.puede), ...e.puede]) {
        expect(examinar(sim, x.accion, x.params).campos.map((c) => c.id)).toEqual(expect.arrayContaining(Object.keys(x.params)));
        acciones.push(x);
      }
      sim.advance(200, { detenerEnDecision: false });
    }
    expect(acciones.length).toBeGreaterThan(200);
  });

  it('el permiso para viajar vale por su año', () => {
    const sim = crear(60);
    const d = sim.state.diplomacia as EstadoDiplomacia;
    d.permiso = 2028;
    expect(mundo(sim).permiso).toMatch(/^Tenés permiso.*2028/);
    d.permiso = 2027;
    expect(mundo(sim).permiso).toMatch(/^No tenés permiso/);
  });

  it('los delitos que nadie conoce no se ven', () => {
    const sim = crear(30);
    const antes = JSON.stringify([justicia(sim), diario(sim), resumir(sim)]);
    (sim.state.justicia as EstadoJusticia).ilicitos.push({ personaje: 'patricio_echague', dia: sim.today, monto: 5000, grande: true, descubierto: false });
    expect(JSON.stringify([justicia(sim), diario(sim), resumir(sim)])).toBe(antes);
  });

  it('cada medio muestra lo suyo, lo último primero', () => {
    const sim = crear(150);
    const total = (sim.state.medios as EstadoMedios).noticias;
    for (const m of diario(sim).medios) expect(m.noticias.map((n) => n.titular)).toEqual(total.filter((n) => n.medio === m.id).slice(-30).reverse().map((n) => n.titular));
  });
});

describe('elecciones', () => {
  it('antes de votar dice cuándo se vota; al votar, cada distrito suma el total', () => {
    const sim = crear(300, true);
    expect(ultimaEleccion(sim)).toBeNull();
    expect(elecciones(sim).proxima).toMatch(/28\/10\/2029.*Diputados/);
    sim.advance(700, { detenerEnDecision: false });
    expect(ultimaEleccion(sim)).toBe('legislativas-2029');
    const r = elecciones(sim).resultados[0]!;
    const guardado = (sim.state.elecciones as EstadoElecciones).historial.legislativas[0]!;
    expect(r.distritos).toHaveLength(24);
    for (const o of r.opciones) expect(r.distritos.reduce((s, d) => s + (d.votos[o.id] ?? 0), 0)).toBe(o.votos);
    expect(r.opciones.reduce((s, o) => s + o.diputados!, 0)).toBe(127);
    expect(r.opciones.reduce((s, o) => s + o.senadores!, 0)).toBe(24);
    expect(r.opciones.reduce((s, o) => s + o.porcentaje, 0)).toBeCloseTo(100, 6);
    expect(suma(r.distritos[0]!.votos)).toBeLessThan(suma(r.distritos.at(-1)!.votos));
    // A result from before this stage: only the total is known.
    delete guardado.distritos;
    expect(elecciones(sim).resultados[0]!.distritos).toEqual([]);
  });

  it('la presidencial dice quién compitió y quién ganó, aunque haya segunda vuelta', () => {
    const sim = crear(1480, true);
    const { resultados } = elecciones(sim);
    const ultima = resultados[0]!;
    expect(ultima.id).toBe(ultimaEleccion(sim));
    expect(ultima.conclusion).toMatch(/gana la Presidencia con el/);
    expect(ultima.opciones[0]!.persona).not.toBeNull();
    for (const r of resultados.filter((x) => x.id.startsWith('presidencial'))) for (const o of r.opciones) expect(r.distritos.reduce((s, d) => s + (d.votos[o.id] ?? 0), 0)).toBe(o.votos);
    expect(resultados.map((r) => r.id)).toContain('legislativas-2029');
  });
});

describe('fin del mandato', () => {
  it('mientras gobierna no hay balance; al irse, se compara lo recibido y lo dejado', () => {
    const sim = crear(400);
    expect(balance(sim)).toBeNull();
    const roles = sim.state.nucleo.actores[PRES]!.roles;
    sim.state.nucleo.actores[PRES]!.roles = [];
    const b = balance(sim)!;
    expect(b.cambios.map((c) => c.nombre)).toEqual(['Inflación mensual', 'Pobreza', 'Desocupación', 'Dólar oficial', 'Reservas', 'Riesgo país']);
    expect(JSON.stringify(b)).not.toMatch(ROTO);
    expect(b.obra[0]).toBe('Asumiste en 2027');
    sim.state.nucleo.actores[PRES]!.roles = roles;
    // Someone who never governed has nothing to account for.
    sim.state.nucleo.actores[PRES]!.controlador = 'ia';
    const otro = Object.values((sim.state.actores as EstadoActores).personajes).find((p) => p.id !== PRES)!.id;
    sim.state.nucleo.actores[otro]!.controlador = 'jugador';
    expect(balance(sim)).toBeNull();
  });
});
