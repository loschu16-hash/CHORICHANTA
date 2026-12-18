/** Etapa 10E: the economy, the budget and the street on the screen (D-080). */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  deserialize, serialize, Simulation, sistemasDelJuego, weekday,
  type ContentBundle, type EstadoArchivo, type EstadoConflictos, type EstadoEconomia, type EstadoFiscal, type SaveFile, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { economia, examinar, presupuesto, sociedad, resumir, type Accion } from '../src';

const PRES = 'martin_echeverry';
let contenido: ContentBundle;
let config: SimulationConfig;
beforeAll(async () => {
  contenido = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
  config = { sistemas: sistemasDelJuego(), contenido };
});
const crear = (dias: number) => {
  const sim = Simulation.create(config, { escenario: 'asuncion_2027', semilla: 'a1' });
  sim.advance(dias, { detenerEnDecision: false });
  return sim;
};
const archivo = (sim: Simulation) => (sim.state.archivo as EstadoArchivo).semanas;
const ROTO = /undefined|NaN|null,"etiqueta|\(Etapa|\b[a-z]+\.[a-z]+_[a-z_]+\b(?!")/;

describe('archivo de los mercados', () => {
  it('anota el primer día y todos los lunes, sin cambiar nada más', () => {
    const sim = crear(60);
    const s = archivo(sim);
    expect(s[0]!.dia).toBe(sim.state.meta.fechaInicio);
    expect(s.slice(1).every((x) => weekday(x.dia) === 1)).toBe(true);
    expect(s.length).toBeGreaterThanOrEqual(9);
    const sinArchivo = Simulation.create({ sistemas: sistemasDelJuego().filter((x) => x.id !== 'archivo'), contenido }, { escenario: 'asuncion_2027', semilla: 'a1' });
    sinArchivo.advance(60, { detenerEnDecision: false });
    const { archivo: _, ...resto } = sim.state;
    // The only other trace is its own (unused) stream of random numbers.
    delete (resto.meta.rng.flujos as Record<string, unknown>)['init:archivo'];
    expect(resto).toEqual(sinArchivo.state);
  });

  it('guardar y seguir da lo mismo, y una partida de antes empieza a anotar al cargarse', () => {
    const sim = crear(30);
    const otra = deserialize(serialize(sim), config).sim;
    sim.advance(20, { detenerEnDecision: false });
    otra.advance(20, { detenerEnDecision: false });
    expect(serialize(otra)).toBe(serialize(sim));

    const vieja = JSON.parse(serialize(crear(30))) as SaveFile;
    delete vieja.sistemas['archivo'];
    delete (vieja.estado as Record<string, unknown>)['archivo'];
    const cargada = deserialize(JSON.stringify(vieja), config).sim;
    expect(archivo(cargada)).toEqual([]);
    expect(economia(cargada).graficos.find((g) => g.id === 'dolar')!.series[0]!.puntos).toEqual([]);
    cargada.advance(1, { detenerEnDecision: false });
    expect(archivo(cargada)).toHaveLength(1);
  });

  it('guarda dos mandatos como mucho', () => {
    const sim = crear(2);
    const s = archivo(sim);
    while (s.length < 420) s.push({ ...s[0]! });
    sim.advance(7, { detenerEnDecision: false });
    expect(archivo(sim)).toHaveLength(420);
    expect(archivo(sim).at(-1)!.dia).toBeGreaterThan(sim.today - 7);
  });
});

describe('pantallas de datos', () => {
  it('sirven todo el mandato, con números sanos y sin cambiar la partida', () => {
    const sim = crear(1);
    for (let i = 0; i < 6; i++) {
      const antes = serialize(sim);
      const e = economia(sim);
      const p = presupuesto(sim);
      const s = sociedad(sim);
      expect(serialize(sim)).toBe(antes);
      for (const v of [e, p, s]) expect(JSON.stringify(v)).not.toMatch(ROTO);
      for (const g of [...e.graficos, ...p.graficos, ...s.graficos]) {
        for (const x of g.series) {
          expect(x.puntos.every((q) => Number.isFinite(q.valor))).toBe(true);
          expect(x.puntos.map((q) => q.dia)).toEqual(x.puntos.map((q) => q.dia).sort((a, b) => a - b));
        }
      }
      if (i > 0) expect(p.impuestos.reduce((t, x) => t + x.parte, 0)).toBeCloseTo(100, 3);
      sim.advance(250, { detenerEnDecision: false });
    }
  });

  it('muestran lo publicado, no el dato verdadero (D-010)', () => {
    const sim = crear(90);
    const antes = JSON.stringify(economia(sim).graficos.filter((g) => ['precios', 'actividad', 'desocupacion'].includes(g.id)));
    const e = sim.state.economia as EstadoEconomia & Record<'precios' | 'actividad' | 'trabajo', Record<string, number>>;
    for (const parte of [e.precios, e.actividad, e.trabajo]) for (const k of Object.keys(parte)) if (typeof parte[k] === 'number') parte[k] = 999;
    expect(JSON.stringify(economia(sim).graficos.filter((g) => ['precios', 'actividad', 'desocupacion'].includes(g.id)))).toBe(antes);
  });

  it('el presupuesto marca por dónde va el año y qué se agotó', () => {
    const sim = crear(205); // early July
    const p = presupuesto(sim);
    expect(p.transcurrido).toBeGreaterThan(45);
    expect(p.transcurrido).toBeLessThan(55);
    expect(p.partidas.find((x) => x.id === 'salarios')!.usado).toBeGreaterThan(20);
    (sim.state.fiscal as EstadoFiscal).ejecucion.agotadas.push('salarios');
    expect(presupuesto(sim).partidas.find((x) => x.id === 'salarios')!.agotada).toBe(true);
    for (const d of p.deuda.instrumentos) expect(d.paga).toMatch(/^Paga el \d\d\/\d\d\/20(28|29)$/);
  });

  it('un grupo con una medida va primero y ofrece cómo responder', () => {
    const sim = crear(60);
    expect(sociedad(sim).grupos.every((g, i, a) => i === 0 || a[i - 1]!.malestar >= g.malestar || !!a[i - 1]!.medida)).toBe(true);
    (sim.state.conflictos as EstadoConflictos).medidas['medida-x'] = { id: 'medida-x', grupo: 'estatales', tipo: 'paro_estatal', convoca: 'graciela_monzon', minimos: true, desde: sim.today, hasta: sim.today + 3, etapa: 'en_curso', adhesion: 0.6, conciliada: false, fin: null } as never;
    const g = sociedad(sim).grupos[0]!;
    expect(g).toMatchObject({ id: 'estatales', dirigente: { nombre: 'Graciela Monzón' } });
    expect(g.medida).toMatch(/en la calle/);
    expect(g.puede.map((x) => x.accion)).toEqual(['conflictos.negociar', 'conflictos.dictar_conciliacion', 'conflictos.desalojar']);
  });

  it('cada botón abre un formulario con lo que ya se eligió, y sin el cargo no hay ninguno', () => {
    const sim = crear(60);
    const todos = (): Accion[] => [
      ...economia(sim).perillas.flatMap((x) => x.cambiar ?? []), ...presupuesto(sim).puede, ...presupuesto(sim).partidas.flatMap((x) => x.puede),
      ...sociedad(sim).puede, ...sociedad(sim).grupos.flatMap((x) => x.puede),
    ];
    expect(todos().length).toBeGreaterThan(20);
    for (const x of todos()) expect(examinar(sim, x.accion, x.params).campos.map((c) => c.id)).toEqual(expect.arrayContaining(Object.keys(x.params)));
    sim.state.nucleo.actores[PRES]!.roles = [];
    expect(todos()).toEqual([]);
  });
});

describe('población estimada diariamente',()=>{
  it('separa indigencia y pobreza, suma el total, y responde a los cambios del modelo sin mutarlo',()=>{
    const sim=crear(1);
    const inicial=sociedad(sim).poblacion!;
    const antes=serialize(sim);
    expect(inicial.grupos.reduce((a,b)=>a+b.personas,0)).toBe(inicial.total);
    expect(inicial.detalleMedios.reduce((a,b)=>a+b.personas,0)).toBe(inicial.grupos[2]!.personas);
    expect(serialize(sim)).toBe(antes);
    const e=sim.state.economia as EstadoEconomia;
    e.social.pobreza=50;e.social.indigencia=20;
    const actual=sociedad(sim).poblacion!;
    expect(actual.grupos[0]!.porcentaje).toBeCloseTo(20,5);
    expect(actual.grupos[1]!.porcentaje).toBeCloseTo(30,5);
    expect(actual.total).toBe(inicial.total);
    expect(resumir(sim).poblacion).toEqual(actual);
    expect(actual.grupos.reduce((a,b)=>a+b.personas,0)).toBe(actual.total);
    const guardada=deserialize(serialize(sim),config).sim;
    expect(sociedad(guardada).poblacion).toEqual(actual);
  });
});
