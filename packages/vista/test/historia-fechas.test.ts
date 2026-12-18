/** D-103: historical dates on screen, numbers from content, and one list of what needs Congress. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ACCIONES_CON_CONGRESO, crearPartida, desfaseHistorico, deserialize, formatISO, requiereCongreso, serialize, sistemasDelJuego,
  type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { aCalendario, catalogo, examinar, fechaAR, paramsDelMotor, resumir } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});

const ids = (sim: ReturnType<typeof crearPartida>) => catalogo(sim).flatMap((a) => a.acciones.map((x) => x.id));
const motivo = { motivo: 'Restablecer garantías y proteger los servicios públicos' };

describe('fechas de una partida histórica', () => {
  it('todo lo que se muestra va en el calendario histórico, y lo que se escribe vuelve al del motor', () => {
    const sim = crearPartida(config, { historico: 'peron_1946', semilla: 'fechas-1946' });
    sim.advance(3, { detenerEnDecision: false });
    const d = desfaseHistorico(sim.state);
    expect(d).toBeLessThan(0);
    expect(resumir(sim).desfase).toBe(d);
    expect(fechaAR(sim, sim.today)).toMatch(/\/1946$/);
    expect(resumir(sim).fecha).toMatch(/1946$/);
    // A date field starts on the historical calendar…
    const campo = examinar(sim, 'diplomacia.visitar', {}).campos.find((c) => c.id === 'fecha')!;
    expect(campo.min).toBe(aCalendario(sim, sim.today + 14));
    // …and what the player picks reaches the engine on its own calendar.
    const elegido = formatISO(sim.today + d + 30);
    expect(paramsDelMotor(sim, 'diplomacia.visitar', { fecha: elegido }).fecha).toBe(formatISO(sim.today + 30));
    expect(paramsDelMotor(sim, 'ejecutivo.decretar_no_laborables', { fechas: [elegido, ''] }).fechas).toEqual([formatISO(sim.today + 30)]);
    // Texts the engine writes also use the historical date.
    const yo = sim.playerActors()[0]!.id;
    const pv = sim.preview(yo, 'ejecutivo.decretar_no_laborables', { fechas: [formatISO(sim.today - 1)] });
    const textos = 'motivos' in pv ? pv.motivos.join(' ') : '';
    expect(textos).toContain('/1946');
    expect(textos).not.toMatch(/\/20\d\d/);
    // It survives a save.
    expect(desfaseHistorico(deserialize(serialize(sim), config).sim.state)).toBe(d);
  });

  it('en una partida común no se corre nada', () => {
    const sim = crearPartida(config, { semilla: 'fechas-comun' });
    sim.advance(3, { detenerEnDecision: false });
    expect(desfaseHistorico(sim.state)).toBe(0);
    expect(aCalendario(sim, sim.today)).toBe(sim.today);
    expect(fechaAR(sim, sim.today)).toMatch(/\/2027$/);
    expect(paramsDelMotor(sim, 'diplomacia.visitar', { fecha: '2028-01-20' }).fecha).toBe('2028-01-20');
    expect(resumir(sim).fecha).toMatch(/2027$/);
  });
});

describe('números del Consejo en content/', () => {
  it('la espera entre resoluciones y el plazo de reapertura salen de modos/transicion.yaml', () => {
    const datos = config.contenido['modos.transicion'] as { espera_consulta: number; plazo_reapertura: number };
    const otra: SimulationConfig = { ...config, contenido: { ...config.contenido, 'modos.transicion': { ...datos, espera_consulta: 2, plazo_reapertura: 10 } } };
    const sim = crearPartida(otra, { modo: 'dictadura', semilla: 'transicion-content' });
    sim.advance(1, { detenerEnDecision: false });
    const yo = sim.playerActors()[0]!.id;
    expect(sim.act(yo, 'modos.observacion', motivo).estado).toBe('ejecutada');
    sim.advance(1, { detenerEnDecision: false });
    expect(sim.preview(yo, 'modos.dialogo', motivo).estado).toBe('no_disponible');
    sim.advance(1, { detenerEnDecision: false });
    expect(sim.act(yo, 'modos.dialogo', motivo).estado).toBe('ejecutada');
    sim.advance(2, { detenerEnDecision: false });
    expect(sim.act(yo, 'modos.garantias', motivo).estado).toBe('ejecutada');
    sim.advance(2, { detenerEnDecision: false });
    expect(sim.act(yo, 'modos.convocatoria', motivo).estado).toBe('ejecutada');
    expect(resumir(sim).consejo?.pasos.every((p) => p.dia)).toBe(true);
    sim.advance(10, { detenerEnDecision: false });
    expect(resumir(sim).dictadura).toBe(false);
  });

  it('el tope del recorte de gasto sale de fiscal/recortes.yaml', () => {
    const sim = crearPartida(config, { semilla: 'recortes' });
    sim.advance(3, { detenerEnDecision: false });
    const yo = sim.playerActors()[0]!.id;
    const { maximo } = config.contenido['fiscal.recortes'] as { maximo: number };
    expect(sim.preview(yo, 'fiscal.reducir_gasto_discrecional', { partida: 'subsidios', porcentaje: maximo, motivo: 'Ordenar las cuentas públicas' }).estado).toBe('disponible');
    expect(sim.preview(yo, 'fiscal.reducir_gasto_discrecional', { partida: 'subsidios', porcentaje: maximo + 1, motivo: 'Ordenar las cuentas públicas' }).estado).toBe('no_disponible');
  });
});

describe('una sola lista de lo que necesita al Congreso', () => {
  it('lo que el menú esconde durante un gobierno de facto, el motor también lo rechaza, y viceversa', () => {
    const sim = crearPartida(config, { historico: 'videla_1976', semilla: 'congreso-facto' });
    sim.advance(1, { detenerEnDecision: false });
    const yo = sim.playerActors()[0]!.id;
    const visibles = ids(sim);
    expect(visibles.some((id) => requiereCongreso(config.sistemas.flatMap((s) => s.acciones ?? []).find((a) => a.id === id)!))).toBe(false);
    for (const id of ACCIONES_CON_CONGRESO) {
      expect(visibles).not.toContain(id);
      expect(['no_disponible', 'imposible'], id).toContain(sim.preview(yo, id, {}).estado);
    }
    // Under a constitutional government the same actions are there.
    const comun = crearPartida(config, { historico: 'alfonsin_1983', semilla: 'congreso-comun' });
    comun.advance(3, { detenerEnDecision: false });
    expect(ids(comun)).toContain('ejecutivo.pedir_apoyo');
  });
});
