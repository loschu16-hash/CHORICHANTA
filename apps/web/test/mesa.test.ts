/** Etapa 10A: the clock, its pauses and the saved games, without a browser. */
import { beforeAll, describe, expect, it } from 'vitest';
import { crearPartida, deserialize, serialize, sistemasDelJuego, type Simulation, type SimulationConfig } from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { AlmacenMemoria } from '../src/motor/almacen';
import { idAutomatica, Mesa } from '../src/motor/mesa';
import type { Aviso } from '../src/motor/protocolo';
import { INICIAL, reducir } from '../src/juego';

let config: SimulationConfig;
beforeAll(async () => {
  const c = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  config = { sistemas: sistemasDelJuego(), contenido: c.bundle, hashContenido: c.hash };
});

function armar(almacen = new AlmacenMemoria()) {
  const avisos: Aviso[] = [];
  let pendiente: (() => void) | null = null;
  let ms = 0;
  const mesa = new Mesa(config, {
    almacen, avisar: (a) => avisos.push(a), ahora: () => 1,
    esperar: (t, hacer) => {
      ms = t;
      pendiente = hacer;
      return () => (pendiente = null);
    },
  });
  const ultimo = <T extends Aviso['tipo']>(tipo: T) => avisos.filter((a): a is Extract<Aviso, { tipo: T }> => a.tipo === tipo).at(-1);
  return {
    mesa, almacen, avisos, ultimo,
    ritmo: () => ms,
    corriendo: () => pendiente !== null,
    /** Lets the clock run until it stops or reaches the limit. */
    async reloj(max = 400) {
      let n = 0;
      while (pendiente && n < max) {
        const p = pendiente as () => void;
        pendiente = null;
        p();
        await new Promise((r) => setTimeout(r, 0));
        n++;
      }
      return n;
    },
  };
}

describe('reloj', () => {
  it('corre a la velocidad pedida, para y sigue', async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'a1' });
    expect(j.corriendo()).toBe(false);
    const inicio = j.ultimo('cuadro')!.resumen.dia;
    await j.mesa.recibir({ tipo: 'velocidad', velocidad: 2 });
    expect(j.ritmo()).toBe(250);
    await j.reloj(5);
    expect(j.ultimo('cuadro')!.resumen.dia).toBe(inicio + 5);
    await j.mesa.recibir({ tipo: 'velocidad', velocidad: 0 });
    expect(j.corriendo()).toBe(false);
    await j.mesa.recibir({ tipo: 'un_dia' });
    expect(j.ultimo('cuadro')!.resumen.dia).toBe(inicio + 6);
    expect(j.corriendo()).toBe(false);
  });

  it('se detiene solo cuando hay que decidir, y la respuesta se aplica', async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'a1' });
    await j.mesa.recibir({ tipo: 'velocidad', velocidad: 3 });
    await j.reloj();
    const c = j.ultimo('cuadro')!;
    expect(c.velocidad).toBe(0);
    expect(c.pausa).toMatch(/decidir|decisiones/);
    const d = c.resumen.decisiones[0]!;
    await j.mesa.recibir({ tipo: 'decidir', decision: d.id, opcion: 'no_existe' });
    expect(j.ultimo('error')!.mensaje).toMatch(/Opción inexistente/);
    await j.mesa.recibir({ tipo: 'decidir', decision: d.id, opcion: d.opciones[0]!.id });
    expect(j.ultimo('cuadro')!.resumen.decisiones.some((x) => x.id === d.id)).toBe(false);
  });

  it('avisa una sola vez el día antes de que una decisión venza', async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'a1' });
    await j.mesa.recibir({ tipo: 'velocidad', velocidad: 3 });
    await j.reloj();
    const d = j.ultimo('cuadro')!.resumen.decisiones[0]!;
    let aviso = 0;
    for (let i = 0; i < 40 && j.ultimo('cuadro')!.resumen.decisiones.some((x) => x.id === d.id); i++) {
      await j.mesa.recibir({ tipo: 'velocidad', velocidad: 3 });
      await j.reloj();
      const c = j.ultimo('cuadro')!;
      if (c.pausa?.startsWith('Mañana vence') && c.pausa.includes(d.titulo)) {
        aviso++;
        expect(c.resumen.decisiones.find((x) => x.id === d.id)!.faltan).toBe(1);
      }
    }
    expect(aviso).toBe(1);
  });

  it('varias decisiones por vencer avisan juntas: el segundo «Avanzar un día» pasa el día (D-118)', async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'a1' });
    const sim = (j.mesa as unknown as { sim: Simulation }).sim;
    const yo = sim.playerActors()[0]!.id;
    for (const t of ['uno', 'dos', 'tres']) sim.decisions.add({ id: `prueba-${t}`, actor: yo, tipo: 'prueba', titulo: `Asunto ${t}`, opciones: [{ id: 'si', texto: 'Sí', efectos: [] }], creada: sim.today, vence: sim.today + 1, porDefecto: 'si', causa: { tipo: 'proceso', id: 'prueba' } });
    const dia = sim.today;
    await j.mesa.recibir({ tipo: 'un_dia' });
    expect(sim.today).toBe(dia);
    for (const t of ['uno', 'dos', 'tres']) expect(j.ultimo('cuadro')!.pausa).toContain(`Asunto ${t}`);
    await j.mesa.recibir({ tipo: 'un_dia' });
    expect(sim.today).toBe(dia + 1);
  });

  it('confirmar dos veces lo mismo, incluso después de guardar y cargar, lo hace una vez', async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'doble' });
    const partida = () => (j.mesa as unknown as { sim: Simulation }).sim;
    const gasto = () => (partida().state.fiscal as { gasto: Record<string, number> }).gasto.subsidios!;
    const antes = gasto();
    const pedido = { tipo: 'actuar', accion: 'fiscal.reducir_gasto_discrecional', params: { partida: 'subsidios', porcentaje: 10, motivo: 'Ordenar las cuentas' }, aceptarRiesgo: true, clave: 'k1' } as const;
    await j.mesa.recibir(pedido);
    await j.mesa.recibir(pedido);
    expect(gasto()).toBeCloseTo(antes * 0.9, 3);
    expect(j.ultimo('hecha')!.recibo).toMatchObject({ id: 'M-1', estado: 'aplicada' });
    await j.mesa.recibir({ tipo: 'guardar', nombre: 'Doble' });
    await j.mesa.recibir({ tipo: 'cargar', id: 'partida:Doble' });
    await j.mesa.recibir(pedido);
    expect(gasto()).toBeCloseTo(antes * 0.9, 3);
    await j.mesa.recibir({ tipo: 'un_dia' });
    await j.mesa.recibir({ tipo: 'catalogo' });
    expect(j.ultimo('catalogo')!.ordenes).toHaveLength(1);
  });
});

describe('modos', () => {
  it('se elige cómo jugar, y cada modo tiene su guardado automático', async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'modos' });
    expect(j.ultimo('modos')!.modos.map((m) => m.id)).toEqual(['introduccion', 'presidente', 'crisis', 'alternativa', 'gobernador', 'legislador', 'campania', 'dictadura', 'libre']);
    await j.mesa.recibir({ tipo: 'nueva', semilla: 's', modo: 'alternativa' });
    const r = j.ultimo('cuadro')!.resumen;
    expect(r.jugador.nombre).toBe('Dolores Malbrán');
    expect(r.modo).toBe('Ganó la tele');
    expect(r.objetivos[0]).toMatchObject({ texto: 'Terminar el mandato', estado: 'pendiente', hoy: true });
    await j.mesa.recibir({ tipo: 'salir' });
    await j.mesa.recibir({ tipo: 'nueva', semilla: 's' });
    await j.mesa.recibir({ tipo: 'salir' });
    await j.mesa.recibir({ tipo: 'nueva', semilla: 's', modo: 'dictadura' });
    expect(j.ultimo('cuadro')!.resumen.dictadura).toBe(true);
    await j.mesa.recibir({ tipo: 'salir' });
    expect((await j.almacen.listar()).map((p) => p.id).sort()).toEqual(['automatica:alternativa:s', 'automatica:dictadura:s', 'automatica:s']);
  });
});

describe('gobernar', () => {
  const abrir = async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'a1' });
    return j;
  };
  it('hace lo que se pide y lo cuenta', async () => {
    const j = await abrir();
    await j.mesa.recibir({ tipo: 'catalogo' });
    expect(j.ultimo('catalogo')!.catalogo.length).toBeGreaterThan(5);
    await j.mesa.recibir({ tipo: 'examinar', accion: 'economia.cepo', params: { activo: false } });
    expect(j.ultimo('examen')!.examen.estado).toBe('disponible');
    await j.mesa.recibir({ tipo: 'actuar', accion: 'economia.cepo', params: { activo: false }, aceptarRiesgo: false });
    expect(j.ultimo('hecha')!.nombre).toMatch(/cepo/);
    expect(j.ultimo('cuadro')!.resumen.grupos.flatMap((g) => g.datos).find((d) => d.id === 'oficial')!.nota).toBe('Sin cepo');
  });
  it('lo dudoso no se hace sin que el jugador lo acepte', async () => {
    const j = await abrir();
    const pedido = { tipo: 'actuar', accion: 'fiscal.financiar_con_emision', params: { fraccion: 50 } } as const;
    await j.mesa.recibir({ ...pedido, aceptarRiesgo: false });
    expect(j.ultimo('hecha')).toBeUndefined();
    expect(j.ultimo('examen')!.examen.legalidad!.nivel).toBe('ilegal');
    await j.mesa.recibir({ ...pedido, aceptarRiesgo: true });
    expect(j.ultimo('hecha')).toBeTruthy();
    expect(j.ultimo('cuadro')!.hechos.map((h) => h.texto).join()).toMatch(/Acto ilegal \(Ley 27\.833/);
  });
  it('si no se puede, dice por qué', async () => {
    const j = await abrir();
    await j.mesa.recibir({ tipo: 'actuar', accion: 'fiscal.reestructurar_deuda', params: { quita: 20 }, aceptarRiesgo: true });
    expect(j.ultimo('error')!.mensaje).toBe('No hay deuda en default');
    await j.mesa.recibir({ tipo: 'gabinete' });
    expect(j.ultimo('gabinete')!.gabinete.length).toBeGreaterThan(8);
  });
});

describe('partidas guardadas', () => {
  it('guardar y seguir es lo mismo que no guardar, y que jugar sin pantalla', async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'b2' });
    for (let i = 0; i < 10; i++) await j.mesa.recibir({ tipo: 'un_dia' });
    await j.mesa.recibir({ tipo: 'guardar', nombre: ' Mi partida ' });
    const ficha = j.ultimo('partidas')!.partidas.find((p) => p.nombre === 'Mi partida')!;
    const otra = armar(j.almacen);
    await otra.mesa.recibir({ tipo: 'cargar', id: ficha.id });
    for (let i = 0; i < 12; i++) await otra.mesa.recibir({ tipo: 'un_dia' });
    await otra.mesa.recibir({ tipo: 'guardar', nombre: 'fin' });

    const texto = (await j.almacen.leer('partida:fin'))!;
    const sim = crearPartida(config, { semilla: 'b2' });
    sim.advance(deserialize(texto, config).sim.today - sim.today, { detenerEnDecision: false });
    expect(texto).toBe(serialize(sim));
  });

  it('guarda sola el primer día del mes y al salir', async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'a1' });
    expect(await j.almacen.leer(idAutomatica('a1'))).toBeNull();
    for (let i = 0; i < 60; i++) await j.mesa.recibir({ tipo: 'un_dia' });
    expect((await j.almacen.listar())[0]!.fecha).toMatch(/1 de (enero|febrero) de 2028/);
    await j.mesa.recibir({ tipo: 'salir' });
    expect(j.ultimo('termina')).toBeTruthy();
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'b2' });
    await j.mesa.recibir({ tipo: 'salir' });
    expect((await j.almacen.listar()).map((p) => p.id).sort()).toEqual([idAutomatica('a1'), idAutomatica('b2')]);
    expect((await j.almacen.listar()).find((p) => p.id === idAutomatica('a1'))!.fecha).toMatch(/de febrero de 2028/);
  });

  it('si no se puede guardar, avisa una vez, deja jugar y no pierde la partida sin avisar', async () => {
    const roto = new AlmacenMemoria();
    roto.escribir = async () => {
      throw new Error('sin lugar');
    };
    const j = armar(roto);
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'a1' });
    await j.mesa.recibir({ tipo: 'salir' });
    expect(j.ultimo('error')!.mensaje).toMatch(/No se puede guardar/);
    expect(j.ultimo('termina')).toBeUndefined();
    for (let i = 0; i < 60; i++) await j.mesa.recibir({ tipo: 'un_dia' });
    expect(j.avisos.filter((a) => a.tipo === 'error')).toHaveLength(1);
    await j.mesa.recibir({ tipo: 'guardar', nombre: 'x' });
    expect(j.ultimo('error')!.mensaje).toBe('sin lugar');
    await j.mesa.recibir({ tipo: 'salir' });
    expect(j.ultimo('termina')).toBeTruthy();
  });

  it('explica los pedidos que no puede cumplir', async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'un_dia' });
    expect(j.ultimo('error')!.mensaje).toMatch(/ninguna partida/);
    await j.mesa.recibir({ tipo: 'cargar', id: 'x' });
    expect(j.ultimo('error')!.mensaje).toMatch(/ya no está/);
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'a1' });
    await j.mesa.recibir({ tipo: 'guardar', nombre: '  ' });
    expect(j.ultimo('error')!.mensaje).toMatch(/nombre/);
  });
});

describe('pantalla', () => {
  it('lo más nuevo va primero, y una partida nueva borra lo anterior', async () => {
    const j = armar();
    await j.mesa.recibir({ tipo: 'nueva', semilla: 'a1' });
    for (let i = 0; i < 40; i++) await j.mesa.recibir({ tipo: 'un_dia' });
    const e = j.avisos.reduce(reducir, INICIAL);
    expect(e.hechos.length).toBeGreaterThan(5);
    expect(e.hechos[0]!.dia).toBeGreaterThanOrEqual(e.hechos.at(-1)!.dia);
    expect(reducir(e, j.ultimo('empieza')!).hechos).toEqual([]);
  });
});
