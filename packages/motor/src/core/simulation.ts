import {efectoVigente} from './constitucion-vigente';
import { dictaduraVigente, fechaTexto, requiereCongreso, motivoHistorico, historicoDe } from './regimen';
/**
 * The running simulation: wires systems, state and the core services, and
 * exposes the public API (advance, act, decide, observe).
 */
import {
  combineFindings, isRisky,
  type ActionDef, type ActOptions, type ActOutcome, type ActPreview, type Finding, type LegalityCheck, type Verdict,
} from './actions';
import type { Actor } from './actors';
import { hasRole } from './actors';
import { Bus, type Listener } from './bus';
import { formatAR, parseISO, type Day } from './calendar';
import type { Cause } from './cause';
import { runsOn, FASES } from './clock';
import { evaluate, type Condition } from './conditions';
import { DecisionStore, type PendingDecision } from './decisions';
import { applyEffects, EffectError, type Effect, type EffectRuntime, type EffectTypeDef } from './effects';
import { History } from './history';
import { Ledger } from './ledger';
import { ModifierStore } from './modifiers';
import { buildRegistries, ContentValidationError, validateContent, validateScenario, type Registries } from './registry';
import { hashToState, Rng, rngStream } from './rng';
import { Scheduler } from './scheduler';
import type { ActorSeed, GameState, Scenario } from './state';
import type { ContentBundle, InitContext, ProcessContext, ProcessDef, ReadContext, SimContext, SystemDef } from './system';
import type { FactorRegistry, VariableRegistry } from './variables';

export interface SimulationConfig {
  sistemas: SystemDef<any>[];
  /** Raw content bundle; it is validated (and normalized) on creation. */
  contenido: ContentBundle;
  hashContenido?: string;
}

export interface CreateOptions {
  /** Scenario id (from content) or a scenario object. */
  escenario: string | Scenario;
  semilla?: string;
}

export interface AdvanceResult {
  dias: number;
  motivo: 'completado' | 'decision';
  /** New decisions for player-controlled actors that stopped the advance. */
  decisiones: PendingDecision[];
}

export type DecideOutcome = { ok: true } | { ok: false; motivo: string };

export interface Prepared {
  config: SimulationConfig;
  registries: Registries;
  contenido: ContentBundle;
}

interface RegisteredProcess {
  system: SystemDef<any>;
  def: ProcessDef<any>;
  ctx: ProcessContext<any>;
  rank: number;
}

export class Simulation implements EffectRuntime {
  readonly variables: VariableRegistry;
  readonly factors: FactorRegistry;
  readonly modifiers: ModifierStore;
  readonly scheduler: Scheduler;
  readonly history: History;
  readonly ledger: Ledger;
  readonly decisions: DecisionStore;
  readonly bus = new Bus();
  readonly contenido: ContentBundle;
  readonly config: SimulationConfig;
  readonly registries: Registries;

  private readonly processes: RegisteredProcess[] = [];
  private readonly actions = new Map<string, ActionDef<any>>();
  private readonly checks: LegalityCheck[] = [];
  private readonly services = new Map<string, unknown>();
  private readonly externalCtx: ReadContext;

  // ---------------------------------------------------------------- creation

  static prepare(config: SimulationConfig): Prepared {
    const registries = buildRegistries(config.sistemas);
    const { contenido, problemas } = validateContent(config.contenido, registries);
    if (problemas.length > 0) throw new ContentValidationError(problemas);
    return { config, registries, contenido };
  }

  static create(config: SimulationConfig, options: CreateOptions): Simulation {
    const prepared = Simulation.prepare(config);
    const escenarios = prepared.contenido['nucleo.escenarios'] as Scenario[];
    let escenario: Scenario | undefined;
    if (typeof options.escenario === 'string') {
      escenario = escenarios.find((e) => e.id === options.escenario);
      if (!escenario) throw new Error(`Escenario inexistente: "${options.escenario}"`);
    } else {
      // A scenario given as an object goes through the same validation as content.
      const r = validateScenario(options.escenario, prepared.registries);
      if (r.problemas.length > 0) throw new ContentValidationError(r.problemas);
      escenario = r.escenario as Scenario;
    }

    const semilla = options.semilla ?? escenario.semilla ?? 'chorichanta';
    const fechaInicio = parseISO(escenario.fecha_inicio);
    const state: GameState = {
      meta: {
        formato: 'chorichanta',
        escenario,
        fechaInicio,
        dia: fechaInicio - 1,
        semilla,
        rng: { semilla, flujos: {} },
        secuencia: 0,
      },
      nucleo: { flags: {}, actores: {}, agenda: [], modificadores: [], decisiones: [], historial: [], libro: [] },
    };
    const agregarActor = (a: ActorSeed, origen: string): void => {
      if (state.nucleo.actores[a.id]) throw new Error(`Actor repetido: "${a.id}" (${origen})`);
      state.nucleo.actores[a.id] = { ...a, roles: [...a.roles] };
    };
    for (const a of escenario.actores) agregarActor(a, 'escenario');
    for (const s of prepared.registries.ordered) {
      const init: InitContext = {
        escenario,
        fechaInicio,
        contenido: prepared.contenido,
        rng: rngStream(state.meta.rng, `init:${s.id}`),
      };
      state[s.id] = s.estadoInicial(init);
      for (const a of s.actoresIniciales?.(init, state[s.id]) ?? []) agregarActor(a, `sistema ${s.id}`);
    }
    return new Simulation(prepared, state);
  }

  /** Rebuilds a simulation around an existing (e.g. loaded) state. */
  static fromState(prepared: Prepared, state: GameState): Simulation {
    return new Simulation(prepared, state);
  }

  private constructor(prepared: Prepared, readonly state: GameState) {
    this.config = prepared.config;
    this.registries = prepared.registries;
    this.contenido = prepared.contenido;
    this.variables = prepared.registries.variables;
    this.factors = prepared.registries.factors;
    this.modifiers = new ModifierStore(state.nucleo.modificadores);
    this.scheduler = new Scheduler(state.nucleo.agenda);
    this.history = new History(state.nucleo.historial);
    this.ledger = new Ledger(state.nucleo.libro);
    this.decisions = new DecisionStore(state.nucleo.decisiones);
    this.externalCtx = this.makeReadContext();

    let rank = 0;
    for (const s of this.registries.ordered) {
      if (s.servicio) this.services.set(s.id, s.servicio(this.contenido, state.meta.escenario, () => this.state[s.id]));
      for (const a of s.acciones ?? []) {
        if (this.actions.has(a.id)) throw new Error(`Acción registrada dos veces: "${a.id}"`);
        if (a.sistema !== s.id) throw new Error(`La acción "${a.id}" declara sistema "${a.sistema}" pero la registra "${s.id}"`);
        this.actions.set(a.id, a);
      }
      for (const c of s.controlesLegalidad ?? []) this.checks.push({ ...c, dueno: s.id });
      const sysCtx = this.makeContext(s.id);
      for (const [pattern, handler] of Object.entries(s.suscripciones ?? {})) {
        this.bus.on(pattern, (signal) => handler(signal, sysCtx));
      }
      for (const p of s.procesos ?? []) {
        this.processes.push({ system: s, def: p, ctx: this.makeProcessContext(s), rank: rank++ });
      }
    }
    this.processes.sort((a, b) => FASES[a.def.fase] - FASES[b.def.fase] || a.rank - b.rank);
  }

  // ------------------------------------------------------- EffectRuntime

  get today(): Day {
    return this.state.meta.dia;
  }

  effectType(op: string): EffectTypeDef | undefined {
    return this.registries.effectTypes.get(op);
  }

  nextId(prefix: string): string {
    this.state.meta.secuencia += 1;
    return `${prefix}-${this.state.meta.secuencia}`;
  }

  rng(flujo: string): Rng {
    return rngStream(this.state.meta.rng, flujo);
  }

  // ------------------------------------------------------------ contexts

  private makeContext(writer?: string): SimContext {
    const sim = this;
    return {
      get hoy() {
        return sim.today;
      },
      get estado() {
        return sim.state;
      },
      aplicar: (efectos: readonly Effect[], causa: Cause) => applyEffects(sim, efectos, causa, writer),
      emitir: (nombre: string, datos?: unknown, causa?: Cause) =>
        sim.bus.emit({ nombre, datos: datos ?? null, dia: sim.today, ...(causa ? { causa } : {}) }),
      // Systems evaluate "in game" (azar consumes the shared stream); outside code never does.
      evaluar: (condicion: Condition, self?: unknown) =>
        writer ? sim.evaluateInGame(condicion, self) : sim.evaluate(condicion, self),
      historial: sim.history,
      modificadores: sim.modifiers,
      rng: (flujo: string) => sim.rng(flujo),
      parametro: <T>(clave: string) => sim.state.meta.escenario.parametros[clave] as T | undefined,
      contenido: <T>(tipo: string) => {
        if (!(tipo in sim.contenido)) throw new Error(`Contenido inexistente: "${tipo}"`);
        return sim.contenido[tipo] as T;
      },
      servicio: <T>(id: string) => {
        if (!sim.services.has(id)) throw new Error(`El sistema "${id}" no ofrece servicio`);
        return sim.services.get(id) as T;
      },
      nuevoId: (prefijo: string) => sim.nextId(prefijo),
      acciones: () => sim.listActions(),
      previsualizar: (actorId: string, accionId: string, params?: unknown) => sim.preview(actorId, accionId, params ?? {}),
      actuar: (actorId: string, accionId: string, params?: unknown, opciones?: ActOptions) =>
        sim.act(actorId, accionId, params ?? {}, opciones ?? {}),
      decisionesDe: (actorId: string) => sim.decisions.forActor(actorId),
      decidir: (decisionId: string, opcionId: string, actorId: string) => sim.decide(decisionId, opcionId, actorId),
    };
  }

  /** A context with no way to change state, not even at runtime. */
  private makeReadContext(): ReadContext {
    const full = this.makeContext();
    const sim = this;
    return {
      get hoy() {
        return sim.today;
      },
      get estado() {
        return sim.state;
      },
      evaluar: full.evaluar,
      historial: full.historial,
      modificadores: full.modificadores,
      parametro: full.parametro,
      contenido: full.contenido,
      servicio: full.servicio,
    };
  }

  private makeProcessContext(system: SystemDef<any>): ProcessContext<any> {
    const base = this.makeContext(system.id);
    const sim = this;
    return Object.defineProperties(base, {
      propio: { get: () => sim.state[system.id], enumerable: true },
      rngPropio: { get: () => sim.rng(system.id), enumerable: true },
    }) as ProcessContext<any>;
  }

  /**
   * Read-only context for code outside the systems (tools, UI). It cannot
   * change state: the game changes only through `act`/`decide` (D-007).
   */
  get contexto(): ReadContext {
    return this.externalCtx;
  }

  /**
   * Applies effects from outside the game loop. ONLY for scenario setup, tests
   * and development tools: it bypasses roles, legality and the action record.
   */
  inyectar(efectos: readonly Effect[], causa: Cause): void {
    applyEffects(this, efectos, causa);
    this.bus.flush();
  }

  /**
   * Read-only evaluation: `azar` draws from a throwaway stream derived from the
   * seed and the day, so looking at the game (e.g. from the UI) never changes
   * its future (D-009).
   */
  evaluate(condicion: Condition, self?: unknown): boolean {
    const lectura = new Rng(hashToState(`${this.state.meta.semilla}::lectura::${this.today}`));
    return this.evaluateWith(condicion, lectura, self);
  }

  /** In-game evaluation (systems, actions): `azar` consumes the shared stream. */
  evaluateInGame(condicion: Condition, self?: unknown): boolean {
    return this.evaluateWith(condicion, this.rng('condiciones'), self);
  }

  private evaluateWith(condicion: Condition, rng: Rng, self?: unknown): boolean {
    return evaluate(condicion, {
      state: this.state,
      today: this.today,
      history: this.history,
      rng,
      ...(self !== undefined ? { self } : {}),
    });
  }

  service<T>(id: string): T {
    return this.externalCtx.servicio<T>(id);
  }

  // ---------------------------------------------------------------- time

  /** Simulates exactly one day (§2.2). */
  step(): void {
    const today = this.state.meta.dia + 1;
    this.state.meta.dia = today;

    for (const m of this.modifiers.expire(today)) {
      this.bus.emit({ nombre: 'nucleo.modificadorVencido', datos: { id: m.id, clave: m.clave }, dia: today, causa: m.causa });
    }

    for (const item of this.scheduler.takeDue(today)) {
      const causa: Cause = { tipo: 'agendado', id: item.id, origen: item.causa };
      if (item.efectos) this.applyDeferred(item.efectos, causa, item.escritor, `agenda:${item.id}`);
      if (item.evento) this.bus.emit({ nombre: 'agenda.evento', datos: { evento: item.evento }, dia: today, causa });
      if (item.senal) this.bus.emit({ nombre: item.senal.nombre, datos: item.senal.datos ?? null, dia: today, causa });
    }
    this.bus.flush();

    for (const d of this.decisions.expire(today)) this.resolveDecision(d, d.porDefecto, true);
    this.bus.flush();

    for (const p of this.processes) {
      if (!runsOn(p.def.frecuencia, today)) continue;
      p.def.ejecutar(p.ctx);
      this.bus.flush();
    }

    this.ledger.prune(today);
  }

  /**
   * Advances up to `dias` days. Stops early (by default) when a new decision
   * appears for a player-controlled actor: the automatic pause of D-001.
   */
  advance(dias: number, opciones: { detenerEnDecision?: boolean } = {}): AdvanceResult {
    if (!Number.isInteger(dias) || dias < 0) throw new Error(`Cantidad de días inválida: ${dias}`);
    const detener = opciones.detenerEnDecision ?? true;
    for (let i = 1; i <= dias; i++) {
      this.step();
      if (detener) {
        const nuevas = this.decisions
          .all()
          .filter((d) => d.creada === this.today && this.state.nucleo.actores[d.actor]?.controlador === 'jugador');
        if (nuevas.length > 0) return { dias: i, motivo: 'decision', decisiones: nuevas };
      }
    }
    return { dias, motivo: 'completado', decisiones: [] };
  }

  // ------------------------------------------------------------- actions

  listActions(): ActionDef<any>[] {
    return [...this.actions.values()];
  }

  /**
   * Shared first half of the pipeline: role, parameters, availability and
   * legality. Availability conditions are evaluated read-only: checking an
   * action never consumes randomness.
   */
  private check(
    actorId: string,
    actionId: string,
    rawParams: unknown,
  ):
    | { estado: 'imposible' | 'no_disponible'; motivos: string[] }
    | { estado: 'disponible'; veredicto: Verdict; actor: Actor; action: ActionDef<any>; params: unknown; ctx: SimContext; findings: Finding[] } {
    const actor = this.state.nucleo.actores[actorId];
    if (!actor) return { estado: 'imposible', motivos: [`Actor inexistente: "${actorId}"`] };
    const action = this.actions.get(actionId);
    if (!action) return { estado: 'imposible', motivos: [`Acción inexistente: "${actionId}"`] };
    if (!action.roles.some((r) => hasRole(actor, r))) {
      return { estado: 'imposible', motivos: [`${actor.nombre} no tiene un rol que permita "${action.nombre}"`] };
    }

    let params: unknown = rawParams;
    if (action.parametros) {
      const parsed = action.parametros.safeParse(rawParams);
      if (!parsed.success) {
        return { estado: 'no_disponible', motivos: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) };
      }
      params = parsed.data;
    }

    const ctx = this.makeContext(action.sistema);
    const motivoEpoca = motivoHistorico(this.state,this.today,action.id,params);
    if (motivoEpoca) return { estado:'no_disponible', motivos:[motivoEpoca] };
    if (action.condicion && !this.evaluate(action.condicion)) {
      return { estado: 'no_disponible', motivos: ['No se cumplen las condiciones de la acción'] };
    }
    const motivos = action.disponible?.(ctx, actor, params) ?? [];
    if (motivos.length > 0) return { estado: 'no_disponible', motivos };
    if (historicoDe(this.state)) { const m=motivoHistorico(this.state,this.today,action.id,params,action.encuadre?.(ctx,actor,params)?.instrumento); if(m)return {estado:'no_disponible',motivos:[m]}; }

    const facto = dictaduraVigente(this.state, this.today);
    // Without a Congress the President's measures go by norms with the force of law (D-111); nobody else legislates.
    if (facto && (requiereCongreso(action) || (action.encuadre?.(ctx, actor, params)?.instrumento === 'ley' && !hasRole(actor, 'presidente')))) return { estado: 'no_disponible', motivos: ['Las instituciones legislativas y electorales están suspendidas durante la ruptura institucional'] };
    if(efectoVigente(this.state,'dnu')==='sin_dnu'&&action.encuadre?.(ctx,actor,params)?.instrumento==='dnu')return {estado:'no_disponible',motivos:['La Constitución reformada no habilita decretos de necesidad y urgencia']};
    const findings: Finding[] = [];
    for (const check of this.checks) {
      if ((check.regimen ?? 'constitucional') !== 'siempre' && (check.regimen === 'facto') !== facto) continue;
      if (check.aplica(action, params, actor, ctx)) findings.push({ control: check.id, ...check.evaluar(action, params, actor, ctx) });
    }
    return { estado: 'disponible', veredicto: combineFindings(findings), actor, action, params, ctx, findings };
  }

  /** Availability and legality of an action, without executing it. */
  preview(actorId: string, actionId: string, rawParams: unknown = {}): ActPreview {
    const r = this.check(actorId, actionId, rawParams);
    return r.estado === 'disponible' ? { estado: 'disponible', veredicto: r.veredicto } : r;
  }

  /** The single action pipeline for player and AI (§2.12). */
  act(actorId: string, actionId: string, rawParams: unknown = {}, options: ActOptions = {}): ActOutcome {
    // Nothing can be done before the first day is simulated (it would be dated before the game starts).
    if (this.today < this.state.meta.fechaInicio) {
      return { estado: 'imposible', motivos: [`La partida empieza el ${fechaTexto(this.state,this.state.meta.fechaInicio)}: avanzá al primer día para actuar`] };
    }
    const r = this.check(actorId, actionId, rawParams);
    if (r.estado !== 'disponible') return r;
    const { actor, action, params, ctx, findings, veredicto } = r;
    if (isRisky(veredicto) && !options.aceptarRiesgo) return { estado: 'requiere_confirmacion', veredicto };

    const efectos = action.ejecutar(ctx, actor, params);
    const causa: Cause = { tipo: 'accion', id: action.id, actor: actor.id };
    applyEffects(this, efectos, causa, action.sistema);
    this.history.add({
      id: this.nextId('hecho'),
      dia: this.today,
      tipo: 'accion',
      etiquetas: [action.id, ...(action.etiquetas ?? []), `legalidad:${veredicto.nivel}`],
      actores: [actor.id],
      // A JSON copy: history must not change if the caller mutates its object, and must stay serializable.
      datos: {
        accion: action.id,
        parametros: JSON.parse(JSON.stringify(params ?? null)) as unknown,
        legalidad: veredicto.nivel,
        fuentes: findings.flatMap((f) => f.fuentes),
      },
      importancia: isRisky(veredicto) ? 3 : 1,
      causa,
    });
    this.bus.emit({ nombre: 'nucleo.accionEjecutada', datos: { accion: action.id, actor: actor.id, legalidad: veredicto.nivel, ...(options.clave ? { clave: options.clave } : {}), parametros: JSON.parse(JSON.stringify(params ?? null)) as unknown }, dia: this.today, causa });
    if (isRisky(veredicto)) {
      this.bus.emit({ nombre: 'nucleo.accionIrregular', datos: { accion: action.id, actor: actor.id, veredicto }, dia: this.today, causa });
    }
    this.bus.flush();
    return { estado: 'ejecutada', veredicto, efectos };
  }

  // ----------------------------------------------------------- decisions

  decide(decisionId: string, opcionId: string, actorId: string): DecideOutcome {
    const d = this.decisions.get(decisionId);
    if (!d) return { ok: false, motivo: `Decisión inexistente o ya resuelta: "${decisionId}"` };
    if (d.actor !== actorId) return { ok: false, motivo: 'Esa decisión corresponde a otro actor' };
    if (!d.opciones.some((o) => o.id === opcionId)) return { ok: false, motivo: `Opción inexistente: "${opcionId}"` };
    this.decisions.take(decisionId);
    this.resolveDecision(d, opcionId, false);
    this.bus.flush();
    return { ok: true };
  }

  /**
   * Applies effects that were written in the past (decision options, agenda
   * items). The world may have changed since then (the ministry no longer
   * exists, the province was intervened): if they no longer apply, nothing is
   * applied (lists are atomic), the failure is remembered and the day goes on.
   */
  private applyDeferred(efectos: readonly Effect[], causa: Cause, escritor: string | undefined, origen: string): void {
    try {
      applyEffects(this, efectos, causa, escritor);
    } catch (err) {
      if (!(err instanceof EffectError)) throw err;
      this.history.add({
        id: this.nextId('hecho'),
        dia: this.today,
        tipo: 'efectos_sin_aplicar',
        etiquetas: [origen],
        actores: causa.actor ? [causa.actor] : [],
        datos: { motivo: err.message },
        importancia: 1,
        causa,
      });
      this.bus.emit({ nombre: 'nucleo.efectosSinAplicar', datos: { origen, motivo: err.message }, dia: this.today, causa });
    }
  }

  private resolveDecision(d: PendingDecision, opcionId: string | undefined, vencida: boolean): void {
    const opcion = opcionId ? d.opciones.find((o) => o.id === opcionId) : undefined;
    const causa: Cause = { tipo: 'decision', id: `${d.id}:${opcion?.id ?? 'sin_respuesta'}`, actor: d.actor, origen: d.causa };
    if (opcion) this.applyDeferred(opcion.efectos, causa, d.escritor, `decision:${d.id}`);
    this.history.add({
      id: this.nextId('hecho'),
      dia: this.today,
      tipo: opcion ? 'decision' : 'decision_ignorada',
      etiquetas: [d.tipo, ...(vencida ? ['vencida'] : [])],
      actores: [d.actor],
      datos: { decision: d.id, opcion: opcion?.id ?? null, titulo: d.titulo },
      importancia: 1,
      causa,
    });
    this.bus.emit({
      nombre: vencida ? 'nucleo.decisionVencida' : 'nucleo.decisionTomada',
      datos: { id: d.id, actor: d.actor, opcion: opcion?.id ?? null },
      dia: this.today,
      causa,
    });
  }

  // ---------------------------------------------------------- observers

  /** Read-only subscription for code outside the systems (CLI, UI). */
  observe(pattern: string, listener: Listener): () => void {
    return this.bus.on(pattern, listener);
  }

  playerActors(): Actor[] {
    return Object.values(this.state.nucleo.actores).filter((a) => a.controlador === 'jugador');
  }
}
