/**
 * Etapa 7D: provincial elections (ELE-01). Each province votes by its own rules
 * and calendar (CN art. 122), its governor can or cannot run again, and when one
 * leaves the deputy governor completes the term.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  conVentaja, deserialize, diaDeElecciones, domingoDelMes, eligeGobernador, escrutar, formatISO, gestion, parseISO, puedeSeguir, serialize, Simulation, sistemasDelJuego, toYMD, weekday,
  type CandidatoProvincial, type ContentBundle, type DatosProvinciales, type EstadoActores, type EstadoCongreso, type EstadoElecciones, type EstadoProvincias, type EstadoProvinciales, type EstadoSociedad, type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
let cal: DatosProvinciales;
const PRES = 'martin_echeverry';
const CAUSA = { tipo: 'escenario' as const, id: 'test' };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = sinIniciativa(carga.bundle);
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
  cal = bundle['provinciales.reglas'] as DatosProvinciales;
});

const dias = (sim: Simulation, n: number) => sim.advance(n, { detenerEnDecision: false });
const irA = (sim: Simulation, iso: string) => dias(sim, parseISO(iso) - sim.today);
const crear = (hasta = '2028-02-01', semilla = 'a1') => {
  const sim = Simulation.create(config, { escenario: 'asuncion_2027', semilla });
  irA(sim, hasta);
  return sim;
};
/** One game carried through the 2029 elections, shared by the tests that only look or that save a copy. */
let en2029: string;
const desde2029 = () => {
  en2029 ??= serialize(crear('2029-03-15'));
  return deserialize(en2029, config).sim;
};
const pro = (sim: Simulation) => sim.state.provinciales as EstadoProvinciales;
const gob = (sim: Simulation) => (sim.state.provincias as EstadoProvincias).jurisdicciones;
const per = (sim: Simulation) => (sim.state.actores as EstadoActores).personajes;
const roles = (sim: Simulation, id: string) => sim.state.nucleo.actores[id]!.roles;
const motivos = (sim: Simulation, actor: string, accion: string, p: unknown) => {
  const r = sim.preview(actor, accion, p);
  return r.estado === 'disponible' ? '' : r.motivos.join(' ');
};
/** Sets up an election to be held tomorrow, with those candidates. */
const mañana = (sim: Simulation, p: string, lista: CandidatoProvincial[]) => {
  const s = pro(sim);
  s.fechas[p] = sim.today + 1;
  s.candidatos[p] = lista;
};
const nadie = (partido: string): CandidatoProvincial => ({ partido, personaje: null, nombre: `Candidato de ${partido}` });

describe('las reglas de cada provincia (CN-122)', () => {
  it('22 eligen gobernador con la presidencial; Corrientes y Santiago del Estero, dos años antes', () => {
    const en = (anio: number) => Object.entries(cal.jurisdicciones).filter(([, r]) => eligeGobernador(r, anio)).map(([k]) => k).sort();
    expect(en(2029)).toEqual(['corrientes', 'santiago_del_estero']);
    expect(en(2031)).toHaveLength(22);
    expect(en(2030)).toEqual([]);
  });

  it('en casi todas gana el más votado; cuatro tienen balotaje, cada una con su umbral', () => {
    const conBalotaje = Object.entries(cal.jurisdicciones).filter(([, r]) => r.gana !== 'simple').map(([k]) => k).sort();
    expect(conBalotaje).toEqual(['caba', 'chaco', 'corrientes', 'tierra_del_fuego']);
    const votos = { a: 42, b: 35, c: 23 };
    expect(escrutar('simple', votos)).toEqual({ ganador: 'a' });
    expect(escrutar('nacional', votos)).toEqual({ balotaje: ['a', 'b'] });
    expect(escrutar('nacional', { a: 42, b: 31, c: 27 })).toEqual({ ganador: 'a' });
    expect(escrutar('nacional', { a: 46, b: 44, c: 10 })).toEqual({ ganador: 'a' });
    expect(escrutar('absoluta', { a: 46, b: 30, c: 24 })).toEqual({ balotaje: ['a', 'b'] });
    expect(escrutar('absoluta', { a: 50, b: 50 })).toEqual({ balotaje: ['a', 'b'] });
    expect(escrutar('absoluta', { a: 51, b: 49 })).toEqual({ ganador: 'a' });
  });

  it('cada una limita los mandatos seguidos: uno en Mendoza, tres en San Juan, sin límite en Santa Cruz', () => {
    const sigue = (p: string, n: number) => puedeSeguir(cal.jurisdicciones[p]!, n);
    expect([sigue('mendoza', 1), sigue('cordoba', 1), sigue('cordoba', 2), sigue('san_juan', 2), sigue('san_juan', 3), sigue('santa_cruz', 9)]).toEqual([false, true, false, true, false, true]);
  });

  it('el partido del gobernador arranca primero, y la gestión va de −1 a 1', () => {
    const b = conVentaja({ a: 0.4, b: 0.3 }, 'b', 0.05);
    expect(b.b!).toBeGreaterThan(b.a!);
    expect(b.a! + b.b!).toBeLessThanOrEqual(1);
    expect(conVentaja({ a: 0.6, b: 0.1 }, 'a', 0.05)).toEqual({ a: 0.6, b: 0.1 });
    expect(gestion(cal.gestion, 50, 60, 0, 0)).toBe(1);
    expect(gestion(cal.gestion, 50, 50, 1, 4)).toBeLessThan(-0.5);
  });
});

describe('la convocatoria', () => {
  it('permitido: el gobernador fija un domingo, antes o junto con la nacional; prohibido: fuera de término, otro día u otro año', () => {
    const sim = crear('2028-10-01');
    const g = gob(sim).corrientes!.gobernador!;
    const f = (iso: string) => motivos(sim, g, 'provinciales.convocar', { fecha: iso });
    expect(f('2029-06-11')).toMatch(/domingo/);
    expect(f('2028-12-03')).toMatch(/vota en 2029/);
    expect(f('2029-11-04')).toMatch(/después de la elección nacional/);
    expect(f('cualquiera')).toMatch(/inválida/);
    expect(motivos(sim, gob(sim).cordoba!.gobernador!, 'provinciales.convocar', { fecha: '2029-06-10' })).toMatch(/vota en 2031/);
    expect(sim.preview(PRES, 'provinciales.convocar', { fecha: '2029-06-10' }).estado).toBe('imposible');
    if (pro(sim).fechas.corrientes === undefined) expect(sim.act(g, 'provinciales.convocar', { fecha: formatISO(diaDeElecciones(2029)) }).estado).toBe('ejecutada');
    expect(motivos(sim, g, 'provinciales.convocar', { fecha: '2029-06-10' })).toMatch(/ya está convocada/);
    const tarde = crear('2029-04-15');
    delete pro(tarde).fechas.corrientes;
    expect(motivos(tarde, gob(tarde).corrientes!.gobernador!, 'provinciales.convocar', { fecha: '2029-06-10' })).toMatch(/90 días/);
  });

  it('si nadie la fija, se vota en la fecha habitual', () => {
    const sim = crear('2028-07-01');
    for (const p of ['corrientes', 'santiago_del_estero']) sim.state.nucleo.actores[gob(sim)[p]!.gobernador!]!.controlador = 'jugador';
    irA(sim, '2029-12-01');
    const dia = (p: string) => sim.history.query({ tipo: 'eleccion_provincial', etiqueta: p }).map((h) => h.dia).sort((a, b) => a - b)[0];
    expect(dia('corrientes')).toBe(domingoDelMes(2029, 8, 4));
    expect(weekday(dia('corrientes')!)).toBe(0);
    expect(dia('santiago_del_estero')).toBe(diaDeElecciones(2029));
    expect(dia('cordoba')).toBeUndefined();
  });

  it('un gobernador se despega de un presidente impopular si es de los suyos, y se le pega si es rival', () => {
    const cuando = (partido: string, aprobacion: number) => {
      const sim = crear('2028-07-30');
      gob(sim).corrientes!.partido = partido;
      const g = gob(sim).corrientes!.gobernador!;
      per(sim)[g]!.objetivos.reeleccion = 1;
      for (let i = 0; i < 40 && pro(sim).fechas.corrientes === undefined; i++) {
        for (const p of Object.values((sim.state.sociedad as EstadoSociedad).aprobacion)) for (const e of Object.keys(p)) p[e] = aprobacion;
        dias(sim, 1);
      }
      return pro(sim).fechas.corrientes === diaDeElecciones(2029);
    };
    expect(cuando('arc', 12)).toBe(false);
    expect(cuando('mnp', 12)).toBe(true);
  });
});

describe('la elección', () => {
  it('el que gana asume el 10 de diciembre; el que pierde deja el cargo, y cambia el partido de la provincia', () => {
    const sim = desde2029();
    const anterior = gob(sim).santiago_del_estero!.gobernador!;
    pro(sim).base.santiago_del_estero = { arc: 0.9, mnp: 0.1 };
    mañana(sim, 'santiago_del_estero', [nadie('arc'), { partido: 'mnp', personaje: anterior, nombre: per(sim)[anterior]!.nombre }]);
    dias(sim, 1);
    expect(pro(sim).electos.santiago_del_estero).toMatchObject({ partido: 'arc' });
    expect(gob(sim).santiago_del_estero!.gobernador).toBe(anterior);
    irA(sim, '2029-12-11');
    const j = gob(sim).santiago_del_estero!;
    expect(j.partido).toBe('arc');
    expect(roles(sim, j.gobernador!)).toEqual(['gobernador:santiago_del_estero']);
    expect(roles(sim, anterior)).not.toContain('gobernador:santiago_del_estero');
    // Whoever won was nobody: now they are a character like any other.
    expect(per(sim)[j.gobernador!]).toMatchObject({ partido: 'arc', provincia: 'santiago_del_estero', nombre: 'Candidato de arc', activo: true });
    expect(pro(sim).mandatos.santiago_del_estero).toEqual({ personaje: j.gobernador, inicio: 2029, seguidos: 1 });
    expect(pro(sim).electos).toEqual({});
  });

  it('el reelecto suma un mandato; el que llegó al límite no puede ser candidato', () => {
    const sim = desde2029();
    const g = gob(sim).santiago_del_estero!.gobernador!;
    expect(pro(sim).mandatos.santiago_del_estero!.seguidos).toBe(1);
    pro(sim).base.santiago_del_estero = { mnp: 0.9, arc: 0.1 };
    irA(sim, '2029-12-11');
    expect(gob(sim).santiago_del_estero!.gobernador).toBe(g);
    expect(pro(sim).mandatos.santiago_del_estero).toEqual({ personaje: g, inicio: 2029, seguidos: 2 });
    // Corrientes: the governor was already in the second term.
    const c = pro(sim).historial.find((r) => r.provincia === 'corrientes')!;
    expect(c).toBeDefined();
    expect(gob(sim).corrientes!.gobernador).not.toBe('alberto_caceres_romero');
    expect(pro(sim).mandatos.corrientes!.seguidos).toBe(1);
  });

  it('con balotaje: dos finalistas, cuatro semanas después, y gana el más votado', () => {
    const sim = desde2029();
    pro(sim).base.corrientes = { arc: 0.36, mnp: 0.34, fl: 0.3 };
    mañana(sim, 'corrientes', [nadie('arc'), nadie('mnp'), nadie('fl')]);
    dias(sim, 1);
    const b = pro(sim).balotajes.corrientes!;
    expect(pro(sim).electos.corrientes).toBeUndefined();
    expect(b.fecha - sim.today).toBe(28);
    dias(sim, 28);
    const [r1, r2] = pro(sim).historial.filter((r) => r.provincia === 'corrientes');
    expect(r1!.ganador).toBeNull();
    expect(Object.keys(r2!.votos).sort()).toEqual([...b.finalistas].sort());
    expect(r2!.votos[r2!.ganador!]!).toBe(Math.max(...Object.values(r2!.votos)));
    expect(pro(sim).electos.corrientes!.partido).toBe(r2!.ganador);
  });

  it('una coalición lleva un solo candidato, y un legislador que gana deja la banca', () => {
    const sim = desde2029();
    irA(sim, '2029-07-20');
    if (!pro(sim).candidatos.corrientes && !pro(sim).electos.corrientes) irA(sim, formatISO(pro(sim).fechas.corrientes! - 44));
    const partidos = (pro(sim).candidatos.corrientes ?? []).map((c) => c.partido);
    expect(partidos.includes('arc') && partidos.includes('cre')).toBe(false);
    expect(new Set(partidos).size).toBe(partidos.length);
    const senadora = 'norma_alcaraz';
    expect(roles(sim, senadora).some((r) => r.startsWith('senador:'))).toBe(true);
    for (const x of ['balotajes', 'fechas'] as const) delete pro(sim)[x].corrientes;
    pro(sim).electos.corrientes = { partido: 'arc', personaje: senadora, nombre: 'x' };
    irA(sim, '2029-12-11');
    expect(roles(sim, senadora)).toContain('gobernador:corrientes');
    expect(roles(sim, senadora).some((r) => r.startsWith('senador:'))).toBe(false);
    expect(Object.values((sim.state.congreso as EstadoCongreso).bancas).some((b) => b.titular === senadora)).toBe(false);
  });

  it('en 2031 votan las 22 y en ninguna falta gobernador', () => {
    const sim = desde2029();
    irA(sim, '2031-12-12');
    const en2031 = new Set(pro(sim).historial.filter((r) => r.anio === 2031 && r.ganador).map((r) => r.provincia));
    expect(en2031.size).toBe(22);
    for (const [p, j] of Object.entries(gob(sim))) {
      expect(roles(sim, j.gobernador!), p).toContain(`gobernador:${p}`);
      expect(Object.values(sim.state.nucleo.actores).filter((a) => a.roles.includes(`gobernador:${p}`)), p).toHaveLength(1);
      const tope = cal.jurisdicciones[p]!.mandatos;
      if (tope !== null) expect(pro(sim).mandatos[p]!.seguidos, p).toBeLessThanOrEqual(tope);
    }
    const formula = (sim.state.elecciones as EstadoElecciones).mandatos.at(-1)!;
    expect(Object.values(gob(sim)).some((j) => j.gobernador === formula.presidente || j.gobernador === formula.vicepresidente)).toBe(false);
  }, 60_000);
});

describe('postularse y respaldar', () => {
  it('un dirigente se postula en su provincia si el cargo y los mandatos se lo permiten; un jugador no es candidato sin pedirlo', () => {
    const sim = desde2029();
    const g = gob(sim).santiago_del_estero!.gobernador!;
    expect(motivos(sim, 'norma_alcaraz', 'provinciales.postularse', {})).toBe('');
    expect(motivos(sim, 'tomas_garmendia', 'provinciales.postularse', {})).toMatch(/no elige gobernador/);
    expect(motivos(sim, gob(sim).corrientes!.gobernador!, 'provinciales.postularse', {})).toMatch(/no le permite otro mandato/);
    sim.state.nucleo.actores[g]!.controlador = 'jugador';
    irA(sim, formatISO((pro(sim).fechas.santiago_del_estero ?? diaDeElecciones(2029)) - 44));
    expect(pro(sim).candidatos.santiago_del_estero!.some((c) => c.personaje === g)).toBe(false);
  });

  it('el presidente respalda a un candidato: suma si lo quieren, resta si no, y el gobernador rival se ofende', () => {
    const correr = (aprobacion: number) => {
      const sim = desde2029();
      const lista = [nadie('arc'), nadie('mnp')];
      pro(sim).base.santiago_del_estero = { arc: 0.5, mnp: 0.5 };
      expect(motivos(sim, PRES, 'provinciales.respaldar', { provincia: 'santiago_del_estero', partido: 'arc' })).toMatch(/elección en marcha/);
      mañana(sim, 'santiago_del_estero', lista);
      for (const p of Object.values((sim.state.sociedad as EstadoSociedad).aprobacion)) for (const e of Object.keys(p)) p[e] = aprobacion;
      const gemela = deserialize(serialize(sim), config).sim;
      const g = gob(sim).santiago_del_estero!.gobernador!;
      const antes = per(sim)[g]!.relaciones[PRES]?.length ?? 0;
      expect(sim.act(PRES, 'provinciales.respaldar', { provincia: 'santiago_del_estero', partido: 'arc' }).estado).toBe('ejecutada');
      expect(per(sim)[g]!.relaciones[PRES]!.length).toBe(antes + 1);
      expect(motivos(sim, PRES, 'provinciales.respaldar', { provincia: 'santiago_del_estero', partido: 'mnp' })).toMatch(/Ya respaldaste/);
      const arc = (s: Simulation) => {
        dias(s, 1);
        const { votos } = pro(s).historial.at(-1)!;
        return votos.arc! / (votos.arc! + votos.mnp!);
      };
      return arc(sim) - arc(gemela);
    };
    expect(correr(75)).toBeGreaterThan(0);
    expect(correr(10)).toBeLessThan(0);
  });
});

describe('cuando un gobernador se va antes (sucesión)', () => {
  it('asume su vice, del mismo partido, completa el mandato y puede ser candidato después', () => {
    const sim = crear();
    const antes = gob(sim).cordoba!;
    const [viejo, partido, inicio] = [antes.gobernador!, antes.partido, pro(sim).mandatos.cordoba!.inicio];
    sim.inyectar([{ op: 'roles', actor: viejo, quitar: ['gobernador:cordoba'] }, { op: 'senal', nombre: 'ejecutivo.dejoLaGobernacion', datos: { personaje: viejo, provincia: 'cordoba' } }], CAUSA);
    expect(gob(sim).cordoba!.gobernador).toBeNull();
    dias(sim, 1);
    const j = gob(sim).cordoba!;
    expect(j.gobernador).not.toBe(viejo);
    expect(j.partido).toBe(partido);
    expect(pro(sim).mandatos.cordoba).toEqual({ personaje: j.gobernador, inicio, seguidos: 0 });
  });

  it('una provincia intervenida no tiene sucesión: espera a su elección, que termina la intervención', () => {
    const sim = desde2029();
    const g = gob(sim).santiago_del_estero!.gobernador!;
    sim.inyectar([{ op: 'intervenir_provincia', provincia: 'santiago_del_estero', interventor: 'ricardo_lemos_funes', norma: 'x' }], CAUSA);
    dias(sim, 5);
    expect(gob(sim).santiago_del_estero).toMatchObject({ gobernador: null });
    pro(sim).electos.santiago_del_estero = nadie('arc');
    irA(sim, '2029-12-11');
    const j = gob(sim).santiago_del_estero!;
    expect(j.intervencion).toBeNull();
    expect(j.partido).toBe('arc');
    expect(j.gobernador).not.toBe(g);
    expect(roles(sim, 'ricardo_lemos_funes').some((r) => r.startsWith('interventor:'))).toBe(false);
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, en pleno año electoral', () => {
    const a = desde2029();
    irA(a, '2029-08-01');
    const { sim: b } = deserialize(serialize(a), config);
    irA(a, '2030-02-01');
    irA(b, '2030-02-01');
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 7C carga a mitad del año electoral y vota igual', () => {
    const g = JSON.parse(serialize(desde2029()));
    delete g.estado.provinciales;
    delete g.sistemas.provinciales;
    const { sim } = deserialize(JSON.stringify(g), config);
    irA(sim, '2029-12-12');
    expect(pro(sim).historial.filter((r) => r.ganador).map((r) => r.provincia).sort()).toEqual(['corrientes', 'santiago_del_estero']);
    expect(pro(sim).mandatos.corrientes!.inicio).toBe(2029);
    expect(toYMD(sim.today).y).toBe(2029);
  });
});
