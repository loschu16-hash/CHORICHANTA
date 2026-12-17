/** Etapa 12B: governors and legislators (D-088). */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  crearPartida, deserialize, gestionDe, serialize, sistemasDelJuego,
  type ContentBundle, type EstadoActores, type EstadoCarrera, type EstadoCongreso, type EstadoFiscal, type EstadoSociedad, type Evento, type Simulation, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

let config: SimulationConfig;
beforeAll(async () => {
  const bundle: ContentBundle = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});
const GOB = 'facundo_arias_toledo';
const LEG = 'romina_spadaro';
const crear = (modo: string, personaje: string | undefined, dias: number) => {
  const sim = crearPartida(config, { modo, personaje, semilla: 'c12' });
  sim.advance(dias, { detenerEnDecision: false });
  return sim;
};
const caja = (s: Simulation) => (s.state.fiscal as EstadoFiscal).provincias['salta']!;
const imagen = (s: Simulation) => (s.state.carrera as EstadoCarrera).imagen['salta'] ?? 0;
const base = (s: Simulation) => (s.state.sociedad as EstadoSociedad).base['salta']!;
const motivos = (s: Simulation, quien: string, accion: string, p: unknown) => {
  const r = s.preview(quien, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};

describe('gobernador', () => {
  it('una obra sale de la caja, mejora el servicio y la gestión, y hay que esperar para otra igual', () => {
    const sim = crear('gobernador', GOB, 40);
    const [saldo, salud, gestion] = [caja(sim).saldo, base(sim).salud, gestionDe(sim.contexto, 'salta')];
    expect(sim.act(GOB, 'carrera.obra', { servicio: 'salud', tamano: 'grande' }).estado).toBe('ejecutada');
    expect(caja(sim).saldo).toBeLessThan(saldo);
    expect(base(sim).salud).toBeGreaterThan(salud);
    expect(gestionDe(sim.contexto, 'salta')).toBeGreaterThan(gestion);
    expect(motivos(sim, GOB, 'carrera.obra', { servicio: 'salud', tamano: 'chica' })).toMatch(/muy pronto/);
    expect(motivos(sim, GOB, 'carrera.obra', { servicio: 'educacion', tamano: 'chica' })).toBe('');
  });
  it('impuestos y sueldos cambian las cuentas para siempre, y la imagen al revés', () => {
    const sim = crear('gobernador', GOB, 40);
    const b = (sim.state.fiscal as EstadoFiscal).base.provincias['salta']!;
    const [propios, gasto] = [b.propios, b.gasto];
    sim.act(GOB, 'carrera.impuestos', { cambio: 'subir' });
    expect(b.propios).toBeGreaterThan(propios);
    expect(imagen(sim)).toBeLessThan(0);
    sim.act(GOB, 'carrera.sueldos', { cambio: 'aumentar' });
    expect(b.gasto).toBeGreaterThan(gasto);
  });
  it('la imagen se olvida con el tiempo', () => {
    const sim = crear('gobernador', GOB, 5);
    (sim.state.carrera as EstadoCarrera).imagen['salta'] = 0.5;
    (sim.state.carrera as EstadoCarrera).imagen['jujuy'] = -0.5;
    sim.advance(120, { detenerEnDecision: false });
    expect((sim.state.carrera as EstadoCarrera).imagen['jujuy']).toBeGreaterThan(-0.4);
  });
  it('el presidente contesta el pedido de fondos, y la plata llega si dice que sí', () => {
    const sim = crear('gobernador', GOB, 40);
    expect(motivos(sim, GOB, 'carrera.pedir_fondos', { monto: 'chico', proyecto: 'nada' })).toMatch(/no es del presidente/);
    sim.act(GOB, 'carrera.pedir_fondos', { monto: 'chico' });
    const d = sim.decisions.all().find((x) => x.tipo === 'pedido_de_fondos')!;
    expect(d.actor).toBe('martin_echeverry');
    const antes = caja(sim).atnAnio;
    sim.decide(d.id, 'dar', d.actor);
    expect(caja(sim).atnAnio).toBeGreaterThan(antes);
    expect(motivos(sim, GOB, 'carrera.pedir_fondos', { monto: 'chico' })).toMatch(/muy pronto/);
  });
  it('un presidente no puede usar estas acciones, y sus acontecimientos no le llegan', () => {
    const sim = crear('presidente', undefined, 400);
    expect(sim.preview('martin_echeverry', 'carrera.obra', { servicio: 'salud', tamano: 'chica' }).estado).toBe('imposible');
    expect(sim.history.query({ tipo: 'acontecimiento' }).some((h) => h.etiquetas.some((e) => /^(gob|leg)_/.test(e)))).toBe(false);
  });
  it('le pasan cosas propias de su provincia', () => {
    const sim = crear('gobernador', GOB, 700);
    const suyos = sim.history.query({ tipo: 'acontecimiento' }).filter((h) => h.etiquetas.some((e) => e.startsWith('gob_')));
    expect(suyos.length).toBeGreaterThan(5);
    for (const h of suyos) expect([h.etiquetas.includes('salta'), h.actores.includes(GOB)]).toEqual([true, true]);
  });
});

describe('legislador', () => {
  it('le avisan antes de cada votación: su voto cuenta, y si no contesta figura ausente', () => {
    const sim = crear('legislador', LEG, 90);
    const p = Object.values((sim.state.congreso as EstadoCongreso).proyectos);
    let voto = '', ausente = '';
    for (let i = 0; i < 300 && !(voto && ausente); i++) {
      sim.advance(1, { detenerEnDecision: false });
      for (const d of sim.decisions.forActor(LEG).filter((x) => x.tipo.startsWith('voto:'))) {
        const id = d.tipo.split(':')[1]!;
        if (!voto) { voto = id; sim.decide(d.id, 'no', LEG); } else if (id !== voto) ausente ||= id;
      }
    }
    sim.advance(21, { detenerEnDecision: false });
    const ver = (id: string) => (sim.state.congreso as EstadoCongreso).proyectos[id]!.votaciones.map((v) => v.nominales[LEG]).filter(Boolean);
    expect(ver(voto)).toContain('no');
    expect(ver(ausente)).toContain('ausente');
    expect(p).toBeDefined();
  });
  it('puede pedirle el voto a otro, una vez', () => {
    const sim = crear('legislador', LEG, 100);
    const proyecto = Object.values((sim.state.congreso as EstadoCongreso).proyectos).find((x) => x.tipo === 'ley' && x.etapa === 'comision')!.id;
    sim.act(LEG, 'carrera.buscar_voto', { proyecto, a: 'antonio_juri', voto: 'no' });
    const d = sim.decisions.all().find((x) => x.tipo === 'cafe_de_pasillo')!;
    sim.decide(d.id, 'aceptar', d.actor);
    expect((sim.state.congreso as EstadoCongreso).proyectos[proyecto]!.votosAnunciados['antonio_juri']).toBe('no');
    expect(motivos(sim, LEG, 'carrera.buscar_voto', { proyecto, a: LEG, voto: 'no' })).toMatch(/otro legislador/);
  });
  it('hablar lo hace conocido, y el presidente toma nota', () => {
    const sim = crear('legislador', LEG, 20);
    const pres = (sim.state.actores as EstadoActores).personajes;
    const antes = pres[LEG]!.notoriedad;
    sim.act(LEG, 'carrera.hablar', { postura: 'denunciar' });
    expect(pres[LEG]!.notoriedad).toBeGreaterThan(antes);
    expect(pres['martin_echeverry']!.relaciones[LEG]).toBeDefined();
  });
});

it('cada acontecimiento de estos cargos puede pasar, y cada opción se puede elegir', () => {
  const todos = (config.contenido['eventos.catalogo'] as Evento[]).filter((e) => e.jugador);
  expect(todos.length).toBeGreaterThan(8);
  for (const e of todos) {
    const solo = { ...config, contenido: { ...config.contenido, 'eventos.catalogo': [{ ...e, por_anio: 365, condicion: { siempre: true }, sigue: undefined }] } };
    const gobierna = e.jugador![0]!.startsWith('gobernador');
    for (const o of e.opciones) {
      const sim = crearPartida(solo, { modo: gobierna ? 'gobernador' : 'legislador', personaje: gobierna ? GOB : LEG, semilla: 'ev' });
      sim.advance(3, { detenerEnDecision: false });
      const d = sim.decisions.forActor(gobierna ? GOB : LEG).find((x) => x.tipo === `evento:${e.id}`);
      expect(d, e.id).toBeDefined();
      expect(`${d!.titulo} ${d!.descripcion}`).not.toMatch(/[{}]/);
      expect(sim.decide(d!.id, o.id, d!.actor)).toEqual({ ok: true });
      expect(sim.history.query({ tipo: 'efectos_sin_aplicar' }), `${e.id}:${o.id}`).toEqual([]);
    }
  }
});

it('guardar y seguir da lo mismo en los dos modos', () => {
  for (const [modo, quien] of [['gobernador', GOB], ['legislador', LEG]] as const) {
    const sim = crear(modo, quien, 80);
    const otra = deserialize(serialize(sim), config).sim;
    for (const s of [sim, otra]) s.advance(60, { detenerEnDecision: false });
    expect(serialize(otra)).toBe(serialize(sim));
  }
});
