/**
 * Etapa 5C5: the parties' internal life (PAR-01, D-047): cohesion, internal
 * elections, blocs that split and return, coalitions that break and grow.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  apoyoInterno, bancasDeFaccion, cohesionObjetivo, conduccion, deserialize, parseISO, serialize, Simulation, sistemasDelJuego, VIDA_INTERNA,
  type CalibracionCongreso, type ContentBundle, type EstadoCongreso, type EstadoEjecutivo, type EstadoPartidos, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { conPartidosUnidos } from './unidos';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';
const LIDER_MNP = 'adriana_malvido';
const LEDESMA = 'gustavo_ledesma';
const FERRAN = 'claudia_ferran';

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = conPartidosUnidos(sinIniciativa(carga.bundle));
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const part = (sim: Simulation) => sim.state.partidos as EstadoPartidos;
const cong = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const motivos = (sim: Simulation, actor: string, accion: string, p: unknown = {}) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
/** The second day of the game, with every party free to hold an internal election. */
const crear = (semilla = 'a1', cfg = config) => {
  const sim = Simulation.create(cfg, { escenario: 'asuncion_2027', semilla });
  dias(sim, 1);
  for (const p of Object.values(part(sim).partidos)) p.ultimaInterna = null;
  return sim;
};
const opinar = (sim: Simulation, de: string, hacia: string, valor: number) => {
  for (let i = 0; i < 3; i++) sim.inyectar([{ op: 'relacion', de, hacia, valor, texto: 'test', dias: 3650 }], { tipo: 'escenario', id: 'test' });
};
const bancasDe = (sim: Simulation, bloque: string) => Object.values(cong(sim).bancas).filter((b) => b.bloque === bloque).length;

describe('cohesión', () => {
  it('tiende a su nivel propio más el clima entre las facciones y la conducción, y se mueve de a poco', () => {
    const sim = crear();
    const mnp = part(sim).partidos.mnp!;
    const neutra = cohesionObjetivo(sim.state, mnp, sim.today);
    opinar(sim, LEDESMA, LIDER_MNP, -100);
    const peleada = cohesionObjetivo(sim.state, mnp, sim.today);
    expect(peleada).toBeLessThan(neutra);
    const antes = mnp.cohesion;
    dias(sim, parseISO('2028-01-02') - sim.today);
    expect(mnp.cohesion).toBeLessThan(antes);
    expect(mnp.cohesion).toBeGreaterThan(peleada);
    // A party whose only faction is the leader's keeps its own character.
    expect(part(sim).partidos.cre!.cohesion).toBe(part(sim).partidos.cre!.cohesionBase);
  });
});

describe('internas', () => {
  it('prohibido: convocarla sin ser jefe de una facción desafiante, con otra en curso, o antes de dos años', () => {
    const sim = crear();
    expect(motivos(sim, LIDER_MNP, 'partidos.disputar_conduccion')).toMatch(/jefe de una facción/);
    expect(motivos(sim, 'romina_spadaro', 'partidos.disputar_conduccion')).toMatch(/jefe de una facción/);
    expect(sim.act(LEDESMA, 'partidos.disputar_conduccion', {}).estado).toBe('ejecutada');
    expect(motivos(sim, 'hugo_carabajal', 'partidos.disputar_conduccion')).toMatch(/Ya hay una interna/);
    dias(sim, VIDA_INTERNA.diasCampana + 1);
    expect(part(sim).partidos.mnp!.interna).toBeNull();
    expect(motivos(sim, 'hugo_carabajal', 'partidos.disputar_conduccion')).toMatch(/menos de dos años/);
  });

  it('si gana el retador, cambian el líder, su rol y la línea del partido; y con eso, quién conduce el bloque', () => {
    const sim = crear();
    const mnp = part(sim).partidos.mnp!;
    const [economia, peso] = [mnp.ideologia.economia, mnp.facciones.mnp_federales!.peso];
    opinar(sim, 'hugo_carabajal', LEDESMA, 100);
    opinar(sim, 'hugo_carabajal', LIDER_MNP, -100);
    expect(apoyoInterno(sim.state, mnp, LEDESMA, sim.today)).toBeGreaterThan(0.65);
    sim.act(LEDESMA, 'partidos.disputar_conduccion', {});
    dias(sim, VIDA_INTERNA.diasCampana + 1);
    expect(mnp.lider).toBe(LEDESMA);
    expect(sim.state.nucleo.actores[LEDESMA]!.roles).toContain('lider:mnp');
    expect(sim.state.nucleo.actores[LIDER_MNP]!.roles).not.toContain('lider:mnp');
    expect(mnp.ideologia.economia).toBeGreaterThan(economia); // the governors are less statist than La Orga
    expect(mnp.facciones.mnp_federales!.peso).toBeGreaterThan(peso);
    expect(Object.values(mnp.facciones).reduce((s, f) => s + f.peso, 0)).toBeCloseTo(1, 9);
    expect(conduccion(sim.state, cong(sim).bloques.mnp!)!.lider).toBe(LEDESMA);
  });

  it('si pierde, la conducción sigue y sale fortalecida', () => {
    const sim = crear();
    const arc = part(sim).partidos.arc!;
    const peso = arc.facciones.arc_palomas!.peso;
    expect(apoyoInterno(sim.state, arc, 'tomas_garmendia', sim.today)).toBeLessThan(0.4);
    sim.act('tomas_garmendia', 'partidos.disputar_conduccion', {});
    dias(sim, VIDA_INTERNA.diasCampana + 1);
    expect(arc.lider).toBe(PRES);
    expect(arc.facciones.arc_palomas!.peso).toBeGreaterThan(peso);
    expect(sim.history.count({ tipo: 'interna_resuelta', etiqueta: 'conduccion_ratificada' })).toBe(1);
  });
});

describe('bloques', () => {
  it('prohibido: romper el bloque sin conducir una facción desafiante, dos veces, o siendo el presidente', () => {
    const sim = crear();
    expect(motivos(sim, LIDER_MNP, 'congreso.romper_bloque')).toMatch(/jefe de una facción/);
    expect(motivos(sim, LEDESMA, 'congreso.reunificar_bloque')).toMatch(/no tiene un bloque aparte/);
    expect(sim.act(LEDESMA, 'congreso.romper_bloque', {}).estado).toBe('ejecutada');
    expect(motivos(sim, LEDESMA, 'congreso.romper_bloque')).toMatch(/ya tiene bloque/);
    part(sim).partidos.arc!.lider = 'tomas_garmendia';
    expect(motivos(sim, PRES, 'congreso.romper_bloque')).toMatch(/presidente no puede/);
  });

  it('la facción se lleva las bancas que le dan su peso y sus legisladores clave, sin crear ni perder ninguna', () => {
    const sim = crear();
    const antes = bancasDe(sim, 'fl');
    const diputados = cong(sim).resumen.diputados.fl!;
    const ids = bancasDeFaccion(sim.state, 'fl', 'fl_pragmaticos');
    expect(new Set(ids).size).toBe(ids.length);
    sim.act('bruno_ortiz_lavalle', 'congreso.romper_bloque', {});
    expect(bancasDe(sim, 'fl_pragmaticos')).toBe(ids.length);
    expect(bancasDe(sim, 'fl') + ids.length).toBe(antes);
    expect(Math.abs(ids.length - 0.45 * antes)).toBeLessThanOrEqual(2);
    expect(Object.values(cong(sim).bancas)).toHaveLength(329);
    const r = cong(sim).resumen.diputados;
    expect(r.fl! + r.fl_pragmaticos!).toBe(diputados);
  });

  it('una ruptura en el oficialismo le saca bancas propias al Gobierno y baja la gobernabilidad', () => {
    const sim = crear();
    const propias = cong(sim).resumen.diputados.oficialismo!;
    const leg = (sim.state.ejecutivo as EstadoEjecutivo).gobernabilidad.legislativo;
    opinar(sim, 'tomas_garmendia', PRES, -100);
    sim.act('tomas_garmendia', 'congreso.romper_bloque', {});
    expect(cong(sim).resumen.diputados.oficialismo).toBe(propias - cong(sim).resumen.diputados.arc_halcones!);
    dias(sim, 1);
    expect((sim.state.ejecutivo as EstadoEjecutivo).gobernabilidad.legislativo).toBeLessThan(leg);
  });

  it('el bloque disidente vota por su jefe: con él a favor y el partido en contra, se parten los votos', () => {
    const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
    Object.assign(cal.voto, { ideologia: 0, oficialismo: 0, autor: 1, gobernador: 0, dispersion: 0, ausentismo: 0, umbral_quorum: -10 });
    const sim = crear('a1', { ...config, contenido: { ...bundle, 'congreso.calibracion': cal } });
    sim.act(LEDESMA, 'congreso.romper_bloque', {});
    opinar(sim, LEDESMA, LIDER_MNP, -100); // otherwise the AI would go back to the bloc before the vote
    opinar(sim, LEDESMA, PRES, 100);
    opinar(sim, LIDER_MNP, PRES, -100);
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const p = Object.values(cong(sim).proyectos).at(-1)!;
    Object.assign(p, { etapa: 'orden_del_dia', revisar: sim.today });
    sim.act(PRES, 'congreso.convocar_extraordinarias', { hasta: '2028-02-28', proyectos: [p.id] });
    dias(sim, 8);
    const v = p.votaciones.at(-1)!;
    expect(v.instancia).toBe('recinto');
    expect(v.porBloque.mnp_federales![1]).toBe(0);
    expect(v.porBloque.mnp_federales![0]).toBeGreaterThan(20);
    expect(v.porBloque.mnp![1]).toBeGreaterThan(20);
  });

  it('volver necesita el sí del líder; y el disidente que gana la interna trae su bloque de vuelta', () => {
    const sim = crear();
    const antes = bancasDe(sim, 'mnp');
    sim.act(LEDESMA, 'congreso.romper_bloque', {});
    sim.act(LEDESMA, 'congreso.reunificar_bloque', {});
    const d = () => sim.decisions.forActor(LIDER_MNP).find((x) => x.tipo.startsWith('reunificar'))!;
    sim.decide(d().id, 'rechazar', LIDER_MNP);
    expect(bancasDe(sim, 'mnp')).toBeLessThan(antes);
    sim.act(LEDESMA, 'congreso.reunificar_bloque', {});
    sim.decide(d().id, 'aceptar', LIDER_MNP);
    expect(bancasDe(sim, 'mnp')).toBe(antes);

    sim.act(LEDESMA, 'congreso.romper_bloque', {});
    opinar(sim, 'hugo_carabajal', LEDESMA, 100);
    sim.act(LEDESMA, 'partidos.disputar_conduccion', {});
    dias(sim, VIDA_INTERNA.diasCampana + 1);
    expect(part(sim).partidos.mnp!.lider).toBe(LEDESMA);
    expect(cong(sim).bloques.mnp_federales).toBeUndefined();
  });
});

describe('coaliciones', () => {
  it('un socio puede irse: el oficialismo pierde sus bancas y una coalición de uno se disuelve', () => {
    const sim = crear();
    expect(cong(sim).oficialismo.sort()).toEqual(['arc', 'cre']);
    const propias = cong(sim).resumen.diputados.oficialismo!;
    expect(motivos(sim, LIDER_MNP, 'partidos.salir_de_coalicion')).toMatch(/no integra ninguna/);
    expect(sim.act(FERRAN, 'partidos.salir_de_coalicion', {}).estado).toBe('ejecutada');
    expect(cong(sim).oficialismo).toEqual(['arc']);
    expect(cong(sim).resumen.diputados.oficialismo).toBe(propias - 3);
    expect(part(sim).coaliciones).toEqual({});
    expect(part(sim).partidos.arc!.coalicion).toBeNull();
  });

  it('el presidente puede sumar a otro partido si su líder acepta; prohibido: a uno que ya tiene coalición', () => {
    const sim = crear();
    expect(motivos(sim, LIDER_MNP, 'partidos.invitar_a_coalicion', { partido: 'cre' })).toMatch(/ya integra una coalición/);
    expect(sim.act(PRES, 'partidos.invitar_a_coalicion', { partido: 'fcor' }).estado).toBe('ejecutada');
    expect(motivos(sim, PRES, 'partidos.invitar_a_coalicion', { partido: 'fcor' })).toMatch(/pendiente/);
    const d = sim.decisions.forActor('ernesto_bustos_pizarro').find((x) => x.tipo.startsWith('coalicion:'))!;
    const propias = cong(sim).resumen.diputados.oficialismo!;
    const suyas = cong(sim).resumen.diputados.fcor!;
    sim.decide(d.id, 'aceptar', 'ernesto_bustos_pizarro');
    expect(cong(sim).oficialismo.sort()).toEqual(['arc', 'cre', 'fcor']);
    expect(cong(sim).resumen.diputados.oficialismo).toBe(propias + suyas);
  });

  it('la IA rompe cuando la relación está rota, y no cuando está bien', () => {
    const correr = (valor: number) => {
      const sim = crear();
      if (valor) opinar(sim, FERRAN, PRES, valor);
      dias(sim, 10);
      return part(sim).partidos.cre!.coalicion;
    };
    expect(correr(-100)).toBeNull();
    expect(correr(0)).not.toBeNull();
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con una interna convocada y un bloque roto', () => {
    const a = crear('g1');
    a.act('bruno_ortiz_lavalle', 'congreso.romper_bloque', {});
    a.act(LEDESMA, 'partidos.disputar_conduccion', {});
    const { sim: b } = deserialize(serialize(a), config);
    dias(a, 200);
    dias(b, 200);
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 5C4 carga con las migraciones de partidos y congreso', () => {
    const sim = crear();
    const g = JSON.parse(serialize(sim));
    for (const p of Object.values(g.estado.partidos.partidos) as Record<string, unknown>[]) for (const k of ['cohesionBase', 'interna', 'ultimaInterna']) delete p[k];
    for (const b of Object.values(g.estado.congreso.bloques) as Record<string, unknown>[]) delete b.faccion;
    g.sistemas.partidos = 1;
    g.sistemas.congreso = 6;
    const { sim: cargada } = deserialize(JSON.stringify(g), config);
    expect(part(cargada).partidos.mnp).toMatchObject({ cohesionBase: 55, interna: null, ultimaInterna: null });
    expect(cong(cargada).bloques.mnp).toMatchObject({ faccion: null });
    dias(cargada, 60);
    expect(cargada.act(LEDESMA, 'congreso.romper_bloque', {}).estado).toBe('ejecutada');
  });
});
