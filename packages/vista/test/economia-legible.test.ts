/** D-119: tax rates said from how much to how much, why the risk and the gap moved, and the dollar of each inauguration. */
import { beforeAll, describe, expect, it } from 'vitest';
import { crearPartida, ordenesDe, sistemasDelJuego, tasaDe, type EstadoArchivo, type EstadoCongreso, type EstadoEconomia, type EstadoFiscal, type SimulationConfig } from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { causasDe, economia, ensayo, examinar, resumir } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
type Sim = ReturnType<typeof crearPartida>;
const partida = (o: object = {}, dias = 100) => {
  const s = crearPartida(config, { semilla: 'legible', ...o });
  s.advance(dias, { detenerEnDecision: false });
  return s;
};
const yo = (s: Sim) => s.playerActors()[0]!.id;
const fiscal = (s: Sim) => s.state.fiscal as EstadoFiscal;
const leer = (s: Sim) => ({ estado: s.state, contenido: <T>(t: string) => s.contenido[t] as T });
const proyectos = (s: Sim) => (s.state.congreso as EstadoCongreso).proyectos;
/** Promulgates the last bill of the player, as Congress would. */
const promulgar = (s: Sim) => {
  const p = proyectos(s)[ordenesDe(s.state).at(-1)!.proyecto!]!;
  const m = p.partes[0]!;
  s.bus.emit({ nombre: 'congreso.leyPromulgada', dia: s.today, datos: { proyecto: p.id, titulo: m.titulo, accion: m.accion, params: m.params, ley: 'Ley de prueba', autor: p.autor } });
  s.bus.flush();
};

describe('impuestos', () => {
  it('el proyecto dice la tasa inicial y la final: 15 % en proporción no son 15 puntos', () => {
    const s = partida();
    expect(tasaDe(leer(s), 'iva')).toBe('21 %');
    expect(s.act(yo(s), 'fiscal.ley_tributaria', { tributo: 'iva', variacion: -15 }).estado).toBe('ejecutada');
    expect(proyectos(s)[ordenesDe(s.state).at(-1)!.proyecto!]!.titulo).toBe('Baja de IVA: de 21 % a 17,85 %');
    expect(tasaDe(leer(s), 'iva')).toBe('21 %');
    promulgar(s);
    expect(tasaDe(leer(s), 'iva')).toBe('17,85 %');
  });

  it('si la tasa cambió mientras se votaba, la ley la deja donde decía y queda escrito', () => {
    const s = partida();
    s.act(yo(s), 'fiscal.ley_tributaria', { tributo: 'iva', variacion: -15 });
    const ley = ordenesDe(s.state).at(-1)!.proyecto!;
    s.act(yo(s), 'fiscal.modificar_tributo_dnu', { tributo: 'iva', variacion: 10 }, { aceptarRiesgo: true });
    const movio = fiscal(s).alicuotas?.iva ?? 1;
    const m = proyectos(s)[ley]!.partes[0]!;
    s.bus.emit({ nombre: 'congreso.leyPromulgada', dia: s.today, datos: { proyecto: ley, titulo: m.titulo, accion: m.accion, params: m.params, ley: 'Ley', autor: yo(s) } });
    s.bus.flush();
    expect(tasaDe(leer(s), 'iva')).toBe('17,85 %');
    expect(s.history.query({ tipo: 'ley_con_otra_tasa' })).toHaveLength(movio === 1 ? 0 : 1);
  });

  it('no se manda dos veces lo mismo, ni un cambio de nada, ni por debajo del piso', () => {
    const s = partida();
    expect(examinar(s, 'fiscal.ley_tributaria', { tributo: 'ganancias', variacion: 0 }).motivos.join()).toMatch(/quedaría igual/);
    s.act(yo(s), 'fiscal.ley_tributaria', { tributo: 'ganancias', variacion: 10 });
    expect(examinar(s, 'fiscal.ley_tributaria', { tributo: 'ganancias', variacion: -5 }).motivos.join()).toMatch(/sigue en trámite/);
    expect(examinar(s, 'fiscal.ley_tributaria', { tributo: 'iva', variacion: -5 }).estado).toBe('disponible');
    fiscal(s).alicuotas = { iva: 0.06 };
    expect(examinar(s, 'fiscal.ley_tributaria', { tributo: 'iva', variacion: -50 }).motivos.join()).toMatch(/piso/);
    expect(examinar(s, 'fiscal.ley_tributaria', { tributo: 'iva', variacion: 10 }).estado).toBe('disponible');
  });

  it('el ensayo muestra la tasa antes y después; en otra época, un índice y no la tasa de hoy', () => {
    const e = ensayo(partida(), config, 'fiscal.ley_tributaria', { tributo: 'iva', variacion: -10 });
    expect(e.cambios).toContainEqual({ que: 'Tasa de IVA', antes: '21 %', despues: '18,9 %' });
    expect(tasaDe(leer(partida({ historico: 'menem_1989' }, 3)), 'iva')).toBe('100 (100 = al empezar)');
  });

  it('derogar una norma de facto devuelve la tasa a donde estaba', () => {
    const s = partida({ modo: 'dictadura' }, 5);
    s.act(yo(s), 'fiscal.ley_tributaria', { tributo: 'iva', variacion: 20 });
    expect(tasaDe(leer(s), 'iva')).toBe('25,2 %');
    const norma = (s.state.ejecutivo as { normas: { id: string }[] }).normas.at(-1)!.id;
    s.act(yo(s), 'ejecutivo.derogar_norma', { norma, motivo: 'Volver atrás' });
    expect(tasaDe(leer(s), 'iva')).toBe('21 %');
  });
});

describe('por qué se mueven el riesgo país y la brecha', () => {
  it('las causas y el resto suman el cambio', () => {
    const s = partida({ historico: 'milei_2023' }, 70);
    const c = causasDe(s, 'riesgo');
    const numeros = c.map((x) => Number(/([+−][\d.,]+)/.exec(x)![1]!.replace(/\./g, '').replace(',', '.').replace('−', '-')));
    expect(c[0]).toMatch(/cambió/);
    expect(c.length).toBeGreaterThan(1);
    // The small reasons are left out, and each is rounded.
    expect(Math.abs(numeros.slice(1).reduce((a, b) => a + b, 0) - numeros[0]!)).toBeLessThan(60);
    expect(economia(s).graficos.find((g) => g.id === 'riesgo')!.causas).toEqual(c);
  });

  it('un golpe a las reservas aparece como causa', () => {
    const s = partida({}, 60);
    for (let i = 0; i < 6; i++) { (s.state.economia as EstadoEconomia).externo.reservas *= 0.75; s.advance(5, { detenerEnDecision: false }); }
    expect(causasDe(s, 'riesgo').join(' ')).toMatch(/\+[\d.]+: hay menos reservas/);
  });

  it('sin decisiones, el riesgo de la partida normal no sube por inercia', () => {
    const s = partida({}, 0);
    const r = () => (s.state.economia as EstadoEconomia).mercado.riesgoPais;
    const inicio = r();
    s.advance(300, { detenerEnDecision: false });
    expect(r()).toBeLessThan(inicio * 1.25);
    const semanas = (s.state.archivo as EstadoArchivo).semanas.map((x) => x.riesgo);
    for (let i = 1; i < semanas.length; i++) expect(Math.abs(semanas[i]! / semanas[i - 1]! - 1)).toBeLessThan(0.15);
  });
});

describe('el dólar de cada asunción', () => {
  const dato = (s: Sim, id: string) => resumir(s).grupos.flatMap((g) => g.datos).find((d) => d.id === id)!;
  it('Milei: $ 364,41 el mayorista del 7 de diciembre, no $ 100 ni los $ 799,98 del 13', () => {
    const s = partida({ historico: 'milei_2023' }, 0);
    s.step();
    expect(dato(s, 'oficial')).toMatchObject({ nombre: 'Dólar oficial', valor: expect.stringMatching(/^\$ 36[45],/) });
    expect(dato(s, 'reservas').valor).toMatch(/^US\$ 21,/);
    expect(JSON.stringify(resumir(s).asuncion)).not.toMatch(/799,9/);
    const e = s.state.economia as EstadoEconomia;
    const antes = Number(dato(s, 'oficial').valor.replace('$ ', '').replace('.', '').replace(',', '.'));
    s.act(yo(s), 'economia.devaluar', { porcentaje: 50 }, { aceptarRiesgo: true });
    expect(Number(dato(s, 'oficial').valor.replace('$ ', '').replace('.', '').replace(',', '.')) / antes).toBeCloseTo(1.5, 1);
    expect(e.cambio.oficial / e.base.oficialInicial).toBeGreaterThan(1.4);
  });

  it('con la convertibilidad, un peso; sin una fuente comparable, un índice que lo dice', () => {
    const d = partida({ historico: 'de_la_rua_1999' }, 0);
    d.step();
    expect(dato(d, 'oficial').valor).toMatch(/^\$ 1(,00)?$/);
    const m = partida({ historico: 'menem_1989' }, 0);
    m.step();
    expect(dato(m, 'oficial').nombre).toBe('Índice cambiario');
    expect(resumir(m).asuncion!.sinDatos).toContain('Dólar mayorista');
  });
});
