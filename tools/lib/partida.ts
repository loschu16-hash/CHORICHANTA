/** Plays one game with an automatic player and says how it went (Etapa 11A). */
import {
  crearPartida, esOficialista, hashToState, MODO_POR_DEFECTO, parseISO, Rng, sistemasDelJuego, toYMD, weekday,
  type ContentBundle, type EstadoConflictos, type EstadoCongreso, type EstadoConstitucion, type EstadoEconomia, type EstadoElecciones, type EstadoEncuestas, type EstadoFiscal, type EstadoModos, type EstadoPresupuesto,
} from '@chorichanta/motor';
import { Jugada, type Estilo } from './estilos';

export interface Partida {
  estilo: string;
  semilla: string;
  /** Still President on the last day of the first term. */
  terminoMandato: boolean;
  /** How and when they left before time. */
  salida: string | null;
  compitio: boolean;
  reelecto: boolean;
  /** What polls said at the end of each year in office. */
  aprobacion: number[];
  /** True monthly inflation: mean of the term, and of its last year. */
  inflacion: number;
  inflacionFinal: number;
  pobreza: number;
  desocupacion: number;
  /** Activity and real wages against the start (100). */
  actividad: number;
  actividadMinima: number;
  salario: number;
  reservas: number;
  reservasMinimas: number;
  riesgo: number;
  deuda: number;
  /** Primary result over GDP, mean of the term. */
  primario: number;
  defaults: number;
  corridas: number;
  leyes: number;
  /** Deputies of the Government's camp at the end. */
  diputados: number;
  protestas: number;
  pazSocial: number;
  legitimidad: number;
  ilegales: number;
  decisionesPorMes: number;
  /** Share of the mode's objectives met, of those already measured. */
  objetivos: boolean[];
  agotadas: number;
}

export function jugar(contenido: ContentBundle, estilo: Estilo, semilla: string, dias: number, modo = MODO_POR_DEFECTO): Partida {
  const sim = crearPartida({ sistemas: sistemasDelJuego(), contenido }, { modo, semilla });
  const yo = sim.playerActors()[0]!.id;
  if (estilo.ia) sim.state.nucleo.actores[yo]!.controlador = 'ia';
  // Its own dice: they must not touch the game's.
  const j = new Jugada(sim, yo, new Rng(hashToState(`${semilla}::${estilo.id}`)));
  const est = <T>(id: string) => sim.state[id] as T;
  const inicio = sim.state.meta.fechaInicio;
  const fin = parseISO(`${toYMD(inicio).y + 4}-12-09`);
  const gobierna = () => sim.state.nucleo.actores[yo]!.roles.includes('presidente');

  const cuenta = { decisiones: 0, protestas: 0, defaults: 0, corridas: 0, ilegales: 0 };
  sim.observe('nucleo.decisionPendiente', (s) => void ((s.datos as { actor: string }).actor === yo && cuenta.decisiones++));
  sim.observe('conflictos.medida', (s) => void ((s.datos as { evento: string }).evento === 'empieza' && cuenta.protestas++));
  sim.observe('fiscal.default', () => void cuenta.defaults++);
  sim.observe('economia.corrida', (s) => void ((s.datos as { evento: string }).evento === 'empieza' && cuenta.corridas++));
  sim.observe('nucleo.accionIrregular', (s) => void ((s.datos as { actor: string }).actor === yo && cuenta.ilegales++));

  const aprobacion: number[] = [];
  const inflaciones: number[] = [];
  const primarios: number[] = [];
  let reservasMinimas = Infinity;
  let actividadMinima = Infinity;
  let salida: string | null = null;
  let terminoMandato = false;
  let compitio = false;
  let diasEnElCargo = 0;
  let cierre: Pick<Partida, 'pobreza' | 'desocupacion' | 'actividad' | 'salario' | 'reservas' | 'riesgo' | 'deuda' | 'diputados' | 'pazSocial' | 'legitimidad' | 'agotadas'> | null = null;
  const fotografiar = () => {
    const eco = est<EstadoEconomia>('economia');
    const fis = est<EstadoFiscal>('fiscal');
    const con = est<EstadoCongreso>('congreso');
    cierre = {
      pobreza: eco.social.pobreza, desocupacion: eco.trabajo.desempleo, actividad: eco.actividad.emae, salario: eco.trabajo.salarioReal, reservas: eco.externo.reservas, riesgo: eco.mercado.riesgoPais, deuda: fis.indicadores.deudaPBI,
      diputados: Object.values(con.bancas).filter((b) => b.camara === 'diputados' && esOficialista(con, b)).length, pazSocial: est<EstadoConflictos>('conflictos').pazSocial,
      legitimidad: est<EstadoConstitucion>('constitucion').legitimidad, agotadas: fis.ejecucion.anio === est<EstadoPresupuesto>('presupuesto').vigente.anio ? fis.ejecucion.agotadas.length : 0,
    };
  };

  for (let d = 0; d < dias; d++) {
    const antes = gobierna();
    sim.step();
    if (antes && !gobierna() && sim.today <= fin) {
      const { y, m } = toYMD(sim.today);
      salida = `${y}-${String(m).padStart(2, '0')}`;
      fotografiar();
    }
    if (gobierna()) {
      diasEnElCargo++;
      for (const dec of estilo.ia ? [] : sim.decisions.forActor(yo).slice()) {
        const opcion = estilo.decidir(dec, j);
        if (opcion) sim.decide(dec.id, opcion, yo);
      }
      if (weekday(sim.today) === 1) estilo.semana?.(j);
    }
    const eco = est<EstadoEconomia>('economia');
    if (sim.today <= fin && !salida) {
      reservasMinimas = Math.min(reservasMinimas, eco.externo.reservas);
      actividadMinima = Math.min(actividadMinima, eco.actividad.emae);
      if (toYMD(sim.today).d === 1) {
        inflaciones.push(eco.precios.inflacionMensual);
        primarios.push(est<EstadoFiscal>('fiscal').indicadores.resultadoPrimarioPBI);
      }
      if ((sim.today - inicio) % 365 === 364) aprobacion.push(est<EstadoEncuestas>('encuestas').percibida ?? NaN);
    }
    compitio ||= est<EstadoElecciones>('elecciones').formulas.some((f) => f.presidente === yo);
    if (sim.today === fin && gobierna()) {
      terminoMandato = true;
      fotografiar();
    }
  }
  if (!cierre) fotografiar();
  const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
  return {
    estilo: estilo.id, semilla, terminoMandato, salida, compitio, reelecto: terminoMandato && sim.today > fin && gobierna(), aprobacion,
    inflacion: media(inflaciones), inflacionFinal: media(inflaciones.slice(-12)), primario: media(primarios), reservasMinimas, actividadMinima, ...cierre!,
    defaults: cuenta.defaults, corridas: cuenta.corridas, leyes: Object.values(est<EstadoCongreso>('congreso').proyectos).filter((p) => p.autor === yo && p.tipo === 'ley' && p.etapa === 'promulgado').length,
    objetivos: Object.values(est<EstadoModos>('modos').resultados), protestas: cuenta.protestas, ilegales: cuenta.ilegales, decisionesPorMes: (30 * cuenta.decisiones) / Math.max(1, diasEnElCargo),
  };
}
