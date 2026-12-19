/** D-108: no made-up crimes about real people, historical dates everywhere, and one limit for every cut. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  anioHistorico, crearPartida, criticasDe, desfaseHistorico, deserialize, esPersonaReal, fromYMD, serialize, sistemasDelJuego, toYMD,
  type EstadoFiscal, type EstadoJusticia, type EstadoMedios, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { congreso, diario, economia, elecciones, legados, provincias, resumir, sociedad } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
type Sim = ReturnType<typeof crearPartida>;
const con = (tipo: string, cambios: object): SimulationConfig => ({ ...config, contenido: { ...config.contenido, [tipo]: { ...(config.contenido[tipo] as object), ...cambios } } });
const avanzar = (s: Sim, dias: number) => s.advance(dias, { detenerEnDecision: false });
const justicia = (s: Sim) => s.state.justicia as EstadoJusticia;
const motivo = 'Ordenar las cuentas públicas';

describe('personas reales', () => {
  /** An accusation every month, as likely to be true as the schema allows. */
  const chismosos = () => con('criticas.datos', { acusacion: 1, espera_acusacion: 1, culpa_por_punto: 0.05 });
  const acusados = (s: Sim, meses: number) => {
    const vistos = new Map<string, { hacia: string; decision: string }>();
    for (let i = 0; i < meses; i++) {
      avanzar(s, 30);
      for (const c of criticasDe(s.state)) if (c.verdadera !== null) vistos.set(c.id, { hacia: c.hacia, decision: c.decision });
    }
    return [...vistos.values()];
  };

  it('reconoce al gobernante y a los ministros documentados, y a nadie en una partida común', () => {
    const s = crearPartida(config, { historico: 'milei_2023', semilla: 'reales' });
    avanzar(s, 1);
    const reales = Object.keys(s.state.nucleo.actores).filter((id) => esPersonaReal(s.state, id));
    expect(reales).toContain(s.playerActors()[0]!.id);
    expect(reales.filter((id) => id.startsWith('hist_min_')).length).toBeGreaterThan(3);
    expect(esPersonaReal(s.state, 'gustavo_ledesma')).toBe(false);
    const comun = crearPartida(config, { semilla: 'reales' });
    expect(Object.keys(comun.state.nucleo.actores).some((id) => esPersonaReal(comun.state, id))).toBe(false);
  });

  it('a ellas no las acusan; a los personajes ficticios, sí', () => {
    for (const historico of ['milei_2023', 'mitre_1862']) {
      const s = crearPartida(chismosos(), { historico, semilla: 'chismes' });
      const lista = acusados(s, 10);
      expect(lista.filter((c) => esPersonaReal(s.state, c.hacia)), historico).toEqual([]);
      if (historico === 'mitre_1862') expect(lista.some((c) => c.decision.includes('aviones')), 'aviones en 1862').toBe(false);
      expect(justicia(s).ilicitos.filter((i) => esPersonaReal(s.state, i.personaje))).toEqual([]);
      expect(Object.values(justicia(s).penales).filter((c) => c.delito === 'corrupcion' && esPersonaReal(s.state, c.imputado))).toEqual([]);
    }
    expect(acusados(crearPartida(chismosos(), { semilla: 'chismes' }), 6).length).toBeGreaterThan(0);
  });

  it('no pueden quedarse con un retorno ni ser investigadas por la prensa; en una partida común, sí', () => {
    const probar = (o: { historico?: string }) => {
      const s = crearPartida(config, { ...o, semilla: 'retorno' });
      avanzar(s, 3);
      const yo = s.playerActors()[0]!.id;
      const periodista = Object.values(s.state.nucleo.actores).find((a) => a.roles.some((r) => r.startsWith('periodista:')))!.id;
      return [s.preview(yo, 'justicia.cobrar_retorno', { tamano: 'chico' }).estado, s.preview(periodista, 'medios.investigar', { personaje: yo }).estado];
    };
    expect(probar({ historico: 'alfonsin_1983' })).toEqual(['no_disponible', 'no_disponible']);
    expect(probar({})).toEqual(['disponible', 'disponible']);
  });

  it('lo inventado en una partida guardada antes no sigue su curso', () => {
    const s = crearPartida(config, { historico: 'milei_2023', semilla: 'guardada' });
    avanzar(s, 5);
    const ministro = Object.keys(s.state.nucleo.actores).find((id) => id.startsWith('hist_min_'))!;
    justicia(s).ilicitos.push({ personaje: ministro, dia: s.today, monto: 10, grande: false, descubierto: false, expuesto: true } as EstadoJusticia['ilicitos'][number]);
    (s.state.medios as EstadoMedios).investigaciones.push({ periodista: 'x', medio: 'y', objetivo: ministro, lista: s.today + 1 } as EstadoMedios['investigaciones'][number]);
    const r = deserialize(serialize(s), config).sim;
    avanzar(r, 8);
    expect(justicia(r).ilicitos).toEqual([]);
    expect((r.state.medios as EstadoMedios).investigaciones.filter((i) => i.objetivo === ministro)).toEqual([]);
    expect(Object.values(justicia(r).penales).filter((c) => c.imputado === ministro)).toEqual([]);
  });
});

describe('fechas de una partida histórica', () => {
  it('ni las pantallas ni los gráficos ni los textos del motor muestran el año del motor', () => {
    const s = crearPartida(config, { historico: 'peron_1946', semilla: 'fechas-todas' });
    avanzar(s, 150);
    const d = desfaseHistorico(s.state);
    const pantallas = [resumir(s), congreso(s), diario(s), economia(s), sociedad(s), elecciones(s), provincias(s), legados(s)];
    expect(JSON.stringify(pantallas).match(/\d{2}\/\d{2}\/20\d\d|Gobierna desde 20\d\d|gobernador en 20\d\d/g)).toBeNull();
    const puntos = [...economia(s).graficos, ...sociedad(s).graficos].flatMap((g) => g.series.flatMap((x) => x.puntos));
    expect(puntos.length).toBeGreaterThan(20);
    // Since D-109 the price chart opens with the months inherited from 1945.
    for (const p of puntos) expect([1945, 1946, 1947]).toContain(toYMD(p.dia).y);
    expect(resumir(s).desfase).toBe(d);
    // Facts keep the engine's day: the screen adds the offset.
    expect(toYMD(s.today + d).y).toBe(anioHistorico(s.state, s.today));
  });

  it('en una partida común los gráficos siguen en el calendario del motor', () => {
    const s = crearPartida(config, { semilla: 'fechas-comun' });
    avanzar(s, 60);
    for (const p of economia(s).graficos.flatMap((g) => g.series.flatMap((x) => x.puntos))) expect(p.dia).toBeGreaterThan(fromYMD(2025, 1, 1));
  });
});

describe('recortes y números en content/', () => {
  const gastado = (s: Sim) => (s.state.fiscal as EstadoFiscal).actualizaciones?.subsidios ?? 1;
  it('desfinanciar una partida tiene el mismo tope y piso que el otro recorte, aunque se repita o se mezclen', () => {
    const { maximo, piso } = config.contenido['fiscal.recortes'] as { maximo: number; piso: number };
    const s = crearPartida(config, { semilla: 'desafectar' });
    avanzar(s, 5);
    const yo = s.playerActors()[0]!.id;
    const p = (porcentaje: number) => ({ partida: 'subsidios', porcentaje, motivo });
    expect(s.preview(yo, 'presupuesto.desafectar', p(maximo + 1)).estado).toBe('no_disponible');
    expect(s.act(yo, 'presupuesto.desafectar', p(maximo)).estado).toBe('ejecutada');
    for (let i = 0; i < 10; i++) s.act(yo, i % 2 ? 'presupuesto.desafectar' : 'fiscal.reducir_gasto_discrecional', p(maximo));
    expect(gastado(s)).toBeGreaterThanOrEqual(piso - 1e-9);
    expect(gastado(s)).toBeLessThan(0.7);
    expect(s.preview(yo, 'presupuesto.desafectar', p(maximo)).estado).toBe('no_disponible');
  });

  it('los expedientes de época usan los porcentajes y los días del contenido', () => {
    const r = (config.contenido['historia.ambientacion'] as { respuestas: { dias: object; produccion: object } }).respuestas;
    const otra = con('historia.ambientacion', { respuestas: { ...r, dias: { ...r.dias, produccion: 2 }, produccion: { ...r.produccion, apoyo: 7 } } });
    const s = crearPartida(otra, { historico: 'peron_1946', semilla: 'expedientes' });
    avanzar(s, 3);
    expect(JSON.stringify(s.state)).toContain('(+7 % inversión pública programada)');
  });
});
