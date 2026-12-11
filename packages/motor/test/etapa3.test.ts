/**
 * Etapa 3: Constitution and Executive with the real content and scenario.
 * Every constitutional rule is tested with an allowed and a forbidden case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  deserialize, FUENTES_CITADAS, parseISO, refrendaria, serialize, Simulation, sistemasDelJuego,
  type CalendarioAR, type EstadoActores, type EstadoCalendario, type EstadoConstitucion, type EstadoEjecutivo,
  type EstadoExterior, type EstadoProvincias, type Instrumento, type Personaje, type SimulationConfig, type SystemDef,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

/** TEST fixture: an act whose legal framing comes from its parameters, to exercise the checks. */
const sistemaActoJuridico: SystemDef<object> = {
  id: 'prueba_juridica',
  version: 1,
  estadoInicial: () => ({}),
  acciones: [
    {
      id: 'prueba_juridica.acto',
      sistema: 'prueba_juridica',
      nombre: 'Acto jurídico de prueba',
      roles: ['presidente'],
      parametros: z.object({ instrumento: z.string(), materias: z.array(z.string()), facultad: z.string().optional() }),
      encuadre: (_c, _a, p: { instrumento: Instrumento; materias: string[]; facultad?: string }) => ({
        instrumento: p.instrumento, materias: p.materias, ...(p.facultad ? { facultad: p.facultad } : {}),
      }),
      ejecutar: () => [],
    },
  ],
};

let base: SimulationConfig;
let config: SimulationConfig;
beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  base = { sistemas: sistemasDelJuego(), contenido: carga.bundle };
  config = { sistemas: [...sistemasDelJuego(), sistemaActoJuridico], contenido: carga.bundle };
});

const PRES = 'martin_echeverry';
const crear = () => Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'e3' });
/** Advances to a date ('YYYY-MM-DD' becomes the last simulated day). */
const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const nivel = (sim: Simulation, p: Record<string, unknown>) => {
  const r = sim.preview(PRES, 'prueba_juridica.acto', p);
  return r.estado === 'disponible' ? r.veredicto.nivel : r.estado;
};
const constitucion = (sim: Simulation) => sim.state.constitucion as EstadoConstitucion;
const ejecutivo = (sim: Simulation) => sim.state.ejecutivo as EstadoEjecutivo;
const provincias = (sim: Simulation) => sim.state.provincias as EstadoProvincias;
const personajes = (sim: Simulation) => (sim.state.actores as EstadoActores).personajes;

describe('controles de legalidad (caso permitido y caso prohibido)', () => {
  it('CN-099-3: un DNU nunca en materia penal, tributaria, electoral o de partidos', () => {
    const sim = crear();
    irA(sim, '2027-12-15'); // receso
    expect(nivel(sim, { instrumento: 'dnu', materias: ['tributaria'] })).toBe('inconstitucional');
    expect(nivel(sim, { instrumento: 'dnu', materias: ['administrativa'] })).toBe('legal');
  });

  it('JUR-VERROCCHI: con el Congreso sesionando, un DNU sin emergencia es gris; cubierto por una emergencia, legal', () => {
    const sim = crear();
    irA(sim, '2028-03-10'); // sesiones ordinarias
    expect(nivel(sim, { instrumento: 'dnu', materias: ['administrativa'] })).toBe('gris');
    expect(nivel(sim, { instrumento: 'dnu', materias: ['economica'] })).toBe('legal'); // emergencia vigente hasta 2028
    irA(sim, '2029-03-10'); // la emergencia venció
    expect(nivel(sim, { instrumento: 'dnu', materias: ['economica'] })).toBe('gris');
  });

  it('CN-006 y CN-023: intervención federal y estado de sitio, legales en receso e inconstitucionales con el Congreso sesionando', () => {
    const sim = crear();
    irA(sim, '2027-12-15');
    expect(nivel(sim, { instrumento: 'decreto', materias: ['federal'], facultad: 'intervencion_federal' })).toBe('legal');
    expect(nivel(sim, { instrumento: 'decreto', materias: ['garantias'], facultad: 'estado_de_sitio' })).toBe('legal');
    irA(sim, '2028-04-01');
    expect(nivel(sim, { instrumento: 'decreto', materias: ['federal'], facultad: 'intervencion_federal' })).toBe('inconstitucional');
    expect(nivel(sim, { instrumento: 'decreto', materias: ['garantias'], facultad: 'estado_de_sitio' })).toBe('inconstitucional');
  });

  it('CN-017: expropiar solo por ley', () => {
    const sim = crear();
    expect(nivel(sim, { instrumento: 'decreto', materias: ['expropiacion'] })).toBe('inconstitucional');
    expect(nivel(sim, { instrumento: 'ley', materias: ['expropiacion'] })).toBe('legal');
  });

  it('L-27399-7: hasta tres días no laborables turísticos por año, en lunes o viernes', () => {
    const sim = crear();
    irA(sim, '2027-12-15');
    const decreto = (fechas: string[]) => sim.preview(PRES, 'ejecutivo.decretar_no_laborables', { fechas });
    const v = (fechas: string[]) => {
      const r = decreto(fechas);
      return r.estado === 'disponible' ? r.veredicto.nivel : r.estado;
    };
    expect(v(['2028-05-26'])).toBe('legal'); // viernes
    expect(v(['2028-05-24'])).toBe('ilegal'); // miércoles
    expect(v(['2028-05-26', '2028-07-10', '2028-08-18'])).toBe('legal'); // vie, lun, vie
    expect(v(['2028-05-26', '2028-07-10', '2028-08-18', '2028-10-13'])).toBe('no_disponible'); // más de 3 en un pedido
  });

  it('todas las reglas citadas por los controles y las obligaciones existen en el catálogo', () => {
    const sim = crear();
    const ids = new Set((sim.contenido['constitucion.reglas'] as { reglas: { id: string }[] }).reglas.map((r) => r.id));
    for (const f of FUENTES_CITADAS) expect(ids.has(f)).toBe(true);
    for (const o of (sim.contenido['constitucion.obligaciones'] as { obligaciones: { regla: string }[] }).obligaciones) expect(ids.has(o.regla)).toBe(true);
  });
});

describe('violaciones, obligaciones y legitimidad (D-025)', () => {
  it('un acto inconstitucional queda registrado y baja la legitimidad, que se recupera con el tiempo', () => {
    const sim = crear();
    irA(sim, '2027-12-15');
    const antes = constitucion(sim).legitimidad;
    expect(sim.act(PRES, 'prueba_juridica.acto', { instrumento: 'dnu', materias: ['penal'] }).estado).toBe('requiere_confirmacion');
    expect(sim.act(PRES, 'prueba_juridica.acto', { instrumento: 'dnu', materias: ['penal'] }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    const v = constitucion(sim).violaciones;
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ nivel: 'inconstitucional', reglas: ['CN-099-3'], actor: PRES });
    expect(constitucion(sim).legitimidad).toBe(antes - 12);
    // 60 días después (antes del 1.º de marzo, para no mezclar incumplimientos): 12 × (1 − 60/365) ≈ 10.
    sim.advance(60, { detenerEnDecision: false });
    expect(constitucion(sim).legitimidad).toBeCloseTo(antes - 12 * (1 - 60 / 365), 0);
  });

  it('si el presidente no abre las sesiones, hay incumplimiento (CN-099-8); si las abre, no', () => {
    const sin = crear();
    irA(sin, '2028-03-02');
    expect(constitucion(sin).incumplimientos.map((i) => i.obligacion)).toContain('apertura_sesiones');

    const con = crear();
    irA(con, '2028-02-25');
    expect(con.act(PRES, 'ejecutivo.discurso_apertura', { tono: 'conciliador' }).estado).toBe('ejecutada');
    irA(con, '2028-03-02');
    expect(constitucion(con).incumplimientos.map((i) => i.obligacion)).not.toContain('apertura_sesiones');
    // Y el discurso conciliador mejoró la opinión de la oposición.
    const malvido = personajes(con).adriana_malvido!.relaciones[PRES]!;
    expect(malvido.some((m) => m.texto.includes('conciliador'))).toBe(true);
  });

  it('el Jefe de Gabinete (IA) cumple su informe mensual durante las sesiones (CN-101)', () => {
    const sim = crear();
    irA(sim, '2028-05-01');
    expect(constitucion(sim).incumplimientos.filter((i) => i.obligacion === 'informe_jefe_gabinete')).toEqual([]);
    expect(sim.history.count({ tipo: 'accion', etiqueta: 'ejecutivo.informe_jgm', actor: 'ignacio_barreiro' })).toBeGreaterThanOrEqual(2);
  });
});

describe('decretos y refrendo (CN art. 100, D-027)', () => {
  it('el refrendo depende de la lealtad, la opinión y el riesgo legal pesado por la honestidad', () => {
    const ministro = (lealtad: number, honestidad: number) => ({ rasgos: { lealtad, honestidad } }) as unknown as Personaje;
    expect(refrendaria(ministro(60, 90), 30, 'legal')).toBe(true);
    expect(refrendaria(ministro(60, 90), 30, 'inconstitucional')).toBe(false); // honesto: no firma
    expect(refrendaria(ministro(60, 20), 30, 'inconstitucional')).toBe(true); // leal y poco escrupuloso: firma
  });

  it('un decreto sin refrendo no tiene eficacia: la medida no se aplica y queda la negativa', () => {
    const sim = crear();
    irA(sim, '2028-04-01'); // sesiones: estado de sitio por decreto = inconstitucional
    sim.inyectar([
      { op: 'fijar', ruta: 'actores.personajes.patricio_echague.rasgos.honestidad', valor: 100 },
      { op: 'fijar', ruta: 'actores.personajes.patricio_echague.rasgos.lealtad', valor: 10 },
    ], { tipo: 'escenario', id: 'test' });
    const r = sim.act(PRES, 'ejecutivo.estado_de_sitio', { alcance: 'nacional', dias: 30 }, { aceptarRiesgo: true });
    expect(r.estado).toBe('ejecutada');
    const norma = ejecutivo(sim).normas.at(-1)!;
    expect(norma).toMatchObject({ titulo: 'Decreto 1/2028', eficaz: false, negativas: ['patricio_echague'], legalidad: 'inconstitucional' });
    expect(constitucion(sim).estadoDeSitio).toBeNull();
    expect(sim.history.last({ tipo: 'negativa_refrendo' })?.actores).toContain('patricio_echague');
  });

  it('un DNU necesita la firma de todo el Gabinete: crear un ministerio', () => {
    const sim = crear();
    irA(sim, '2027-12-20'); // receso: DNU legal
    expect(sim.act(PRES, 'ejecutivo.dnu_ley_de_ministerios', { operacion: 'crear', id: 'turismo', nombre: 'Ministerio de Turismo y Asado' }).estado).toBe('ejecutada');
    const norma = ejecutivo(sim).normas.at(-1)!;
    expect(norma.tipo).toBe('dnu');
    expect(norma.refrendos).toHaveLength(9); // Jefe de Gabinete + 8 ministros
    expect(ejecutivo(sim).ministerios.turismo?.nombre).toBe('Ministerio de Turismo y Asado');
  });

  it('días no laborables decretados cambian los días hábiles', () => {
    const sim = crear();
    irA(sim, '2027-12-15');
    expect(sim.act(PRES, 'ejecutivo.decretar_no_laborables', { fechas: ['2028-05-26'] }).estado).toBe('ejecutada');
    const cal = sim.service<CalendarioAR>('calendario');
    expect(cal.esDiaHabil(parseISO('2028-05-26'))).toBe(false);
    expect((sim.state.calendario as EstadoCalendario).decretados).toHaveLength(1);
  });
});

describe('intervención federal, estado de sitio y federalismo', () => {
  it('intervenir una provincia en receso: desplaza al gobernador, enoja a los demás y erosiona la legitimidad', () => {
    const sim = crear();
    irA(sim, '2027-12-20');
    const legit = constitucion(sim).legitimidad;
    const r = sim.act(PRES, 'ejecutivo.intervencion_federal', { provincia: 'formosa', causal: 'garantizar_forma_republicana', interventor: 'ramiro_aguirre_lanus' });
    expect(r.estado).toBe('ejecutada');
    const j = provincias(sim).jurisdicciones.formosa!;
    expect(j).toMatchObject({ gobernador: null, alineamiento: 100 });
    expect(j.intervencion?.gobernadorDesplazado).toBe('anselmo_benitez');
    expect(sim.state.nucleo.actores.anselmo_benitez?.roles).not.toContain('gobernador:formosa');
    expect(sim.state.nucleo.actores.ramiro_aguirre_lanus?.roles).toContain('interventor:formosa');
    expect(personajes(sim).anselmo_benitez!.relaciones[PRES]!.some((m) => m.valor === -80)).toBe(true);
    expect(personajes(sim).facundo_arias_toledo!.relaciones[PRES]!.some((m) => m.texto.includes('Formosa'))).toBe(true);
    expect(sim.history.last({ tipo: 'convocatoria_congreso' })).toBeDefined();
    expect(constitucion(sim).legitimidad).toBe(legit - 8);

    expect(sim.act(PRES, 'ejecutivo.finalizar_intervencion', { provincia: 'formosa' }).estado).toBe('ejecutada');
    expect(provincias(sim).jurisdicciones.formosa?.gobernador).toBe('anselmo_benitez');
    expect(sim.state.nucleo.actores.anselmo_benitez?.roles).toContain('gobernador:formosa');
  });

  it('estado de sitio en receso: vigente, enfría relaciones exteriores y vence solo', () => {
    const sim = crear();
    irA(sim, '2027-12-20');
    const chile = (sim.state.exterior as EstadoExterior).entidades.chile!.relacion;
    expect(sim.act(PRES, 'ejecutivo.estado_de_sitio', { alcance: 'nacional', dias: 10 }).estado).toBe('ejecutada');
    expect(constitucion(sim).estadoDeSitioVigente).toBe(true);
    expect((sim.state.exterior as EstadoExterior).entidades.chile!.relacion).toBe(chile - 8);
    sim.advance(10, { detenerEnDecision: false });
    expect(constitucion(sim).estadoDeSitioVigente).toBe(false);
  });

  it('los gobernadores actúan por su cuenta y el alineamiento sigue la relación con el presidente', () => {
    const sim = crear();
    const ba = provincias(sim).jurisdicciones.buenos_aires!.alineamiento;
    sim.advance(120, { detenerEnDecision: false });
    expect(sim.history.count({ tipo: 'reclamo_provincial' }) + sim.history.count({ tipo: 'apoyo_provincial' })).toBeGreaterThan(5);
    expect(provincias(sim).jurisdicciones.buenos_aires!.alineamiento).not.toBe(ba);
  });
});

describe('gabinete, agenda y relación con los gobernadores', () => {
  it('ofrecer un ministerio: la persona decide, y si acepta desplaza al titular', () => {
    const sim = crear();
    irA(sim, '2027-12-13');
    expect(sim.act(PRES, 'ejecutivo.ofrecer_cargo', { cargo: 'ministro:economia', personaje: 'diego_santillan' }).estado).toBe('no_disponible'); // senador: CN art. 72
    expect(sim.act(PRES, 'ejecutivo.ofrecer_cargo', { cargo: 'ministro:economia', personaje: 'dolores_malbran' }).estado).toBe('ejecutada');
    sim.advance(7, { detenerEnDecision: false });
    expect(ejecutivo(sim).ministerios.economia?.titular).toBe('dolores_malbran');
    expect(sim.state.nucleo.actores.lucas_bergman?.roles).toEqual([]);
    expect(personajes(sim).lucas_bergman!.relaciones[PRES]!.some((m) => m.valor === -30)).toBe(true);
    expect(personajes(sim).dolores_malbran!.cargos).toEqual(['ministro:economia']);
  });

  it('la agenda presidencial limita las reuniones por semana', () => {
    const sim = crear();
    irA(sim, '2027-12-13'); // lunes: agenda renovada
    const provs = ['santa_fe', 'mendoza', 'cordoba', 'chubut', 'tierra_del_fuego', 'salta'];
    const estados = provs.map((p) => sim.act(PRES, 'ejecutivo.reunion_gobernador', { provincia: p }).estado);
    expect(estados).toEqual(['ejecutada', 'ejecutada', 'ejecutada', 'ejecutada', 'ejecutada', 'no_disponible']);
    sim.advance(7, { detenerEnDecision: false });
    expect(ejecutivo(sim).agenda.disponibles).toBe(5);
    // Una gobernadora del propio partido va; un militante opositor lo desaira.
    expect(sim.history.last({ tipo: 'reunion_casa_rosada', actor: 'silvina_bianchi' })).toBeDefined();
    expect(sim.history.last({ tipo: 'desaire_gobernador', actor: 'mauro_ferreyra' })).toBeDefined();
  });

  it('la gobernabilidad combina Congreso, territorio y gabinete (D-026)', () => {
    const sim = crear();
    sim.advance(1);
    const g = ejecutivo(sim).gobernabilidad;
    for (const v of [g.total, g.legislativo, g.territorial, g.gabinete]) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(100);
    }
    expect(g.gabinete).toBeGreaterThan(g.legislativo); // gabinete propio, Congreso en minoría
  });
});

describe('acefalía (CN art. 88, Ley 20.972)', () => {
  it('asume la vicepresidenta; sin ella, el presidente provisional del Senado, como interino', () => {
    const sim = crear();
    irA(sim, '2027-12-20');
    const vacancia = (cargo: string) =>
      sim.inyectar([{ op: 'senal', nombre: 'ejecutivo.vacancia', datos: { cargo, motivo: 'prueba' } }], { tipo: 'escenario', id: 'test' });
    vacancia('presidente');
    expect(sim.state.nucleo.actores.claudia_ferran?.roles).toContain('presidente');
    expect(sim.state.nucleo.actores.claudia_ferran?.roles).not.toContain('vicepresidente');
    expect(sim.state.nucleo.actores[PRES]?.roles).not.toContain('presidente');
    expect(ejecutivo(sim).presidenciaInterina).toBe(false);
    vacancia('presidente');
    expect(sim.state.nucleo.actores.jose_maria_ocampo?.roles).toContain('presidente');
    expect(ejecutivo(sim).presidenciaInterina).toBe(true);
    expect(sim.history.count({ tipo: 'acefalia' })).toBe(2);
  });
});

describe('revisión de la Etapa 3', () => {
  it('una decisión cuyos efectos ya no aplican no rompe la simulación: queda registrada y el día sigue', () => {
    const sim = crear();
    irA(sim, '2027-12-13');
    expect(sim.act(PRES, 'ejecutivo.ofrecer_cargo', { cargo: 'ministro:salud', personaje: 'dolores_malbran' }).estado).toBe('ejecutada');
    expect(sim.act(PRES, 'ejecutivo.dnu_ley_de_ministerios', { operacion: 'suprimir', id: 'salud' }).estado).toBe('ejecutada');
    expect(() => sim.advance(8, { detenerEnDecision: false })).not.toThrow();
    expect(sim.history.last({ tipo: 'efectos_sin_aplicar' })?.datos?.motivo).toMatch(/ya no existe/);
    expect(sim.state.nucleo.actores.dolores_malbran?.roles).toEqual([]);
  });

  it('cumplir una obligación el mismo día del vencimiento cuenta (discurso el 1.º de marzo)', () => {
    const sim = crear();
    irA(sim, '2028-03-01');
    expect(sim.act(PRES, 'ejecutivo.discurso_apertura', { tono: 'epico' }).estado).toBe('ejecutada');
    irA(sim, '2028-03-03');
    expect(constitucion(sim).incumplimientos.map((i) => i.obligacion)).not.toContain('apertura_sesiones');
  });

  it('la ventana del discurso es la misma que la de la obligación, también en años bisiestos', () => {
    const sim = crear();
    irA(sim, '2028-02-20'); // 2028 es bisiesto: la ventana de 10 días empieza el 21/02
    expect(sim.act(PRES, 'ejecutivo.discurso_apertura', { tono: 'epico' }).estado).toBe('no_disponible');
    irA(sim, '2028-02-21');
    expect(sim.act(PRES, 'ejecutivo.discurso_apertura', { tono: 'epico' }).estado).toBe('ejecutada');
    irA(sim, '2028-03-03');
    expect(constitucion(sim).incumplimientos.map((i) => i.obligacion)).not.toContain('apertura_sesiones');
  });

  it('días no laborables ya decretados o repetidos: no disponible, sin excepciones', () => {
    const sim = crear();
    irA(sim, '2027-12-15');
    expect(sim.act(PRES, 'ejecutivo.decretar_no_laborables', { fechas: ['2028-05-26'] }).estado).toBe('ejecutada');
    expect(sim.act(PRES, 'ejecutivo.decretar_no_laborables', { fechas: ['2028-05-26'] })).toMatchObject({ estado: 'no_disponible', motivos: ['El 26/05/2028 ya es no laborable'] });
    expect(sim.act(PRES, 'ejecutivo.decretar_no_laborables', { fechas: ['2028-07-10', '2028-07-10'] })).toMatchObject({ estado: 'no_disponible', motivos: ['El 10/07/2028 está repetido'] });
  });

  it('un decreto sin eficacia por vacancia dice qué cargo faltó', () => {
    const sim = crear();
    irA(sim, '2027-12-15');
    sim.act(PRES, 'ejecutivo.remover_cargo', { cargo: 'ministro:interior' });
    sim.act(PRES, 'ejecutivo.remover_cargo', { cargo: 'jefe_gabinete' });
    sim.act(PRES, 'ejecutivo.decretar_no_laborables', { fechas: ['2028-05-26'] });
    expect(ejecutivo(sim).normas.at(-1)).toMatchObject({ eficaz: false, negativas: [], vacantes: ['Jefatura de Gabinete de Ministros'] });
  });

  it('al restituir una provincia, quien ocupa otro cargo exclusivo no vuelve a gobernar', () => {
    const sim = crear();
    irA(sim, '2027-12-13');
    sim.act(PRES, 'ejecutivo.intervencion_federal', { provincia: 'formosa', causal: 'sedicion', interventor: 'ramiro_aguirre_lanus' });
    sim.inyectar([{ op: 'roles', actor: 'anselmo_benitez', agregar: ['ministro:salud'] }], { tipo: 'escenario', id: 'test' });
    sim.act(PRES, 'ejecutivo.finalizar_intervencion', { provincia: 'formosa' });
    expect(provincias(sim).jurisdicciones.formosa).toMatchObject({ gobernador: null, intervencion: null });
    expect(sim.state.nucleo.actores.anselmo_benitez?.roles).toEqual(['ministro:salud']);
    expect(sim.history.last({ tipo: 'provincia_sin_gobernador' })).toBeDefined();
  });
});

describe('guardado: migraciones de la Etapa 3', () => {
  it('una partida con calendario v1 y provincias v1 se migra al cargar', () => {
    const sim = Simulation.create(base, { escenario: 'asuncion_2027' });
    sim.advance(3);
    const archivo = JSON.parse(serialize(sim));
    archivo.sistemas.calendario = 1;
    archivo.sistemas.provincias = 1;
    delete archivo.estado.calendario.decretados;
    for (const j of Object.values(archivo.estado.provincias.jurisdicciones) as Record<string, unknown>[]) delete j.intervencion;
    const { sim: cargada } = deserialize(JSON.stringify(archivo), base);
    expect((cargada.state.calendario as EstadoCalendario).decretados).toEqual([]);
    expect((cargada.state.provincias as EstadoProvincias).jurisdicciones.cordoba?.intervencion).toBeNull();
  });
});
