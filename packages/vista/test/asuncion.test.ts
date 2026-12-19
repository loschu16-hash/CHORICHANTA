/** D-109: each term starts with what it inherited, and knows only what had been published. */
// Social indicators: at the end of the file (D-114).
import { beforeAll, describe, expect, it } from 'vitest';
import {
  asuncionDe, crearPartida, deserialize, formatISO, gobernantesDe, INDICADORES_DE_ASUNCION, parseISO, serialize, sistemasDelJuego,
  type DatosAsunciones, type EstadoEconomia, type EstadoFiscal, type EstadoInformacion, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { asuncion, economia, resumir } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
type Sim = ReturnType<typeof crearPartida>;
const gobierno = (historico: string) => crearPartida(config, { historico, semilla: 'asuncion-' + historico });
const avanzar = (s: Sim, dias: number) => s.advance(dias, { detenerEnDecision: false });
const eco = (s: Sim) => s.state.economia as EstadoEconomia;
const info = (s: Sim) => s.state.informacion as EstadoInformacion;
const dia = (s: Sim, iso: string) => parseISO(iso) - info(s).desfase!;
/** Plays until the end of that historical day. */
const hasta = (s: Sim, iso: string) => avanzar(s, dia(s, iso) - s.today);
const inflacionVista = (s: Sim) => resumir(s).grupos.flatMap((g) => g.datos).find((i) => i.id === 'ipc')!;

describe('Menem, 8 de julio de 1989', () => {
  it('arranca con el 114,5 % mensual de junio, sin recortar, y sin nada posterior a la asunción', () => {
    const s = gobierno('menem_1989');
    expect(eco(s).precios.inflacionMensual).toBe(114.5);
    expect(eco(s).precios.expectativa).toBe(114.5);
    const a = asuncionDe(config.contenido, 'menem_1989')!;
    for (const d of a.datos) if (d.tipo === 'observado') expect(d.periodo < '1989-07').toBe(true);
    expect(JSON.stringify(a)).not.toMatch(/196\.6|4923/);
    avanzar(s, 1);
    expect(eco(s).precios.inflacionMensual).toBeGreaterThan(110);
  });

  it('la hiperinflación no se recorta ni se normaliza sola en los primeros meses', () => {
    const s = gobierno('menem_1989');
    let antes = eco(s).precios.inflacionMensual;
    for (let i = 0; i < 90; i++) {
      avanzar(s, 1);
      const hoy = eco(s).precios.inflacionMensual;
      expect(hoy, `día ${i + 1}`).toBeGreaterThan(100);
      expect(Math.abs(hoy - antes), `salto del día ${i + 1}`).toBeLessThan(5);
      antes = hoy;
    }
    // July is measured by the game, with the days inherited: not the real 196.6 %.
    const julio = info(s).series.ipc!.find((p) => p.periodo === '1989-07')!;
    expect(julio.valores.variacion).toBeGreaterThan(100);
    expect(julio.valores.variacion).toBeLessThan(140);
  });

  it('al asumir se conocía mayo; junio sale a mediados de julio, con fecha estimada', () => {
    const s = gobierno('menem_1989');
    avanzar(s, 1);
    expect(info(s).ultimo.ipc).toMatchObject({ periodo: '1989-05', valores: { variacion: 78.5 } });
    const a = asuncion(s)!;
    expect(a.sabido.some((d) => d.nombre === 'Inflación' && d.periodo === 'junio de 1989')).toBe(false);
    const junio = a.despues.find((d) => d.periodo === 'junio de 1989')!;
    expect(junio.valor).toBeNull();
    expect(junio.publicacion).toMatch(/Se publica el 14\/07\/1989 \(fecha estimada\)/);
    expect(a.arranque.find((x) => x.nombre === 'Inflación')!.valor).toBe('Todavía no se publicó');
    hasta(s, '1989-07-14');
    expect(asuncion(s)!.despues.find((d) => d.periodo === 'junio de 1989')!.valor).toContain('114,5 % mensual');
    expect(a.sinDatos).toEqual(['Resultado fiscal', 'Dólar mayorista']);
  });

  it('el rumbo lo decide el jugador: con un ancla cambiaria la inflación baja', () => {
    const pasivo = gobierno('menem_1989');
    const activo = gobierno('menem_1989');
    avanzar(pasivo, 5);
    avanzar(activo, 5);
    const yo = activo.playerActors()[0]!.id;
    expect(activo.act(yo, 'economia.fijar_crawl', { mensual: 2 }, { aceptarRiesgo: true }).estado).toBe('ejecutada');
    avanzar(pasivo, 100);
    avanzar(activo, 100);
    expect(eco(activo).precios.inflacionMensual).toBeLessThan(eco(pasivo).precios.inflacionMensual * 0.8);
  });
});

describe('Milei, 10 de diciembre de 2023', () => {
  it('hereda noviembre (12,8 %) pero el primer día solo se conoce octubre (8,3 % y 142,7 %)', () => {
    const s = gobierno('milei_2023');
    expect(eco(s).precios.inflacionMensual).toBe(12.8);
    avanzar(s, 1);
    expect(formatISO(s.today + info(s).desfase!)).toBe('2023-12-10');
    expect(info(s).ultimo.ipc).toMatchObject({ periodo: '2023-10', valores: { variacion: 8.3, interanual: 142.7 } });
    expect(formatISO(info(s).ultimo.ipc!.dia + info(s).desfase!)).toBe('2023-11-13');
    expect(inflacionVista(s).valor).toBe('8,3 %');
    const a = asuncion(s)!;
    expect(JSON.stringify(a)).not.toMatch(/12,8|160,9|211,4/);
    expect(a.despues.filter((d) => d.nombre === 'Inflación')).toHaveLength(1);
    expect(a.despues[0]).toMatchObject({ periodo: 'noviembre de 2023', valor: null, publicacion: 'Se publica el 13/12/2023' });
  });

  it('noviembre aparece el 13/12, ni un día antes, y diciembre lo mide la partida', () => {
    const s = gobierno('milei_2023');
    hasta(s, '2023-12-12');
    expect(info(s).ultimo.ipc!.periodo).toBe('2023-10');
    hasta(s, '2023-12-13');
    expect(info(s).ultimo.ipc).toMatchObject({ periodo: '2023-11', valores: { variacion: 12.8, interanual: 160.9 } });
    expect(inflacionVista(s).valor).toBe('12,8 %');
    expect(asuncion(s)!.despues[0]!.valor).toBe('12,8 % mensual · 160,9 % interanual');
    hasta(s, '2024-01-20');
    const dic = info(s).ultimo.ipc!;
    expect(dic.periodo).toBe('2023-12');
    expect(dic.valores.variacion).not.toBe(25.5);
    expect(dic.valores.interanual).not.toBe(211.4);
    // Year on year over the inherited index: November's 160.9 % plus December's own pace.
    expect(dic.valores.interanual).toBeGreaterThan(150);
    expect(dic.valores.interanual).toBeLessThan(200);
  });

  it('reservas, deuda y resultado fiscal salen de la última cifra comparable', () => {
    const s = gobierno('milei_2023');
    const pbi = eco(s).pbi.anualUSD;
    expect((eco(s).externo.reservas / pbi) * 100).toBeCloseTo(3.2, 1);
    avanzar(s, 30);
    const f = (s.state.fiscal as EstadoFiscal).indicadores;
    expect(Math.abs(f.resultadoPrimarioPBI + 2.4)).toBeLessThan(1);
    expect(f.deudaPBI).toBeGreaterThan(75);
    expect(asuncion(s)!.arranque.slice(0, 4).map((x) => x.origen)).toEqual(['Observado: noviembre de 2023', 'Observado: 07/12/2023', 'Observado: trimestre 2 de 2023', 'Observado: año 2022']);
  });

  it('guardar y seguir da lo mismo, antes y después de los informes', () => {
    for (const id of ['milei_2023', 'menem_1989']) {
      const s = gobierno(id);
      avanzar(s, 2);
      let copia = deserialize(serialize(s), config).sim;
      expect(asuncion(copia)).toEqual(asuncion(s));
      avanzar(s, 45);
      avanzar(copia, 45);
      expect(serialize(copia)).toBe(serialize(s));
      copia = deserialize(serialize(copia), config).sim;
      expect(info(copia).ultimo.ipc).toEqual(info(s).ultimo.ipc);
    }
  });
});

describe('todos los mandatos', () => {
  it('cada uno dice qué está documentado, con fuente, y qué no', () => {
    const lista = gobernantesDe(config.contenido);
    for (const g of lista) {
      const a = asuncionDe(config.contenido, g.id);
      expect(a?.fecha, g.id).toBe(g.desde);
      for (const i of INDICADORES_DE_ASUNCION) expect(a!.datos.some((d) => d.indicador === i), `${g.id}: ${i}`).toBe(true);
    }
    expect((config.contenido['historia.asunciones'] as { asunciones: unknown[] }).asunciones).toHaveLength(lista.length);
  });

  it('arrancan con esos datos desde el primer turno y pueden avanzar un día', () => {
    for (const g of gobernantesDe(config.contenido)) {
      const s = gobierno(g.id);
      const a = asuncionDe(config.contenido, g.id)!;
      const heredada = a.datos.filter((d) => d.tipo === 'observado' && d.indicador === 'inflacion' && d.uso === 'motor').at(-1);
      const arranque = (s.state.modos as { historico: { asuncion: { motor: { inflacion: { origen: string } } } } }).historico.asuncion.motor.inflacion;
      expect(arranque.origen, g.id).toBe(heredada ? 'observado' : 'estimado');
      if (heredada?.tipo === 'observado') expect(eco(s).precios.inflacionMensual, g.id).toBe(heredada.valores.mensual);
      s.step();
      // Nothing on the first screen was published after the inauguration.
      for (const serie of Object.values(info(s).series)) for (const p of serie) expect(p.dia, g.id).toBeLessThanOrEqual(s.today);
      expect(asuncion(s)!.sabido.length + asuncion(s)!.despues.length + asuncion(s)!.sinDatos.length, g.id).toBeGreaterThanOrEqual(4);
    }
  }, 60_000);

  it('un dato cuestionado se muestra, pero no calibra', () => {
    const s = gobierno('macri_2015');
    const a = asuncion(s)!;
    expect(a.sabido.find((d) => d.nombre === 'Inflación')).toMatchObject({ cuestionado: true, calibra: false });
    expect(a.arranque[0]!.origen).toBe('Estimación de la simulación');
  });

  it('los informes de una partida histórica siguen los meses de la época', () => {
    const s = gobierno('alfonsin_1983');
    avanzar(s, 70);
    expect(info(s).series.ipc!.map((p) => p.periodo).slice(-3)).toEqual(['1983-11', '1983-12', '1984-01']);
    expect(economia(s).graficos.find((g) => g.id === 'precios')!.series[0]!.puntos.at(-1)!.etiqueta).toBe('enero de 1984');
  });
});

describe('el contenido rechaza lo que no corresponde', () => {
  const probar = (cambiar: (a: { datos: { indicador: string; periodo?: string; cuestionado?: boolean; fuente?: string }[] }) => void) => {
    const datos = structuredClone(config.contenido['historia.asunciones']) as { asunciones: { mandato: string; datos: { indicador: string; periodo?: string }[] }[] };
    cambiar(datos.asunciones.find((a) => a.mandato === 'milei_2023')!);
    return () => crearPartida({ ...config, contenido: { ...config.contenido, 'historia.asunciones': datos } }, { semilla: 'x' });
  };
  it('un período que no terminó al asumir, una fuente inventada o un dato cuestionado en el motor', () => {
    expect(probar(() => {})).not.toThrow();
    expect(probar((a) => { a.datos[1]!.periodo = '2023-12'; })).toThrow(/todavía no había terminado/);
    expect(probar((a) => { a.datos[2]!.fuente = 'ninguna'; })).toThrow(/fuente desconocida/);
    expect(probar((a) => { a.datos[2]!.cuestionado = true; })).toThrow(/cuestionado/);
    expect(probar((a) => { a.datos = a.datos.filter((d) => d.indicador !== 'deuda'); })).toThrow(/falta "deuda"/);
  });
});

describe('Nueva partida', () => {
  it('no cambia: sigue en el calendario del motor y sin datos de asunción', () => {
    const s = crearPartida(config, { semilla: 'normal' });
    expect(eco(s).precios).toMatchObject({ inflacionMensual: 2.5, expectativa: 2.7 });
    avanzar(s, 10);
    expect(info(s).desfase).toBeUndefined();
    expect(info(s).ultimo.ipc!.periodo).toBe('2027-11');
    expect(asuncion(s)).toBeNull();
  });
});

describe('empleo, pobreza, salario, actividad y población (D-114)', () => {
  const partida = (historico: string) => crearPartida(config, { semilla: 'social', historico });
  const eco = (s: ReturnType<typeof crearPartida>) => s.state.economia as { trabajo: { desempleo: number }; social: { pobreza: number; indigencia: number } };

  it('Milei arranca con el desempleo heredado, pero no lo conoce: salió después', () => {
    const s = partida('milei_2023');
    expect(eco(s).trabajo.desempleo).toBe(5.7);
    expect(eco(s).social.pobreza).toBe(40.1);
    const a = asuncion(s)!;
    expect(a.sabido.find((d) => d.nombre === 'Desempleo')).toMatchObject({ periodo: 'trimestre 2 de 2023', valor: expect.stringMatching(/^6,2 %/) });
    expect(a.despues.find((d) => d.nombre === 'Desempleo')).toMatchObject({ periodo: 'trimestre 3 de 2023', valor: null });
    expect(a.sabido.find((d) => d.nombre === 'Pobreza')).toMatchObject({ periodo: 'semestre 1 de 2023' });
    expect(a.arranque.find((d) => d.nombre === 'Desempleo')!.valor).toBe('Todavía no se publicó');
    expect(a.reconstruido.map((d) => d.nombre)).toEqual(['Actividad (PBI)', 'Población']);
    expect(JSON.stringify(a)).not.toMatch(/41,7|211,4/);
  });

  it('Menem hereda 8,1 % de desempleo y la pobreza de mayo, no la de octubre', () => {
    const s = partida('menem_1989');
    expect(eco(s).trabajo.desempleo).toBe(8.1);
    expect(eco(s).social).toMatchObject({ pobreza: 25.9, indigencia: 8 });
    expect(JSON.stringify(asuncion(s))).not.toMatch(/47,3/);
  });

  it('sin una fuente comparable lo dice, y no inventa la cifra', () => {
    const a = asuncion(partida('yrigoyen_1916'))!;
    expect(a.sinDatos).toEqual(expect.arrayContaining(['Desempleo', 'Pobreza', 'Salario mínimo', 'Población']));
    expect(a.arranque.find((d) => d.nombre === 'Desempleo')!.origen).toMatch(/^Estima/);
  });

  it('lo reconstruido y lo cuestionado no calibran', () => {
    for (const a of (config.contenido['historia.asunciones'] as DatosAsunciones).asunciones)
      for (const d of a.datos) if (d.tipo === 'observado' && (d.retrospectivo || d.cuestionado)) expect(d.uso, a.mandato).toBe('archivo');
  });
});
