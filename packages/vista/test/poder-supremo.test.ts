/** D-116: the de facto governments, and Rosas in Buenos Aires, hold all the power; the rest of the governments without a Congress do not. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  corte, crearPartida, deserialize, gobernantesDe, poderSupremo, plazoVeto, serialize, sistemasDelJuego, vacantes,
  type EstadoActores, type EstadoCongreso, type EstadoDiplomacia, type EstadoEconomia, type EstadoEjecutivo, type EstadoFiscal, type EstadoModos, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { catalogo, ensayo, examinar, facto } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
type Sim = ReturnType<typeof crearPartida>;
const partida = (o: object, dias = 5) => {
  const s = crearPartida(config, { semilla: 'supremo', ...o });
  s.advance(dias, { detenerEnDecision: false });
  return s;
};
const yo = (s: Sim) => s.playerActors()[0]!.id;
const firmar = (s: Sim, accion: string, p: unknown) => s.act(yo(s), accion, p, { aceptarRiesgo: true });
const ids = (s: Sim) => catalogo(s).flatMap((a) => a.acciones.map((x) => x.id));
const juristas = (s: Sim) => Object.values(s.state.nucleo.actores).filter((a) => a.roles.includes('jurista')).map((a) => a.id);
const texto = 'Artículo 80: el Presidente tiene cinco días para observar un proyecto.';
const DE_FACTO = [{ modo: 'dictadura' }, { historico: 'uriburu_1930' }, { historico: 'ongania_1966' }, { historico: 'videla_1976' }];

describe('quién tiene el poder supremo', () => {
  it('todos los de facto y Rosas; nadie más', () => {
    for (const g of gobernantesDe(config.contenido)) {
      const s = crearPartida(config, { semilla: 'x', historico: g.id });
      expect(poderSupremo(s.state, s.today), g.id).toBe(g.tipo === 'de_facto' || g.id === 'guido_1962' || g.id === 'rosas_1835');
    }
    const normal = partida({});
    expect(poderSupremo(normal.state, normal.today)).toBe(false);
  }, 120_000);

  it('López y Planes no hereda los poderes de Rosas', () => {
    const [rosas, lopez] = [partida({ historico: 'rosas_1835' }), partida({ historico: 'lopez_planes_1852' })];
    const impuesto = { tributo: 'otros', variacion: 10 };
    expect(examinar(rosas, 'fiscal.ley_tributaria', impuesto).legalidad).toMatchObject({ nivel: 'legal' });
    expect(examinar(lopez, 'fiscal.ley_tributaria', impuesto).legalidad).toMatchObject({ nivel: 'gris' });
    expect(facto(rosas)).toMatchObject({ supremo: true, alcance: 'en la provincia de Buenos Aires', limites: [] });
    expect(facto(lopez)!.supremo).toBe(false);
  });

  it('Rosas manda en Buenos Aires, no en las otras provincias, y cada caso lo explica distinto', () => {
    const s = partida({ historico: 'rosas_1835' });
    expect(examinar(s, 'fiscal.aduana_historica', { importacion: 30, exportacion: 5, motivo: 'Ley de Aduanas' }).estado).toBe('disponible');
    const otra = examinar(s, 'ejecutivo.intervencion_federal', { provincia: 'santa_fe', causal: 'garantizar_forma_republicana', interventor: yo(s) });
    expect(otra.estado).toBe('no_disponible');
    expect(otra.motivos.join()).toMatch(/Buenos Aires/);
  });
});

describe('ninguna institución lo frena', () => {
  it('todo lo que firma es legal bajo su marco, y ningún control lo discute', () => {
    for (const o of DE_FACTO) {
      const s = partida(o);
      for (const [accion, p] of [['fiscal.ley_tributaria', { tributo: 'otros', variacion: 12 }], ['justicia.ley_corte', { miembros: 7 }], ['ejecutivo.estado_de_sitio', { alcance: 'nacional', dias: 30 }], ['presupuesto.ampliar_por_dnu', { partida: 'salarios', monto: 1000 }]] as const) {
        const x = examinar(s, accion, p);
        expect(x.estado, `${accion}: ${x.motivos.join()}`).toBe('disponible');
        expect(x.legalidad, accion).toMatchObject({ nivel: 'legal' });
      }
    }
  });

  it('se cumple aunque no tenga apoyo ni gobernadores; sin plata, no', () => {
    const s = partida({ historico: 'videla_1976' });
    (s.state.ejecutivo as EstadoEjecutivo).gobernabilidad.total = 3;
    expect(firmar(s, 'fiscal.ley_tributaria', { tributo: 'otros', variacion: 10 }).estado).toBe('ejecutada');
    expect((s.state.ejecutivo as EstadoEjecutivo).normas.at(-1)).toMatchObject({ aplicada: true, traba: null });
    (s.state.economia as EstadoEconomia).externo.reservas = 10;
    const empresa = examinar(s, 'sectores.expropiar', {}).campos.find((c) => c.id === 'empresa')!.opciones![0]!.id;
    firmar(s, 'sectores.expropiar', { empresa, instrumento: 'ley' });
    expect((s.state.ejecutivo as EstadoEjecutivo).normas.at(-1)!.traba).toMatch(/No hay fondos/);
  });

  it('ni un ministro que no firma, ni un ministerio vacío, invalidan el decreto', () => {
    const s = partida({ modo: 'dictadura' });
    const e = s.state.ejecutivo as EstadoEjecutivo;
    for (const m of [e.jefatura, ...Object.values(e.ministerios)]) m.titular = null;
    expect(firmar(s, 'ejecutivo.dnu_ley_de_ministerios', { operacion: 'crear', id: 'puertos', nombre: 'Puertos' }).estado).toBe('ejecutada');
    expect(e.normas.at(-1)).toMatchObject({ eficaz: true, vigente: true });
  });

  it('recorta sin el tope de una democracia', () => {
    const p = { partida: 'subsidios', porcentaje: 45, motivo: 'Ordenar las cuentas' };
    expect(examinar(partida({}), 'fiscal.reducir_gasto_discrecional', p).motivos.join()).toMatch(/hasta el 20 %/);
    const s = partida({ historico: 'videla_1976' });
    const antes = (s.state.fiscal as EstadoFiscal).gasto.subsidios!;
    expect(firmar(s, 'fiscal.reducir_gasto_discrecional', p).estado).toBe('ejecutada');
    expect((s.state.fiscal as EstadoFiscal).gasto.subsidios).toBeCloseTo(antes * 0.55, -1);
  });
});

describe('la Corte, los embajadores y la Constitución', () => {
  it('remueve y nombra jueces por decreto; en democracia ni se ofrece', () => {
    expect(ids(partida({})).filter((x) => /nombrar_juez|remover_juez|acta_institucional/.test(x))).toEqual([]);
    const s = partida({ modo: 'dictadura' });
    expect(ids(s)).toEqual(expect.arrayContaining(['justicia.nombrar_juez', 'justicia.remover_juez', 'ejecutivo.acta_institucional']));
    expect(ids(s)).not.toContain('justicia.proponer_juez');
    const [sale, entra] = [corte(s.state)[0]!, juristas(s)[0]!];
    expect(firmar(s, 'justicia.remover_juez', { personaje: sale, motivo: 'Renovación' }).estado).toBe('ejecutada');
    expect(corte(s.state)).not.toContain(sale);
    expect(vacantes(s.state)).toBeGreaterThan(0);
    expect(firmar(s, 'justicia.nombrar_juez', { personaje: entra }).estado).toBe('ejecutada');
    expect(corte(s.state)).toContain(entra);
  });

  it('el embajador asume sin el Senado', () => {
    const s = partida({ modo: 'dictadura' });
    const [destino, e] = Object.entries((s.state.diplomacia as EstadoDiplomacia).embajadas).find(([, x]) => x.tipo !== 'carrera')!;
    expect(firmar(s, 'diplomacia.proponer_embajador', { destino, personaje: null }).estado).toBe('ejecutada');
    expect((s.state.diplomacia as EstadoDiplomacia).embajadas[destino]).toMatchObject({ tipo: 'carrera' });
    expect(e).toBeDefined();
    expect(Object.values((s.state.congreso as EstadoCongreso).proyectos).filter((p) => p.tipo === 'acuerdo' && p.etapa === 'orden_del_dia' && p.clave.includes(destino))).toEqual([]);
  });

  it('un acta cambia la regla el mismo día; sin consecuencia elegida, lo dice; y antes de 1853 no hay qué cambiar', () => {
    const s = partida({ historico: 'lanusse_1971' });
    expect(plazoVeto(s.state)).toBe(10);
    expect(firmar(s, 'ejecutivo.acta_institucional', { articulo: 80, texto, motivo: 'Acortar los plazos', efecto: 'veto_cinco' }).estado).toBe('ejecutada');
    expect(plazoVeto(s.state)).toBe(5);
    firmar(s, 'ejecutivo.acta_institucional', { articulo: 14, texto: 'Todos los habitantes gozan de estos derechos.', motivo: 'Una declaración' });
    expect(s.history.query({ tipo: 'acta_institucional' }).some((h) => /Sin efecto implementado/.test(String(h.datos?.efecto)))).toBe(true);
    const r = partida({ historico: 'rosas_1835' });
    expect(examinar(r, 'ejecutivo.acta_institucional', { articulo: 80, texto, motivo: 'Probar' }).motivos.join()).toMatch(/Todavía no hay una Constitución/);
    expect(examinar(partida({}), 'ejecutivo.acta_institucional', { articulo: 80, texto, motivo: 'Probar' }).motivos.join()).toMatch(/Convención/);
  });

  it('una norma redactada puede traer un acta, un juez y un impuesto juntos', () => {
    const s = partida({ modo: 'dictadura' });
    const sale = corte(s.state)[0]!;
    const p = { titulo: 'Reordenamiento', texto: 'Artículo 1.º: se reordena el Estado.', partes: [{ accion: 'justicia.remover_juez', params: { personaje: sale, motivo: 'Renovación' } }, { accion: 'ejecutivo.acta_institucional', params: { articulo: 80, texto, motivo: 'Plazos', efecto: 'veto_cinco' } }, { accion: 'fiscal.ley_tributaria', params: { tributo: 'otros', variacion: 5 } }] };
    expect(examinar(s, 'ejecutivo.dictar_norma', p).motivos).toEqual([]);
    expect(ensayo(s, config, 'ejecutivo.dictar_norma', p).cambios.length).toBeGreaterThan(0);
    expect(corte(s.state)).toContain(sale);
    expect(firmar(s, 'ejecutivo.dictar_norma', p).estado).toBe('ejecutada');
    expect(corte(s.state)).not.toContain(sale);
    expect(plazoVeto(s.state)).toBe(5);
  });
});

describe('cuando el régimen termina', () => {
  it('se acaba el poder supremo, se van los jueces sin acuerdo y queda el registro; guardar no cambia nada', () => {
    const s = partida({ modo: 'dictadura' });
    firmar(s, 'justicia.remover_juez', { personaje: corte(s.state)[0]!, motivo: 'Renovación' });
    const entra = juristas(s)[0]!;
    firmar(s, 'justicia.nombrar_juez', { personaje: entra });
    (s.state.modos as EstadoModos).consejo!.retorno = s.today + 3;
    const t = deserialize(serialize(s), config).sim;
    for (const x of [s, t]) {
      x.advance(6, { detenerEnDecision: false });
      expect(poderSupremo(x.state, x.today)).toBe(false);
      expect(corte(x.state)).not.toContain(entra);
      expect(ids(x)).not.toContain('justicia.nombrar_juez');
      expect(x.history.query({ tipo: 'juez_removido' })).toHaveLength(1);
      expect((x.state.actores as EstadoActores).personajes[entra]!.activo).toBe(true);
    }
    expect(serialize(t)).toEqual(serialize(s));
  });
});
