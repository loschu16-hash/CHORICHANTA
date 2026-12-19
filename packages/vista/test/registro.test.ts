/** D-118: what a measure says before and after being confirmed, and where it stands later. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  crearPartida, deserialize, ordenesDe, serialize, sistemasDelJuego, type DatosAyuda, type EstadoCongreso, type EstadoEconomia, type EstadoEjecutivo, type EstadoFiscal, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { economia, ensayo, fotografia, ordenes, presupuesto, recibo } from '../src';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  expect(c.problemas).toEqual([]);
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle };
});
type Sim = ReturnType<typeof crearPartida>;
const partida = (o: object = {}, dias = 100) => {
  const s = crearPartida(config, { semilla: 'registro', ...o });
  s.advance(dias, { detenerEnDecision: false });
  return s;
};
const yo = (s: Sim) => s.playerActors()[0]!.id;
const eco = (s: Sim) => s.state.economia as EstadoEconomia;
const confirmar = (s: Sim, accion: string, p: unknown, clave?: string) => {
  const antes = fotografia(s);
  const r = s.act(yo(s), accion, p, { aceptarRiesgo: true, ...(clave ? { clave } : {}) });
  expect(r.estado, JSON.stringify(r)).toBe('ejecutada');
  return recibo(s, antes)!;
};

describe('antes de confirmar', () => {
  it('toda medida de la Presidencia dice quién decide, cuándo rige y qué puede pasar', () => {
    const { medidas } = config.contenido['registro.ayuda'] as DatosAyuda;
    const propias = new Set(['provinciales.postularse', 'elecciones.postularse', 'ejecutivo.informe_jgm']);
    const faltan = config.sistemas.flatMap((x) => x.acciones ?? []).filter((a) => a.roles?.includes('presidente') && a.sistema !== 'modos' && a.sistema !== 'campania' && !propias.has(a.id) && !medidas[a.id]).map((a) => a.id);
    expect(faltan).toEqual([]);
    expect(Object.keys(medidas).filter((id) => !config.sistemas.some((x) => x.acciones?.some((a) => a.id === id)))).toEqual([]);
  });

  it('levantar el cepo: de «Puesto» a «Levantado», con sus plazos, y el ensayo no toca nada', () => {
    const s = partida();
    const era = eco(s).politica.cepo;
    const antes = serialize(s);
    const e = ensayo(s, config, 'economia.cepo', { activo: !era });
    expect(e.cambios).toContainEqual({ que: 'Cepo cambiario', antes: era ? 'Puesto' : 'Levantado', despues: era ? 'Levantado' : 'Puesto' });
    expect(e.quien).toMatch(/Banco Central/);
    expect(e.agenda).toBe('No usa reuniones de tu agenda.');
    expect(e.despues.every((d) => d.plazo)).toBe(true);
    expect(serialize(s)).toBe(antes);
  });

  it('un ofrecimiento dice que usa una reunión', () => {
    const s = partida();
    const libre = Object.values(s.state.nucleo.actores).find((a) => a.roles.length === 0 && a.id !== yo(s))!.id;
    expect(ensayo(s, config, 'ejecutivo.ofrecer_cargo', { cargo: 'ministro:economia', personaje: libre }).agenda).toMatch(/Usa una reunión/);
  });
});

describe('después de confirmar', () => {
  it('lo inmediato queda en vigor y dice qué cambió', () => {
    const s = partida();
    const era = eco(s).politica.cepo;
    const r = confirmar(s, 'economia.cepo', { activo: !era });
    expect(r).toMatchObject({ estado: 'aplicada', titulo: era ? 'Cepo levantado' : 'Cepo puesto', ver: 'economia' });
    expect(r.cambios.map((c) => c.que)).toContain('Cepo cambiario');
    expect(eco(s).politica.cepo).toBe(!era);
  });

  it('un proyecto se envió pero no rige; si lo rechazan, se dice que no cambió nada', () => {
    const s = partida();
    const r = confirmar(s, 'fiscal.ley_de_gasto', { partida: 'salarios', variacion: 10 });
    expect(r.estado).toBe('tramite');
    expect(r.situacion).toMatch(/todavía no aprobada.*Diputados/);
    expect(r.cambios).toEqual([]);
    const p = (s.state.congreso as EstadoCongreso).proyectos[ordenesDe(s.state).at(-1)!.proyecto!]!;
    p.etapa = 'sancionado';
    expect(ordenes(s)[0]).toMatchObject({ estado: 'tramite', situacion: expect.stringMatching(/Falta tu firma/) });
    p.etapa = 'desechado';
    expect(ordenes(s)[0]).toMatchObject({ estado: 'rechazada' });
  });

  it('un decreto se sigue hasta que deja de regir', () => {
    const s = partida({ modo: 'dictadura' }, 5);
    confirmar(s, 'ejecutivo.dictar_norma', { titulo: 'Retenciones', texto: 'Artículo 1.º: se fijan.', partes: [{ accion: 'fiscal.fijar_retenciones', params: { alicuota: 15, instrumento: 'ley' } }] });
    expect(ordenes(s)[0]).toMatchObject({ estado: 'aplicada', detalle: expect.stringMatching(/Retenciones/) });
    const id = (s.state.ejecutivo as EstadoEjecutivo).normas.at(-1)!.id;
    confirmar(s, 'ejecutivo.derogar_norma', { norma: id, motivo: 'Ya no hace falta' });
    expect(ordenes(s)[1]).toMatchObject({ estado: 'terminada' });
  });

  it('un ofrecimiento espera la respuesta de la otra persona', () => {
    const s = partida();
    const libre = Object.values(s.state.nucleo.actores).find((a) => a.roles.length === 0 && a.id !== yo(s))!.id;
    expect(confirmar(s, 'ejecutivo.ofrecer_cargo', { cargo: 'ministro:economia', personaje: libre })).toMatchObject({ estado: 'espera' });
  });

  it('guardar y cargar conserva el registro y sus claves; no se repite nada', () => {
    const s = partida();
    confirmar(s, 'fiscal.reducir_gasto_discrecional', { partida: 'subsidios', porcentaje: 10, motivo: 'Ordenar las cuentas' }, 'abc');
    const t = deserialize(serialize(s), config).sim;
    expect(ordenesDe(t.state)).toEqual(ordenesDe(s.state));
    expect(ordenesDe(t.state).at(-1)).toMatchObject({ clave: 'abc', id: 'M-1' });
    for (const x of [s, t]) x.advance(40, { detenerEnDecision: false });
    expect(serialize(t)).toBe(serialize(s));
  });

  it('una partida guardada antes de D-118 carga con el registro vacío', () => {
    const s = partida({}, 3);
    const viejo = JSON.parse(serialize(s)) as { estado?: Record<string, unknown>; sistemas?: Record<string, number> };
    const estado = (viejo.estado ?? (viejo as Record<string, unknown>)) as Record<string, unknown>;
    delete estado.registro;
    for (const k of Object.keys(viejo)) { const v = (viejo as Record<string, unknown>)[k]; if (v && typeof v === 'object' && 'registro' in v) delete (v as Record<string, unknown>).registro; }
    expect(ordenes(deserialize(JSON.stringify(viejo), config).sim)).toEqual([]);
  });
});

describe('recortar no es pasar de una partida a otra', () => {
  it('el recorte baja una sola partida; la reasignación conserva el total', () => {
    const s = partida();
    const gasto = { ...(s.state.fiscal as EstadoFiscal).gasto };
    confirmar(s, 'fiscal.reducir_gasto_discrecional', { partida: 'subsidios', porcentaje: 10, motivo: 'Ordenar las cuentas' });
    const despues = (s.state.fiscal as EstadoFiscal).gasto;
    for (const [id, v] of Object.entries(gasto)) expect(despues[id], id).toBeCloseTo(id === 'subsidios' ? v * 0.9 : v, 3);
    const creditos = () => (s.state.presupuesto as { vigente: { creditos: Record<string, number> } }).vigente.creditos;
    const total = Object.values(creditos()).reduce((a, b) => a + b, 0);
    confirmar(s, 'presupuesto.reestructurar', { desde: 'otros', hacia: 'capital', monto: 1000 });
    expect(Object.values(creditos()).reduce((a, b) => a + b, 0)).toBeCloseTo(total, 3);
  });

  it('las partidas sin recorte directo lo explican y ofrecen la ley con la partida elegida', () => {
    const p = presupuesto(partida());
    const de = (id: string) => p.partidas.find((x) => x.id === id)!;
    for (const id of ['jubilaciones', 'programas_sociales', 'salarios']) {
      expect(de(id).nota).toMatch(/no admite recorte directo/);
      expect(de(id).puede.map((x) => x.nombre)).not.toContain('Reducir gasto mensual');
      expect(de(id).puede).toContainEqual({ nombre: 'Modificar por ley', accion: 'fiscal.ley_de_gasto', params: { partida: id } });
    }
    expect(de('subsidios').nota).toBeNull();
    expect(de('subsidios').puede.map((x) => x.nombre)).toContain('Reducir gasto mensual');
  });
});

describe('leer la economía', () => {
  it('cada cuenta se explica en una frase que coincide con su signo', () => {
    const s = partida();
    const f = (s.state.fiscal as EstadoFiscal).indicadores;
    const [primario, financiero] = economia(s).fiscalPBI;
    expect(primario!.explica).toMatch(f.resultadoPrimarioPBI < 0 ? /^Déficit.*faltan/ : /^Superávit.*sobran/);
    expect(financiero!.explica).toMatch(f.resultadoFinancieroPBI < 0 ? /^Déficit/ : /^Superávit/);
    expect(f.resultadoFinancieroPBI).toBeLessThanOrEqual(f.resultadoPrimarioPBI);
  });

  it('el último punto del dólar es el de hoy, y precios y salarios del mismo mes caen en el mismo lugar', () => {
    const s = partida();
    const g = economia(s).graficos;
    const dolar = g.find((x) => x.id === 'dolar')!.series[0]!.puntos.at(-1)!;
    expect(dolar).toMatchObject({ dia: s.today, valor: eco(s).cambio.oficial });
    const [precios, salarios] = g.find((x) => x.id === 'precios')!.series;
    for (const p of salarios!.puntos) {
      const q = precios!.puntos.find((x) => x.etiqueta === p.etiqueta);
      if (q) expect(q.dia).toBe(p.dia);
    }
  });
});
