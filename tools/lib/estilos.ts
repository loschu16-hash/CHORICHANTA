/**
 * Automatic players (Etapa 11A, D-082): ways of playing, to measure whether
 * the game answers to them. They only do what a person can do from the screen:
 * read what is published and use `act` and `decide`.
 */
import {
  enTramite, formatISO, parseISO, reclamoDe, toYMD,
  type CatalogoExterior, type DatosGrupos, type EstadoActores, type EstadoConflictos, type EstadoCongreso, type EstadoEconomia, type EstadoEjecutivo, type EstadoFiscal, type EstadoInformacion,
  type EstadoPresupuesto, type EstadoProvincias, type PendingDecision, type Rng, type Simulation,
} from '@chorichanta/motor';

export interface Estilo {
  id: string;
  descripcion: string;
  /** Whether the engine's own AI plays instead. */
  ia?: boolean;
  /** What it does on Mondays. */
  semana?(j: Jugada): void;
  /** Which option it takes; null = lets it expire. */
  decidir(d: PendingDecision, j: Jugada): string | null;
}

/** A player's hands: the simulation seen and touched as a person would. */
export class Jugada {
  constructor(readonly sim: Simulation, readonly yo: string, readonly rng: Rng) {}
  est<T>(id: string): T {
    return this.sim.state[id] as T;
  }
  hacer(accion: string, params: object = {}, aceptarRiesgo = false): boolean {
    return this.sim.act(this.yo, accion, params, { aceptarRiesgo }).estado === 'ejecutada';
  }
  get hoy() {
    return { ...toYMD(this.sim.today), dia: this.sim.today };
  }
  /** Once every `semanas`, counted from the start. */
  cada(semanas: number, resto = 0): boolean {
    return Math.floor((this.sim.today - this.sim.state.meta.fechaInicio) / 7) % semanas === resto;
  }
  ultimo(indicador: string, clave: string, si = 0): number {
    return this.est<EstadoInformacion>('informacion').ultimo[indicador]?.valores[clave] ?? si;
  }
}

const aporte = (objetivos: string[]) => (d: PendingDecision): string =>
  [...d.opciones].sort((a, b) => objetivos.reduce((s, o) => s + (b.aportes?.[o] ?? 0) - (a.aportes?.[o] ?? 0), 0))[0]!.id;

// ---------------------------------------------------------------- things several styles do

const LUGARES = ['buenos_aires', 'cordoba', 'santa_fe', 'caba', 'mendoza', 'tucuman'];
/** Runs for President, and once a week campaigns a little: a rally where there are most people, an ad and some money. */
const postularse = (j: Jugada) => {
  if (j.hoy.y % 4 !== 3) return;
  j.hacer('elecciones.postularse');
  j.hacer('campania.recaudar', { origen: 'empresarios' });
  j.hacer('campania.acto', { provincia: LUGARES[Math.floor(j.hoy.d / 5) % LUGARES.length]! });
  j.hacer('campania.aviso', { tono: 'propuesta' });
};
const presupuesto = (j: Jugada) => {
  if (j.hoy.m !== 9 || j.hoy.d > 14 || j.est<EstadoPresupuesto>('presupuesto').proyecto?.anio === j.hoy.y + 1) return;
  j.hacer('presupuesto.presentar_proyecto', { inflacion_proyectada: Math.round(j.ultimo('ipc', 'interanual', 12 * j.ultimo('ipc', 'variacion', 2)) * 10) / 10, autorizacion_deuda_usd: 8000 });
};
/** A vacant ministry is filled with the first person who says yes. */
const cubrirVacantes = (j: Jugada) => {
  const e = j.est<EstadoEjecutivo>('ejecutivo');
  const cargos = [['jefe_gabinete', e.jefatura.titular], ...Object.values(e.ministerios).map((m) => [`ministro:${m.id}`, m.titular])] as [string, string | null][];
  for (const [cargo, titular] of cargos) {
    if (titular) continue;
    for (const p of Object.values(j.est<EstadoActores>('actores').personajes)) if (p.id !== j.yo && p.activo && j.hacer('ejecutivo.ofrecer_cargo', { cargo, personaje: p.id })) break;
  }
};
/** Offers the groups in conflict what they lost, times `cuanto`. */
const negociar = (j: Jugada, cuanto: number) => {
  const datos = j.sim.contenido['conflictos.grupos'] as DatosGrupos;
  for (const m of Object.values(j.est<EstadoConflictos>('conflictos').medidas)) {
    const g = datos.grupos.find((x) => x.id === m.grupo)!;
    if (m.etapa === 'terminada' || g.concesion.tipo === 'politica') continue;
    const pedido = reclamoDe({ estado: j.sim.state, contenido: <T>(k: string) => j.sim.contenido[k] as T }, g);
    j.hacer('conflictos.negociar', { grupo: g.id, mejora: Math.max(1, Math.round(pedido * cuanto)) });
  }
};
const discursoDeApertura = (j: Jugada, tono: string) => void (j.hoy.m === 2 && j.hoy.d > 19 && j.hacer('ejecutivo.discurso_apertura', { tono }));
/** The policy rate as so many times the published inflation, per year. */
const tasa = (j: Jugada, veces: number) => {
  const tna = Math.max(5, Math.round(12 * j.ultimo('ipc', 'variacion', 2) * veces));
  if (Math.abs(tna - j.est<EstadoEconomia>('economia').politica.tasaPolitica) >= 3) j.hacer('economia.fijar_tasa', { tna }, true);
};
const devaluacionMensual = (j: Jugada, veces: number) => {
  const mensual = Math.max(0, Math.round(j.ultimo('ipc', 'variacion', 2) * veces * 10) / 10);
  if (Math.abs(mensual - j.est<EstadoEconomia>('economia').politica.crawlMensual) >= 0.2) j.hacer('economia.fijar_crawl', { mensual }, true);
};
const peorGobernador = (j: Jugada, posicion = 0) =>
  Object.entries(j.est<EstadoProvincias>('provincias').jurisdicciones).filter(([, p]) => p.gobernador && !p.intervencion).sort((a, b) => a[1].alineamiento - b[1].alineamiento)[posicion]?.[0];
/** Moves credit from where it is left over to the items that run out before the year does. */
const reasignar = (j: Jugada) => {
  const { vigente } = j.est<EstadoPresupuesto>('presupuesto');
  const { ejecucion } = j.est<EstadoFiscal>('fiscal');
  const { y, dia } = j.hoy;
  const fraccion = (dia - parseISO(`${y}-01-01`) + 1) / 365;
  if (ejecucion.anio !== y || fraccion < 0.3) return;
  const proyeccion = Object.entries(vigente.creditos).map(([id, credito]) => ({ id, credito, sobra: credito - (ejecucion.pagado[id] ?? 0) / fraccion })).sort((a, b) => a.sobra - b.sobra);
  const [falta, excede] = [proyeccion[0]!, proyeccion.at(-1)!];
  if (falta.sobra < 0 && excede.sobra > 0) j.hacer('presupuesto.reestructurar', { desde: excede.id, hacia: falta.id, monto: Math.round(Math.min(excede.sobra / 2, -falta.sobra, excede.credito * 0.02)) });
};

// ---------------------------------------------------------------- the styles

export const ESTILOS: Estilo[] = [
  { id: 'ausente', descripcion: 'No hace nada y deja vencer todo', decidir: () => null },
  { id: 'al_azar', descripcion: 'Contesta cualquier cosa', semana: postularse, decidir: (d, j) => d.opciones[j.rng.int(0, d.opciones.length - 1)]!.id },
  { id: 'computadora', descripcion: 'Juega la IA del motor', ia: true, decidir: () => null },
  {
    id: 'cumplidor', descripcion: 'Manda el Presupuesto, cubre vacantes y contesta con sensatez, pero no toca nada más',
    semana(j) {
      postularse(j);
      presupuesto(j);
      cubrirVacantes(j);
    },
    decidir: aporte(['estabilidad', 'imagen', 'reeleccion']),
  },
  {
    id: 'prudente', descripcion: 'Cuida las cuentas, negocia y cumple la ley',
    semana(j) {
      postularse(j);
      presupuesto(j);
      cubrirVacantes(j);
      negociar(j, 1);
      discursoDeApertura(j, 'conciliador');
      if (j.cada(4)) {
        tasa(j, 1.6);
        devaluacionMensual(j, 0.95);
        // Few dollars left: better a devaluation of one's own than a run.
        const ultima = j.sim.history.last({ tipo: 'devaluacion' });
        if (j.est<EstadoEconomia>('economia').externo.reservas < 15_000 && (!ultima || j.hoy.dia - ultima.dia > 180)) j.hacer('economia.devaluar', { porcentaje: 25 }, true);
        reasignar(j);
        j.hacer('medios.conferencia_de_prensa');
      }
      if (j.cada(5, 2)) j.hacer('palabra.discurso', { tono: 'sincero', promesa: null });
      if (j.cada(26)) for (const organismo of ['banco_mundial', 'bid']) for (const monto of [1500, 1000, 500]) if (j.hacer('diplomacia.pedir_credito', { organismo, monto })) break;
      const p = peorGobernador(j, j.rng.int(0, 5));
      if (p) j.hacer('ejecutivo.reunion_gobernador', { provincia: p });
      const ley = Object.values(j.est<EstadoCongreso>('congreso').proyectos).find((x) => x.autor === j.yo && x.tipo === 'ley' && enTramite(x));
      if (ley) for (const a of ['tomas_garmendia', 'gabriel_bertone', 'facundo_arias_toledo', 'ayelen_curruhuinca', 'ernesto_bustos_pizarro']) j.hacer('ejecutivo.pedir_apoyo', { proyecto: ley.id, a });
    },
    decidir: aporte(['estabilidad', 'imagen', 'reeleccion']),
  },
  {
    id: 'popular', descripcion: 'Da todo lo que piden y emite para pagarlo',
    semana(j) {
      postularse(j);
      presupuesto(j);
      cubrirVacantes(j);
      negociar(j, 1.6);
      discursoDeApertura(j, 'epico');
      if (j.cada(200)) {
        j.hacer('fiscal.financiar_con_emision', { fraccion: 1 }, true);
        j.hacer('fiscal.fijar_retenciones', { alicuota: 25, instrumento: 'decreto' }, true);
      }
      if (j.cada(4)) {
        tasa(j, 0.5);
        devaluacionMensual(j, 0.5);
        j.hacer('palabra.discurso', { tono: 'epico', promesa: null });
        j.hacer('medios.cadena_nacional', {}, true);
      }
      const p = peorGobernador(j, j.rng.int(0, 7));
      if (p && j.cada(2)) j.hacer('fiscal.asignar_atn', { provincia: p, monto: 40_000 }, true);
    },
    decidir: aporte(['imagen', 'reeleccion']),
  },
  {
    id: 'ajuste', descripcion: 'Tasa alta, sin cepo, sin negociar con nadie',
    semana(j) {
      postularse(j);
      presupuesto(j);
      cubrirVacantes(j);
      discursoDeApertura(j, 'confrontativo');
      if (j.cada(200, 8)) {
        j.hacer('economia.cepo', { activo: false }, true);
        j.hacer('fiscal.fijar_retenciones', { alicuota: 0, instrumento: 'ley' });
      }
      if (j.cada(4)) {
        tasa(j, 1.6);
        devaluacionMensual(j, 0.7);
      }
      for (const m of Object.values(j.est<EstadoConflictos>('conflictos').medidas)) if (m.etapa !== 'terminada') j.hacer('conflictos.dictar_conciliacion', { medida: m.id });
    },
    decidir: aporte(['estabilidad', 'ideologia']),
  },
  {
    id: 'mano_dura', descripcion: 'Gobierna por decreto y pasa por encima de la ley',
    semana(j) {
      postularse(j);
      cubrirVacantes(j);
      discursoDeApertura(j, 'confrontativo');
      if (j.cada(26, 4)) j.hacer('fiscal.modificar_tributo_dnu', { tributo: 'iva', variacion: 10 }, true);
      if (j.cada(52, 10)) {
        const p = peorGobernador(j);
        const interventor = Object.values(j.est<EstadoActores>('actores').personajes).find((x) => x.activo && x.id !== j.yo && j.sim.state.nucleo.actores[x.id]?.roles.length === 0)?.id;
        if (p && interventor) j.hacer('ejecutivo.intervencion_federal', { provincia: p, causal: 'sedicion', interventor }, true);
      }
      if (j.cada(200, 3)) j.hacer('medios.distribuir_pauta', { total: 60_000, criterio: 'afines' }, true);
      for (const m of Object.values(j.est<EstadoConflictos>('conflictos').medidas)) if (m.etapa === 'en_curso') j.hacer('conflictos.desalojar', { medida: m.id }, true);
    },
    decidir: (d, j) => d.opciones[j.rng.int(0, d.opciones.length - 1)]!.id,
  },
  {
    id: 'viajero', descripcion: 'Solo hace política exterior y discursos',
    semana(j) {
      postularse(j);
      const paises = (j.sim.contenido['exterior.catalogo'] as CatalogoExterior).entidades.filter((e) => e.tipo === 'pais');
      if (j.cada(8)) j.hacer('diplomacia.permiso_de_salida', { instrumento: 'ley' });
      if (j.cada(5)) j.hacer('diplomacia.visitar', { destino: j.rng.pick(paises).id, fecha: formatISO(j.sim.today + 21) }, true);
      if (j.cada(5, 3)) j.hacer('palabra.discurso', { tono: 'triunfalista', promesa: null });
    },
    decidir: aporte(['imagen']),
  },
];
