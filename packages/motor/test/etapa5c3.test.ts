/**
 * Etapa 5C3: omnibus bills, changes by the committees and the return to the
 * chamber of origin (CN art. 81), and the partial veto (CN arts. 80, 83 and
 * 100 inc. 13). Each rule has its allowed and its forbidden case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  afinidadTexto, deserialize, parseISO, serialize, Simulation, sistemasDelJuego,
  type CalibracionCongreso, type ContentBundle, type EstadoCongreso, type EstadoEjecutivo, type EstadoFiscal, type EstadoSectores, type Parte, type Proyecto,
  type SimulationConfig,
} from '../src';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { conPartidosUnidos } from './unidos';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { aFormato5C2 } from './formato-5c2';
import { sinIniciativa } from './sin-iniciativa';

let bundle: ContentBundle;
let config: SimulationConfig;
const PRES = 'martin_echeverry';
const GANANCIAS = { accion: 'fiscal.ley_tributaria', params: { tributo: 'ganancias', variacion: -20 } };
const EXPROPIAR = { accion: 'sectores.expropiar', params: { empresa: 'petrolera_austral', instrumento: 'ley' } };
const RETENCIONES = { accion: 'fiscal.fijar_retenciones', params: { alicuota: 1, instrumento: 'ley' } };

beforeAll(async () => {
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(carga.problemas).toEqual([]);
  bundle = conPartidosUnidos(sinIniciativa(carga.bundle));
  config = { sistemas: sistemasDelJuego(), contenido: bundle };
});

const irA = (sim: Simulation, iso: string) => sim.advance(parseISO(iso) - sim.today, { detenerEnDecision: false });
const cong = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const ultimo = (sim: Simulation): Proyecto => Object.values(cong(sim).proyectos).at(-1)!;
const ganancias = (sim: Simulation) => (sim.state.fiscal as EstadoFiscal).base.recaudacion.ganancias!;
const motivos = (sim: Simulation, accion: string, p: unknown) => {
  const r = sim.preview(PRES, accion, p);
  return r.estado === 'disponible' ? [] : r.motivos;
};
const conVoto = (voto: Partial<CalibracionCongreso['voto']>): SimulationConfig => {
  const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
  Object.assign(cal.voto, voto);
  return { ...config, contenido: { ...bundle, 'congreso.calibracion': cal } };
};
/** In March 2028, in ordinary sessions. */
const enSesiones = (cfg = config) => {
  const sim = Simulation.create(cfg, { escenario: 'asuncion_2027', semilla: 'a1' });
  irA(sim, '2028-03-02');
  return sim;
};
const sancionar = (sim: Simulation, p: Proyecto) => {
  p.etapa = 'sancionado';
  p.plazoPromulgacion = sim.today + 14;
};

describe('ley ómnibus', () => {
  it('permitido: varias medidas en un proyecto, que entra por Diputados si una lo exige (CN-052); promulgada, rigen todas con una sola ley', () => {
    const sim = enSesiones();
    const antes = ganancias(sim);
    expect(sim.act(PRES, 'congreso.presentar_omnibus', { partes: [EXPROPIAR, GANANCIAS] }).estado).toBe('ejecutada');
    const p = ultimo(sim);
    expect(p.partes.map((x) => x.clave)).toEqual(['sectores.expropiar:petrolera_austral', 'fiscal.tributo:ganancias:baja']);
    expect(p.origen).toBe('diputados');
    // A measure already inside a bill cannot be presented again on its own.
    expect(motivos(sim, EXPROPIAR.accion, EXPROPIAR.params).join(' ')).toMatch(/en trámite/);
    const proxima = cong(sim).proximaLey;
    sancionar(sim, p);
    sim.act(PRES, 'congreso.promulgar', { proyecto: p.id });
    expect(ganancias(sim)).toBeCloseTo(antes * 0.8, 6);
    expect((sim.state.sectores as EstadoSectores).empresas.petrolera_austral!.estatizada).toBe(sim.today);
    expect(cong(sim).proximaLey).toBe(proxima + 1);
  });

  it('prohibido: medidas por decreto, repetidas, el presupuesto u otra ómnibus', () => {
    const sim = enSesiones();
    const con = (otra: unknown) => motivos(sim, 'congreso.presentar_omnibus', { partes: [GANANCIAS, otra] }).join(' ');
    expect(con({ accion: 'sectores.expropiar', params: { empresa: 'petrolera_austral', instrumento: 'decreto' } })).toMatch(/solo entran medidas que se envían por ley/);
    expect(con(GANANCIAS)).toMatch(/repetidas/);
    expect(con({ accion: 'congreso.presentar_omnibus', params: { partes: [] } })).toMatch(/No se puede incluir/);
    expect(con({ accion: 'presupuesto.presentar_proyecto', params: { inflacion_proyectada: 20, autorizacion_deuda_usd: 7000 } })).not.toBe('');
  });
});

describe('repetición en el año (CN-081)', () => {
  it('prohibido: la misma ómnibus rechazada; permitido: una de sus medidas sola; prohibido: meter en una ómnibus lo rechazado solo', () => {
    const sim = enSesiones();
    const rechazar = () => Object.assign(ultimo(sim), { etapa: 'desechado', desechadoEn: 2028 });
    sim.act(PRES, 'congreso.presentar_omnibus', { partes: [EXPROPIAR, GANANCIAS] });
    rechazar();
    expect(motivos(sim, 'congreso.presentar_omnibus', { partes: [GANANCIAS, EXPROPIAR] }).join(' ')).toMatch(/CN-081/);
    expect(sim.act(PRES, EXPROPIAR.accion, EXPROPIAR.params).estado).toBe('ejecutada');
    rechazar();
    expect(motivos(sim, 'congreso.presentar_omnibus', { partes: [RETENCIONES, EXPROPIAR] }).join(' ')).toMatch(/CN-081/);
  });
});

describe('proyectos parecidos de distintos autores', () => {
  it('permitido: el presidente presenta una medida que ya propuso un legislador; prohibido: repetir la propia mientras está en trámite', () => {
    const sim = enSesiones();
    expect(sim.act('carlos_vitale', EXPROPIAR.accion, EXPROPIAR.params).estado).toBe('ejecutada');
    expect(sim.act(PRES, EXPROPIAR.accion, EXPROPIAR.params).estado).toBe('ejecutada');
    expect(motivos(sim, EXPROPIAR.accion, EXPROPIAR.params).join(' ')).toMatch(/en trámite/);
    // If both become law, the second one finds the company already taken over and has no effect.
    for (const p of Object.values(cong(sim).proyectos)) {
      sancionar(sim, p);
      sim.act(PRES, 'congreso.promulgar', { proyecto: p.id });
    }
    expect(sim.history.count({ tipo: 'expropiacion' })).toBe(1);
    expect(sim.history.count({ tipo: 'ley_sin_efecto' })).toBe(1);
  });

  it('una suba rechazada no impide proponer una baja del mismo impuesto en el año (CN-081)', () => {
    const sim = enSesiones();
    sim.act(PRES, GANANCIAS.accion, { tributo: 'ganancias', variacion: 15 });
    Object.assign(ultimo(sim), { etapa: 'desechado', desechadoEn: 2028 });
    expect(motivos(sim, GANANCIAS.accion, { tributo: 'ganancias', variacion: 10 }).join(' ')).toMatch(/CN-081/);
    expect(motivos(sim, GANANCIAS.accion, GANANCIAS.params)).toEqual([]);
  });
});

describe('enmiendas (CN-081)', () => {
  const neutra = { economia: 0, social: 0, institucional: 0, federal: 0, internacional: 0 };

  it('una medida moderada pesa menos ideológicamente, a favor y en contra', () => {
    const parte = { orientacion: { economia: 60 }, intensidad: 1 } as Parte;
    const mitad = { ...parte, intensidad: 0.5 };
    for (const economia of [60, -60]) {
      const i = { ...neutra, economia };
      expect(afinidadTexto(i, [mitad])).toBeCloseTo(afinidadTexto(i, [parte]) / 2, 10);
    }
  });

  it('la comisión saca de una ley ómnibus la medida que rechaza la mayoría de la Cámara y deja la otra', () => {
    // Pure ideology: in this Congress, cutting taxes has more seats in favour than expropriating, or the reverse.
    const sim = enSesiones(conVoto({ ideologia: 1, autor: 0, oficialismo: 0, gobernador: 0, dispersion: 0, umbral_quorum: -10 }));
    sim.act(PRES, 'congreso.presentar_omnibus', { partes: [EXPROPIAR, GANANCIAS] });
    const p = ultimo(sim);
    irA(sim, '2028-03-20');
    expect(p.votaciones.map((v) => [v.instancia, v.aprobado, v.enmendado ?? false])).toEqual([['comision', false, false], ['comision', true, true]]);
    expect(p.partes).toHaveLength(1);
    // The chamber of origin amends its own text: nothing has to come back.
    expect(p.original).toBeNull();
    expect(sim.history.count({ tipo: 'dictamen_con_modificaciones' })).toBe(1);
  });

  /** A bill that the Senate (revising chamber) approved with changes, back in Diputados. */
  const vueltaAOrigen = (redaccion: 'absoluta_presentes' | 'dos_tercios', voto: Partial<CalibracionCongreso['voto']>) => {
    const sim = enSesiones(conVoto({ dispersion: 0, ausentismo: 0, ...voto }));
    sim.act(PRES, 'fiscal.ley_tributaria', GANANCIAS.params);
    const p = ultimo(sim);
    p.original = p.partes;
    p.partes = [{ ...p.partes[0]!, ...p.partes[0]!.moderada!, intensidad: 0.5, moderada: null }];
    Object.assign(p, { etapa: 'orden_del_dia', redaccion, revisar: sim.today });
    irA(sim, '2028-03-09');
    return { sim, p, v: p.votaciones.at(-1)! };
  };

  it('origen no puede desechar el proyecto: insiste en su texto o acepta los cambios, y queda sancionado', () => {
    // Blocs that prefer the original when they share the cut, the changes when they do not.
    const insiste = vueltaAOrigen('absoluta_presentes', { ideologia: 5, oficialismo: 5, umbral_quorum: -10 });
    const acepta = vueltaAOrigen('absoluta_presentes', { ideologia: -5, oficialismo: 0, umbral_quorum: -10 });
    for (const { p, v } of [insiste, acepta]) {
      expect(v.instancia).toBe('redaccion');
      expect(v.requerido).toBe(Math.floor((v.si + v.no + v.abstenciones) / 2) + 1);
      expect(p).toMatchObject({ etapa: 'sancionado', original: null, redaccion: null });
    }
    expect(insiste.v.aprobado).not.toBe(acepta.v.aprobado);
    for (const { p, v } of [insiste, acepta]) expect((p.partes[0]!.params as { variacion: number }).variacion).toBe(v.aprobado ? -20 : -10);
  });

  it('si la revisora cambió por dos tercios, la mayoría absoluta de origen no alcanza para insistir', () => {
    const { p, v } = vueltaAOrigen('dos_tercios', { ideologia: 5, oficialismo: 5, umbral_quorum: -10 });
    const simple = vueltaAOrigen('absoluta_presentes', { ideologia: 5, oficialismo: 5, umbral_quorum: -10 });
    // Same votes, different majority needed.
    expect([v.si, v.no]).toEqual([simple.v.si, simple.v.no]);
    expect([simple.v.aprobado, v.aprobado]).toEqual([true, false]);
    expect([simple.p.etapa, p.etapa]).toEqual(['sancionado', 'sancionado']);
    expect([simple.p, p].map((x) => (x.partes[0]!.params as { variacion: number }).variacion)).toEqual([-20, -10]);
  });

  it('el proyecto que la revisora aprueba con cambios vuelve a origen en lugar de ir al Ejecutivo', () => {
    const sim = enSesiones(conVoto({ ideologia: 0, autor: 0, oficialismo: 0, gobernador: 0, compromiso: 5, dispersion: 0, umbral_quorum: -10 }));
    sim.act(PRES, 'fiscal.ley_tributaria', GANANCIAS.params);
    const p = ultimo(sim);
    p.original = p.partes;
    p.partes = [{ ...p.partes[0]!, ...p.partes[0]!.moderada!, intensidad: 0.5, moderada: null }];
    Object.assign(p, { camara: 'senado', etapa: 'orden_del_dia', revisar: sim.today });
    // Every governor commits: their senators carry the vote.
    for (const a of Object.values(sim.state.nucleo.actores)) {
      const g = a.roles.find((r) => r.startsWith('gobernador:'));
      if (g) p.compromisos[a.id] = g.slice('gobernador:'.length);
    }
    irA(sim, '2028-03-10');
    const v = p.votaciones.at(-1)!;
    expect(v).toMatchObject({ camara: 'senado', aprobado: true });
    expect(p).toMatchObject({ camara: 'diputados', etapa: 'orden_del_dia', plazoPromulgacion: null });
    expect(p.redaccion).toBe(3 * v.si >= 2 * (v.si + v.no + v.abstenciones) ? 'dos_tercios' : 'absoluta_presentes');
    expect(motivos(sim, 'ejecutivo.pedir_apoyo', { proyecto: p.id, a: 'gustavo_ledesma' }).join(' ')).toMatch(/CN-081/);
  });
});

describe('veto parcial (CN-080)', () => {
  const omnibusSancionada = () => {
    const sim = enSesiones();
    sim.act(PRES, 'congreso.presentar_omnibus', { partes: [EXPROPIAR, GANANCIAS, RETENCIONES] });
    sancionar(sim, ultimo(sim));
    return { sim, p: ultimo(sim) };
  };

  it('permitido: promulga el resto, la parte observada vuelve para la insistencia y el decreto va a la Bicameral', () => {
    const { sim, p } = omnibusSancionada();
    const antes = ganancias(sim);
    expect(sim.act(PRES, 'ejecutivo.vetar_parcial', { proyecto: p.id, observadas: ['sectores.expropiar:petrolera_austral'] }).estado).toBe('ejecutada');
    expect(p).toMatchObject({ etapa: 'promulgado' });
    expect(ganancias(sim)).toBeCloseTo(antes * 0.8, 6);
    expect((sim.state.fiscal as EstadoFiscal).politica.retenciones).toBe(1);
    expect((sim.state.sectores as EstadoSectores).empresas.petrolera_austral!.estatizada).toBeNull();
    const vetado = cong(sim).proyectos[`${p.id}-V`]!;
    expect(vetado).toMatchObject({ etapa: 'orden_del_dia', vetado: true, insistencia: true, camara: 'diputados' });
    expect(vetado.partes.map((x) => x.clave)).toEqual(['sectores.expropiar:petrolera_austral']);
    const norma = (sim.state.ejecutivo as EstadoEjecutivo).normas.at(-1)!;
    expect(cong(sim).proyectos[`CB-${norma.id}`]?.control?.medida).toBe('ejecutivo.vetar_parcial');
    // CN art. 100 inc. 13: the Chief of Cabinet and every minister countersign.
    expect(norma.refrendos.length).toBe(1 + Object.keys((sim.state.ejecutivo as EstadoEjecutivo).ministerios).length);
    irA(sim, '2028-04-30');
    expect(vetado.votaciones[0]?.instancia).toBe('insistencia');
  });

  it('prohibido: en una ley de una sola medida, observar todo, o algo que la ley no tiene', () => {
    const { sim, p } = omnibusSancionada();
    const con = (observadas: string[], proyecto = p.id) => motivos(sim, 'ejecutivo.vetar_parcial', { proyecto, observadas }).join(' ');
    expect(con(p.partes.map((x) => x.clave))).toMatch(/veto total/);
    expect(con(['no_existe'])).toMatch(/no tiene estas partes/);
    sim.act(PRES, 'fiscal.ley_tributaria', { tributo: 'iva', variacion: -10 });
    const simple = ultimo(sim);
    expect(con([simple.clave], simple.id)).toMatch(/no está sancionado/);
    sancionar(sim, simple);
    expect(con([simple.clave], simple.id)).toMatch(/CN-080/);
  });
});

describe('guardado', () => {
  it('guardar y seguir = no guardar, con una ómnibus vetada en parte y una ley enmendable en trámite', () => {
    const a = enSesiones();
    a.act(PRES, 'congreso.presentar_omnibus', { partes: [EXPROPIAR, GANANCIAS] });
    sancionar(a, ultimo(a));
    a.act(PRES, 'ejecutivo.vetar_parcial', { proyecto: ultimo(a).id, observadas: ['fiscal.tributo:ganancias:baja'] });
    a.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const { sim: b } = deserialize(serialize(a), config);
    irA(a, '2028-08-01');
    irA(b, '2028-08-01');
    expect(serialize(b)).toBe(serialize(a));
  });

  it('una partida de la 5C2 carga: cada proyecto pasa a tener una sola parte', () => {
    const sim = enSesiones();
    sim.act(PRES, 'fiscal.acuerdo_fmi', { monto: 10000, instrumento: 'ley' });
    const g = JSON.parse(serialize(sim));
    aFormato5C2(g);
    g.sistemas.congreso = 4;
    const { sim: cargada } = deserialize(JSON.stringify(g), config);
    expect(ultimo(cargada)).toMatchObject({ original: null, redaccion: null, partes: [{ accion: 'fiscal.acuerdo_fmi', params: { monto: 10000 }, intensidad: 1 }] });
    sancionar(cargada, ultimo(cargada));
    cargada.act(PRES, 'congreso.promulgar', { proyecto: ultimo(cargada).id });
    expect(cargada.history.count({ tipo: 'acuerdo_fmi' })).toBe(1);
  });
});
