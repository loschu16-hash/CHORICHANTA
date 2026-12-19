/** D-113: works, audits, complaints, sanctions and disqualifications; conspiracies with warnings; events of each period. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  condenadoFirme, crearPartida, deserialize, esPersonaReal, puedeSerPresidente, serialize, sistemasDelJuego,
  type DatosControl, type EstadoActores, type EstadoControl, type EstadoEjecutivo, type EstadoFiscal, type EstadoJusticia, type EstadoProvincias, type Evento, type Expediente, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { examinar, justicia } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
type Sim = ReturnType<typeof crearPartida>;
type Cambio = { e?: Partial<DatosControl['expedientes']>; c?: Partial<DatosControl['conspiracion']> };
/** The same game with some odds fixed, to look at one road at a time. */
const con = ({ e = {}, c = {} }: Cambio): SimulationConfig => {
  const d = config.contenido['control.datos'] as DatosControl;
  return { ...config, contenido: { ...config.contenido, 'control.datos': { ...d, expedientes: { ...d.expedientes, ...e }, conspiracion: { ...d.conspiracion, ...c } } } };
};
const YA = { por_anio: 12, plazos: { auditoria: [2, 2], denuncia: [2, 2], investigacion: [2, 2], resolucion: [2, 2] } } as Partial<DatosControl['expedientes']>;
const avanzar = (s: Sim, n: number) => s.advance(n, { detenerEnDecision: false });
const control = (s: Sim) => s.state.control as EstadoControl;
const per = (s: Sim) => (s.state.actores as EstadoActores).personajes;
const jus = (s: Sim) => s.state.justicia as EstadoJusticia;
const etapas = (e: Expediente) => e.pasos.map((p) => p.etapa);
/** Until the first file opens, then until it closes. */
function primero(s: Sim, cerrado = true): Expediente {
  for (let i = 0; i < 70 && control(s).expedientes.length === 0; i++) avanzar(s, 1);
  if (cerrado) avanzar(s, 10);
  return control(s).expedientes[0]!;
}

describe('expedientes', () => {
  it('una obra frenada lleva a auditoría, denuncia, investigación y un final; la plata sale del Tesoro', () => {
    const s = crearPartida(con({ e: { ...YA, verdadero: 1, condena_si_verdadero: 1, inhabilitacion: 1 } }), { semilla: 'x', historico: 'alfonsin_1983' });
    const e = primero(s);
    expect(etapas(e)).toEqual(['obra_frenada', 'auditoria', 'denuncia', 'investigacion', 'inhabilitacion']);
    expect(e.monto).toBeGreaterThan(0);
    expect(e.monto).toBeLessThan((s.state.fiscal as EstadoFiscal).gasto.capital! * 0.1);
    expect(justicia(s).expedientes[0]).toMatchObject({ abierta: false, etapa: 'Condena con inhabilitación' });
  });

  it('sin delito no hay condena: se archiva, se absuelve o se sanciona la falta de control', () => {
    const visto = new Set<string>();
    for (const [i, e] of [{ archivo_si_falso: 1 }, { archivo_si_falso: 0, sancion_al_ministro: 0 }, { archivo_si_falso: 0, sancion_al_ministro: 1 }].entries()) {
      const s = crearPartida(con({ e: { ...YA, verdadero: 0, verdadero_por_punto: 0, ...e } }), { semilla: `limpio${i}` });
      const x = primero(s);
      expect(x.verdadero).toBe(false);
      expect(x.acusado).toBeNull();
      visto.add(x.etapa);
    }
    expect([...visto].sort()).toEqual(['absolucion', 'archivo', 'sancion']);
  });

  it('a quien existió de verdad nunca se lo acusa', () => {
    for (const historico of ['menem_1989', 'videla_1976', 'roca_1880', 'milei_2023']) {
      const s = crearPartida(con({ e: { ...YA, verdadero: 1, separacion: 0 } }), { semilla: 'real', historico });
      avanzar(s, 130);
      expect(control(s).expedientes.length).toBeGreaterThan(0);
      for (const x of control(s).expedientes) {
        expect(x.acusado === null || !esPersonaReal(s.state, x.acusado)).toBe(true);
        for (const p of x.pasos) if (/denunció a|condenó a|Sanción|investiga a/.test(p.texto)) expect(p.texto).toContain(x.acusado ? per(s)[x.acusado]!.nombre : x.funcionario);
      }
    }
  });

  it('el gobernador lejano rompe; el cercano, no', () => {
    for (const [alineamiento, rompe] of [[5, 1], [95, 0]] as const) {
      const s = crearPartida(con({ e: { ...YA, verdadero: 1 } }), { semilla: 'gob' });
      const e = primero(s, false);
      avanzar(s, 3);
      const j = (s.state.provincias as EstadoProvincias).jurisdicciones[e.provincia]!;
      j.alineamiento = alineamiento;
      avanzar(s, 3);
      expect(s.history.query({ tipo: 'gobernador_rompe' })).toHaveLength(rompe);
      if (rompe) expect(j.alineamiento).toBeLessThan(alineamiento);
    }
  });

  it('lo archivado vuelve cuando gobierna otro, y solo una vez', () => {
    const s = crearPartida(con({ e: { ...YA, verdadero: 1, archivo_si_encubierto: 1, reaparece: 1, separacion: 5000 } }), { semilla: 'vuelve' });
    primero(s, false);
    control(s).expedientes[0]!.frenado = true;
    avanzar(s, 6);
    expect(control(s).expedientes[0]!.etapa).toBe('archivo');
    avanzar(s, 40);
    expect(control(s).expedientes[0]!.etapa).toBe('archivo');
    control(s).expedientes[0]!.presidente = 'otro';
    avanzar(s, 40);
    const e = control(s).expedientes[0]!;
    expect(e.reabierto).toBe(true);
    expect(etapas(e).filter((x) => x === 'denuncia')).toHaveLength(1);
    expect(e.pasos.some((p) => /Reapareció/.test(p.texto))).toBe(true);
  });

  it('guardar en el medio y seguir da lo mismo, sin repetir nada', () => {
    const c = con({ e: { ...YA, verdadero: 1 } });
    const s = crearPartida(c, { semilla: 'guardar' });
    primero(s, false);
    avanzar(s, 3);
    const t = deserialize(serialize(s), c).sim;
    avanzar(s, 90);
    avanzar(t, 90);
    expect(control(t)).toEqual(control(s));
    expect(serialize(t)).toEqual(serialize(s));
  });
});

describe('inhabilitaciones', () => {
  it('quien está inhabilitado no asume ni se presenta; cuando se cumple, puede volver', () => {
    const s = crearPartida(config, { semilla: 'inh' });
    avanzar(s, 3);
    const yo = s.playerActors()[0]!.id;
    const x = Object.values(per(s)).find((p) => p.activo && p.id !== yo && s.state.nucleo.actores[p.id]!.roles.length === 0 && 2030 - p.nacimiento > 40)!.id;
    const p = { cargo: 'ministro:economia', personaje: x };
    expect(examinar(s, 'ejecutivo.ofrecer_cargo', p).estado).toBe('disponible');
    expect(puedeSerPresidente(s.state, x, 2031)).toBe(true);
    jus(s).inhabilitados[x] = s.today + 20;
    expect(condenadoFirme(s.state, x)).toBe(true);
    expect(examinar(s, 'ejecutivo.ofrecer_cargo', p).motivos.join()).toMatch(/inhabilitación/);
    expect(puedeSerPresidente(s.state, x, 2031)).toBe(false);
    expect(justicia(s).inhabilitados.map((i) => i.id)).toEqual([x]);
    avanzar(s, 22);
    expect(condenadoFirme(s.state, x)).toBe(false);
    expect(puedeSerPresidente(s.state, x, 2031)).toBe(true);
  });
});

describe('conspiraciones', () => {
  const debil = (s: Sim) => { (s.state.ejecutivo as EstadoEjecutivo).gobernabilidad.total = 5; };
  it('en una partida normal no hay ninguna', () => {
    const s = crearPartida(config, { semilla: 'calma' });
    avanzar(s, 300);
    expect(control(s).conspiracion.etapa).toBe('calma');
    expect(s.history.query({ tipo: 'conspiracion' })).toHaveLength(0);
  });

  it('avisa dos veces antes, nunca de golpe, y después hay una pausa larga', () => {
    const s = crearPartida(con({ c: { intento_mensual: 1, velocidad: 1 } }), { semilla: 'golpe', historico: 'videla_1976' });
    for (let i = 0; i < 420; i++) { debil(s); avanzar(s, 1); }
    const h = s.history.query({ tipo: 'conspiracion' }).slice().sort((a, b) => a.dia - b.dia);
    expect(h.map((x) => x.etiquetas[0]).slice(0, 3)).toEqual(['rumores', 'conspiracion', expect.stringMatching(/triunfa|fracasa/)]);
    expect(h[1]!.dia - h[0]!.dia).toBeGreaterThanOrEqual(60);
    expect(h[2]!.dia - h[1]!.dia).toBeGreaterThanOrEqual(45);
    expect(h).toHaveLength(3);
  });
});

describe('altercados de época', () => {
  it('cada partida histórica tiene los de sus años, y la actual no los tiene', () => {
    const catalogo = config.contenido['eventos.catalogo'] as Evento[];
    const deEpoca = new Set(catalogo.filter((e) => e.historia).map((e) => e.id));
    const vistos = (o: object) => {
      const s = crearPartida(config, { semilla: 'epoca', ...o });
      avanzar(s, 600);
      return s.history.query({ tipo: 'acontecimiento' }).map((h) => h.etiquetas[0]!);
    };
    const roca = vistos({ historico: 'roca_1880' });
    expect(roca.length).toBeGreaterThan(0);
    for (const id of roca) {
      const h = catalogo.find((e) => e.id === id)!.historia!;
      expect(1880).toBeGreaterThanOrEqual(h.desde ?? 0);
      expect(1880).toBeLessThanOrEqual(h.hasta ?? 9999);
    }
    expect(vistos({}).some((id) => deEpoca.has(id))).toBe(false);
  });
});
