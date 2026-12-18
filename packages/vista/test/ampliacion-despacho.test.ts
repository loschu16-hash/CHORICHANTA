import { beforeAll, describe, expect, it } from 'vitest';
import { crearPartida, dictaduraVigente, RETORNO_DEMOCRATICO, serialize, deserialize, sistemasDelJuego, type SimulationConfig, type EstadoCongreso, type EstadoFiscal } from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { economia, resumir, congreso } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: carga.bundle };
});

describe('ampliación del escritorio', () => {
  it('publica resultados con signo y deuda como % del PBI sin modificar el motor', () => {
    const sim = crearPartida(config, { semilla: 'fiscal-despacho' });
    const f = sim.state.fiscal as EstadoFiscal;
    f.indicadores.resultadoPrimarioPBI = -3.2;
    f.indicadores.resultadoFinancieroPBI = 1.4;
    const antes = serialize(sim);
    const v = economia(sim);
    expect(v.fiscalPBI[0]).toMatchObject({ valor: '-3,2 %', deficit: true });
    expect(v.fiscalPBI[1]).toMatchObject({ valor: '1,4 %', deficit: false });
    expect(resumir(sim).grupos.flatMap(g => g.datos).find(d => d.id === 'primario')?.valor).toBe('-3,2 % del PBI');
    expect(serialize(sim)).toBe(antes);
  });
  it('la bandeja expone un proyecto sancionado y el veto real lo devuelve a su cámara', () => {
    const sim = crearPartida(config, { semilla: 'veto-despacho' });
    sim.advance(84, { detenerEnDecision: false });
    sim.act(sim.playerActors()[0]!.id, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' }, { aceptarRiesgo: true });
    const p = Object.values((sim.state.congreso as EstadoCongreso).proyectos).find(x => x.tipo === 'ley')!;
    expect(p).toBeDefined();
    p.etapa = 'sancionado';
    p.plazoPromulgacion = sim.today + 10;
    expect(resumir(sim).leyesFirma.find(x => x.id === p.id)?.veto).toBe(true);
    expect(sim.act(sim.playerActors()[0]!.id, 'congreso.vetar', { proyecto: p.id }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    expect(p).toMatchObject({ vetado: true, insistencia: true, etapa: 'orden_del_dia', camara: p.origen });
    expect(resumir(sim).leyesFirma.find(x => x.id === p.id)).toBeUndefined();
  });
  it('dictadura congela la actividad legislativa, persiste al guardar y tiene retorno a la democracia', () => {
    const sim = crearPartida(config, { modo: 'dictadura', semilla: 'regimen-despacho' });
    const normal = crearPartida(config, { semilla: 'regimen-despacho' });
    expect(resumir(sim).dictadura).toBe(true);
    expect(resumir(normal).dictadura).toBe(false);
    expect(congreso(sim).sesiones).toMatch(/suspendido/);
    normal.advance(84, { detenerEnDecision: false });
    normal.act(normal.playerActors()[0]!.id, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' }, { aceptarRiesgo: true });
    const p = structuredClone(Object.values((normal.state.congreso as EstadoCongreso).proyectos).find(x => x.tipo === 'ley')!);
    expect(p).toBeDefined();
    (sim.state.congreso as EstadoCongreso).proyectos[p.id] = p;
    p.etapa = 'sancionado'; p.plazoPromulgacion = sim.today + 1;
    expect(sim.preview(sim.playerActors()[0]!.id, 'congreso.vetar', { proyecto: p.id }).estado).toBe('no_disponible');
    sim.advance(14, { detenerEnDecision: false });
    expect(p.etapa).toBe('sancionado');
    const cargada = deserialize(serialize(sim), config).sim;
    expect(resumir(cargada).dictadura).toBe(true);
    expect(dictaduraVigente(cargada.state, RETORNO_DEMOCRATICO)).toBe(false);
    expect(dictaduraVigente(normal.state, normal.today)).toBe(false);
  });
});
