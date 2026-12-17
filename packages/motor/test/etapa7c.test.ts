/**
 * Etapa 7C: media (MED-01, MED-02). What each outlet publishes and how, official
 * advertising (CSJN "Editorial Río Negro" and "Editorial Perfil"), the national
 * broadcast (Ley 26.522 art. 75) and journalists who investigate.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  climaDe, deserialize, enfoqueDe, interesPara, medir, metaDeTono, nuevaCredibilidad, parseISO, partesPorAfinidad, partesPorAlcance, serialize, Simulation, sistemasDelJuego, valenciaPara,
  type ContentBundle, type Contexto, type DatosMedios, type EstadoActores, type EstadoConstitucion, type EstadoEjecutivo, type EstadoFiscal, type EstadoJusticia, type EstadoMedios, type EstadoSociedad, type Medio, type SimulationConfig,
  type Suceso,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
let cal: DatosMedios;
const PRES = 'martin_echeverry';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = con(() => {});
  cal = bundle['medios.medios'] as DatosMedios;
});

const con = (cambio: (c: DatosMedios) => void): SimulationConfig => {
  const c = structuredClone(bundle['medios.medios']) as DatosMedios;
  cambio(c);
  return { sistemas: sistemasDelJuego(), contenido: { ...bundle, 'medios.medios': c } };
};
const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
/** Journalists only investigate if the test asks. */
const crear = (cfg = config, hasta = '2028-03-06') => {
  const sim = Simulation.create(cfg, { escenario: 'asuncion_2027', semilla: 'a1' });
  for (const a of Object.values(sim.state.nucleo.actores)) if (a.roles.some((r) => r.startsWith('periodista:'))) a.controlador = 'jugador';
  for (const p of Object.values((sim.state.actores as EstadoActores).personajes)) p.objetivos.enriquecimiento = 0;
  dias(sim, parseISO(hasta) - sim.today);
  return sim;
};
const med = (sim: Simulation) => sim.state.medios as EstadoMedios;
const ej = (sim: Simulation) => sim.state.ejecutivo as EstadoEjecutivo;
const per = (sim: Simulation) => (sim.state.actores as EstadoActores).personajes;
const ilicitos = (sim: Simulation) => (sim.state.justicia as EstadoJusticia).ilicitos;
const impactos = (sim: Simulation) => (sim.state.sociedad as EstadoSociedad).impactos;
const gabineteDocil = (sim: Simulation) => {
  for (const m of [ej(sim).jefatura, ...Object.values(ej(sim).ministerios)]) {
    Object.assign(per(sim)[m.titular!]!.rasgos, { honestidad: 0, lealtad: 100 });
    sim.inyectar([{ op: 'relacion', de: m.titular!, hacia: PRES, valor: 100, texto: 'test', dias: 3650 }], CAUSA);
  }
};
const nivel = (sim: Simulation, accion: string, p: unknown) => {
  const r = sim.preview(PRES, accion, p);
  return r.estado === 'disponible' ? r.veredicto.nivel : r.estado;
};
const motivos = (sim: Simulation, actor: string, accion: string, p: unknown) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};

describe('la línea de cada medio (MED-02)', () => {
  const contexto = (c: Partial<Contexto> = {}): Contexto => {
    const hoy = medir(crear().state);
    return { presidente: { economia: 70, social: 20, institucional: 40, federal: 0, internacional: 60 }, aprobacion: 50, pauta: 1, antes: hoy, hoy, ...c };
  };
  it('mira las ideas del presidente, la pauta, los intereses de sus dueños y para dónde va la gente', () => {
    const c = contexto();
    const [derecha, izquierda] = [cal.medios.find((m) => m.id === 'la_tribuna')!, cal.medios.find((m) => m.id === 'pagina_par')!];
    const tono = (m: Medio, x: Partial<Contexto> = {}) => metaDeTono(cal.tono, m, { ...c, ...x });
    expect(tono(derecha)).toBeGreaterThan(tono(izquierda) + 0.5);
    expect(tono(izquierda, { pauta: 2 })).toBeGreaterThan(tono(izquierda));
    expect(tono(izquierda, { pauta: 0 })).toBeLessThan(tono(izquierda));
    // Whoever lives on advertising feels it more.
    expect(tono(izquierda, { pauta: 2 }) - tono(izquierda)).toBeGreaterThan(tono(derecha, { pauta: 2 }) - tono(derecha));
    expect(tono(derecha, { aprobacion: 10 })).toBeLessThan(tono(derecha));
    expect(tono(derecha, { hoy: { ...c.hoy, retenciones: c.hoy.retenciones + 10 } })).toBeLessThan(tono(derecha));
  });

  it('el que cuenta otro país pierde credibilidad; el que no, la recupera', () => {
    const k = (tono: number, aprobacion: number, hoy = 50) => nuevaCredibilidad(cal.credibilidad, 60, hoy, tono, aprobacion);
    expect(k(0.9, 15)).toBeLessThan(50);
    expect(k(-0.3, 30)).toBeGreaterThan(50);
  });

  it('pesa más el que tiene más público y más credibilidad', () => {
    const m = (id: string, alcance: number): Medio => ({ ...cal.medios[0]!, id, alcance: { media: alcance } });
    const par = [m('a', 0.5), m('b', 0.1)];
    const e = (ca: number, cb: number) => ({ a: { tono: 1, credibilidad: ca }, b: { tono: -1, credibilidad: cb } });
    expect(climaDe('media', par, e(50, 50), 0.3)).toBeGreaterThan(0);
    expect(climaDe('media', par, e(5, 100), 0.3)).toBeLessThan(0);
    expect(climaDe('indigencia', par, e(50, 50), 0.3)).toBe(0);
  });
});

describe('las noticias (MED-01)', () => {
  const malo: Suceso = { tipo: 'acuerdo', valencia: -0.7, interes: 3, datos: {}, actores: [] };
  it('el amigo no da lo que molesta, salvo que sea imposible de ignorar; el enemigo lo pone en tapa', () => {
    const m = cal.medios[0]!;
    expect(enfoqueDe(malo, m, 0.7)).toBeNull();
    expect(enfoqueDe({ ...malo, interes: 5 }, m, 0.7)).not.toBeNull();
    expect(enfoqueDe(malo, m, -0.5)).toBe('en_contra');
    expect(interesPara(malo, m, -0.5)).toBeGreaterThan(interesPara(malo, m, 0.5));
  });

  it('una expropiación es buena o mala según quién la cuente', () => {
    const s: Suceso = { tipo: 'expropiacion', valencia: 0, mercado: -1, interes: 5, datos: {}, actores: [] };
    const v = (id: string) => valenciaPara(s, cal.medios.find((m) => m.id === id)!.linea);
    expect(v('pagina_par')).toBeGreaterThan(0.5);
    expect(v('canal_shock')).toBeLessThan(-0.5);
  });

  it('salen de lo que pasa en la simulación, cada medio a su manera, y hacen conocida a la gente', () => {
    const sim = crear();
    const ministro = ej(sim).ministerios.interior!.titular!;
    const notoriedad = per(sim)[ministro]!.notoriedad;
    sim.inyectar([{ op: 'senal', nombre: 'justicia.penal', datos: { causa: 'x', imputado: ministro, delito: 'corrupcion', evento: 'firme' } }], CAUSA);
    dias(sim, 1);
    const n = med(sim).noticias.filter((x) => x.dia === sim.today && x.tipo === 'condena');
    expect(n.length).toBe(cal.medios.length);
    expect(new Set(n.map((x) => x.enfoque)).size).toBeGreaterThan(1);
    for (const x of n) expect(x.titular).toContain(per(sim)[ministro]!.nombre);
    expect(per(sim)[ministro]!.notoriedad).toBeGreaterThan(notoriedad);
    expect(med(sim).sucesos).toEqual([]);
  });

  it('hay titulares para todo lo que puede ser noticia, sin huecos', () => {
    for (const [tipo, t] of Object.entries(cal.titulares)) for (const x of [...t.a_favor, ...t.neutra, ...t.en_contra]) expect(x.replace(/\{(quien|que|n|donde)\}/g, ''), tipo).not.toMatch(/[{}]/);
    const sim = crear(config, '2028-01-15');
    dias(sim, 800);
    expect(med(sim).noticias.some((x) => x.titular.includes('{') || x.titular.includes('—'))).toBe(false);
    expect(med(sim).noticias.length).toBeLessThanOrEqual(160);
  });

  it('una prensa amiga suma aprobación y suaviza lo malo; una hostil, al revés', () => {
    const correr = (clima: number) => {
      const sim = crear();
      for (const e of Object.keys(med(sim).clima)) med(sim).clima[e] = clima;
      sim.inyectar([{ op: 'impacto_opinion', evento: 'desacato' }], CAUSA);
      return impactos(sim).at(-1)!.puntos.media!;
    };
    expect(correr(0.6)).toBeGreaterThan(correr(0));
    expect(correr(-0.6)).toBeLessThan(correr(0));
  });
});

describe('la publicidad oficial (JUR-PERFIL)', () => {
  it('permitido: según el alcance, o para nadie; prohibido: solo para los amigos', () => {
    const sim = crear();
    expect(nivel(sim, 'medios.distribuir_pauta', { total: 20000, criterio: 'alcance' })).toBe('legal');
    expect(nivel(sim, 'medios.distribuir_pauta', { total: 0 })).toBe('legal');
    expect(nivel(sim, 'medios.distribuir_pauta', { total: 20000, criterio: 'afines' })).toBe('ilegal');
    expect(sim.preview('gustavo_ledesma', 'medios.distribuir_pauta', { total: 1 }).estado).toBe('imposible');
    const justa = partesPorAlcance(cal.medios, { media: 10, pobreza: 10 });
    expect(Object.values(justa).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    const trampa = partesPorAfinidad(justa, { telefederal: 0.5, pagina_par: -0.5 });
    expect(trampa.telefederal!).toBeGreaterThan(justa.telefederal!);
    expect(trampa.pagina_par!).toBeLessThan(justa.pagina_par! / 3);
  });

  it('cuesta plata, va a juicio si discrimina, y el fallo obliga a repartirla con equilibrio', () => {
    const sim = crear();
    gabineteDocil(sim);
    const deuda = (sim.state.fiscal as EstadoFiscal).financiamiento.deudaPesos;
    const gemela = deserialize(serialize(sim), config).sim;
    sim.act(PRES, 'medios.distribuir_pauta', { total: 60000, criterio: 'afines' }, { aceptarRiesgo: true });
    const n = ej(sim).normas.at(-1)!;
    expect(n).toMatchObject({ eficaz: true, legalidad: 'ilegal' });
    const { partes } = med(sim).pauta;
    sim.inyectar([{ op: 'cambiar_vigencia', norma: n.id, cambio: 'nula' }], CAUSA);
    expect(med(sim).pauta.total).toBe(60000);
    expect(med(sim).pauta.partes.pagina_par!).toBeGreaterThan(partes.pagina_par! * 3);
    dias(sim, 30);
    dias(gemela, 30);
    const gasto = (s: Simulation) => (s.state.fiscal as EstadoFiscal).financiamiento.deudaPesos - deuda;
    expect(gasto(sim) - gasto(gemela)).toBeGreaterThan(40000);
  });
});

describe('la cadena nacional (L-26522-75)', () => {
  it('legal con un motivo excepcional; ilegal para contar cualquier cosa', () => {
    const sim = crear(config, '2028-04-20');
    expect(nivel(sim, 'medios.cadena_nacional', {})).toBe('ilegal');
    sim.inyectar([{ op: 'hecho', tipo: 'catastrofe', importancia: 5 }], CAUSA);
    expect(nivel(sim, 'medios.cadena_nacional', {})).toBe('legal');
    const otra = crear(config, '2028-04-20');
    (otra.state.constitucion as EstadoConstitucion).estadoDeSitioVigente = true;
    expect(nivel(otra, 'medios.cadena_nacional', {})).toBe('legal');
    expect(sim.preview('gustavo_ledesma', 'medios.cadena_nacional', {}).estado).toBe('imposible');
  });

  it('rinde menos cada vez, hasta que cansa', () => {
    const sim = crear(config, '2028-04-20');
    const puntos: number[] = [];
    for (let i = 0; i < 4; i++) {
      expect(sim.act(PRES, 'medios.cadena_nacional', {}, { aceptarRiesgo: true }).estado).toBe('ejecutada');
      puntos.push(impactos(sim).at(-1)!.puntos.media!);
      expect(motivos(sim, PRES, 'medios.cadena_nacional', {})).toMatch(/Ya hablaste hoy/);
      dias(sim, 3);
    }
    expect(puntos[0]!).toBeGreaterThan(0);
    expect([...puntos].sort((a, b) => b - a)).toEqual(puntos);
    expect(puntos[3]!).toBeLessThan(0);
  });

  it('una conferencia de prensa ablanda a los críticos, pero no se puede dar todos los días', () => {
    const sim = crear();
    med(sim).medios.pagina_par!.tono = -0.8;
    expect(sim.act(PRES, 'medios.conferencia_de_prensa', {}).estado).toBe('ejecutada');
    expect(med(sim).medios.pagina_par!.tono).toBeGreaterThan(-0.8);
    expect(motivos(sim, PRES, 'medios.conferencia_de_prensa', {})).toMatch(/hace poco/);
  });
});

describe('el periodismo de investigación', () => {
  const PERIODISTA = 'delfina_oyhanarte';
  const investigar = (culpable: boolean) => {
    const sim = crear(con((c) => { c.investigacion.exito = 1; }));
    per(sim)[PERIODISTA]!.rasgos.competencia = 100;
    const ministro = ej(sim).ministerios.interior!.titular!;
    if (culpable) sim.act(ministro, 'justicia.cobrar_retorno', { tamano: 'grande' }, { aceptarRiesgo: true });
    expect(ilicitos(sim).length).toBe(culpable ? 1 : 0);
    const credibilidad = med(sim).medios.la_tribuna!.credibilidad;
    expect(sim.act(PERIODISTA, 'medios.investigar', { personaje: ministro }).estado).toBe('ejecutada');
    expect(motivos(sim, PERIODISTA, 'medios.investigar', { personaje: PRES })).toMatch(/Ya está investigando/);
    dias(sim, cal.investigacion.dias + 3);
    return { sim, ministro, credibilidad };
  };

  it('si hay algo, lo destapa: escándalo, causa penal y un enemigo para siempre', () => {
    const { sim, ministro } = investigar(true);
    expect(Object.values((sim.state.justicia as EstadoJusticia).penales)[0]).toMatchObject({ imputado: ministro, delito: 'corrupcion' });
    expect(impactos(sim).some((i) => i.evento === 'escandalo')).toBe(true);
    expect(med(sim).noticias.some((n) => n.tipo === 'escandalo')).toBe(true);
    expect(per(sim)[ministro]!.relaciones[PERIODISTA]!.some((m) => m.valor < -50)).toBe(true);
  });

  it('si no hay nada, no pasa nada, y el periodista descansa; y solo se investiga a quien maneja fondos', () => {
    const { sim, ministro } = investigar(false);
    expect(Object.keys((sim.state.justicia as EstadoJusticia).penales)).toHaveLength(0);
    expect(impactos(sim).some((i) => i.evento === 'escandalo')).toBe(false);
    expect(motivos(sim, PERIODISTA, 'medios.investigar', { personaje: ministro })).toMatch(/recuperando fuentes/);
    expect(motivos(crear(), PERIODISTA, 'medios.investigar', { personaje: 'ruben_basualdo' })).toMatch(/No maneja fondos/);
    expect(sim.preview(PRES, 'medios.investigar', { personaje: ministro }).estado).toBe('imposible');
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con una investigación en marcha y la pauta cambiada', () => {
    const a = Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'b2' });
    dias(a, 120);
    a.act(PRES, 'medios.distribuir_pauta', { total: 20000 });
    const { sim: b } = deserialize(serialize(a), config);
    dias(a, 400);
    dias(b, 400);
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 7B suma los medios y los periodistas, con su línea desde el primer día', () => {
    const g = JSON.parse(serialize(crear()));
    delete g.estado.medios;
    delete g.sistemas.medios;
    for (const [id, a] of Object.entries(g.estado.nucleo.actores as Record<string, { roles: string[] }>)) {
      if (!a.roles.some((r) => r.startsWith('periodista:'))) continue;
      delete g.estado.nucleo.actores[id];
      delete g.estado.actores.personajes[id];
    }
    const { sim } = deserialize(JSON.stringify(g), config);
    dias(sim, 2);
    expect(per(sim).delfina_oyhanarte).toBeDefined();
    expect(med(sim).medios.pagina_par!.tono).toBeLessThan(med(sim).medios.la_tribuna!.tono);
  });
});
