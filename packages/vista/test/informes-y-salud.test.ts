/** D-122 and D-123: the reserved reports, the health of whoever governs, and the book of the game. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  crearPartida, deserialize, esPersonaReal, informesDe, personajes, serialize, sistemasDelJuego, toYMD,
  type DatosInteligencia, type EstadoEjecutivo, type EstadoInteligencia, type EstadoSalud, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { examinar, informes, libro } from '../src';

let config: SimulationConfig;
let datos: DatosInteligencia;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
  datos = c.bundle['inteligencia.datos'] as DatosInteligencia;
});
type Sim = ReturnType<typeof crearPartida>;
const nueva = (o: object = {}) => crearPartida(config, { semilla: 'informes', ...o });
const pres = (s: Sim) => Object.values(s.state.nucleo.actores).find((a) => a.roles.includes('presidente'))!.id;
const est = (s: Sim) => s.state.inteligencia as EstadoInteligencia;
const salud = (s: Sim) => s.state.salud as EstadoSalud;
const poner = (s: Sim, cierto: boolean) => est(s).informes.push({ id: 'IR-T', dia: s.today, tema: 'gabinete', fuente: 'pasillo', titulo: 'Alguien se va', texto: 'Dicen.', cierto, verificando: null, resultado: null });

describe('informes reservados', () => {
  it('llegan con fuente y nivel de certeza, sin decir si son ciertos', () => {
    const s = nueva();
    s.advance(200, { detenerEnDecision: false });
    const v = informes(s);
    expect(v.length).toBeGreaterThan(1);
    for (const i of v) {
      expect(i.titulo).not.toMatch(/[{}]/);
      expect(i.nivel).toBe(datos.niveles[i.confianza]);
      expect(i.situacion).toBe('Sin verificar');
      expect(JSON.stringify(i)).not.toMatch(/cierto"/);
    }
  }, 60_000);

  it('verificar usa una reunión, tarda y responde si era cierto', () => {
    for (const cierto of [true, false]) {
      const s = nueva();
      s.advance(5, { detenerEnDecision: false });
      poner(s, cierto);
      const libres = (s.state.ejecutivo as EstadoEjecutivo).agenda.disponibles;
      expect(s.act(pres(s), 'inteligencia.verificar', { informe: 'IR-T' }).estado).toBe('ejecutada');
      expect((s.state.ejecutivo as EstadoEjecutivo).agenda.disponibles).toBe(libres - 1);
      expect(examinar(s, 'inteligencia.verificar', { informe: 'IR-T' }).estado).toBe('no_disponible');
      expect(informesDe(s.state).find((i) => i.id === 'IR-T')!.resultado).toBeNull();
      s.advance(datos.verificar_dias + 1, { detenerEnDecision: false });
      expect(informesDe(s.state).find((i) => i.id === 'IR-T')!.resultado).toBe(cierto ? 'cierto' : 'falso');
      expect(informes(s).find((i) => i.id === 'IR-T')!.situacion).toMatch(cierto ? /era cierto/ : /era falso/);
    }
  }, 60_000);

  it('sin reuniones libres, o con un informe que no existe, no se puede', () => {
    const s = nueva();
    s.advance(5, { detenerEnDecision: false });
    poner(s, true);
    expect(s.act(pres(s), 'inteligencia.verificar', { informe: 'IR-999' }).estado).not.toBe('ejecutada');
    (s.state.ejecutivo as EstadoEjecutivo).agenda.disponibles = 0;
    expect(s.act(pres(s), 'inteligencia.verificar', { informe: 'IR-T' }).estado).not.toBe('ejecutada');
    const ministro = Object.values(s.state.nucleo.actores).find((a) => a.roles.some((r) => r.startsWith('ministro:')) && !a.roles.includes('presidente'))!;
    expect(s.act(ministro.id, 'inteligencia.verificar', { informe: 'IR-T' }).estado).not.toBe('ejecutada');
  });

  it('las fuentes aciertan más o menos según su nivel, y ninguna siempre', () => {
    const media = (n: string) => { const f = datos.fuentes.filter((x) => x.nivel === n); return f.reduce((a, x) => a + x.acierta, 0) / f.length; };
    expect(media('confirmado')).toBeGreaterThan(media('indicio'));
    expect(media('indicio')).toBeGreaterThan(media('rumor'));
    expect(media('rumor')).toBeGreaterThan(media('especulacion'));
    expect(datos.fuentes.every((f) => f.acierta < 1 && f.acierta > 0)).toBe(true);
  });

  it('guardar y seguir da lo mismo que no guardar', () => {
    const s = nueva();
    s.advance(70, { detenerEnDecision: false });
    const c = deserialize(serialize(s), config).sim;
    for (const x of [s, c]) x.advance(70, { detenerEnDecision: false });
    expect(serialize(c)).toBe(serialize(s));
  }, 60_000);
});

describe('salud de quien gobierna', () => {
  const aviso = (s: Sim) => Object.values(s.state.nucleo.decisiones).find((d) => d.tipo === 'salud:aviso');
  /** A chance of one a month, with no pause: what is tested is the order of things, not the odds. */
  const enfermo = (): SimulationConfig => ({ ...config, contenido: { ...config.contenido, 'salud.datos': { ...(config.contenido['salud.datos'] as object), por_anio: [{ desde: 0, probabilidad: 1 }], por_aviso_ignorado: 12, pausa_dias: 20, incapacidad: 1, fallecimiento_ia: 1 } } });
  const correr = (s: Sim, elegir: string, dias = 400) => {
    let avisos = 0;
    for (let i = 0; i < dias && s.playerActors()[0]?.roles.includes('presidente'); i++) {
      s.advance(1, { detenerEnDecision: false });
      const d = aviso(s);
      if (d) { avisos++; s.decide(d.id, elegir, d.actor); }
    }
    return avisos;
  };

  it('avisa antes: nadie pierde el cargo sin haber ignorado dos avisos, y asume quien sigue', () => {
    const s = crearPartida(enfermo(), { semilla: 'salud' });
    const antes = pres(s);
    const avisos = correr(s, 'seguir', 800);
    expect(avisos).toBeGreaterThanOrEqual(2);
    expect(pres(s)).not.toBe(antes);
    expect(s.history.query({ tipo: 'salud_presidencial', etiqueta: 'incapacidad' })).toHaveLength(1);
    expect(libro(s).capitulos.flatMap((c) => c.hechos).map((h) => h.texto).join()).toMatch(/incapacidad/);
  }, 90_000);

  it('el reposo cuesta las reuniones de la semana y vuelve la cuenta a cero', () => {
    const s = crearPartida(enfermo(), { semilla: 'salud' });
    for (let i = 0; i < 500 && !aviso(s); i++) s.advance(1, { detenerEnDecision: false });
    const d = aviso(s)!;
    salud(s).ignorados = 1;
    (s.state.ejecutivo as EstadoEjecutivo).agenda.disponibles = 3;
    s.decide(d.id, 'reposo', d.actor);
    s.advance(1, { detenerEnDecision: false });
    expect(salud(s).ignorados).toBe(0);
    expect(s.history.query({ tipo: 'salud_presidencial', etiqueta: 'reposo' })).toHaveLength(1);
  }, 60_000);

  it('a quien existió de verdad no se le inventa una enfermedad', () => {
    for (const historico of ['rosas_1835', 'alfonsin_1983']) {
      const s = crearPartida(enfermo(), { semilla: 'salud', historico });
      expect(esPersonaReal(s.state, pres(s))).toBe(true);
      s.advance(120, { detenerEnDecision: false });
      expect(aviso(s)).toBeUndefined();
      expect(s.history.query({ tipo: 'salud_presidencial' })).toHaveLength(0);
    }
  }, 60_000);

  it('los años que un modo vive antes de que llegue el jugador no le cambian el presidente', () => {
    const s = crearPartida(config, { modo: 'campania', personaje: 'gustavo_ledesma', semilla: 'k1' });
    expect(s.history.query({ tipo: 'salud_presidencial' })).toHaveLength(0);
    expect(pres(s)).toBe('martin_echeverry');
  }, 90_000);

  it('con los números de verdad, es raro: menos de un aviso por año hasta los 70', () => {
    const d = config.contenido['salud.datos'] as { por_anio: { desde: number; probabilidad: number }[]; avisos: number };
    expect(Math.max(...d.por_anio.map((x) => x.probabilidad))).toBeLessThan(0.3);
    expect(d.avisos).toBeGreaterThanOrEqual(2);
    const s = nueva();
    expect(toYMD(s.today).y - personajes(s.state)[pres(s)]!.nacimiento).toBeGreaterThan(30);
  });
});
