/**
 * Etapa 6B: who the judges are. Proposals and the Senate's two thirds (CN art.
 * 99 inc. 4), the 75-year limit, appointments in commission (inc. 19), the size
 * of the Court (Ley 26.183), impeachment of justices and the Consejo de la
 * Magistratura (CN art. 114).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  corte, cumple75, deserialize, fallaEnContra, favorDeLosTribunales, finDelMandato, finDeLaProximaLegislatura, mayoriaCorte, parseISO, serialize, Simulation, sistemasDelJuego, vacantes,
  type CalibracionCongreso, type CalibracionJusticia, type ContentBundle, type EstadoActores, type EstadoCongreso, type EstadoEjecutivo, type EstadoJusticia, type SimulationConfig,
} from '../src';
import { rngStream } from '../src/core/rng';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';
const JURISTA = 'amparo_lezica';
const MAYOR = 'fulgencio_arrieta';
const PRESIDENTA = 'elvira_montiel_ruda';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

/** A Senate that agrees (or not) to whatever it is sent. */
const senado = (acepta: boolean, justicia: (c: CalibracionJusticia) => void = () => {}): SimulationConfig => {
  const c = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
  c.acuerdo = { corte: acepta ? 9 : -0.5, tribunales: acepta ? 9 : -0.1, embajadas: 0.3 };
  const j = structuredClone(bundle['justicia.calibracion']) as CalibracionJusticia;
  justicia(j);
  return { ...config, contenido: { ...bundle, 'congreso.calibracion': c, 'justicia.calibracion': j } };
};
const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const irA = (sim: Simulation, iso: string) => dias(sim, parseISO(iso) - sim.today);
const crear = (cfg = config, hasta = '2028-03-06') => {
  const sim = Simulation.create(cfg, { escenario: 'asuncion_2027', semilla: 'a1' });
  irA(sim, hasta);
  return sim;
};
const jus = (sim: Simulation) => sim.state.justicia as EstadoJusticia;
const roles = (sim: Simulation, id: string) => sim.state.nucleo.actores[id]!.roles;
const motivos = (sim: Simulation, accion: string, p: unknown, actor = PRES) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const legalidad = (sim: Simulation, accion: string, p: unknown) => {
  const r = sim.preview(PRES, accion, p);
  return r.estado === 'disponible' ? r.veredicto.nivel : r.estado;
};
const acuerdos = (sim: Simulation) => Object.values((sim.state.congreso as EstadoCongreso).proyectos).filter((p) => p.tipo === 'acuerdo' && p.clave.startsWith('acuerdo:corte'));
const vacar = (sim: Simulation, id = MAYOR) => sim.inyectar([{ op: 'cesar_juez', personaje: id, motivo: 'destitucion' }], CAUSA);
const gabineteDocil = (sim: Simulation) => {
  const e = sim.state.ejecutivo as EstadoEjecutivo;
  for (const m of [e.jefatura, ...Object.values(e.ministerios)]) {
    Object.assign((sim.state.actores as EstadoActores).personajes[m.titular!]!.rasgos, { honestidad: 0, lealtad: 100 });
    sim.inyectar([{ op: 'relacion', de: m.titular!, hacia: PRES, valor: 100, texto: 'test', dias: 3650 }], CAUSA);
  }
};

describe('proponer un juez de la Corte (CN-099-4)', () => {
  it('permitido: un jurista para una vacante, y el Senado da el acuerdo por dos tercios', () => {
    const sim = crear(senado(true));
    vacar(sim);
    expect(sim.act(PRES, 'justicia.proponer_juez', { personaje: JURISTA }).estado).toBe('ejecutada');
    expect(acuerdos(sim)[0]).toMatchObject({ camara: 'senado', mayoria: 'dos_tercios', etapa: 'orden_del_dia' });
    // First the background is published (Decreto 222/2003): the Senate does not vote before.
    dias(sim, 14);
    expect(acuerdos(sim)[0]!.votaciones).toHaveLength(0);
    dias(sim, 20);
    expect(acuerdos(sim)[0]!.etapa).toBe('resuelto');
    expect(corte(sim.state)).toContain(JURISTA);
    expect(roles(sim, JURISTA)).toEqual(['juez_corte']);
    expect((sim.state.actores as EstadoActores).personajes[JURISTA]!.cargos).toEqual(['juez_corte']);
    expect(vacantes(sim.state)).toBe(0);
  });

  it('prohibido: sin vacante, a quien no es jurista, dos pliegos para una vacante o un juez que no está por vencer', () => {
    const sim = crear(senado(true));
    expect(motivos(sim, 'justicia.proponer_juez', { personaje: JURISTA })).toMatch(/no tiene vacantes/);
    expect(motivos(sim, 'justicia.proponer_juez', { personaje: 'beatriz_soldevila' })).toMatch(/no está por vencer/);
    vacar(sim);
    expect(motivos(sim, 'justicia.proponer_juez', { personaje: 'gustavo_ledesma' })).toMatch(/CN-111/);
    sim.act(PRES, 'justicia.proponer_juez', { personaje: JURISTA });
    expect(motivos(sim, 'justicia.proponer_juez', { personaje: JURISTA })).toMatch(/ya tiene su pliego/);
    expect(motivos(sim, 'justicia.proponer_juez', { personaje: 'gabriel_wainer' })).toMatch(/cada vacante/);
    expect(sim.preview('gustavo_ledesma', 'justicia.proponer_juez', { personaje: JURISTA }).estado).toBe('imposible');
  });

  it('el rechazo del Senado deja la vacante, y el mismo nombre no vuelve enseguida', () => {
    const sim = crear(senado(false));
    vacar(sim);
    sim.act(PRES, 'justicia.proponer_juez', { personaje: JURISTA });
    dias(sim, 40);
    expect(acuerdos(sim)[0]!.etapa).toBe('desechado');
    expect(vacantes(sim.state)).toBe(1);
    expect(motivos(sim, 'justicia.proponer_juez', { personaje: JURISTA })).toMatch(/rechazó su pliego hace poco/);
    expect(motivos(sim, 'justicia.proponer_juez', { personaje: 'gabriel_wainer' })).toBe('');
  });
});

describe('retirar un pliego', () => {
  it('permitido antes del voto, y libera la vacante; un presidente nuevo retira los del anterior', () => {
    const sim = crear(senado(true));
    vacar(sim);
    sim.act(PRES, 'justicia.proponer_juez', { personaje: JURISTA });
    const retirar = { proyecto: acuerdos(sim)[0]!.id };
    expect(sim.act(PRES, 'justicia.retirar_pliego', retirar).estado).toBe('ejecutada');
    expect(motivos(sim, 'justicia.retirar_pliego', retirar)).toMatch(/no tiene ese pliego/);
    expect(motivos(sim, 'justicia.proponer_juez', { personaje: JURISTA })).toBe('');
    sim.act(PRES, 'justicia.proponer_juez', { personaje: JURISTA });
    sim.inyectar([{ op: 'senal', nombre: 'ejecutivo.asuncion', datos: { cambia: true } }], CAUSA);
    dias(sim, 60);
    expect(acuerdos(sim).map((p) => [p.etapa, p.votaciones.length])).toEqual([['desechado', 0], ['desechado', 0]]);
    expect(vacantes(sim.state)).toBe(1);
  });
});

describe('el límite de 75 años (CN-099-4)', () => {
  it('sin un nuevo acuerdo, el juez se va al cumplirlos', () => {
    const sim = crear(config, '2028-07-01');
    expect(corte(sim.state)).toContain(MAYOR);
    dias(sim, 1);
    expect(corte(sim.state)).toHaveLength(4);
    expect(roles(sim, MAYOR)).toEqual([]);
    expect(motivos(sim, 'justicia.proponer_juez', { personaje: JURISTA })).toBe('');
  });

  it('con un nuevo acuerdo sigue, por cinco años', () => {
    const sim = crear(senado(true));
    expect(sim.act(PRES, 'justicia.proponer_juez', { personaje: MAYOR }).estado).toBe('ejecutada');
    irA(sim, '2028-08-01');
    expect(corte(sim.state)).toContain(MAYOR);
    expect(cumple75((sim.state.actores as EstadoActores).personajes[MAYOR]!)).toBe(parseISO('2028-07-01'));
    expect(finDelMandato(sim.state, MAYOR)).toBe(parseISO('2033-07-01'));
  });
});

describe('designar en comisión (CN-099-19)', () => {
  it('legal para una vacante del receso, discutible si ya existía, inconstitucional con el Congreso sesionando', () => {
    const p = { personaje: JURISTA };
    const receso = crear(config, '2028-01-20');
    expect(motivos(receso, 'justicia.designar_en_comision', p)).toMatch(/no tiene vacantes/);
    vacar(receso);
    expect(legalidad(receso, 'justicia.designar_en_comision', p)).toBe('legal');
    irA(receso, '2028-03-06');
    expect(legalidad(receso, 'justicia.designar_en_comision', p)).toBe('inconstitucional');
    const vieja = crear(config, '2028-11-01');
    irA(vieja, '2028-12-15');
    expect(vacantes(vieja.state)).toBe(1); // the 75-year limit, in July
    expect(legalidad(vieja, 'justicia.designar_en_comision', p)).toBe('gris');
  });

  it('vence al final del próximo período de sesiones', () => {
    expect(finDeLaProximaLegislatura(parseISO('2028-01-20'))).toBe(parseISO('2028-11-30'));
    expect(finDeLaProximaLegislatura(parseISO('2028-12-15'))).toBe(parseISO('2029-11-30'));
    const sim = crear(senado(true), '2028-01-20');
    gabineteDocil(sim);
    vacar(sim);
    expect(sim.act(PRES, 'justicia.designar_en_comision', { personaje: JURISTA }).estado).toBe('ejecutada');
    expect(corte(sim.state)).toContain(JURISTA);
    irA(sim, '2028-11-30');
    expect(corte(sim.state)).toContain(JURISTA);
    dias(sim, 1);
    expect(corte(sim.state)).not.toContain(JURISTA);
    expect(roles(sim, JURISTA)).toEqual(['jurista']);
  });

  it('si el Senado vota el pliego, queda o se va', () => {
    for (const acepta of [true, false]) {
      const sim = crear(senado(acepta), '2028-01-20');
      gabineteDocil(sim);
      vacar(sim);
      sim.act(PRES, 'justicia.designar_en_comision', { personaje: JURISTA });
      expect(sim.act(PRES, 'justicia.proponer_juez', { personaje: JURISTA }).estado).toBe('ejecutada');
      irA(sim, '2028-04-15');
      expect(corte(sim.state).includes(JURISTA)).toBe(acepta);
      expect(jus(sim).mandatos[JURISTA]).toBeUndefined();
    }
  });

  it('con el acuerdo del Senado, un fallo contra el decreto ya no lo saca; y la comisión vencida no abre otra', () => {
    const sim = crear(senado(true), '2028-01-20');
    gabineteDocil(sim);
    vacar(sim);
    sim.act(PRES, 'justicia.designar_en_comision', { personaje: JURISTA });
    const norma = (sim.state.ejecutivo as EstadoEjecutivo).normas.at(-1)!.id;
    const cambiar = (cambio: string) => sim.inyectar([{ op: 'cambiar_vigencia', norma, cambio }], CAUSA);
    cambiar('suspendida');
    expect(corte(sim.state)).not.toContain(JURISTA);
    cambiar('restablecida');
    expect(jus(sim).mandatos[JURISTA]).toMatchObject({ norma });
    const copia = deserialize(serialize(sim), senado(true)).sim;
    irA(copia, '2028-12-05');
    expect(corte(copia.state)).not.toContain(JURISTA);
    expect(legalidad(copia, 'justicia.designar_en_comision', { personaje: JURISTA })).toBe('gris');
    sim.act(PRES, 'justicia.proponer_juez', { personaje: JURISTA });
    irA(sim, '2028-04-15');
    cambiar('nula');
    expect(corte(sim.state)).toContain(JURISTA);
  });

  it('la Justicia puede anular la designación, y el designado no vota en su propia causa', () => {
    const sim = crear(senado(true, (c) => {
      c.juez = { merito: { gris: 20, ilegal: 20, inconstitucional: 20 }, exigencia_cautelar: 0.4, sesgo: 0.1, institucional: 0, opinion: 0, ruido: 0 };
      c.rechazo_280 = { gris: 0, ilegal: 0, inconstitucional: 0 };
    }));
    gabineteDocil(sim);
    vacar(sim);
    sim.act(PRES, 'justicia.designar_en_comision', { personaje: JURISTA }, { aceptarRiesgo: true });
    const c = Object.values(jus(sim).causas).find((x) => x.medida === 'justicia.designar_en_comision')!;
    expect(corte(sim.state)).toContain(JURISTA);
    Object.assign(c, { instancia: 'corte', etapa: 'sentencia', proxima: sim.today + 1 });
    expect(motivos(sim, 'justicia.votar', { causa: c.id, voto: 'confirmar' }, JURISTA)).toMatch(/su propio nombramiento/);
    dias(sim, 1);
    expect(Object.keys(c.fallos.at(-1)!.votos)).toHaveLength(4);
    const d = sim.decisions.forActor(PRES).find((x) => x.tipo.startsWith('fallo:'))!;
    sim.decide(d.id, 'acatar', PRES);
    expect(corte(sim.state)).not.toContain(JURISTA);
  });
});

describe('el número de jueces (L-26183)', () => {
  it('lo cambia una ley: ampliar abre vacantes; reducir no echa a nadie, y la mayoría se cuenta sobre los que quedan', () => {
    const sim = crear();
    expect(motivos(sim, 'justicia.ley_corte', { miembros: 5 })).toMatch(/ya tiene ese número/);
    expect(sim.preview('gustavo_ledesma', 'justicia.ley_corte', { miembros: 9 }).estado).toBe('imposible');
    expect(sim.act(PRES, 'justicia.ley_corte', { miembros: 9 }).estado).toBe('ejecutada');
    const proyecto = Object.values((sim.state.congreso as EstadoCongreso).proyectos).find((p) => p.clave === 'justicia.ley_corte')!;
    expect(proyecto).toMatchObject({ tipo: 'ley', materias: ['justicia'] });
    expect(jus(sim).miembros).toBe(5);
    const promulgar = (miembros: number) =>
      sim.inyectar([{ op: 'senal', nombre: 'congreso.leyPromulgada', datos: { proyecto: proyecto.id, titulo: 't', accion: 'justicia.ley_corte', params: { miembros }, ley: 'Ley X', autor: PRES } }], CAUSA);
    promulgar(7);
    expect([jus(sim).miembros, vacantes(sim.state), mayoriaCorte(sim.state)]).toEqual([7, 2, 4]);
    for (const id of [JURISTA, 'gabriel_wainer']) sim.inyectar([{ op: 'nombrar_juez', personaje: id, hasta: null, norma: null, autor: PRES }], CAUSA);
    expect(() => sim.inyectar([{ op: 'nombrar_juez', personaje: 'ramiro_echeguren', hasta: null, norma: null, autor: PRES }], CAUSA)).toThrow(/vacantes/);
    promulgar(5);
    // Seven justices, then six: four votes (Ley 26.183 art. 3); five: three.
    expect([corte(sim.state).length, vacantes(sim.state), mayoriaCorte(sim.state)]).toEqual([7, 0, 4]);
    vacar(sim);
    expect([corte(sim.state).length, vacantes(sim.state), mayoriaCorte(sim.state)]).toEqual([6, 0, 4]);
    vacar(sim, 'gabriel_wainer');
    expect([corte(sim.state).length, vacantes(sim.state), mayoriaCorte(sim.state)]).toEqual([5, 0, 3]);
  });
});

describe('juicio político a un juez (CN-053)', () => {
  const DIPUTADO = () => Object.values((crearDiputado as { sim: Simulation }).sim.state.nucleo.actores).find((a) => a.roles.some((r) => r.startsWith('diputado:')))!.id;
  const crearDiputado: { sim?: Simulation } = {};
  const acusar = (opinion: number) => {
    const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
    cal.responsabilidad.prudencia.juicio_politico = 0.1;
    const sim = crear({ ...config, contenido: { ...bundle, 'congreso.calibracion': cal } });
    crearDiputado.sim = sim;
    for (const id of Object.keys((sim.state.actores as EstadoActores).personajes)) {
      if (id !== PRESIDENTA) sim.inyectar([{ op: 'relacion', de: id, hacia: PRESIDENTA, valor: opinion, texto: 'test', dias: 3650 }, { op: 'relacion', de: id, hacia: PRESIDENTA, valor: opinion, texto: 'test', dias: 3650 }], CAUSA);
    }
    const dip = DIPUTADO();
    expect(sim.preview(PRES, 'congreso.juicio_politico', { funcionario: PRESIDENTA }).estado).toBe('imposible');
    expect(motivos(sim, 'congreso.interpelacion', { funcionario: PRESIDENTA }, dip)).toMatch(/CN-071/);
    expect(sim.act(dip, 'congreso.juicio_politico', { funcionario: PRESIDENTA }).estado).toBe('ejecutada');
    dias(sim, 120);
    return sim;
  };

  it('con dos tercios en cada Cámara, el juez se va y sus colegas eligen quién preside', () => {
    const sim = acusar(-100);
    expect(corte(sim.state)).not.toContain(PRESIDENTA);
    expect(roles(sim, PRESIDENTA)).toEqual([]);
    const preside = corte(sim.state).filter((id) => roles(sim, id).includes('presidente_corte'));
    expect(preside).toHaveLength(1);
  });

  it('sin motivos ni rechazo, la acusación fracasa y el juez sigue', () => {
    const sim = acusar(40);
    expect(corte(sim.state)).toContain(PRESIDENTA);
    expect(roles(sim, PRESIDENTA)).toContain('presidente_corte');
  });
});

describe('el Consejo de la Magistratura (CN-114)', () => {
  const conTerna = (acepta: boolean) => {
    const sim = crear(senado(acepta, (c) => { c.consejo.bajas_por_anio = 0; }));
    for (let i = 0; i < 200 && !terna(sim); i++) dias(sim, 1);
    return sim;
  };
  const terna = (sim: Simulation) => sim.decisions.forActor(PRES).find((d) => d.tipo === 'terna_tribunales');

  it('el presidente elige de la terna y, con acuerdo del Senado, se cubren juzgados; los cercanos lo favorecen', () => {
    const sim = conTerna(true);
    const antes = jus(sim).tribunales.vacancia;
    sim.decide(terna(sim)!.id, 'cercanos', PRES);
    expect(jus(sim).tribunales.vacancia).toBe(antes);
    dias(sim, 60);
    expect(jus(sim).tribunales.vacancia).toBeLessThan(antes);
    expect(favorDeLosTribunales(sim.state, PRES)).toBeGreaterThan(0);
    expect(favorDeLosTribunales(sim.state, 'gustavo_ledesma')).toBe(0);
    const cal = (bundle['justicia.calibracion'] as CalibracionJusticia).juez;
    const contra = (favor: number) => {
      const rng = rngStream({ ...structuredClone(sim.state.meta.rng) }, 'test');
      return Array.from({ length: 2000 }, () => fallaEnContra(cal, 'ilegal', favor, rng)).filter(Boolean).length;
    };
    expect(contra(60)).toBeLessThan(contra(0));
  });

  it('sin acuerdo del Senado, o si el presidente no elige, los juzgados siguen vacíos', () => {
    for (const [acepta, opcion] of [[false, 'independientes'], [true, 'demorar']] as const) {
      const sim = conTerna(acepta);
      const antes = jus(sim).tribunales.vacancia;
      sim.decide(terna(sim)!.id, opcion, PRES);
      dias(sim, 60);
      expect(jus(sim).tribunales).toMatchObject({ vacancia: antes, propuesta: null });
    }
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con un pliego en el Senado y un juez en comisión', () => {
    const a = crear(config, '2028-01-20');
    gabineteDocil(a);
    vacar(a);
    a.act(PRES, 'justicia.designar_en_comision', { personaje: JURISTA });
    a.act(PRES, 'justicia.proponer_juez', { personaje: JURISTA });
    const { sim: b } = deserialize(serialize(a), config);
    dias(a, 400);
    dias(b, 400);
    expect(serialize(b)).toBe(serialize(a));
  });

  const sinPersonajes = (g: any, ids: RegExp) => {
    for (const [id, a] of Object.entries(g.estado.nucleo.actores as Record<string, { roles: string[] }>)) {
      if (!a.roles.some((r) => ids.test(r))) continue;
      delete g.estado.nucleo.actores[id];
      delete g.estado.actores.personajes[id];
    }
  };

  it('una partida de la 6A conserva sus causas y suma los juristas', () => {
    const g = JSON.parse(serialize(crear()));
    g.estado.justicia = { causas: g.estado.justicia.causas };
    g.sistemas.justicia = 1;
    sinPersonajes(g, /^jurista$/);
    const { sim } = deserialize(JSON.stringify(g), config);
    expect(jus(sim).miembros).toBe(5);
    dias(sim, 2);
    expect(roles(sim, JURISTA)).toEqual(['jurista']);
    expect(corte(sim.state)).toHaveLength(5);
  });

  it('una partida anterior a la Justicia se completa con la Corte entera', () => {
    const g = JSON.parse(serialize(crear()));
    delete g.estado.justicia;
    delete g.sistemas.justicia;
    sinPersonajes(g, /^(jurista|juez_corte)$/);
    const { sim } = deserialize(JSON.stringify(g), config);
    expect(corte(sim.state)).toHaveLength(0);
    dias(sim, 2);
    expect(corte(sim.state)).toHaveLength(5);
    expect(roles(sim, PRESIDENTA)).toEqual(['juez_corte', 'presidente_corte']);
    expect(roles(sim, JURISTA)).toEqual(['jurista']);
  });
});
