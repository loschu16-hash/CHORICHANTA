/** Etapa 10C: Congress on the screen (D-078). */
import { beforeAll, describe, expect, it } from 'vitest';
import { poroteo, serialize, Simulation, sistemasDelJuego, type ContentBundle, type EstadoCongreso } from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { congreso, proyecto, type Cuenta } from '../src';

const PRES = 'martin_echeverry';
let contenido: ContentBundle;
beforeAll(async () => {
  contenido = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
});
const crear = (dias: number, ia = false) => {
  const sim = Simulation.create({ sistemas: sistemasDelJuego(), contenido }, { escenario: 'asuncion_2027', semilla: 'a1' });
  if (ia) sim.state.nucleo.actores[PRES]!.controlador = 'ia';
  sim.advance(dias, { detenerEnDecision: false });
  return sim;
};
const est = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const total = (c: Cuenta) => c.si + c.no + c.duda + c.ausente + c.preside;

describe('cámaras', () => {
  it('sienta a todos, cada bloque junto, de izquierda a derecha', () => {
    const c = congreso(crear(10));
    expect([c.camaras.diputados.total, c.camaras.diputados.quorum]).toEqual([257, 129]);
    expect([c.camaras.senado.total, c.camaras.senado.quorum]).toEqual([72, 37]);
    for (const s of Object.values(c.camaras)) {
      expect(s.bloques.reduce((n, b) => n + b.bancas, 0)).toBe(s.total);
      const corridas = s.bancas.filter((b, i) => b.bloque !== s.bancas[i - 1]?.bloque).map((b) => b.bloque);
      expect(corridas).toEqual(s.bloques.map((b) => b.id));
      expect(s.bloques.at(-1)!.sigla).toBe('LLA');
    }
    expect(c.camaras.diputados.oficialismo).toBe(est(crear(10)).resumen.diputados.oficialismo);
    // The UCR is one bloc to the eye, with its vote divided (D-095).
    const ucr = c.camaras.diputados.bloques.find((b) => b.id === 'arc')!;
    expect(c.camaras.diputados.bloques.some((b) => b.id === 'arc_boinas')).toBe(false);
    expect(Math.abs(ucr.enContra - ucr.bancas / 2)).toBeLessThanOrEqual(1);
    expect(ucr.oficialista).toBe(true);
    expect(c.sesiones).toMatch(/receso/);
    expect(congreso(crear(100)).sesiones).toMatch(/ordinarias/);
  });
});

describe('poroteo', () => {
  it('cuenta cada banca una vez, no cambia la partida y respeta lo anunciado', () => {
    const sim = crear(120, true);
    const p = Object.values(est(sim).proyectos).find((x) => x.tipo === 'ley' && x.etapa === 'comision' && x.camara === 'diputados')!;
    const antes = serialize(sim);
    const d = proyecto(sim, p.id);
    expect(total(d.poroteo.diputados!.cuenta)).toBe(257);
    expect(total(d.poroteo.senado!.cuenta)).toBe(72);
    expect(d.poroteo.diputados!.cuenta.preside).toBeLessThanOrEqual(1);
    expect(serialize(sim)).toBe(antes);
    const banca = Object.values(est(sim).bancas).find((b) => b.camara === 'diputados' && b.titular && d.poroteo.diputados!.bancas[b.id] !== 'preside')!;
    p.votosAnunciados[banca.titular!] = 'si';
    expect(poroteo(sim.contexto, p, 'diputados')[banca.id]).toBe('si');
    p.votosAnunciados[banca.titular!] = 'no';
    expect(poroteo(sim.contexto, p, 'diputados')[banca.id]).toBe('no');
  });

  it('un gobernador comprometido suma a los suyos', () => {
    const sim = crear(120, true);
    const p = Object.values(est(sim).proyectos).find((x) => x.tipo === 'ley' && x.etapa === 'comision' && x.autor !== PRES)!;
    const g = Object.values(sim.state.nucleo.actores).find((a) => a.roles.includes('gobernador:buenos_aires'))!.id;
    delete p.compromisos[g];
    const antes = proyecto(sim, p.id).poroteo.diputados!.cuenta.si;
    p.compromisos[g] = 'buenos_aires';
    const despues = proyecto(sim, p.id);
    expect(despues.poroteo.diputados!.cuenta.si).toBeGreaterThanOrEqual(antes);
    expect(despues.compromisos.join()).toMatch(/Gustavo Ledesma \(Buenos Aires\)/);
  });

  it('se parece al resultado: acierta la mayoría de las votaciones del recinto', () => {
    let aciertos = 0;
    let n = 0;
    for (const semilla of ['a1', 'b2', 'c3']) {
      const sim = Simulation.create({ sistemas: sistemasDelJuego(), contenido }, { escenario: 'asuncion_2027', semilla });
      sim.state.nucleo.actores[PRES]!.controlador = 'ia';
      for (let i = 0; i < 700; i++) {
        const previas = new Map<string, boolean>();
        for (const p of Object.values(est(sim).proyectos)) {
          if (p.etapa !== 'orden_del_dia' || p.insistencia || p.redaccion || p.mayoria !== 'simple') continue;
          const l = Object.values(poroteo(sim.contexto, p, p.camara));
          previas.set(p.id, l.filter((x) => x === 'si').length > l.filter((x) => x === 'no').length);
        }
        sim.step();
        for (const [id, sale] of previas) {
          const v = est(sim).proyectos[id]?.votaciones.at(-1);
          if (v?.dia !== sim.today || v.instancia !== 'recinto' || !v.quorum) continue;
          n++;
          if (v.aprobado === sale) aciertos++;
        }
      }
    }
    expect(n).toBeGreaterThan(10);
    expect(aciertos / n).toBeGreaterThan(0.7);
  });
});

describe('proyectos', () => {
  it('todos los de un mandato se pueden abrir, y las cuentas cierran', () => {
    const sim = crear(1, true);
    let dibujadas = 0;
    for (let tramo = 0; tramo < 8; tramo++) {
      sim.advance(182, { detenerEnDecision: false });
      const c = congreso(sim);
      for (const x of c.proyectos) expect(`${x.titulo} ${x.situacion} ${x.autor} ${x.clase}`).not.toMatch(/undefined|null|NaN/);
      for (const id of Object.keys(est(sim).proyectos)) {
        const d = proyecto(sim, id);
        for (const v of d.votaciones) {
          expect(v.resultado).not.toMatch(/undefined|NaN/);
          if (!v.recinto) continue;
          dibujadas++;
          const lados = Object.values(v.bancas);
          expect(lados.length).toBe(c.camaras[v.camara].total);
          // A tie is broken by whoever presides, who adds a vote without a seat in the count.
          expect(Math.abs(lados.filter((l) => l === 'si').length - v.cuenta.si)).toBeLessThanOrEqual(1);
          expect(lados.filter((l) => l === 'duda').length).toBe(v.cuenta.duda);
        }
      }
    }
    expect(dibujadas).toBeGreaterThan(20);
  });

  it('ofrece al presidente lo que corresponde a cada etapa', () => {
    const sim = crear(100);
    const p = Object.values(est(sim).proyectos).find((x) => x.tipo === 'ley')!;
    const puede = () => proyecto(sim, p.id).puede.map((x) => x.accion);
    p.etapa = 'comision';
    expect(puede()).toEqual(['ejecutivo.pedir_apoyo']);
    p.etapa = 'sancionado';
    expect(puede()).toEqual(['congreso.promulgar', 'congreso.vetar']);
    expect(congreso(sim).proyectos.find((x) => x.id === p.id)!.grupo).toBe('firma');
    p.vetado = true;
    expect(puede()).toEqual(['congreso.promulgar']);
    sim.state.nucleo.actores[PRES]!.roles = [];
    expect(puede()).toEqual([]);
    expect(() => proyecto(sim, 'no_existe')).toThrow(/inexistente/);
  });

  it('en el receso ofrece convocar a extraordinarias', () => {
    const sim = crear(30);
    const p = Object.values(est(sim).proyectos).find((x) => x.tipo === 'ley' && x.etapa === 'comision')!;
    const d = proyecto(sim, p.id);
    expect(d.situacion).toMatch(/vuelva a sesionar/);
    expect(d.puede.find((x) => x.accion === 'congreso.convocar_extraordinarias')!.params).toEqual({ proyectos: [p.id] });
  });
});
