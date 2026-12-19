/**
 * Runs the game for the interface (D-001): the clock and its pauses, the
 * player's answers and the saved games. It knows nothing about workers or the
 * screen: it receives requests and sends notices, so it is tested in Node.
 */
import { ordenConClave, crearPartida, deserialize, formatISO, formatLong, MODO_POR_DEFECTO, serialize, toYMD, type EstadoModos, type Simulation, type SimulationConfig } from '@chorichanta/motor';
import { informes, libro, escenasDelDia, votacionesHechas, type EscenaVotacion, fotografia, glosario, ordenes, recibo, ensayo, archivoPartida, balance, catalogo, historiaDelAnio, propuestas, congreso, crearRelator, diario, economia, elecciones, examinar, gabinete, justicia, legible, modos, mundo, paramsDelMotor, presupuesto, provincias, proyecto, resumir, sociedad, ultimaEleccion, type Hecho } from '@chorichanta/vista';
import type { Almacen } from './almacen';
import { VELOCIDADES, type Aviso, type Pedido, type Velocidad } from './protocolo';

export const ESCENARIO = 'asuncion_2027';
/** One per game (its seed): starting another game does not overwrite it. */
export const idAutomatica = (semilla: string, modo: string = MODO_POR_DEFECTO) => `automatica:${modo === MODO_POR_DEFECTO ? '' : `${modo}:`}${semilla}`;

export interface Entorno {
  almacen: Almacen;
  avisar: (aviso: Aviso) => void;
  /** Calls back after some milliseconds; returns how to cancel. */
  esperar: (ms: number, hacer: () => void) => () => void;
  ahora: () => number;
}

export class Mesa {
  private sim: Simulation | null = null;
  private hechos: Hecho[] = [];
  private velocidad: Velocidad = 0;
  private cancelar: (() => void) | null = null;
  /** The browser refused to save: the game goes on, and the player was told. */
  private sinGuardado = false;
  private escenas = true;
  /** Decisions about to expire for which the clock already stopped once. */
  private readonly avisadas = new Set<string>();

  constructor(private readonly config: SimulationConfig, private readonly entorno: Entorno) {}

  async recibir(p: Pedido): Promise<void> {
    try {
      await this.atender(p);
    } catch (err) {
      this.fallar(err);
    }
  }

  private async atender(p: Pedido): Promise<void> {
    switch (p.tipo) {
      case 'listar':
        return this.listar();
      case 'nueva':
        return this.empezar(crearPartida(this.config, { modo: p.modo ?? MODO_POR_DEFECTO, personaje: p.personaje, semilla: p.semilla || undefined, ajustes: p.ajustes, dificultad: p.dificultad, historico: p.historico }), []);
      case 'historia':
        return this.entorno.avisar({ tipo: 'historia', historia: historiaDelAnio(this.config.contenido, p.anio, formatISO(Math.floor(this.entorno.ahora() / 86_400_000))) });
      case 'modos':
        this.entorno.avisar({ tipo: 'glosario', glosario: glosario(this.config.contenido) });
        return this.entorno.avisar({ tipo: 'modos', modos: modos(this.config.contenido) });
      case 'cargar': {
        this.parar();
        const texto = await this.entorno.almacen.leer(p.id);
        if (texto === null) throw new Error('Esa partida ya no está guardada');
        const { sim, advertencias } = deserialize(texto, this.config);
        return this.empezar(sim, advertencias);
      }
      case 'guardar': {
        const nombre = p.nombre.trim();
        if (!nombre) throw new Error('Ponele un nombre a la partida');
        await this.guardar(`partida:${nombre}`, nombre);
        this.sinGuardado = false;
        this.entorno.avisar({ tipo: 'guardada', nombre });
        return this.listar();
      }
      case 'borrar':
        await this.entorno.almacen.borrar(p.id);
        return this.listar();
      case 'salir':
        this.parar();
        // If it cannot be saved, the first attempt only warns: leaving would lose the game.
        if (this.sim && !this.sinGuardado && !(await this.guardarSola())) return this.mostrar(null);
        this.sim = null;
        this.entorno.avisar({ tipo: 'termina' });
        return this.listar();
      case 'velocidad':
        this.parar();
        this.velocidad = p.velocidad;
        this.mostrar(null);
        return this.programar();
      case 'escenas':
        this.escenas = p.ver;
        return;
      case 'un_dia':
        this.parar();
        return this.correrDia();
      case 'decidir': {
        const yo = this.partida().playerActors()[0];
        const r = this.partida().decide(p.decision, p.opcion, yo?.id ?? '');
        if (!r.ok) throw new Error(r.motivo);
        return this.mostrar(null);
      }
      case 'catalogo':
        return this.entorno.avisar({ tipo: 'catalogo', catalogo: catalogo(this.partida()), propuestas: propuestas(this.partida(), this.partida().playerActors()[0]?.id ?? ''), ordenes: ordenes(this.partida()) });
      case 'examinar':
        return this.entorno.avisar({ tipo: 'examen', examen: examinar(this.partida(), p.accion, p.params) });
      case 'ensayar':
        return this.entorno.avisar({ tipo: 'ensayo', accion: p.accion, ensayo: ensayo(this.partida(), this.config, p.accion, p.params) });
      case 'gabinete':
        return this.entorno.avisar({ tipo: 'gabinete', gabinete: gabinete(this.partida()) });
      case 'congreso':
        return this.entorno.avisar({ tipo: 'congreso', congreso: congreso(this.partida()) });
      case 'provincias':
        return this.entorno.avisar({ tipo: 'provincias', provincias: provincias(this.partida()) });
      case 'economia':
        return this.entorno.avisar({ tipo: 'economia', economia: economia(this.partida()) });
      case 'presupuesto':
        return this.entorno.avisar({ tipo: 'presupuesto', presupuesto: presupuesto(this.partida()) });
      case 'sociedad':
        return this.entorno.avisar({ tipo: 'sociedad', sociedad: sociedad(this.partida()) });
      case 'diario':
        return this.entorno.avisar({ tipo: 'diario', diario: diario(this.partida()) });
      case 'justicia':
        return this.entorno.avisar({ tipo: 'justicia', justicia: justicia(this.partida()) });
      case 'mundo':
        return this.entorno.avisar({ tipo: 'mundo', mundo: mundo(this.partida()) });
      case 'elecciones':
        return this.entorno.avisar({ tipo: 'elecciones', elecciones: elecciones(this.partida()) });
      case 'archivo_partida':
        return this.entorno.avisar({tipo:'archivo_partida', archivo:archivoPartida(this.partida(),p.busqueda,p.pagina)});
      case 'informes':
        return this.entorno.avisar({ tipo: 'informes', informes: informes(this.partida()) });
      case 'libro':
        return this.entorno.avisar({ tipo: 'libro', libro: libro(this.partida()) });
      case 'balance':
        return this.entorno.avisar({ tipo: 'balance', balance: balance(this.partida()) });
      case 'proyecto':
        return this.entorno.avisar({ tipo: 'proyecto', proyecto: proyecto(this.partida(), p.id) });
      case 'actuar': {
        const sim = this.partida();
        // A second click, or a notice that arrives twice: it was already done.
        if (p.clave && ordenConClave(sim.state, p.clave)) return this.mostrar(null);
        const antes = fotografia(sim);
        const r = sim.act(sim.playerActors()[0]?.id ?? '', p.accion, paramsDelMotor(sim, p.accion, p.params), { aceptarRiesgo: p.aceptarRiesgo, ...(p.clave ? { clave: p.clave } : {}) });
        // Its legality changed since it was shown (a day went by): show it again instead of doing it.
        if (r.estado === 'requiere_confirmacion') return this.entorno.avisar({ tipo: 'examen', examen: examinar(sim, p.accion, p.params) });
        if (r.estado !== 'ejecutada') throw new Error(r.motivos.map((m) => legible(sim, m)).join('. '));
        this.entorno.avisar({ tipo: 'hecha', nombre: sim.listActions().find((a) => a.id === p.accion)!.nombre, recibo: recibo(sim, antes) });
        return this.mostrar(null);
      }
    }
  }

  private fallar(err: unknown): void {
    this.parar();
    this.entorno.avisar({ tipo: 'error', mensaje: err instanceof Error ? err.message : String(err) });
    if (this.sim) this.mostrar(null);
  }

  private gobierna(): boolean {
    return !!this.partida().playerActors()[0]?.roles.includes('presidente');
  }

  private partida(): Simulation {
    if (!this.sim) throw new Error('No hay ninguna partida abierta');
    return this.sim;
  }

  private empezar(sim: Simulation, advertencias: string[]): void {
    this.parar();
    this.sim = sim;
    this.hechos = [];
    this.avisadas.clear();
    this.sinGuardado = false;
    const relatar = crearRelator(sim);
    sim.observe('*', (s) => {
      const h = relatar(s);
      if (h) this.hechos.push(h);
    });
    // Nothing can be done before the first day is simulated: the game opens on it.
    if (sim.today < sim.state.meta.fechaInicio) sim.step();
    this.entorno.avisar({ tipo: 'empieza', resumen: resumir(sim), advertencias });
    this.mostrar(null);
  }

  private parar(): void {
    this.cancelar?.();
    this.cancelar = null;
    this.velocidad = 0;
  }

  private programar(): void {
    if (!this.velocidad) return;
    this.cancelar = this.entorno.esperar(1000 / VELOCIDADES[this.velocidad], () => {
      this.cancelar = null;
      void this.enReloj();
    });
  }

  private async enReloj(): Promise<void> {
    try {
      await this.correrDia();
      // It may have been paused, or another speed chosen, while saving.
      if (!this.cancelar) this.programar();
    } catch (err) {
      this.fallar(err);
    }
  }

  /** The decision that the next day would close without an answer, if the player was not warned yet. */
  private porVencer(): string | null {
    const sim = this.partida();
    const yo = sim.playerActors()[0];
    // All of them at once: one warning each meant pressing «Avanzar un día» several times without a day going by (D-118).
    const vencen = yo ? sim.decisions.forActor(yo.id).filter((x) => x.vence !== null && x.vence <= sim.today + 1 && !this.avisadas.has(x.id)) : [];
    if (vencen.length === 0) return null;
    for (const d of vencen) this.avisadas.add(d.id);
    return `${vencen.length === 1 ? `Mañana vence: ${vencen[0]!.titulo}` : `Mañana vencen ${vencen.length} decisiones: ${vencen.map((d) => d.titulo).join('; ')}`}. Si avanzás sin contestar, pasa lo que cada una dice por defecto`;
  }

  private async correrDia(): Promise<void> {
    const sim = this.partida();
    const vence = this.porVencer();
    if (vence) {
      this.parar();
      return this.mostrar(vence);
    }
    const antes = ultimaEleccion(sim);
    const gobernaba = this.gobierna();
    const hechas = votacionesHechas(sim);
    const r = sim.advance(1);
    let pausa: string | null = null;
    const votaciones = this.escenas ? escenasDelDia(sim, hechas) : [];
    if (votaciones.length > 0) {
      this.parar();
      pausa = votaciones.length === 1 ? `Votó ${votaciones[0]!.camara === 'Senado' ? 'el Senado' : 'Diputados'}: ${votaciones[0]!.titulo}` : `Hubo ${votaciones.length} votaciones en el Congreso`;
    }
    // Nobody misses an election night, nor the day they leave the Presidency.
    if (ultimaEleccion(sim) !== antes) {
      this.parar();
      pausa = 'Cerraron las mesas: hay resultados';
    } else if (gobernaba && !this.gobierna()) {
      this.parar();
      pausa = 'Dejaste la Presidencia';
    }
    if (r.motivo === 'decision') {
      this.parar();
      pausa = r.decisiones.length > 1 ? `Tenés ${r.decisiones.length} decisiones nuevas` : `Tenés que decidir: ${r.decisiones[0]!.titulo}`;
    }
    this.mostrar(pausa, votaciones);
    if (toYMD(sim.today).d === 1 && !this.sinGuardado) await this.guardarSola();
  }

  private mostrar(pausa: string | null, votaciones: EscenaVotacion[] = []): void {
    const hechos = this.hechos;
    this.hechos = [];
    this.entorno.avisar({ tipo: 'cuadro', resumen: resumir(this.partida()), hechos, velocidad: this.velocidad, pausa, ...(votaciones.length ? { votaciones } : {}) });
  }

  private async guardar(id: string, nombre: string): Promise<void> {
    const sim = this.partida();
    await this.entorno.almacen.escribir({ id, nombre, fecha: resumir(sim).fecha, guardada: this.entorno.ahora() }, serialize(sim));
  }
  /** Whether it was saved. A failure is told once, and does not stop the game. */
  private async guardarSola(): Promise<boolean> {
    const { semilla } = this.partida().state.meta;
    try {
      const { modo, historico } = this.partida().state.modos as EstadoModos;
      const nombre = historico ? ` (${historico.nombre}, ${historico.desde.slice(0,4)})` : modo === MODO_POR_DEFECTO ? '' : ` (${modos(this.config.contenido).find((m) => m.id === modo)?.nombre ?? modo})`;
      await this.guardar(idAutomatica(semilla, historico?.id ?? modo), `Guardado automático${nombre}, semilla ${semilla}`);
      return true;
    } catch {
      this.sinGuardado = true;
      this.entorno.avisar({ tipo: 'error', mensaje: 'No se puede guardar la partida. Podés seguir jugando, pero si salís se pierde.' });
      return false;
    }
  }
  private async listar(): Promise<void> {
    this.entorno.avisar({ tipo: 'partidas', partidas: await this.entorno.almacen.listar() });
  }
}
