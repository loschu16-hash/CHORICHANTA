/**
 * Integration: Etapa 2 systems with the real content and the asuncion_2027 scenario.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  bancasDe, conAcuerdo, deserialize, fromYMD, opinion, serialize, ServicioProvincias, Simulation, sistemasDelJuego, valorMotivo,
  type EstadoActores, type EstadoCongreso, type EstadoExterior, type EstadoPartidos, type EstadoPoblacion,
  type EstadoProvincias, type Scenario, type SimulationConfig, type SystemDef,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';

let config: SimulationConfig;
const crear = (semilla?: string) => Simulation.create(config, { escenario: 'asuncion_2027', ...(semilla ? { semilla } : {}) });

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: carga.bundle, hashContenido: carga.hash };
});

describe('jurisdicciones (datos reales verificados)', () => {
  it('24 jurisdicciones, población del Censo 2022 y 257 diputados', () => {
    const prov = crear().service<ServicioProvincias>('provincias');
    expect(prov.ids()).toHaveLength(24);
    expect(prov.todas().reduce((s, j) => s + j.poblacion, 0)).toBe(45_892_285);
    expect(prov.todas().reduce((s, j) => s + j.diputados_nacionales, 0)).toBe(257);
  });

  it('renovación por mitades (130 en 2027, 127 en 2029) y Senado por tercios', () => {
    const prov = crear().service<ServicioProvincias>('provincias');
    const suma = (anio: number) => prov.ids().reduce((s, id) => s + prov.diputadosQueRenueva(id, anio), 0);
    expect(suma(2027)).toBe(130);
    expect(suma(2029)).toBe(127);
    expect(prov.ids().filter((id) => prov.eligeSenadores(id, 2029)).sort()).toEqual(
      ['buenos_aires', 'formosa', 'jujuy', 'la_rioja', 'misiones', 'san_juan', 'san_luis', 'santa_cruz'],
    );
  });
});

describe('Congreso al 10/12/2027', () => {
  it('257 diputados y 72 senadores, con la cantidad correcta por distrito', () => {
    const sim = crear();
    const c = sim.state.congreso as EstadoCongreso;
    const prov = sim.service<ServicioProvincias>('provincias');
    expect(bancasDe(c, 'diputados')).toHaveLength(257);
    expect(bancasDe(c, 'senado')).toHaveLength(72);
    for (const j of prov.todas()) {
      expect(bancasDe(c, 'diputados').filter((b) => b.distrito === j.id)).toHaveLength(j.diputados_nacionales);
      expect(bancasDe(c, 'senado').filter((b) => b.distrito === j.id)).toHaveLength(3);
    }
    const inicio = fromYMD(2027, 12, 10);
    for (const b of Object.values(c.bancas)) {
      expect(b.inicio).toBeLessThanOrEqual(inicio);
      expect(b.fin).toBeGreaterThan(inicio);
    }
    expect(bancasDe(c, 'diputados').filter((b) => b.eleccion === 2025)).toHaveLength(127);
    expect(bancasDe(c, 'diputados').filter((b) => b.eleccion === 2027)).toHaveLength(130);
    for (const anio of [2023, 2025, 2027]) expect(bancasDe(c, 'senado').filter((b) => b.eleccion === anio)).toHaveLength(24);
  });

  it('cada senador por distrito: 2 de un partido y 1 de otro', () => {
    const c = crear().state.congreso as EstadoCongreso;
    const grupos = new Map<string, string[]>();
    for (const b of bancasDe(c, 'senado')) grupos.set(`${b.distrito}-${b.eleccion}`, [...(grupos.get(`${b.distrito}-${b.eleccion}`) ?? []), b.partido]);
    for (const partidos of grupos.values()) {
      expect(partidos).toHaveLength(3);
      expect(new Set(partidos).size).toBe(2);
    }
  });

  it('los 20 legisladores clave ocupan bancas de su partido y distrito', () => {
    const sim = crear();
    const c = sim.state.congreso as EstadoCongreso;
    const p = (sim.state.actores as EstadoActores).personajes;
    const titulares = Object.values(c.bancas).filter((b) => b.titular);
    expect(titulares).toHaveLength(20);
    for (const b of titulares) {
      const per = p[b.titular as string]!;
      expect(per.partido).toBe(b.partido);
      expect(per.cargos).toContain(`${b.camara === 'diputados' ? 'diputado' : 'senador'}:${b.distrito}`);
    }
  });

  it('el resumen coincide con las bancas', () => {
    const c = crear().state.congreso as EstadoCongreso;
    expect(c.oficialismo).toEqual(['arc', 'cre']);
    const ofiDip = bancasDe(c, 'diputados').filter((b) => c.oficialismo.includes(b.bloque)).length;
    expect(c.resumen.diputados.oficialismo).toBe(ofiDip);
    expect(c.resumen.diputados.total).toBe(257);
  });
});

describe('personajes, partidos y provincias', () => {
  it('el jugador controla al presidente; el resto es IA', () => {
    const sim = crear();
    expect(sim.playerActors().map((a) => a.id)).toEqual(['martin_echeverry']);
    expect(Object.values(sim.state.nucleo.actores).filter((a) => a.controlador === 'ia')).toHaveLength(77);
    expect(sim.state.nucleo.actores.adriana_malvido?.roles).toEqual(['senador:buenos_aires']);
    expect(sim.state.nucleo.actores.gustavo_ledesma?.roles).toContain('lider:mnp');
  });

  it('la UCR arranca partida: una mitad gobierna, con acuerdo con La Libertad Avanza, y la otra se opone (D-093)', () => {
    const sim = crear();
    const c = sim.state.congreso as EstadoCongreso;
    for (const camara of ['diputados', 'senado'] as const) {
      const r = c.resumen[camara];
      expect(Math.abs(r.arc! - r.arc_boinas!)).toBeLessThanOrEqual(1);
      expect(r.oficialismo).toBe(r.arc! + (r.cre ?? 0));
    }
    expect([c.bloques.arc!.interbloque, c.bloques.arc_boinas!.interbloque]).toEqual([c.bloques.fl!.interbloque, null]);
    expect(c.bloques.mnp_orga!.nombre).toBe('Bloque Unión por la Patria');
    expect(Object.values(c.bancas).find((b) => b.titular === 'norma_alcaraz')!.bloque).toBe('arc_boinas');
    expect(conAcuerdo(sim.state, c.bloques.fl!, 'martin_echeverry')).toBe(true);
    for (const b of ['arc_boinas', 'mnp', 'mnp_orga', 'mpf']) expect(conAcuerdo(sim.state, c.bloques[b]!, 'martin_echeverry'), b).toBe(false);
    expect(conAcuerdo(sim.state, c.bloques.fl!, 'adriana_malvido')).toBe(false);
  });

  it('después de renovar el Congreso, cada mitad conserva su parte', () => {
    const sim = crear('p1');
    sim.advance(fromYMD(2029, 12, 11) - sim.today, { detenerEnDecision: false });
    const c = sim.state.congreso as EstadoCongreso;
    const p = (sim.state.partidos as EstadoPartidos).partidos;
    for (const [partido, faccion] of [['arc', 'arc_boinas'], ['mnp', 'mnp_orga']] as const) {
      if (!c.bloques[faccion]) continue; // it may have come back
      const suyas = Object.values(c.bancas).filter((b) => b.camara === 'diputados' && b.partido === partido);
      const parte = suyas.filter((b) => b.bloque === faccion).length / suyas.length;
      expect(Math.abs(parte - p[partido]!.facciones[faccion]!.peso), faccion).toBeLessThan(0.12);
    }
    expect(c.bloques.mnp_orga ?? c.bloques.arc_boinas).toBeDefined();
  }, 30_000);

  it('una partida guardada antes toma los nombres nuevos', () => {
    const vieja = JSON.parse(serialize(crear()));
    const v = vieja.versiones ?? vieja.sistemas ?? vieja.cabecera?.sistemas;
    v.partidos = 2;
    v.congreso -= 1;
    const estado = vieja.estado ?? vieja.state;
    estado.partidos.partidos.fl.nombre = 'Fuerza Libertaria';
    estado.partidos.partidos.mnp.facciones.mnp_orga.nombre = 'La Orga';
    estado.congreso.bloques.fl.nombre = 'Bloque Fuerza Libertaria';
    const { sim } = deserialize(JSON.stringify(vieja), config);
    const p = (sim.state.partidos as EstadoPartidos).partidos;
    expect([p.fl!.nombre, p.mnp!.facciones.mnp_orga!.nombre, p.mpf!.nombre]).toEqual(['La Libertad Avanza', 'Unión por la Patria', 'Movimiento Patagónico Federal']);
    expect((sim.state.congreso as EstadoCongreso).bloques.fl!.nombre).toBe('Bloque La Libertad Avanza');
  });

  it('los partidos nacionales llevan los nombres elegidos', () => {
    const p = (crear().state.partidos as EstadoPartidos).partidos;
    expect(['fl', 'arc', 'mnp', 'iut'].map((id) => p[id]!.nombre)).toEqual(['La Libertad Avanza', 'Unión Cívica Radical', 'Peronismo', 'Troskos']);
  });

  it('cada jurisdicción tiene su gobierno y el alineamiento fijado o calculado', () => {
    const sim = crear();
    const pr = (sim.state.provincias as EstadoProvincias).jurisdicciones;
    expect(Object.values(pr).every((g) => g.gobernador && g.partido)).toBe(true);
    expect(pr.buenos_aires?.alineamiento).toBe(-35); // fijado en el escenario
    expect(pr.santa_fe?.alineamiento).toBe(60); // mismo partido que el presidente
    expect(pr.chubut?.alineamiento).toBeGreaterThan(-30); // calculado por afinidad
  });

  it('la opinión combina ideología, partido y motivos que se desvanecen', () => {
    const sim = crear();
    const a = sim.state.actores as EstadoActores;
    const coal = (x: string) => (sim.state.partidos as EstadoPartidos).partidos[x]?.coalicion ?? null;
    const hoy = sim.today + 1;
    expect(opinion(a, 'silvina_bianchi', 'martin_echeverry', hoy, coal)).toBeGreaterThan(opinion(a, 'adriana_malvido', 'martin_echeverry', hoy, coal));
    expect(opinion(a, 'matias_olmedo', 'martin_echeverry', hoy, coal)).toBeLessThan(0);
    expect(valorMotivo({ id: 'm', texto: 't', valor: 40, desde: 100, vence: 200 }, 150)).toBe(20);
    expect(valorMotivo({ id: 'm', texto: 't', valor: 40, desde: 100, vence: 200 }, 250)).toBe(0);
  });

  it('el efecto "relacion" deja un motivo, un hecho histórico, y la memoria lo olvida al vencer', () => {
    const sim = crear();
    sim.advance(1);
    sim.inyectar([{ op: 'relacion', de: 'gustavo_ledesma', hacia: 'martin_echeverry', valor: -40, texto: 'Le negó fondos para inundaciones', dias: 30 }], { tipo: 'escenario', id: 'test' });
    const motivo = () =>
      ((sim.state.actores as EstadoActores).personajes.gustavo_ledesma!.relaciones.martin_echeverry ?? []).filter(
        (m) => m.texto === 'Le negó fondos para inundaciones',
      );
    expect(motivo()).toHaveLength(1);
    expect(sim.history.last({ tipo: 'relacion', actor: 'gustavo_ledesma' })?.etiquetas).toEqual(['agravio']);
    sim.advance(40, { detenerEnDecision: false });
    expect(motivo()).toHaveLength(0);
    expect(() =>
      sim.inyectar([{ op: 'relacion', de: 'nadie', hacia: 'martin_echeverry', valor: 1, texto: 'x' }], { tipo: 'escenario', id: 'test' }),
    ).toThrow(/personaje inexistente/);
  });

  it('la creación es determinista: misma semilla, mismos personajes', () => {
    const p1 = JSON.stringify((crear('s').state.actores as EstadoActores).personajes);
    const p2 = JSON.stringify((crear('s').state.actores as EstadoActores).personajes);
    const p3 = JSON.stringify((crear('otra').state.actores as EstadoActores).personajes);
    expect(p1).toBe(p2);
    expect(p1).not.toBe(p3);
  });
});

describe('exterior y población', () => {
  it('18 países y organismos con conducción y relación', () => {
    const ex = (crear().state.exterior as EstadoExterior).entidades;
    expect(Object.keys(ex)).toHaveLength(18);
    expect(ex.reino_unido?.relacion).toBeLessThan(0);
  });

  it('los estratos suman exactamente la población censal de cada jurisdicción', () => {
    const sim = crear();
    const pob = sim.state.poblacion as EstadoPoblacion;
    const prov = sim.service<ServicioProvincias>('provincias');
    for (const j of prov.todas()) {
      const suma = Object.values(pob.jurisdicciones[j.id]!.estratos).reduce((s, e) => s + e.personas, 0);
      expect(suma).toBe(j.poblacion);
    }
  });
});

describe('revisión de la Etapa 2: datos mal escritos fallan en vez de pasar en silencio', () => {
  const variante = (cambiar: (datos: Record<string, any>) => void): Scenario => {
    const base = (config.contenido['nucleo.escenarios'] as Scenario[])[0]!;
    const copia = JSON.parse(JSON.stringify(base)) as Scenario;
    cambiar(copia.datos as Record<string, any>);
    return { ...copia, id: 'variante' };
  };

  it('una clave de votos que no es distrito ni región', () => {
    const esc = variante((d) => {
      d.congreso.elecciones[2].votos.cordova = d.congreso.elecciones[2].votos.cordoba;
    });
    expect(() => Simulation.create(config, { escenario: esc })).toThrow(/"cordova" no es un distrito ni una región/);
  });

  it('una elección repetida', () => {
    const esc = variante((d) => d.congreso.elecciones.push(d.congreso.elecciones[0]));
    expect(() => Simulation.create(config, { escenario: esc })).toThrow(/figura dos veces/);
  });

  it('una región inexistente en los ajustes de población', () => {
    const esc = variante((d) => {
      d.poblacion.ajustes_region.patagonya = { indigencia: 0 };
    });
    expect(() => Simulation.create(config, { escenario: esc })).toThrow(/no es una región del juego/);
  });

  it('un partido provincial que nombra una provincia inexistente', () => {
    const esc = variante((d) => d.partidos.partidos.find((p: { id: string }) => p.id === 'mpf').provincias.push('atlantida'));
    expect(() => Simulation.create(config, { escenario: esc })).toThrow(/jurisdicción inexistente: "atlantida"/);
  });
});

describe('guardado con todos los sistemas', () => {
  it('un sistema nuevo que no estaba en la partida guardada también aporta sus actores', () => {
    const vieja = crear('x');
    vieja.advance(5);
    const conMedios: SystemDef<{ ok: boolean }> = {
      id: 'medios_prueba',
      version: 1,
      estadoInicial: () => ({ ok: true }),
      actoresIniciales: () => [{ id: 'periodista_prueba', nombre: 'Periodista', tipo: 'persona', roles: ['periodista'], controlador: 'ia' }],
    };
    const { sim } = deserialize(serialize(vieja), { ...config, sistemas: [...sistemasDelJuego(), conMedios] });
    expect(sim.state.nucleo.actores.periodista_prueba?.roles).toEqual(['periodista']);
  });

  it('guardar y seguir = no guardar (60 + 60 días, con la IA pensando)', () => {
    const continua = crear('eq');
    continua.advance(120, { detenerEnDecision: false });
    const parcial = crear('eq');
    parcial.advance(60, { detenerEnDecision: false });
    const { sim, advertencias } = deserialize(serialize(parcial), config);
    expect(advertencias).toEqual([]);
    sim.advance(60, { detenerEnDecision: false });
    expect(JSON.stringify(sim.state)).toBe(JSON.stringify(continua.state));
  });
});
