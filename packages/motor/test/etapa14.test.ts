/** Etapa 14: the living country (D-101). Promises, the agenda, the cabinet, criticism, the State that carries out, the legacy, difficulty and history. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  abiertos, avanceDe, hasRole, opinionEntre, credibilidad, crearPartida, criticasDe, deserialize, descontento, doctrinasDe, epocasDe, escenariosHistoricosDe, evaluar, factorDificultad,
  gobernantesDe, mandatosDe, mediosDelAnio, ministros, nivelDe, parseISO, politicasDe, serialize, sistemasDelJuego,
  type ContentBundle, type DatosAudiencias, type DatosCriticas, type DatosGabinete, type DatosGrupos, type EstadoAudiencias, type EstadoEjecutivo, type EstadoGabinete, type Simulation, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

const PRES = 'martin_echeverry';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };
let bundle: ContentBundle;
let quieto: SimulationConfig;
beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = carga.bundle;
  quieto = { sistemas: sistemasDelJuego(), contenido: sinIniciativa(bundle) };
});
/** The quiet game, with some of this stage turned back on. */
function con(c: { audiencias?: Partial<DatosAudiencias>; gabinete?: Partial<DatosGabinete>; criticas?: Partial<DatosCriticas> }): SimulationConfig {
  const b = quieto.contenido;
  return {
    sistemas: sistemasDelJuego(),
    contenido: {
      ...b,
      'audiencias.datos': { ...(b['audiencias.datos'] as DatosAudiencias), ...c.audiencias },
      'gabinete.datos': { ...(b['gabinete.datos'] as DatosGabinete), ...c.gabinete },
      'criticas.datos': { ...(b['criticas.datos'] as DatosCriticas), ...c.criticas },
    },
  };
}
const crear = (config = quieto, o: { dificultad?: string } = {}) => {
  const s = crearPartida(config, { semilla: 'e14', ...o });
  s.advance(3, { detenerEnDecision: false });
  return s;
};
const ir = (s: Simulation, dias: number) => s.advance(dias, { detenerEnDecision: false });
/** Day by day until a paper of this kind reaches the President. */
function hasta(s: Simulation, prefijo: string, max = 45) {
  for (let i = 0; i < max && decisiones(s, prefijo).length === 0; i++) ir(s, 1);
  return decisiones(s, prefijo)[0];
}
const opinionDe = (s: Simulation, de: string) => opinionEntre(s.state, de, PRES, s.today);
const sinDesequilibrio = (s: Simulation) => Object.entries((s.state.fiscal as { provincias: Record<string, { desequilibrio: boolean }> }).provincias).find(([, p]) => !p.desequilibrio)![0];
const gobernadores = (s: Simulation) => Object.values(s.state.nucleo.actores).filter((a) => a.roles.some((r) => r.startsWith('gobernador:'))).map((a) => a.id).sort();
const provinciaDe = (s: Simulation, id: string) => s.state.nucleo.actores[id]!.roles.find((r) => r.startsWith('gobernador:'))!.slice(11);
const odiar = (s: Simulation, de: string, hacia: string, valor = -100) => s.inyectar([{ op: 'relacion', de, hacia, valor, texto: 'Prueba', dias: 3000 }], CAUSA);
const decisiones = (s: Simulation, prefijo: string) => s.decisions.forActor(PRES).filter((d) => d.tipo.startsWith(prefijo));
const relacion = (s: Simulation, de: string, hacia: string) => (s.state.actores as { personajes: Record<string, { relaciones: Record<string, { texto: string; valor: number }[]> }> }).personajes[de]!.relaciones[hacia] ?? [];

describe('compromisos', () => {
  it('se cumple haciendo lo prometido antes del plazo, y el otro lo agradece', () => {
    const s = crear();
    const g = gobernadores(s)[0]!;
    const p = provinciaDe(s, g);
    s.inyectar([{ op: 'comprometer', autor: PRES, destinatario: g, tipo: 'fondos', objetivo: 'Mandar ATN', plazo_dias: 60, cumple: { accion: 'fiscal.asignar_atn', params: { provincia: p } } }], CAUSA);
    expect(abiertos(s.state, PRES)).toHaveLength(1);
    expect(s.act(PRES, 'fiscal.asignar_atn', { provincia: p, monto: 100 }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    expect(abiertos(s.state, PRES)).toHaveLength(0);
    expect(relacion(s, g, PRES).some((m) => m.texto.startsWith('Cumplió') && m.valor > 0)).toBe(true);
    expect(credibilidad(s.state, PRES)).toBeGreaterThan(50);
  });
  it('prohibido: hacerlo para otra provincia no cuenta; vencido el plazo se rompe, y se recuerda', () => {
    const s = crear();
    const [g, otro] = gobernadores(s);
    s.inyectar([{ op: 'comprometer', autor: PRES, destinatario: g!, tipo: 'fondos', objetivo: 'Mandar ATN', plazo_dias: 20, cumple: { accion: 'fiscal.asignar_atn', params: { provincia: provinciaDe(s, g!) } } }], CAUSA);
    s.act(PRES, 'fiscal.asignar_atn', { provincia: provinciaDe(s, otro!), monto: 100 }, { aceptarRiesgo: true });
    expect(abiertos(s.state, PRES)).toHaveLength(1);
    ir(s, 25);
    expect(abiertos(s.state, PRES)).toHaveLength(0);
    expect(relacion(s, g!, PRES).some((m) => m.texto.startsWith('No cumplió') && m.valor < 0)).toBe(true);
    expect(credibilidad(s.state, PRES)).toBeLessThan(50);
  });
  it('se puede renegociar una sola vez; y «no hacer» se rompe haciéndolo', () => {
    const s = crear();
    const g = gobernadores(s)[0]!;
    s.inyectar([{ op: 'comprometer', autor: PRES, destinatario: g, tipo: 'fondos', objetivo: 'Mandar ATN', plazo_dias: 60, cumple: { accion: 'fiscal.asignar_atn', params: { provincia: provinciaDe(s, g) } } }], CAUSA);
    const id = abiertos(s.state, PRES)[0]!.id;
    const antes = abiertos(s.state, PRES)[0]!.plazo;
    expect(s.act(PRES, 'compromisos.renegociar', { compromiso: id }).estado).toBe('ejecutada');
    expect(abiertos(s.state, PRES)[0]!.plazo).toBe(antes + 30);
    expect(s.preview(PRES, 'compromisos.renegociar', { compromiso: id }).estado).toBe('no_disponible');
    const m = ministros(s.state).find((x) => s.state.nucleo.actores[x]!.roles.includes('ministro:salud'))!;
    s.inyectar([{ op: 'comprometer', autor: PRES, destinatario: m, tipo: 'respaldo', objetivo: 'No echarlo', plazo_dias: 100, modo: 'no_hacer', cumple: { accion: 'ejecutivo.remover_cargo', params: { cargo: 'ministro:salud' } } }], CAUSA);
    s.act(PRES, 'ejecutivo.remover_cargo', { cargo: 'ministro:salud' }, { aceptarRiesgo: true });
    expect(abiertos(s.state, PRES).some((c) => c.tipo === 'respaldo')).toBe(false);
    expect(relacion(s, m, PRES).some((x) => x.texto === 'No cumplió: No echarlo')).toBe(true);
  });
});

describe('la agenda: los que piden audiencia', () => {
  const vivo = () => con({ audiencias: { por_semana: 3, invitacion: 0, gracia: 0, plazo: 30 } });
  it('un gobernador enojado pide una reunión con su motivo, su urgencia y lo que pasa si no lo recibís', () => {
    const s = crear(vivo());
    const g = gobernadores(s).sort((a, b) => opinionDe(s, b) - opinionDe(s, a))[0]!;
    odiar(s, g, PRES);
    const d = hasta(s, `audiencia:fondos:${g}`)!;
    expect(d.descripcion).toMatch(/Motivo: .*Urgencia: (alta|media|baja).*Fecha propuesta.*Duración.*Si no lo recibís/);
    expect(d.opciones.map((o) => o.id)).toEqual(['acordar', 'escuchar', 'posponer', 'rechazar']);
    const agenda = (s.state.ejecutivo as EstadoEjecutivo).agenda.disponibles;
    expect(s.decide(d.id, 'acordar', PRES).ok).toBe(true);
    expect((s.state.ejecutivo as EstadoEjecutivo).agenda.disponibles).toBe(agenda - 1);
    expect(abiertos(s.state, PRES).some((c) => c.destinatario === g)).toBe(true);
  });
  it('prohibido: nadie pide sin motivo ni dos veces seguidas, y lo pospuesto vuelve una vez', () => {
    const s = crear(vivo());
    // The one who likes the President best has no reason to ask.
    const g = gobernadores(s).sort((a, b) => opinionDe(s, b) - opinionDe(s, a))[0]!;
    ir(s, 15);
    expect(s.history.count({ tipo: 'audiencia', actor: g })).toBe(0);
    expect(decisiones(s, `audiencia:fondos:${g}`)).toHaveLength(0);
    odiar(s, g, PRES);
    const d = hasta(s, `audiencia:fondos:${g}`)!;
    s.decide(d.id, 'posponer', PRES);
    // It comes back in two weeks, or later if the desk is full.
    const otra = hasta(s, `audiencia:fondos:${g}`, 120)!;
    expect(otra.opciones.map((o) => o.id)).not.toContain('posponer');
    s.decide(otra.id, 'rechazar', PRES);
    expect(relacion(s, g, PRES).some((m) => m.texto === 'No lo quiso recibir')).toBe(true);
    ir(s, 30);
    expect(decisiones(s, `audiencia:fondos:${g}`)).toHaveLength(0);
    expect((s.state.audiencias as EstadoAudiencias).esperando.length).toBeLessThanOrEqual((s.contenido['audiencias.datos'] as DatosAudiencias).esperando);
  });
});

describe('el gabinete', () => {
  it('un ministro que desconfía amenaza con renunciar; si lo ignorás, se va', () => {
    const s = crear(con({ gabinete: { chance: 1 } }));
    const m = ministros(s.state).find((x) => s.state.nucleo.actores[x]!.roles.includes('ministro:salud'))!;
    odiar(s, m, PRES);
    expect(descontento(s.state, s.today, PRES, m, s.contenido['gabinete.datos'] as DatosGabinete).razones).toContain('no confía en el presidente');
    const d = hasta(s, `gabinete:amenaza:${m}`)!;
    expect(d.opciones.map((o) => o.id)).toEqual(['retener', 'aceptar', 'ignorar']);
    s.decide(d.id, 'ignorar', PRES);
    ir(s, 35);
    expect(s.state.nucleo.actores[m]!.roles).not.toContain('ministro:salud');
    expect((s.state.gabinete as EstadoGabinete).crisis.map((c) => c.tipo)).toEqual(['amenaza', 'renuncia']);
  });
  it('retenerlo es comprometerse a no echarlo; dos ministros que no se soportan te piden que elijas', () => {
    const s = crear(con({ gabinete: { chance: 1 } }));
    const [a, b] = ministros(s.state).filter((x) => !s.state.nucleo.actores[x]!.roles.includes('jefe_gabinete'));
    odiar(s, a!, PRES);
    s.decide(hasta(s, `gabinete:amenaza:${a}`)!.id, 'retener', PRES);
    expect(abiertos(s.state, PRES).some((c) => c.tipo === 'respaldo' && c.destinatario === a && c.modo === 'no_hacer')).toBe(true);
    odiar(s, a!, b!, -60);
    odiar(s, b!, a!, -60);
    s.inyectar([{ op: 'relacion', de: a!, hacia: PRES, valor: 100, texto: 'Prueba', dias: 3000 }], CAUSA);
    expect(hasta(s, 'gabinete:interna:', 130)).toBeDefined();
  });
  it('prohibido: un gabinete conforme no hace ruido', () => {
    const s = crear(con({ gabinete: { chance: 1 } }));
    ir(s, 200);
    expect((s.state.gabinete as EstadoGabinete).crisis).toEqual([]);
  });
});

describe('críticas fundamentadas', () => {
  it('una medida que los controles marcan se critica citando lo mismo que los controles, como hecho comprobado', () => {
    const s = crear(con({ criticas: { legales: true } }));
    expect(s.act(PRES, 'fiscal.asignar_atn', { provincia: sinDesequilibrio(s), monto: 100 }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    const c = criticasDe(s.state).at(-1)!;
    expect(c.prueba).toBe('hecho');
    expect(c.fundamentos.length).toBeGreaterThan(0);
    expect(c.argumentos[0]).toMatch(/emergencia|desequilibrio/);
    const d = decisiones(s, `critica:${c.id}`)[0]!;
    expect(d.descripcion).toMatch(/Fundamentos: .*Pruebas: Es un hecho comprobado.*Advierte: .*Propone: /);
  });
  it('una acusación puede ser falsa: desmentirla con datos funciona solo si lo es', () => {
    const s = crear(con({ criticas: { acusacion: 1, espera_acusacion: 1 } }));
    ir(s, 70);
    const lista = criticasDe(s.state).filter((c) => c.verdadera !== null);
    expect(lista.length).toBeGreaterThan(0);
    for (const c of lista) expect(['rumor', 'acusacion', 'sospecha', 'evidencia']).toContain(c.prueba);
    const c = lista[0]!;
    const d = s.decisions.all().find((x) => x.tipo === `critica:${c.id}`);
    if (d) {
      const efectos = d.opciones.find((o) => o.id === 'desmentir')!.efectos;
      expect(efectos.some((e) => (e as { evento?: string }).evento === (c.verdadera ? 'escandalo' : 'desmentida'))).toBe(true);
    }
  });
  it('prohibido: con las críticas apagadas no hay críticas', () => {
    const s = crear();
    s.act(PRES, 'fiscal.asignar_atn', { provincia: provinciaDe(s, gobernadores(s)[0]!), monto: 100 }, { aceptarRiesgo: true });
    ir(s, 60);
    expect(criticasDe(s.state)).toEqual([]);
  });
});

describe('el Estado que ejecuta', () => {
  const promulgar = (s: Simulation, accion: string, ley = 'Ley 99.001') => s.inyectar([{ op: 'senal', nombre: 'congreso.leyPromulgada', datos: { proyecto: 'PE-1', titulo: 'Prueba', accion, params: {}, ley, autor: PRES } }], CAUSA);
  it('una ley que necesita reglamento espera; reglamentada, se ejecuta según la capacidad del área', () => {
    const s = crear();
    promulgar(s, 'fiscal.ley_tributaria');
    const p = politicasDe(s.state)[0]!;
    expect(p.etapa).toBe('aprobada');
    expect(avanceDe(s.state, 'Ley 99.001')).toBe(0);
    expect(s.act(PRES, 'gestion.reglamentar', { politica: p.id }).estado).toBe('ejecutada');
    expect(politicasDe(s.state)[0]!.etapa).toBe('en_ejecucion');
    ir(s, 130);
    expect(politicasDe(s.state)[0]!.etapa).toBe('implementada');
    expect(avanceDe(s.state, 'Ley 99.001')).toBe(1);
  });
  it('prohibido: una ley sin reglamentar no avanza, y se reprocha una sola vez; las que se aplican solas no entran', () => {
    const s = crear();
    promulgar(s, 'fiscal.ley_tributaria');
    promulgar(s, 'accion.que.no.existe', 'Ley 99.002');
    expect(politicasDe(s.state)).toHaveLength(1);
    ir(s, 200);
    expect(politicasDe(s.state)[0]!).toMatchObject({ etapa: 'aprobada', avance: 0, reclamada: true });
    expect(s.history.count({ tipo: 'ley_sin_reglamentar' })).toBe(1);
  });
});

describe('el legado', () => {
  it('se fotografía al asumir y se juzga por áreas y por sectores, sin un puntaje único', () => {
    const s = crear();
    ir(s, 200);
    const m = mandatosDe(s.state);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ presidente: PRES, hasta: null, defacto: false });
    const e = evaluar(s.state, s.history, s.contenido['conflictos.grupos'] as DatosGrupos, m[0]!, s.today);
    expect(e.areas.map((a) => a.id)).toEqual(['economia', 'sociedad', 'cuentas', 'instituciones', 'derechos', 'palabra', 'politica']);
    expect(e.sectores.length).toBe((s.contenido['conflictos.grupos'] as DatosGrupos).grupos.length);
    for (const x of [...e.areas, ...e.sectores]) expect(Math.abs(x.valor)).toBeLessThanOrEqual(1);
    expect(e.provisoria).toBe(true);
    expect(e.sintesis[0]).toMatch(/^Dejó/);
  });
  it('prohibido: un gobierno de facto no se redime con resultados', () => {
    const s = crearPartida(quieto, { modo: 'dictadura', semilla: 'e14' });
    ir(s, 60);
    const m = mandatosDe(s.state).at(-1)!;
    expect(m.defacto).toBe(true);
    const e = evaluar(s.state, s.history, null, m, s.today);
    expect(e.areas.find((a) => a.id === 'instituciones')!.valor).toBe(-1);
    expect(e.areas.find((a) => a.id === 'derechos')!.valor).toBe(-1);
  });
});

describe('la carrera sigue', () => {
  it('quien deja la Presidencia pierde sus facultades, pero sigue en el juego y puede volver a postularse', () => {
    const s = crear();
    s.inyectar([{ op: 'roles', actor: PRES, quitar: ['presidente'] }], CAUSA);
    expect(s.preview(PRES, 'ejecutivo.remover_cargo', { cargo: 'ministro:salud' }).estado).toBe('imposible');
    expect(s.preview(PRES, 'gestion.reglamentar', { politica: 'x' }).estado).toBe('imposible');
    const yo = s.state.nucleo.actores[PRES]!;
    const campania = s.listActions().filter((a) => a.id.startsWith('campania.') && a.roles.some((r) => hasRole(yo, r)));
    expect(campania.length).toBeGreaterThan(0);
  });
});

describe('la dificultad', () => {
  it('se elige al empezar y cambia cómo se comporta la gente, no los números del país', () => {
    const [normal, realista] = [crear(quieto, { dificultad: 'normal' }), crear(quieto)];
    expect(nivelDe(normal.state)).toBe('normal');
    expect(nivelDe(realista.state)).toBe('realista');
    expect(factorDificultad(normal.state, 'rencor')).toBeLessThan(factorDificultad(realista.state, 'rencor'));
    expect(JSON.stringify(normal.state.economia)).toBe(JSON.stringify(realista.state.economia));
  });
  it('prohibido: un nivel que no existe juega como Realista', () => {
    expect(nivelDe(crear(quieto, { dificultad: 'imposible' }).state)).toBe('realista');
  });
});

describe('la historia', () => {
  it('cada gobernante tiene una corriente, y una sola', () => {
    const ids = new Set(gobernantesDe(bundle).map((g) => g.id));
    const usados = doctrinasDe(bundle).doctrinas.flatMap((d) => d.gobiernos);
    for (const g of usados) expect(ids.has(g), g).toBe(true);
    expect(new Set(usados).size).toBe(ids.size);
  });
  it('los escenarios arrancan con quien gobernaba ese día y con las instituciones que existían ese año', () => {
    const gs = new Map(gobernantesDe(bundle).map((g) => [g.id, g]));
    const inst = new Map(epocasDe(bundle).instituciones.map((i) => [i.id, i]));
    for (const e of escenariosHistoricosDe(bundle)) {
      const g = gs.get(e.gobernante)!;
      expect(g, e.id).toBeDefined();
      expect(g.desde <= e.fecha && (g.hasta === null || e.fecha <= g.hasta), e.id).toBe(true);
      const anio = Number(e.fecha.slice(0, 4));
      for (const i of e.instituciones) {
        const x = inst.get(i);
        expect(x, `${e.id}: ${i}`).toBeDefined();
        expect(x!.desde <= anio && (x!.hasta === undefined || anio <= x!.hasta), `${e.id}: ${i}`).toBe(true);
      }
    }
  });
  it('prohibido: televisión antes de 1951, radio antes de 1920', () => {
    expect(mediosDelAnio(bundle, 1850).map((m) => m.tipo)).toEqual(['diario']);
    expect(mediosDelAnio(bundle, 1930).map((m) => m.tipo)).toEqual(['diario', 'radio']);
    expect(mediosDelAnio(bundle, 2026).map((m) => m.tipo)).toContain('redes');
  });
});

describe('con todo encendido', () => {
  it('guardar y seguir da lo mismo', () => {
    const config = con({ audiencias: { por_semana: 2, invitacion: 0.5, gracia: 0 }, gabinete: { chance: 1 }, criticas: { legales: true, acusacion: 1 } });
    const a = crearPartida(config, { semilla: 'e14b' });
    a.state.nucleo.actores[PRES]!.controlador = 'ia';
    ir(a, 120);
    const b = deserialize(serialize(a), config).sim;
    ir(a, 90);
    ir(b, 90);
    expect(serialize(b)).toBe(serialize(a));
  });
  it('una partida guardada antes de esta etapa abre, y los sistemas nuevos arrancan vacíos', () => {
    const a = crear();
    ir(a, 10);
    const viejo = JSON.parse(serialize(a)) as { sistemas: Record<string, number>; estado: Record<string, unknown> };
    for (const id of ['dificultad', 'compromisos', 'audiencias', 'gabinete', 'criticas', 'gestion', 'legado']) {
      delete viejo.sistemas[id];
      delete viejo.estado[id];
    }
    const { sim, advertencias } = deserialize(JSON.stringify(viejo), quieto);
    expect(advertencias.filter((x) => x.includes('no existía'))).toHaveLength(7);
    expect(nivelDe(sim.state)).toBe('realista');
    ir(sim, 30);
    expect(mandatosDe(sim.state)).toHaveLength(1);
  });
  it('el país se mueve solo: un año sin el jugador deja pedidos, compromisos, críticas y legado', () => {
    const s = crearPartida({ sistemas: sistemasDelJuego(), contenido: bundle }, { semilla: 'vivo' });
    s.state.nucleo.actores[PRES]!.controlador = 'ia';
    ir(s, 365);
    expect((s.state.audiencias as EstadoAudiencias).respuestas.length).toBeGreaterThan(5);
    expect(criticasDe(s.state).length).toBeGreaterThan(3);
    expect(mandatosDe(s.state)).toHaveLength(1);
    expect(parseISO('2028-12-01')).toBeLessThan(s.today);
  });
});
