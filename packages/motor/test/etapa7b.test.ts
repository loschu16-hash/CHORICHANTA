/**
 * Etapa 7B: interest groups, strikes and protests (SOC-01 to SOC-03), and what
 * the Government can do about them: negotiate, the compulsory conciliation (Ley
 * 14.786), minimum services (Ley 25.877 art. 24) and clearing the street.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  adhesion, deserialize, dirigenteDe, empeora, gravedad, medidaDe, medir, metaDeMalestar, parseISO, reclamoDe, serialize, Simulation, sistemasDelJuego,
  type ContentBundle, type DatosGrupos, type EstadoActores, type EstadoConflictos, type EstadoConstitucion, type EstadoEconomia, type EstadoEjecutivo, type EstadoFiscal, type EstadoPresupuesto, type EstadoSociedad, type Medida, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
let cal: DatosGrupos;
const PRES = 'martin_echeverry';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = con(() => {});
  cal = bundle['conflictos.grupos'] as DatosGrupos;
});

const con = (cambio: (c: DatosGrupos) => void): SimulationConfig => {
  const c = structuredClone(bundle['conflictos.grupos']) as DatosGrupos;
  cambio(c);
  return { sistemas: sistemasDelJuego(), contenido: { ...bundle, 'conflictos.grupos': c } };
};
const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const irA = (sim: Simulation, iso: string) => dias(sim, parseISO(iso) - sim.today);
const est = (sim: Simulation) => sim.state.conflictos as EstadoConflictos;
const fiscal = (sim: Simulation) => sim.state.fiscal as EstadoFiscal;
const eco = (sim: Simulation) => sim.state.economia as EstadoEconomia;
/** The leaders are driven by the test: the AI does not call or answer anything on its own. */
const crear = (cfg = config, hasta = '2028-03-06') => {
  const sim = Simulation.create(cfg, { escenario: 'asuncion_2027', semilla: 'a1' });
  for (const a of Object.values(sim.state.nucleo.actores)) if (a.roles.some((r) => r.startsWith('dirigente:'))) a.controlador = 'jugador';
  irA(sim, hasta);
  return sim;
};
const lider = (sim: Simulation, g: string) => dirigenteDe(sim.state, g)!;
const convocar = (sim: Simulation, g: string, tipo: string, extra = {}) => sim.act(lider(sim, g), 'conflictos.convocar', { tipo, ...extra }, { aceptarRiesgo: true });
const motivos = (sim: Simulation, actor: string, accion: string, p: unknown) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
const nivel = (sim: Simulation, actor: string, accion: string, p: unknown) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? r.veredicto.nivel : r.estado;
};
const decidir = (sim: Simulation, quien: string, tipo: string, opcion: string) => {
  const d = sim.decisions.forActor(quien).find((x) => x.tipo.startsWith(tipo))!;
  expect(d, `no hay una decisión ${tipo}`).toBeDefined();
  expect(sim.decide(d.id, opcion, quien).ok).toBe(true);
};
const enojar = (sim: Simulation, g: string, malestar = 80) => { est(sim).grupos[g]!.malestar = malestar; };

describe('el malestar de cada grupo (SOC-01, SOC-02)', () => {
  it('cada uno mira lo suyo: lo que empeora suma, lo que mejora resta', () => {
    expect(empeora('salario', 1, 0.9)).toBeGreaterThan(0);
    expect(empeora('salario', 1, 1.1)).toBeLessThan(0);
    expect(empeora('retenciones', 7, 15)).toBeGreaterThan(0);
    expect(empeora('desempleo', 8, 30)).toBe(1);
    const sim = crear();
    const hoy = medir(sim.state);
    const m = (id: string, cambio: Partial<typeof hoy>) => metaDeMalestar(cal.malestar, cal.grupos.find((g) => g.id === id)!.mira, hoy, { ...hoy, ...cambio }, 0, 0, 50);
    expect(m('campo', { retenciones: hoy.retenciones + 10 })).toBeGreaterThan(m('campo', {}) + 30);
    expect(m('gremios', { retenciones: hoy.retenciones + 10 })).toBe(m('gremios', {}));
    expect(m('gremios', { salario: hoy.salario * 0.88 })).toBeGreaterThan(m('gremios', {}) + 25);
    expect(m('jubilados', { jubilaciones: hoy.jubilaciones * 0.88 })).toBeGreaterThan(m('jubilados', {}) + 30);
  });

  it('pesan el clima de la calle, lo que el dirigente piensa del presidente y los agravios', () => {
    const sim = crear();
    const t = medir(sim.state);
    const m = (opinion: number, agravio: number, pop: number) => metaDeMalestar(cal.malestar, { salario: 30 }, t, t, opinion, agravio, pop);
    expect(m(0, 0, 20)).toBeGreaterThan(m(0, 0, 50));
    expect(m(-80, 0, 50)).toBeGreaterThan(m(80, 0, 50));
    expect(m(0, 20, 50)).toBe(m(0, 0, 50) + 20);
  });

  it('la paz social baja con el malestar y con las medidas en curso, y es parte de la gobernabilidad', () => {
    const paz = (malestar: number) => {
      const sim = crear();
      for (const g of cal.grupos) enojar(sim, g.id, malestar);
      dias(sim, 1);
      return { paz: est(sim).pazSocial, gob: (sim.state.ejecutivo as EstadoEjecutivo).gobernabilidad };
    };
    const [bien, mal] = [paz(20), paz(90)];
    expect(bien.paz).toBeGreaterThan(mal.paz + 50);
    expect(bien.gob.social).toBeGreaterThan(mal.gob.social);
    expect(bien.gob.total).toBeGreaterThan(mal.gob.total);
  });
});

describe('las medidas de fuerza (CN-014-BIS, L-25877-24)', () => {
  it('permitido: un dirigente convoca lo que puede hacer su grupo, se anuncia antes y se cumple', () => {
    const sim = crear();
    enojar(sim, 'gremios');
    expect(nivel(sim, lider(sim, 'gremios'), 'conflictos.convocar', { tipo: 'paro_general' })).toBe('legal');
    expect(convocar(sim, 'gremios', 'paro_general').estado).toBe('ejecutada');
    const m = medidaDe(sim.state, 'gremios')!;
    expect(m.desde - sim.today).toBe(5);
    dias(sim, 4);
    expect(m.etapa).toBe('anunciada');
    const opinion = (sim.state.sociedad as EstadoSociedad).impactos.length;
    dias(sim, 1);
    expect(m.etapa).toBe('en_curso');
    dias(sim, 1);
    expect(m).toMatchObject({ etapa: 'terminada', fin: 'cumplida' });
    // Output lost: about what stopped, for a day.
    const sinParo = crear();
    enojar(sinParo, 'gremios');
    dias(sinParo, 6);
    expect(eco(sim).actividad.emae).toBeLessThan(eco(sinParo).actividad.emae * 0.995);
    expect((sim.state.sociedad as EstadoSociedad).impactos.length).toBe(opinion + 1);
  });

  it('prohibido: una medida ajena, dos a la vez, o volver a convocar enseguida; y quien no dirige un grupo', () => {
    const sim = crear();
    enojar(sim, 'gremios');
    const l = lider(sim, 'gremios');
    expect(sim.preview(PRES, 'conflictos.convocar', { tipo: 'paro_general' }).estado).toBe('imposible');
    expect(motivos(sim, l, 'conflictos.convocar', { tipo: 'cese_comercializacion' })).toMatch(/no puede hacer/);
    convocar(sim, 'gremios', 'paro_general');
    expect(motivos(sim, l, 'conflictos.convocar', { tipo: 'movilizacion' })).toMatch(/Ya hay una medida/);
    dias(sim, 8);
    expect(motivos(sim, l, 'conflictos.convocar', { tipo: 'movilizacion' })).toMatch(/no se repuso/);
  });

  it('sin la guardia mínima es ilegal y para más gente; la legitimidad del Gobierno no lo paga', () => {
    const [con_, sin] = [adhesion(cal.adhesion, 80, 0, 0.5), adhesion(cal.adhesion, 80, 0, 0)];
    expect(con_).toBeCloseTo(sin / 2, 10);
    const sim = crear();
    enojar(sim, 'estatales');
    expect(nivel(sim, lider(sim, 'estatales'), 'conflictos.convocar', { tipo: 'paro_estatal', minimos: false })).toBe('ilegal');
    const c = sim.state.constitucion as EstadoConstitucion;
    const [violaciones, legitimidad] = [c.violaciones.length, c.legitimidad];
    convocar(sim, 'estatales', 'paro_estatal', { minimos: false });
    expect([c.violaciones.length, c.legitimidad]).toEqual([violaciones, legitimidad]);
    expect(gravedad(sim.state, lider(sim, 'estatales'), sim.today)).toBe(0);
  });

  it('el cese de comercialización frena las exportaciones, y después vuelven', () => {
    const correr = (paro: boolean) => {
      const sim = crear();
      enojar(sim, 'campo');
      if (paro) convocar(sim, 'campo', 'cese_comercializacion');
      dias(sim, 11);
      const durante = eco(sim).externo.exportaciones;
      dias(sim, 60);
      return { durante, despues: eco(sim).externo.exportaciones };
    };
    const [sin, conParo] = [correr(false), correr(true)];
    expect(conParo.durante).toBeLessThan(sin.durante * 0.97);
    expect(conParo.despues / sin.despues).toBeGreaterThan(0.97);
  });

  it('si para cuando llega el día el problema se resolvió, nadie para', () => {
    const sim = crear();
    enojar(sim, 'gremios');
    convocar(sim, 'gremios', 'paro_general');
    enojar(sim, 'gremios', 20);
    dias(sim, 6);
    expect(Object.values(est(sim).medidas)[0]).toMatchObject({ etapa: 'terminada', fin: 'levantada' });
  });

  it('la IA de los dirigentes convoca por su cuenta cuando hay malestar, y no cuando no lo hay', () => {
    const correr = (malestar: number) => {
      const sim = crear();
      for (const a of Object.values(sim.state.nucleo.actores)) if (a.roles.some((r) => r.startsWith('dirigente:'))) a.controlador = 'ia';
      for (let i = 0; i < 60; i++) {
        for (const g of cal.grupos) enojar(sim, g.id, malestar);
        dias(sim, 1);
      }
      return Object.values(est(sim).medidas);
    };
    expect(correr(20)).toHaveLength(0);
    const muchas = correr(90);
    expect(new Set(muchas.map((m) => m.grupo)).size).toBeGreaterThan(4);
  });
});

describe('negociar', () => {
  const ctx = (sim: Simulation) => ({ estado: sim.state, contenido: <T,>(k: string) => sim.config.contenido[k] as T });
  it('permitido: si el dirigente acepta, la partida sube de verdad, la obra pública pone el crédito y hay tregua', () => {
    const sim = crear();
    enojar(sim, 'estatales');
    convocar(sim, 'estatales', 'paro_estatal');
    const m = medidaDe(sim.state, 'estatales')!;
    const creditos = () => (sim.state.presupuesto as EstadoPresupuesto).vigente.creditos;
    const [gasto, credito, capital] = [fiscal(sim).gasto.salarios!, creditos().salarios!, creditos().capital!];
    expect(sim.act(PRES, 'conflictos.negociar', { grupo: 'estatales', mejora: 10 }).estado).toBe('ejecutada');
    expect(fiscal(sim).gasto.salarios).toBe(gasto);
    decidir(sim, lider(sim, 'estatales'), 'oferta_a_un_grupo', 'aceptar');
    expect(fiscal(sim).gasto.salarios).toBeCloseTo(gasto * 1.1, 4);
    expect(creditos().salarios!).toBeGreaterThan(credito);
    expect(creditos().salarios! + creditos().capital!).toBeCloseTo(credito + capital, 4);
    expect(m).toMatchObject({ etapa: 'terminada', fin: 'acuerdo' });
    expect(motivos(sim, PRES, 'conflictos.negociar', { grupo: 'estatales', mejora: 5 })).toMatch(/acuerdo vigente/);
    dias(sim, 60);
    // It lasts: next month's indexation starts from the new level.
    expect(fiscal(sim).gasto.salarios!).toBeGreaterThan(gasto * 1.09);
  });

  it('una partida que sigue a los precios tampoco pierde la mejora al día siguiente', () => {
    const sim = crear();
    const antes = fiscal(sim).gasto.transferencias_corrientes!;
    sim.act(PRES, 'conflictos.negociar', { grupo: 'universidades', mejora: 20 });
    decidir(sim, lider(sim, 'universidades'), 'oferta_a_un_grupo', 'aceptar');
    dias(sim, 2);
    expect(fiscal(sim).gasto.transferencias_corrientes! / antes).toBeGreaterThan(1.19);
  });

  it('un acuerdo salarial sube los salarios y también lo que se espera de los precios', () => {
    const sim = crear();
    const { salarioReal } = eco(sim).trabajo;
    const { expectativa } = eco(sim).precios;
    sim.act(PRES, 'conflictos.negociar', { grupo: 'gremios', mejora: 8 });
    decidir(sim, lider(sim, 'gremios'), 'oferta_a_un_grupo', 'aceptar');
    expect(eco(sim).trabajo.salarioReal).toBeCloseTo(salarioReal * 1.08, 6);
    expect(eco(sim).precios.expectativa).toBeGreaterThan(expectativa);
  });

  it('rechazar no cambia nada; y no se puede ofrecer plata a quien pide una política, ni promesas increíbles', () => {
    const sim = crear();
    const gasto = fiscal(sim).gasto.jubilaciones;
    sim.act(PRES, 'conflictos.negociar', { grupo: 'jubilados', mejora: 3 });
    expect(motivos(sim, PRES, 'conflictos.negociar', { grupo: 'jubilados', mejora: 4 })).toMatch(/sobre la mesa/);
    decidir(sim, lider(sim, 'jubilados'), 'oferta_a_un_grupo', 'rechazar');
    expect(fiscal(sim).gasto.jubilaciones).toBe(gasto);
    expect(motivos(sim, PRES, 'conflictos.negociar', { grupo: 'campo', mejora: 10 })).toMatch(/pide bajar las retenciones/);
    expect(motivos(sim, PRES, 'conflictos.negociar', { grupo: 'jubilados', mejora: 45 })).toMatch(/Nadie cree/);
    expect(sim.preview(lider(sim, 'jubilados'), 'conflictos.negociar', { grupo: 'jubilados', mejora: 4 }).estado).toBe('imposible');
  });

  it('lo que piden es lo que perdieron', () => {
    const sim = crear();
    const g = cal.grupos.find((x) => x.id === 'gremios')!;
    eco(sim).trabajo.salarioReal = est(sim).referencia!.salario * 90;
    expect(reclamoDe(ctx(sim), g)).toBe(12);
    eco(sim).trabajo.salarioReal = est(sim).referencia!.salario * 120;
    expect(reclamoDe(ctx(sim), g)).toBe(0);
  });
});

describe('la conciliación obligatoria (L-14786)', () => {
  const conParo = () => {
    const sim = crear();
    enojar(sim, 'gremios');
    convocar(sim, 'gremios', 'paro_general');
    return { sim, m: medidaDe(sim.state, 'gremios')! };
  };
  it('permitido en un conflicto de trabajo: quince días sin paro, una sola vez; después el paro puede volver', () => {
    const { sim, m } = conParo();
    expect(sim.act(PRES, 'conflictos.dictar_conciliacion', { medida: m.id }).estado).toBe('ejecutada');
    expect(motivos(sim, PRES, 'conflictos.dictar_conciliacion', { medida: m.id })).toMatch(/falta que contesten/);
    decidir(sim, lider(sim, 'gremios'), 'conciliacion:', 'acatar');
    const hasta = sim.today + 15;
    while (sim.today < hasta) {
      enojar(sim, 'gremios');
      dias(sim, 1);
      expect(['conciliacion', 'anunciada']).toContain(m.etapa);
    }
    expect(motivos(sim, PRES, 'conflictos.dictar_conciliacion', { medida: m.id })).toMatch(/venció el plazo/);
    dias(sim, 5);
    expect(m.etapa).toBe('en_curso');
  });

  it('prohibido para una marcha o para el campo; y un gremio puede desacatarla', () => {
    const { sim, m } = conParo();
    for (const [g, tipo] of [['jubilados', 'movilizacion'], ['campo', 'cese_comercializacion']] as const) {
      enojar(sim, g);
      convocar(sim, g, tipo);
      expect(motivos(sim, PRES, 'conflictos.dictar_conciliacion', { medida: medidaDe(sim.state, g)!.id })).toMatch(/No es un conflicto de trabajo/);
    }
    sim.act(PRES, 'conflictos.dictar_conciliacion', { medida: m.id });
    decidir(sim, lider(sim, 'gremios'), 'conciliacion:', 'desacatar');
    dias(sim, 5);
    expect(m.etapa).toBe('en_curso');
    expect(sim.history.count({ tipo: 'ilegalidad_de_un_grupo' })).toBe(1);
  });
});

describe('desalojar (CN-014)', () => {
  const enLaCalle = (violencia: number) => {
    const sim = crear(con((c) => { c.desalojo.probabilidad_violencia = violencia; }));
    enojar(sim, 'movimientos_sociales', 70);
    convocar(sim, 'movimientos_sociales', 'piquete');
    const m = medidaDe(sim.state, 'movimientos_sociales')!;
    expect(motivos(sim, PRES, 'conflictos.desalojar', { medida: m.id })).toMatch(/en curso/);
    dias(sim, 2);
    return { sim, m };
  };
  it('discutible sin estado de sitio y legal con él; no se desaloja un paro', () => {
    const { sim, m } = enLaCalle(0);
    expect(nivel(sim, PRES, 'conflictos.desalojar', { medida: m.id })).toBe('gris');
    (sim.state.constitucion as EstadoConstitucion).estadoDeSitioVigente = true;
    expect(nivel(sim, PRES, 'conflictos.desalojar', { medida: m.id })).toBe('legal');
    const otro = crear();
    enojar(otro, 'estatales');
    convocar(otro, 'estatales', 'paro_estatal');
    dias(otro, 5);
    expect(motivos(otro, PRES, 'conflictos.desalojar', { medida: medidaDe(otro.state, 'estatales')!.id })).toMatch(/no se puede desalojar un paro/);
  });

  it('termina el corte; si hay heridos, el malestar sube, la opinión lo recuerda y la legitimidad baja', () => {
    const correr = (violencia: number) => {
      const { sim, m } = enLaCalle(violencia);
      const antes = { malestar: est(sim).grupos.movimientos_sociales!.malestar, leg: (sim.state.constitucion as EstadoConstitucion).legitimidad };
      sim.act(PRES, 'conflictos.desalojar', { medida: m.id }, { aceptarRiesgo: true });
      expect(m).toMatchObject({ etapa: 'terminada', fin: 'desalojo' } satisfies Partial<Medida>);
      return {
        malestar: est(sim).grupos.movimientos_sociales!.malestar - antes.malestar, leg: (sim.state.constitucion as EstadoConstitucion).legitimidad - antes.leg,
        recuerda: (sim.state.sociedad as EstadoSociedad).impactos.some((i) => i.evento === 'represion'),
      };
    };
    const [limpio, sangriento] = [correr(0), correr(1)];
    expect(sangriento.malestar).toBeGreaterThan(limpio.malestar);
    expect(sangriento.leg).toBeLessThan(limpio.leg);
    expect([limpio.recuerda, sangriento.recuerda]).toEqual([false, true]);
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con un paro en conciliación y otro anunciado', () => {
    const a = crear();
    enojar(a, 'gremios');
    enojar(a, 'campo');
    convocar(a, 'gremios', 'paro_general');
    a.act(PRES, 'conflictos.dictar_conciliacion', { medida: medidaDe(a.state, 'gremios')!.id });
    decidir(a, lider(a, 'gremios'), 'conciliacion:', 'acatar');
    convocar(a, 'campo', 'cese_comercializacion');
    const { sim: b } = deserialize(serialize(a), config);
    dias(a, 400);
    dias(b, 400);
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 7A suma a los dirigentes y la paz social', () => {
    const g = JSON.parse(serialize(crear()));
    delete g.estado.conflictos;
    delete g.sistemas.conflictos;
    for (const [id, a] of Object.entries(g.estado.nucleo.actores as Record<string, { roles: string[] }>)) {
      if (!a.roles.some((r) => r.startsWith('dirigente:'))) continue;
      delete g.estado.nucleo.actores[id];
      delete g.estado.actores.personajes[id];
    }
    delete g.estado.ejecutivo.gobernabilidad.social;
    g.sistemas.ejecutivo = 3;
    const { sim } = deserialize(JSON.stringify(g), config);
    dias(sim, 2);
    for (const x of cal.grupos) expect((sim.state.actores as EstadoActores).personajes[lider(sim, x.id)]).toBeDefined();
    expect((sim.state.ejecutivo as EstadoEjecutivo).gobernabilidad.social).toBeGreaterThan(0);
  });
});
