/**
 * Etapa 8B: diplomacy (EXT-02, EXT-03, EXT-05). Ambassadors need the Senate (CN
 * art. 99 inc. 7), trips need Congress's leave (inc. 18), and every answer to
 * another country costs something somewhere.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aporteDeEmbajada, chanceDeAcuerdo, deserialize, factorDeConflicto, formatISO, parseISO, puntosDeAfinidad, serialize, Simulation, sistemasDelJuego,
  type CalibracionCongreso, type ContentBundle, type DatosDiplomacia, type DatosMundo, type Embajada, type EstadoActores, type EstadoCongreso, type EstadoDiplomacia, type EstadoEjecutivo, type EstadoExterior, type EstadoSociedad, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let d: DatosDiplomacia;
const PRES = 'martin_echeverry';
const LIBRE = 'dolores_malbran';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  d = carga.bundle['diplomacia.datos'] as DatosDiplomacia;
  bundle = carga.bundle;
});

/** Quiet diplomacy and a calm world, except for what each test changes; the Senate says yes or no to ambassadors. */
const config = (cambiar: (x: DatosDiplomacia) => void = () => {}, senado = 9): SimulationConfig => {
  const b = sinIniciativa(bundle);
  const datos = structuredClone(b['diplomacia.datos']) as DatosDiplomacia;
  datos.embajadas.vacantes = [...d.embajadas.vacantes];
  datos.visitas = { ...structuredClone(d.visitas), iniciativa_mensual: 0 };
  cambiar(datos);
  const mundo = structuredClone(b['exterior.mundo']) as DatosMundo;
  for (const c of mundo.crisis) c.anual = 0;
  const cong = structuredClone(b['congreso.calibracion']) as CalibracionCongreso;
  cong.acuerdo.embajadas = senado;
  return { sistemas: sistemasDelJuego(), contenido: { ...b, 'diplomacia.datos': datos, 'exterior.mundo': mundo, 'congreso.calibracion': cong } };
};
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const crear = (hasta = '2028-01-10', c = config()) => {
  const sim = Simulation.create(c, { escenario: 'asuncion_2027', semilla: 'a1' });
  irA(sim, hasta);
  return sim;
};
const dip = (sim: Simulation) => sim.state.diplomacia as EstadoDiplomacia;
const rel = (sim: Simulation, id: string) => (sim.state.exterior as EstadoExterior).entidades[id]!.relacion;
const roles = (sim: Simulation, id: string) => sim.state.nucleo.actores[id]!.roles;
const motivos = (sim: Simulation, accion: string, p: unknown, actor = PRES) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const en = (sim: Simulation, dias: number) => formatISO(sim.today + dias);
const impactos = (sim: Simulation) => (sim.state.sociedad as EstadoSociedad).impactos.map((x) => x.evento);
const pleito = (sim: Simulation, pais = 'reino_unido', motivo = 'malvinas', nivel = 1) => sim.inyectar([{ op: 'abrir_conflicto', entidad: pais, motivo, nivel }], CAUSA);

describe('embajadores (CN-099-7)', () => {
  it('permitido: alguien sin cargo, con acuerdo del Senado; prohibido: quien ya tiene un cargo, o donde no hay embajada', () => {
    const sim = crear('2028-02-20');
    const m = (destino: string, personaje: string | null) => motivos(sim, 'diplomacia.proponer_embajador', { destino, personaje });
    expect(m('brasil', 'mariela_ocantos')).toMatch(/sin otro cargo/);
    expect(m('fmi', null)).toMatch(/No hay una embajada/);
    expect(m('chile', null)).toMatch(/Ya ocupa/);
    expect(sim.preview('claudia_ferran', 'diplomacia.proponer_embajador', { destino: 'brasil', personaje: null }).estado).toBe('imposible');
    expect(sim.act(PRES, 'diplomacia.proponer_embajador', { destino: 'brasil', personaje: LIBRE }).estado).toBe('ejecutada');
    expect(m('brasil', null)).toMatch(/ya tiene un pliego/);
    expect(m('china', LIBRE)).toMatch(/otra embajada/);
    // Nothing happens until the Senate votes.
    expect(dip(sim).embajadas.brasil!.tipo).toBe('vacante');
    irA(sim, '2028-05-01');
    expect(dip(sim).embajadas.brasil).toMatchObject({ tipo: 'politico', personaje: LIBRE, autor: PRES });
    expect(roles(sim, LIBRE)).toEqual(['embajador:brasil']);
  });

  it('si el Senado dice que no, la embajada sigue vacante y hay que esperar para insistir', () => {
    const sim = crear('2028-02-20', config(undefined, -0.5));
    sim.act(PRES, 'diplomacia.proponer_embajador', { destino: 'china', personaje: LIBRE });
    irA(sim, '2028-05-01');
    expect(dip(sim).embajadas.china!.tipo).toBe('vacante');
    expect(motivos(sim, 'diplomacia.proponer_embajador', { destino: 'china', personaje: LIBRE })).toMatch(/rechazó/);
    expect(motivos(sim, 'diplomacia.proponer_embajador', { destino: 'china', personaje: null })).toBe('');
  });

  it('un embajador político rinde más o menos que uno de carrera según con quién trate', () => {
    const e = (tipo: Embajada['tipo'], enConsulta = false): Embajada => ({ tipo, personaje: null, autor: null, desde: 0, enConsulta });
    const rasgos = { lealtad: 50, ambicion: 50, pragmatismo: 50, honestidad: 50, ego: 50, competencia: 80, carisma: 80 };
    expect(aporteDeEmbajada(d, e('politico'), rasgos, 0.8)).toBeGreaterThan(aporteDeEmbajada(d, e('carrera'), null, 0));
    expect(aporteDeEmbajada(d, e('politico'), { ...rasgos, carisma: 10, competencia: 10 }, -0.5)).toBeLessThan(aporteDeEmbajada(d, e('vacante'), null, 0));
    expect(aporteDeEmbajada(d, e('carrera', true), null, 0)).toBe(d.embajadas.aportes.en_consulta);
  });

  it('cubrir una embajada mejora la relación de a poco', () => {
    const [a, b] = [crear(), crear()];
    a.inyectar([{ op: 'nombrar_embajador', destino: 'espana', personaje: null, autor: PRES }], CAUSA);
    for (const s of [a, b]) irA(s, '2028-12-05');
    expect(rel(a, 'espana')).toBeGreaterThan(rel(b, 'espana') + 1.5);
  });

  it('los políticos se van con el presidente que los nombró (Ley 20.957 art. 5); si aceptan otro cargo, dejan la embajada', () => {
    const sim = crear();
    const nombrar = (destino: string, personaje: string | null) =>
      sim.inyectar([{ op: 'nombrar_embajador', destino, personaje, autor: PRES }, ...(personaje ? [{ op: 'roles' as const, actor: personaje, agregar: [`embajador:${destino}`] }] : [])], CAUSA);
    nombrar('espana', 'federico_zanotti');
    nombrar('brasil', LIBRE);
    nombrar('china', null);
    sim.inyectar([{ op: 'roles', actor: 'federico_zanotti', agregar: ['ministro:cultura'] }], CAUSA);
    sim.advance(1);
    expect(dip(sim).embajadas.espana!.tipo).toBe('vacante');
    expect(roles(sim, 'federico_zanotti')).toEqual(['ministro:cultura']);
    expect(roles(sim, LIBRE)).toEqual(['embajador:brasil']);
    sim.inyectar([{ op: 'senal', nombre: 'ejecutivo.asuncion', datos: { cambia: true } }], CAUSA);
    sim.advance(1);
    expect(dip(sim).embajadas.brasil!.tipo).toBe('vacante');
    expect(roles(sim, LIBRE)).toEqual([]);
    expect(dip(sim).embajadas.china!.tipo).toBe('carrera');
  });
});

describe('visitas y permiso para salir (CN-099-18)', () => {
  const nivel = (sim: Simulation, fecha: string) => {
    const r = sim.preview(PRES, 'diplomacia.visitar', { destino: 'chile', fecha });
    return r.estado === 'disponible' ? r.veredicto.nivel : r.motivos.join();
  };

  it('en el receso se puede salir sin permiso; con el Congreso sesionando es inconstitucional, salvo que haya permiso para ese año', () => {
    const sim = crear();
    expect(nivel(sim, en(sim, 20))).toBe('legal');
    irA(sim, '2028-04-05');
    expect(nivel(sim, en(sim, 20))).toBe('inconstitucional');
    sim.inyectar([{ op: 'permitir_salida', anio: 2028 }], CAUSA);
    expect(nivel(sim, en(sim, 20))).toBe('legal');
    irA(sim, '2028-11-20');
    // The leave is for one year: a trip in January needs another.
    expect(nivel(sim, '2029-01-20')).toBe('inconstitucional');
  });

  it('el permiso sale por ley o, si falta, por DNU; si el DNU cae, se pierde', () => {
    const sim = crear();
    expect(sim.act(PRES, 'diplomacia.permiso_de_salida', { instrumento: 'dnu' }).estado).toBe('ejecutada');
    expect(dip(sim).permiso).toBe(2028);
    expect(motivos(sim, 'diplomacia.permiso_de_salida', { instrumento: 'ley' })).toMatch(/Ya tiene permiso/);
    const norma = (sim.state.ejecutivo as EstadoEjecutivo).normas.find((n) => n.medida === 'diplomacia.permiso_de_salida')!;
    sim.inyectar([{ op: 'cambiar_vigencia', norma: norma.id, cambio: 'nula' }], CAUSA);
    sim.advance(1, { detenerEnDecision: false });
    expect(conPermiso(sim)).toBe(false);

    const otra = crear('2028-03-05');
    otra.act(PRES, 'diplomacia.permiso_de_salida', { instrumento: 'ley' });
    const p = Object.values((otra.state.congreso as EstadoCongreso).proyectos).at(-1)!;
    expect(p).toMatchObject({ clave: 'diplomacia.permiso_de_salida:2028', tipo: 'ley' });
    otra.inyectar([{ op: 'senal', nombre: 'congreso.leyPromulgada', datos: { accion: p.accion, params: { anio: 2028 }, proyecto: p.id, ley: 'x', autor: PRES } }], CAUSA);
    otra.advance(1, { detenerEnDecision: false });
    expect(conPermiso(otra)).toBe(true);
  });
  const conPermiso = (sim: Simulation) => dip(sim).permiso === 2028;

  it('una visita mejora la relación y la imagen; no se puede repetir enseguida', () => {
    const [a, b] = [crear(), crear()];
    expect(a.act(PRES, 'diplomacia.visitar', { destino: 'estados_unidos', fecha: en(a, 16) }).estado).toBe('ejecutada');
    expect(motivos(a, 'diplomacia.visitar', { destino: 'estados_unidos', fecha: en(a, 40) })).toMatch(/Ya hay una visita/);
    expect(motivos(a, 'diplomacia.visitar', { destino: 'chile', fecha: en(a, 17) })).toMatch(/agenda/);
    for (const s of [a, b]) s.advance(20, { detenerEnDecision: false });
    expect(rel(a, 'estados_unidos')).toBeGreaterThan(rel(b, 'estados_unidos') + 3);
    expect(impactos(a)).toContain('visita_oficial');
    expect(dip(a).visitas).toEqual([]);
    expect(motivos(a, 'diplomacia.visitar', { destino: 'estados_unidos', fecha: en(a, 40) })).toMatch(/menos de un año/);
  });

  it('prohibido: sin anticipación, con una fecha inválida o con quien no te quiere ver', () => {
    const sim = crear();
    const m = (p: unknown, accion = 'diplomacia.visitar') => motivos(sim, accion, p);
    expect(m({ destino: 'chile', fecha: en(sim, 3) })).toMatch(/anticipación/);
    expect(m({ destino: 'chile', fecha: 'mañana' })).toMatch(/inválida/);
    expect(m({ destino: 'reino_unido', fecha: en(sim, 30) })).toMatch(/no quiere esa foto/);
    sim.inyectar([{ op: 'fijar', ruta: 'exterior.entidades.rusia.relacion', valor: -10 }], CAUSA);
    expect(m({ destino: 'rusia', fecha: en(sim, 30) })).toBe('');
    expect(m({ destino: 'rusia', fecha: en(sim, 30) }, 'diplomacia.invitar')).toMatch(/no van a venir/);
  });

  it('si la relación se rompe antes, cancelan', () => {
    const sim = crear();
    sim.act(PRES, 'diplomacia.invitar', { destino: 'brasil', fecha: en(sim, 20) });
    sim.inyectar([{ op: 'fijar', ruta: 'exterior.entidades.brasil.relacion', valor: -60 }], CAUSA);
    sim.advance(25, { detenerEnDecision: false });
    expect(sim.history.count({ tipo: 'visita_cancelada' })).toBe(1);
    expect(dip(sim).ultimaVisita.brasil).toBeUndefined();
  });

  it('un gobierno amigo propone venir, y la decisión es del presidente', () => {
    const sim = crear('2028-01-10', config((x) => { x.visitas.iniciativa_mensual = 1; }));
    irA(sim, '2028-06-16');
    const sigue = sim.decisions.forActor(PRES).find((x) => x.tipo.startsWith('invitacion:'))!;
    expect(sigue).toBeDefined();
    const pais = sigue.tipo.split(':')[1]!;
    expect(d.visitas.no_proponen).not.toContain(pais);
    expect(sim.decide(sigue.id, 'recibir', PRES).ok).toBe(true);
    expect(dip(sim).visitas).toContainEqual(expect.objectContaining({ entidad: pais, aca: true }));
  });
});

describe('conflictos diplomáticos', () => {
  it('con quien nos quiere menos, hay más; negociar sale mejor con un buen canciller', () => {
    expect(factorDeConflicto(d, -100)).toBeGreaterThan(factorDeConflicto(d, 0));
    expect(factorDeConflicto(d, 100)).toBeCloseTo(d.conflictos.factor_relacion[0], 6);
    expect(chanceDeAcuerdo(d, 90, 20)).toBeGreaterThan(chanceDeAcuerdo(d, 20, 20));
    expect(chanceDeAcuerdo(d, null, 20)).toBe(d.conflictos.negociar.sin_canciller);
  });

  it('cuando estalla uno, el presidente tiene que responder; si no dice nada, también cuesta', () => {
    const c = config((x) => { x.conflictos.motivos.find((m) => m.id === 'malvinas')!.anual = 1; x.conflictos.factor_relacion = [12, 12]; });
    const sim = crear('2028-01-16', c);
    expect(dip(sim).conflictos.reino_unido).toMatchObject({ motivo: 'malvinas', nivel: 1, postura: null });
    expect(motivos(sim, 'diplomacia.responder', { pais: 'reino_unido', postura: 'negociar' })).toMatch(/Primero hay que responder/);
    const x = sim.decisions.forActor(PRES).find((y) => y.tipo === 'conflicto:reino_unido')!;
    expect(x.opciones.map((o) => o.id)).toEqual(['ceder', 'negociar', 'protestar', 'retirar', 'ignorar']);
    const antes = rel(sim, 'reino_unido');
    sim.advance(12, { detenerEnDecision: false });
    expect(dip(sim).conflictos.reino_unido!.postura).toBe('ignorar');
    expect(rel(sim, 'reino_unido')).toBeLessThan(antes);
  });

  it('ceder lo cierra y se paga en casa; protestar gusta en casa y enoja afuera', () => {
    const [cede, protesta] = [crear(), crear()];
    for (const s of [cede, protesta]) pleito(s);
    const antes = rel(cede, 'reino_unido');
    cede.act(PRES, 'diplomacia.responder', { pais: 'reino_unido', postura: 'ceder' });
    protesta.act(PRES, 'diplomacia.responder', { pais: 'reino_unido', postura: 'protestar' });
    expect(dip(cede).conflictos).toEqual({});
    expect(rel(cede, 'reino_unido')).toBeGreaterThan(antes);
    expect(impactos(cede)).toContain('cedio_ante_otro_pais');
    expect(dip(protesta).conflictos.reino_unido!.postura).toBe('protestar');
    expect(rel(protesta, 'reino_unido')).toBeLessThan(antes);
    expect(impactos(protesta)).toContain('firmeza_exterior');
  });

  it('permitido: retirar a un embajador; prohibido: si no hay ninguno, o si no hay conflicto', () => {
    const sim = crear();
    const m = (pais: string, postura: string) => motivos(sim, 'diplomacia.responder', { pais, postura });
    expect(m('chile', 'negociar')).toMatch(/No hay un conflicto/);
    pleito(sim, 'chile', 'hielos');
    pleito(sim, 'brasil', 'frontera_autos');
    expect(m('brasil', 'retirar')).toMatch(/No hay un embajador/);
    expect(m('chile', 'ignorar')).toMatch(/no hace falta/);
    expect(sim.act(PRES, 'diplomacia.responder', { pais: 'chile', postura: 'retirar' }).estado).toBe('ejecutada');
    sim.advance(1, { detenerEnDecision: false });
    expect(dip(sim).embajadas.chile!.enConsulta).toBe(true);
    expect(dip(sim).aportes.chile).toBe(d.embajadas.aportes.en_consulta + d.embajadas.aportes.conflicto);
    // Once it is over, the ambassador goes back.
    sim.inyectar([{ op: 'cerrar_conflicto', entidad: 'chile', fin: 'acuerdo' }], CAUSA);
    expect(dip(sim).embajadas.chile!.enConsulta).toBe(false);
  });

  it('sin negociar, escala hasta que retiran a su embajador, y no hay visita posible; una visita a tiempo lo arregla', () => {
    const c = config((x) => { x.conflictos.escalar = 1; x.conflictos.apagarse = 0; });
    const sim = crear('2028-01-10', c);
    pleito(sim, 'chile', 'hielos');
    const gemela = deserialize(serialize(sim), c).sim;
    const antes = rel(sim, 'chile');
    irA(sim, '2028-03-20');
    expect(dip(sim).conflictos.chile!.nivel).toBe(3);
    expect(rel(sim, 'chile')).toBeLessThan(antes - 5);
    expect(motivos(sim, 'diplomacia.invitar', { destino: 'chile', fecha: en(sim, 30) })).toMatch(/retirados/);
    gemela.act(PRES, 'diplomacia.visitar', { destino: 'chile', fecha: en(gemela, 14) });
    gemela.advance(15, { detenerEnDecision: false });
    expect(dip(gemela).conflictos.chile?.nivel ?? 0).toBeLessThanOrEqual(1);
  });

  it('expropiar una empresa extranjera abre un conflicto serio con su país', () => {
    const sim = crear();
    sim.inyectar([{ op: 'senal', nombre: 'sectores.expropiacion', datos: { empresa: 'petrolera_austral', pais: 'espana' } }], CAUSA);
    sim.advance(1, { detenerEnDecision: false });
    expect(dip(sim).conflictos.espana).toMatchObject({ motivo: 'expropiacion', nivel: 2 });
  });

  it('un conflicto pesa en lo que ese gobierno piensa del nuestro', () => {
    const sim = crear();
    const mundo = sim.config.contenido['exterior.mundo'] as DatosMundo;
    const antes = puntosDeAfinidad(sim.state, mundo, 'uruguay');
    pleito(sim, 'uruguay', 'hidrovia', 2);
    sim.advance(1, { detenerEnDecision: false });
    expect(puntosDeAfinidad(sim.state, mundo, 'uruguay')).toBeCloseTo(antes + 2 * d.embajadas.aportes.conflicto, 6);
  });
});

describe('posiciones ante el mundo', () => {
  const crisis = (sim: Simulation, id: string) => {
    sim.inyectar([{ op: 'senal', nombre: 'exterior.crisis', datos: { id, nombre: id, accion: 'inicia' } }], CAUSA);
    sim.advance(1, { detenerEnDecision: false });
    return sim.decisions.forActor(PRES).find((x) => x.tipo === `posicion:${id}`);
  };

  it('en una guerra comercial, elegir a uno aleja al otro; una sequía no pide posición', () => {
    const sim = crear();
    expect(crisis(sim, 'sequia_brasil')).toBeUndefined();
    const x = crisis(sim, 'guerra_comercial')!;
    const [eeuu, china] = [rel(sim, 'estados_unidos'), rel(sim, 'china')];
    sim.decide(x.id, 'occidente', PRES);
    expect(rel(sim, 'estados_unidos')).toBeGreaterThan(eeuu);
    expect(rel(sim, 'china')).toBeLessThan(china);
  });

  it('la IA elige según sus ideas', () => {
    const elegir = (internacional: number) => {
      const sim = crear();
      sim.state.nucleo.actores[PRES]!.controlador = 'ia';
      const yo = (sim.state.actores as EstadoActores).personajes[PRES]!;
      yo.ideologia = { ...yo.ideologia, internacional };
      yo.rasgos.pragmatismo = 100;
      crisis(sim, 'guerra_granera');
      sim.advance(14, { detenerEnDecision: false });
      return sim.history.query({ tipo: 'posicion_internacional' })[0]!.etiquetas![1];
    };
    expect([elegir(90), elegir(0), elegir(-90)]).toEqual(['condenar', 'abstenerse', 'rechazar']);
  });
});

describe('la IA y el guardado', () => {
  const libre = () => ({ sistemas: sistemasDelJuego(), contenido: bundle });
  const conIA = () => {
    const sim = Simulation.create(libre(), { escenario: 'asuncion_2027', semilla: 'a1' });
    sim.state.nucleo.actores[PRES]!.controlador = 'ia';
    return sim;
  };

  it('un presidente de la IA cubre embajadas y viaja con permiso; guardar y seguir = no guardar', () => {
    const a = conIA();
    irA(a, '2028-09-01');
    const { sim: b } = deserialize(serialize(a), libre());
    for (const s of [a, b]) irA(s, '2029-04-01');
    expect(serialize(b)).toBe(serialize(a));
    expect(a.history.count({ tipo: 'embajador_designado' })).toBeGreaterThan(2);
    const viajes = a.history.query({ tipo: 'visita_acordada' });
    expect(viajes.length).toBeGreaterThan(0);
    expect(viajes.every((h) => (h.datos as { permiso: boolean }).permiso)).toBe(true);
  }, 60_000);

  it('una partida de la 8A carga y arranca con sus embajadas', () => {
    const c = config();
    const g = JSON.parse(serialize(crear('2028-03-20', c)));
    delete g.estado.diplomacia;
    delete g.sistemas.diplomacia;
    const { sim } = deserialize(JSON.stringify(g), c);
    sim.advance(40, { detenerEnDecision: false });
    expect(Object.keys(dip(sim).embajadas)).toHaveLength(d.embajadas.destinos.length);
    expect(dip(sim).embajadas.brasil!.tipo).toBe('vacante');
  });
});
