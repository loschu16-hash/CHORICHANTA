/** D-111: without a Congress the President governs by norms; signing, being limited and being obeyed are three things. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  consejoDe, crearPartida, deserialize, dictaduraVigente, gobernantesDe, marcoDeFacto, serialize, sistemasDelJuego,
  type EstadoEconomia, type EstadoEjecutivo, type EstadoFiscal, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { catalogo, ensayo, examinar, normasFirmadas, resumir } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
type Sim = ReturnType<typeof crearPartida>;
const partida = (o: object) => {
  const s = crearPartida(config, { semilla: 'facto', ...o });
  s.advance(5, { detenerEnDecision: false });
  return s;
};
const yo = (s: Sim) => s.playerActors()[0]!.id;
const firmar = (s: Sim, accion: string, p: unknown) => s.act(yo(s), accion, p, { aceptarRiesgo: true });
const fiscal = (s: Sim) => s.state.fiscal as EstadoFiscal;
const normas = (s: Sim) => (s.state.ejecutivo as EstadoEjecutivo).normas;
const texto = 'Artículo 1.º: se modifica la alícuota. Artículo 2.º: comuníquese.';
const conRetenciones = (alicuota: number, mas: object = {}) => ({ titulo: 'Retenciones', texto, partes: [{ accion: 'fiscal.fijar_retenciones', params: { alicuota, instrumento: 'ley' } }], ...mas });

describe('firmar sin Congreso', () => {
  it('una medida que iba por ley rige al firmarla, y no pasa por las Cámaras', () => {
    for (const o of [{ modo: 'dictadura' }, { historico: 'videla_1976' }, { historico: 'guido_1962' }]) {
      const s = partida(o);
      const antes = fiscal(s).base.recaudacion.otros!;
      expect(firmar(s, 'fiscal.ley_tributaria', { tributo: 'otros', variacion: 10 }).estado).toBe('ejecutada');
      expect(fiscal(s).base.recaudacion.otros!).toBeCloseTo(antes * 1.1, 0);
      expect(Object.values((s.state.congreso as { proyectos: object }).proyectos)).toHaveLength(Object.values((partida(o).state.congreso as { proyectos: object }).proyectos).length);
      expect(normas(s).at(-1)).toMatchObject({ tipo: 'decreto_ley', vigente: true, aplicada: true });
    }
  });

  it('con un Congreso en funciones no se puede, y la ley sigue yendo a Diputados', () => {
    for (const o of [{}, { historico: 'alfonsin_1983' }]) {
      const s = partida(o);
      expect(firmar(s, 'ejecutivo.dictar_norma', conRetenciones(20)).estado).toBe('no_disponible');
      expect(catalogo(s).flatMap((a) => a.acciones.map((x) => x.id))).not.toContain('ejecutivo.dictar_norma');
      const antes = fiscal(s).base.recaudacion.iva!;
      const r = firmar(s, 'fiscal.ley_tributaria', { tributo: 'iva', variacion: 5 });
      expect(r.estado === 'ejecutada' && r.efectos[0]!.op).toBe('presentar_proyecto');
      expect((r as unknown as { efectos: { origen: string }[] }).efectos[0]!.origen).toBe('diputados');
      expect(fiscal(s).base.recaudacion.iva).toBe(antes);
    }
  });

  it('no dice «inconstitucional» por reutilizar las reglas de hoy: nombra el marco de esa fecha', () => {
    const dnu = { operacion: 'crear', id: 'puertos', nombre: 'Puertos' };
    expect((partida({}).preview(yo(partida({})), 'fiscal.financiar_con_emision', { fraccion: 0.5 }) as { veredicto: { nivel: string } }).veredicto.nivel).not.toBe('legal');
    for (const [o, nombre] of [[{ modo: 'dictadura' }, /Junta \(ficticia\)/], [{ historico: 'videla_1976' }, /Proceso de Reorganización/], [{ historico: 'ongania_1966' }, /Revolución Argentina/], [{ historico: 'uriburu_1930' }, /Acordada.*1930/], [{ historico: 'rosas_1835' }, /7 de marzo de 1835/]] as const) {
      const s = partida(o);
      const x = examinar(s, 'ejecutivo.dnu_ley_de_ministerios', { operacion: dnu.operacion, nombre: dnu.nombre });
      expect(x.estado, JSON.stringify(x.motivos)).toBe('disponible');
      expect(x.legalidad!.nivel).toBe('legal');
      expect(x.legalidad!.facto).toMatch(nombre);
    }
  });

  it('si otra autoridad limita la decisión, dice cuál; y un delito sigue siendo un delito', () => {
    // Since D-116 the de facto governments have no such limits; the provincial ones without a Congress still do.
    const s = partida({ historico: 'lopez_planes_1852' });
    const x = examinar(s, 'fiscal.ley_tributaria', { tributo: 'otros', variacion: 5 });
    expect(x.legalidad).toMatchObject({ nivel: 'gris' });
    expect(x.legalidad!.hallazgos[0]!.motivo).toMatch(/Legislatura porteña/);
    const f = partida({ modo: 'dictadura' });
    expect((f.preview(yo(f), 'justicia.cobrar_retorno', { tamano: 'chico' }) as { veredicto: { nivel: string } }).veredicto.nivel).toBe('ilegal');
  });

  it('cada gobierno sin Congreso tiene un marco con su fecha', () => {
    for (const g of gobernantesDe(config.contenido)) {
      const s = crearPartida(config, { historico: g.id, semilla: 'm' });
      s.step();
      const m = marcoDeFacto({ estado: s.state, hoy: s.today, contenido: <T>(t: string) => s.contenido[t] as T });
      expect(!!m, g.id).toBe(dictaduraVigente(s.state, s.today));
      if (m) expect(m.desde <= g.desde, `${g.id}: ${m.id}`).toBe(true);
    }
  }, 60_000);
});

describe('redactar, modificar y derogar', () => {
  it('el texto queda como se escribió, las medidas se aplican juntas y se ve qué cambia antes de firmar', () => {
    const s = partida({ modo: 'dictadura' });
    const p = conRetenciones(22, { partes: [...conRetenciones(22).partes, { accion: 'fiscal.reducir_gasto_discrecional', params: { partida: 'capital', porcentaje: 10, motivo: 'Ordenar las cuentas' } }] });
    const gasto = fiscal(s).gasto.capital!;
    const antes = serialize(s);
    const e = ensayo(s, config, 'ejecutivo.dictar_norma', p);
    expect(serialize(s), 'ensayar no cambia la partida').toBe(antes);
    expect(e.cuando).toBe('Apenas la confirmes');
    expect(e.cambios.find((c) => c.que === 'Retenciones a la exportación')!.despues).toBe('22 %');
    expect(e.cambios.some((c) => c.que.startsWith('Gasto mensual'))).toBe(true);
    expect(firmar(s, 'ejecutivo.dictar_norma', p).estado).toBe('ejecutada');
    expect(fiscal(s).politica.retenciones).toBe(22);
    expect(fiscal(s).gasto.capital!).toBeCloseTo(gasto * 0.9, 0);
    expect(normasFirmadas(s).find((n) => n.texto)!.texto).toBe(texto);
  });

  it('el formulario acepta una sola medida, o ninguna, y no habla de proyectos ni de DNU', () => {
    const s = partida({ modo: 'dictadura' });
    const p = { titulo: 'Una medida', texto, partes: [{ accion: 'fiscal.fijar_retenciones', params: { alicuota: 12 } }] };
    const x = examinar(s, 'ejecutivo.dictar_norma', p);
    expect(x.estado, x.motivos.join()).toBe('disponible');
    expect(examinar(s, 'ejecutivo.dictar_norma', { titulo: 'Ninguna', texto }).estado).toBe('disponible');
    expect(x.campos.find((c) => c.id === 'partes')!.opciones!.map((o) => o.nombre).join()).not.toMatch(/proyecto|DNU/);
    expect(ensayo(s, config, 'ejecutivo.dictar_norma', p).cambios.length).toBeGreaterThan(0);
  });

  it('sin medidas es una declaración, y el juego lo dice', () => {
    const s = partida({ modo: 'dictadura' });
    expect(firmar(s, 'ejecutivo.dictar_norma', { titulo: 'Declaración', texto: 'Se declara el año de la prudencia.' }).estado).toBe('ejecutada');
    expect(normasFirmadas(s)[0]).toMatchObject({ situacion: 'Rige como declaración', aviso: 'El juego guarda el texto, pero ninguna regla cambia por él.' });
  });

  it('modificar reemplaza; derogar vuelve atrás, salvo que otra norma posterior decida lo mismo', () => {
    const s = partida({ modo: 'dictadura' });
    const inicial = fiscal(s).politica.retenciones;
    firmar(s, 'ejecutivo.dictar_norma', conRetenciones(20));
    const primera = normas(s).at(-1)!;
    expect(firmar(s, 'ejecutivo.dictar_norma', conRetenciones(30, { reemplaza: primera.id })).estado).toBe('ejecutada');
    expect(fiscal(s).politica.retenciones).toBe(30);
    expect(normasFirmadas(s).find((n) => n.id === primera.id)!.situacion).toMatch(/Reemplazada por/);
    const segunda = normas(s).at(-1)!;
    expect(firmar(s, 'ejecutivo.derogar_norma', { norma: segunda.id, motivo: 'Cambió la situación' }).estado).toBe('ejecutada');
    expect(fiscal(s).politica.retenciones).toBe(20);
    expect(firmar(s, 'ejecutivo.derogar_norma', { norma: segunda.id, motivo: 'Otra vez' }).estado).toBe('no_disponible');
    // Two norms about the same thing: repealing the first does not touch what the second decided.
    const b = partida({ modo: 'dictadura' });
    firmar(b, 'ejecutivo.dictar_norma', conRetenciones(18));
    const vieja = normas(b).at(-1)!.id;
    firmar(b, 'ejecutivo.dictar_norma', conRetenciones(25));
    firmar(b, 'ejecutivo.derogar_norma', { norma: vieja, motivo: 'Orden normativo' });
    expect(fiscal(b).politica.retenciones).toBe(25);
    expect(inicial).not.toBe(25);
  });

  it('lo que no se puede deshacer, queda, y se dice', () => {
    const s = partida({ modo: 'dictadura' });
    const empresa = Object.values((s.state.sectores as { empresas: Record<string, { id: string; estatizada: unknown }> }).empresas).find((e) => e.estatizada === null)!.id;
    expect(firmar(s, 'sectores.expropiar', { empresa, instrumento: 'ley' }).estado).toBe('ejecutada');
    const n = normas(s).at(-1)!;
    firmar(s, 'ejecutivo.derogar_norma', { norma: n.id, motivo: 'Se revisa la medida' });
    expect((s.state.sectores as { empresas: Record<string, { estatizada: unknown }> }).empresas[empresa]!.estatizada).not.toBeNull();
    expect(JSON.stringify(s.history.query({ tipo: 'decreto' }).map((h) => h.datos))).toContain('No se puede deshacer');
  });
});

describe('firmar no es hacer cumplir', () => {
  it('sin fondos la norma queda firmada y no se aplica; cuando los hay, empieza a cumplirse', () => {
    const s = partida({ modo: 'dictadura' });
    const reservas = (s.state.economia as EstadoEconomia).externo;
    const habia = reservas.reservas;
    reservas.reservas = 200;
    const empresa = Object.values((s.state.sectores as { empresas: Record<string, { id: string; estatizada: unknown }> }).empresas).find((e) => e.estatizada === null)!.id;
    const p = { empresa, instrumento: 'ley' };
    expect(ensayo(s, config, 'sectores.expropiar', p)).toMatchObject({ cuando: 'Se firma, pero hoy no se cumpliría', cambios: [] });
    expect(firmar(s, 'sectores.expropiar', p).estado).toBe('ejecutada');
    expect(normas(s).at(-1)).toMatchObject({ vigente: true, aplicada: false });
    expect(normasFirmadas(s)[0]!.situacion).toMatch(/no se cumple. No hay fondos/);
    const estado = () => (s.state.sectores as { empresas: Record<string, { estatizada: unknown }> }).empresas[empresa]!.estatizada;
    expect(estado()).toBeNull();
    reservas.reservas = Math.max(habia, 20_000);
    s.advance(8, { detenerEnDecision: false });
    expect(normas(s).find((n) => n.medida === 'sectores.expropiar')).toMatchObject({ aplicada: true, traba: null });
    expect(estado()).not.toBeNull();
  });

  it('con el gobierno sin apoyo, tampoco se ejecuta, y explica por qué', () => {
    const s = partida({ historico: 'urquiza_director' });
    (s.state.ejecutivo as EstadoEjecutivo).gobernabilidad.total = 5;
    const antes = fiscal(s).politica.retenciones;
    firmar(s, 'ejecutivo.dictar_norma', conRetenciones(33));
    expect(fiscal(s).politica.retenciones).toBe(antes);
    expect(normas(s).at(-1)!.traba).toMatch(/perdió apoyo/);
  });
});

describe('lo firmado sobrevive', () => {
  it('a guardar y cargar, y al cambio de régimen', () => {
    const s = partida({ modo: 'dictadura' });
    firmar(s, 'ejecutivo.dictar_norma', conRetenciones(24));
    const r = deserialize(serialize(s), config).sim;
    expect(normas(r)).toEqual(normas(s));
    s.advance(20, { detenerEnDecision: false });
    r.advance(20, { detenerEnDecision: false });
    expect(serialize(r)).toBe(serialize(s));
    const id = normas(s).at(-1)!.id;
    const consejo = consejoDe(s.state);
    consejo.retorno = s.today + 1;
    s.advance(3, { detenerEnDecision: false });
    expect(dictaduraVigente(s.state, s.today)).toBe(false);
    expect(normas(s).find((n) => n.id === id)).toMatchObject({ vigente: true, aplicada: true });
    expect(fiscal(s).politica.retenciones).toBe(24);
    // Back under the Constitution, a norm with the force of law is no longer the President's to repeal.
    expect(firmar(s, 'ejecutivo.derogar_norma', { norma: id, motivo: 'Ya no corresponde' }).estado).toBe('no_disponible');
    expect(resumir(s).facto).toBeUndefined();
  });
});
