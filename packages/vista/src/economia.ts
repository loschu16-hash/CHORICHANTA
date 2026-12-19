import {poblacionActual,type PoblacionVista} from './poblacion';
import { aCalendario, fechaAR } from './fechas';
/**
 * The economy, the budget and the street for the screen (10E, D-080): only
 * what is published or belongs to the Government's own accounts (D-010).
 */
import {
  dictaduraVigente, finDelPeriodo, historicoDe, anioHistorico, motivoHistorico, fromYMD, reclamoDe, toYMD,
  type DatosGrupos, type EstadoArchivo, type EstadoConflictos, type EstadoEconomia, type EstadoEncuestas, type EstadoFiscal, type EstadoInformacion, type EstadoPartidos,
  type EstadoPoblacion, type EstadoPresupuesto, type Simulation, type TipoMedida,
} from '@chorichanta/motor';
import type { Params } from './fichas';
import { pct, periodo, plata } from './formato';
import { legible } from './gobernar';
import { serieDeAprobacion } from './resumen';

export interface Serie {
  nombre: string;
  /** Oldest first. `etiqueta`: how the point is called ('marzo de 2028', '12/03/2028'). */
  puntos: { dia: number; valor: number; etiqueta: string }[];
}
export interface GraficoVista {
  id: string;
  titulo: string;
  unidad: '%' | '$' | 'US$ millones' | 'puntos' | '';
  nota: string;
  /** Why it moved in the last weeks, in words (D-119). */
  causas?: string[];
  series: Serie[];
}
export interface Accion {
  nombre: string;
  accion: string;
  params: Params;
}
export interface CuentaPBI { nombre: string; valor: string; deficit: boolean; /** The figure in one sentence (D-118). */ explica: string }
export interface EconomiaVista {
  fiscalPBI: CuentaPBI[];
  perillas: { nombre: string; valor: string; cambiar: Accion | null }[];
  graficos: GraficoVista[];
}
export interface PartidaVista {
  id: string;
  nombre: string;
  /** Why it has no direct cut, if it has none (D-118). */
  nota: string | null;
  credito: string;
  pagado: string;
  /** Percentage of the year's credit already spent. */
  usado: number;
  agotada: boolean;
  puede: Accion[];
}
export interface PresupuestoVista {
  fiscalPBI: CuentaPBI[];
  ley: string;
  /** Percentage of the year gone by: what should be spent by now. */
  transcurrido: number;
  proyecto: string;
  partidas: PartidaVista[];
  ultimoMes: { nombre: string; valor: string }[];
  impuestos: { nombre: string; valor: string; parte: number }[];
  graficos: GraficoVista[];
  deuda: { total: string; instrumentos: { nombre: string; capital: string; paga: string; atrasada: boolean }[] };
  puede: Accion[];
}
export interface GrupoVista {
  id: string;
  nombre: string;
  descripcion: string;
  dirigente: { id: string; nombre: string } | null;
  malestar: number;
  pide: string;
  tregua: string | null;
  medida: string | null;
  puede: Accion[];
}
export interface SociedadVista {
  poblacion: PoblacionVista | null;
  pazSocial: number;
  graficos: GraficoVista[];
  estratos: { nombre: string; aprobacion: number }[];
  intencion: { partido: string; nombre: string; porcentaje: number }[];
  encuesta: string;
  grupos: GrupoVista[];
  puede: Accion[];
}

const est = <T>(sim: Simulation, id: string) => sim.state[id] as T;
const gobierna = (sim: Simulation) => !!sim.playerActors()[0]?.roles.includes('presidente');
/** Buttons are only for whoever is in office. */
const siGobierna = (sim: Simulation, a: Accion[]) => (gobierna(sim) ? a : []);

/** A figure is drawn at the end of the period it measures, not on the day it came out: prices and wages of the same month go together. */
function delPeriodo(sim: Simulation, p: { dia: number; periodo: string }): number {
  const h = historicoDe(sim.state);
  if ((h && !h.asuncion) || !/^\d{4}(-T[1-4]|-S[12]|-\d{2})?$/.test(p.periodo)) return aCalendario(sim, p.dia);
  return finDelPeriodo(p.periodo);
}
function oficial(sim: Simulation, indicador: string, clave: string, nombre: string): Serie {
  const serie = est<EstadoInformacion>(sim, 'informacion').series[indicador] ?? [];
  return { nombre, puntos: serie.flatMap((p) => (p.valores[clave] === undefined ? [] : [{ dia: delPeriodo(sim, p), valor: p.valores[clave]!, etiqueta: historicoDe(sim.state)&&!historicoDe(sim.state)!.asuncion?fechaAR(sim, p.dia):periodo(p.periodo) }])) };
}
function mercado(sim: Simulation, clave: 'oficial' | 'paralelo' | 'reservas' | 'riesgo' | 'pazSocial', nombre: string): Serie {
  // Absent only in a game loaded before its first day with this system.
  const semanas = est<EstadoArchivo | undefined>(sim, 'archivo')?.semanas ?? [];
  const puntos = semanas.map((s) => ({ dia: aCalendario(sim, s.dia), valor: s[clave], etiqueta: fechaAR(sim, s.dia) }));
  // The archive is weekly; the last point is today's, so that the card and the strip above say the same.
  const e = est<EstadoEconomia>(sim, 'economia');
  const hoy = { oficial: e.cambio.oficial, paralelo: e.cambio.paralelo, reservas: e.externo.reservas, riesgo: e.mercado.riesgoPais, pazSocial: est<EstadoConflictos>(sim, 'conflictos').pazSocial }[clave];
  if (semanas.length > 0 && semanas.at(-1)!.dia < sim.today) puntos.push({ dia: aCalendario(sim, sim.today), valor: hoy, etiqueta: `hoy, ${fechaAR(sim, sim.today)}` });
  return { nombre, puntos };
}

const abs = (x: number) => Math.abs(x).toLocaleString('es-AR', { maximumFractionDigits: 1 });
const CAUSAS: Record<'riesgo' | 'brecha', Record<string, [sube: string, baja: string]>> = {
  riesgo: {
    reservas: ['hay menos reservas', 'hay más reservas'], confianza: ['bajó la confianza', 'subió la confianza'], inflacion: ['se espera más inflación', 'se espera menos inflación'],
    fiscal: ['empeoraron las cuentas del Estado', 'mejoraron las cuentas del Estado'], deuda: ['creció la deuda', 'bajó la deuda'], mundo: ['el mundo presta más caro', 'el mundo presta más barato'],
  },
  brecha: {
    atraso: ['el oficial quedó barato', 'el oficial quedó menos barato'], tasa: ['los pesos rinden menos que los precios', 'los pesos rinden más'], confianza: ['bajó la confianza', 'subió la confianza'],
    reservas: ['faltan reservas', 'hay más reservas'], cepo: ['se puso el cepo', 'se aflojó el cepo'],
  },
};
/**
 * What moved the country risk, or the gap, in about four weeks: the engine's own reasons, in order of weight, and what they
 * do not explain, said as such. It is an account of the model, not a forecast (D-119).
 */
export function causasDe(sim: Simulation, que: 'riesgo' | 'brecha'): string[] {
  const e = est<EstadoEconomia>(sim, 'economia');
  const ahora = e.mercado.causas?.[que];
  const antes = (est<EstadoArchivo | undefined>(sim, 'archivo')?.semanas ?? []).findLast((s) => s.causas && sim.today - s.dia >= 26);
  if (!ahora || !antes?.causas) return [];
  const de = antes.causas[que];
  const valor = que === 'riesgo' ? [antes.riesgo, e.mercado.riesgoPais] : [(antes.paralelo / antes.oficial - 1) * 100, e.cambio.brecha];
  const cambio = valor[1]! - valor[0]!;
  // The risk adds up in proportion: its reasons are turned into points with the average level of these weeks.
  const escala = que === 'riesgo' ? (valor[0]! + valor[1]!) / 2 : 1;
  const umbral = que === 'riesgo' ? 5 : 0.5;
  const puntos = Object.entries(ahora).map(([id, v]) => ({ id, p: (v - (de[id] ?? v)) * escala })).filter((x) => Math.abs(x.p) >= umbral).sort((a, b) => Math.abs(b.p) - Math.abs(a.p));
  const n = (x: number) => `${x > 0 ? '+' : '−'}${Math.abs(x).toLocaleString('es-AR', { maximumFractionDigits: que === 'riesgo' ? 0 : 1 })}`;
  const resto = cambio - puntos.reduce((s, x) => s + x.p, 0);
  if (Math.abs(cambio) < umbral && puntos.length === 0) return ['Casi no se movió en las últimas cuatro semanas.'];
  return [
    `En las últimas semanas (desde el ${fechaAR(sim, antes.dia)}) cambió ${n(cambio)} puntos.`,
    ...puntos.slice(0, 4).map((x) => `${n(x.p)}: ${CAUSAS[que][x.id]![x.p > 0 ? 0 : 1]}.`),
    ...(Math.abs(resto) >= umbral ? [`${n(resto)}: humor del mercado y otras causas, estimado por diferencia.`] : []),
  ];
}

function cuentasPBI(f: EstadoFiscal, e: EstadoEconomia): CuentaPBI[] {
  const i = f.indicadores;
  const falta = (x: number) => (x < 0 ? `le faltan ${abs(x)}` : `le sobran ${abs(x)}`);
  return [
      { nombre: 'Resultado primario', valor: pct(f.indicadores.resultadoPrimarioPBI), deficit: f.indicadores.resultadoPrimarioPBI < 0, explica: `${i.resultadoPrimarioPBI < 0 ? 'Déficit' : 'Superávit'}: de cada $ 100 que produce el país, al Estado ${falta(i.resultadoPrimarioPBI)} antes de pagar intereses.` },
      { nombre: 'Resultado financiero', valor: pct(f.indicadores.resultadoFinancieroPBI), deficit: f.indicadores.resultadoFinancieroPBI < 0, explica: `${i.resultadoFinancieroPBI < 0 ? 'Déficit' : 'Superávit'}: contando los intereses de la deuda, al Estado ${falta(i.resultadoFinancieroPBI)} de cada $ 100.` },
      { nombre: 'Deuda pública', valor: pct(f.indicadores.deudaPBI), deficit: false, explica: `Todo lo que se debe equivale a ${Math.max(0, Math.round((i.deudaPBI * 12) / 100))} meses de lo que produce el país.` },
      { nombre: 'Presión tributaria', valor: pct(f.indicadores.presionTributaria), deficit: false, explica: `De cada $ 100 que produce el país, ${abs(i.presionTributaria)} se van en impuestos nacionales.` },
      { nombre: 'Emisión para el Tesoro', valor: pct(f.indicadores.emisionPBI), deficit: false, explica: 'Billetes nuevos para pagar gastos, comparados con lo que produce el país. No es recaudación, ni la parte del déficit que se paga así.' },
      ...(f.ultimoMes && e.pbi.nominalAnual > 0 ? [{ nombre: 'Gasto primario nacional (último mes anualizado)', valor: pct(f.ultimoMes.gastoPrimario * 12 / e.pbi.nominalAnual * 100), deficit: false, explica: 'Lo que gasta la Nación sin contar intereses, si todo el año fuera como el último mes.' }] : []),
  ];
}

export function economia(sim: Simulation): EconomiaVista {
  const e = est<EstadoEconomia>(sim, 'economia');
  const f = est<EstadoFiscal>(sim, 'fiscal');
  const h=historicoDe(sim.state);
  const escala=h?.asuncion?.escala;
  // Documented money of the time when there is a source; otherwise, an index (D-119).
  const indice=(serie:Serie,base:number,real?:number)=>h?{...serie,puntos:serie.puntos.map(p=>({...p,valor:real?p.valor*real:p.valor/base*100}))}:serie;
  const perilla = (nombre: string, valor: string, accion: string) => ({ nombre, valor, cambiar: motivoHistorico(sim.state,sim.today,accion,{})?null:siGobierna(sim, [{ nombre: 'Cambiar', accion, params: {} }])[0] ?? null });
  const ica = est<EstadoInformacion>(sim, 'informacion').ultimo.ica;
  return {
    fiscalPBI: cuentasPBI(f, est<EstadoEconomia>(sim, 'economia')),
    perillas: [
      perilla(h&&anioHistorico(sim.state,sim.today)<1935?'Condiciones de crédito (sim.)':'Tasa del BCRA', `${pct(e.politica.tasaPolitica)} anual`, 'economia.fijar_tasa'),
      perilla('Devaluación', `${pct(e.politica.crawlMensual)} por mes`, 'economia.fijar_crawl'),
      perilla('Cepo', e.politica.cepo ? 'Puesto' : 'Levantado', 'economia.cepo'),
      perilla('Retenciones', pct(f.politica.retenciones), 'fiscal.fijar_retenciones'),
      perilla('Déficit pagado con emisión', pct(100 * f.politica.financiamientoBcra), 'fiscal.financiar_con_emision'),
    ],
    graficos: [
      { id: 'dolar', titulo: h&&!escala?.dolar?'Índice cambiario (base 100)':'El dólar', unidad: h&&!escala?.dolar?'puntos':'$', nota: `${escala?.dolar?'Mayorista de referencia. ':''}Brecha entre el oficial y el paralelo: ${pct(e.cambio.brecha)}`, causas: causasDe(sim, 'brecha'), series: [indice(mercado(sim, 'oficial', 'Oficial'),e.base.oficialInicial,escala?.dolar),indice(mercado(sim, 'paralelo', 'Paralelo'),e.base.oficialInicial,escala?.dolar)] },
      { id: 'precios', titulo: 'Precios y salarios, por mes', unidad: '%', nota: h?.asuncion?.motor.inflacion.origen==='observado'?'Precios: datos históricos hasta la asunción; después, la simulación.':h?'Variación de la simulación; no es una estadística histórica.':'Si la línea de salarios va por debajo, la gente pierde. INDEC', series: [oficial(sim, 'ipc', 'variacion', 'Precios'), oficial(sim, 'salarios', 'variacion', 'Salarios')] },
      { id: 'reservas', titulo: h&&!escala?.reservas?'Reservas (base 100)':'Reservas del BCRA', unidad: h&&!escala?.reservas?'puntos':'US$ millones', nota: 'Se usan para pagar deuda y frenar al dólar', series: [indice(mercado(sim, 'reservas', 'Reservas'),e.base.reservas,escala?.reservas)] },
      { id: 'riesgo', titulo: 'Riesgo país', unidad: 'puntos', nota: 'Cuanto más alto, más caro es pedir prestado', causas: causasDe(sim, 'riesgo'), series: [mercado(sim, 'riesgo', 'Riesgo país')] },
      { id: 'actividad', titulo: 'Actividad, cambio por mes', unidad: '%', nota: h?'Variación de actividad simulada.':'Por debajo de cero, la economía se achica. EMAE, INDEC', series: [oficial(sim, 'emae', 'variacion', 'Actividad')] },
      { id: 'pbi', titulo: 'PBI real, variación trimestral', unidad: '%', nota: 'Variación publicada del PBI real; negativo = contracción', series: [oficial(sim, 'pbi', 'variacion', 'PBI')] },
      { id: 'desocupacion', titulo: 'Desocupación', unidad: '%', nota: h?'Registro simulado.':'INDEC, cada tres meses', series: [oficial(sim, 'desocupacion', 'tasa', 'Desocupación')] },
      { id: 'comercio', titulo: 'Comercio exterior, por mes', unidad: 'US$ millones', nota: ica ? `Saldo de ${periodo(ica.periodo)}: US$ ${Math.round(ica.valores.saldo ?? 0).toLocaleString('es-AR')} millones. INDEC` : 'INDEC', series: [oficial(sim, 'ica', 'exportaciones', 'Exportaciones'), oficial(sim, 'ica', 'importaciones', 'Importaciones')] },
    ],
  };
}

/** Next date a debt pays interest or capital. */
function proximoPago(sim: Simulation, pagos: { meses: number[]; dia: number }): string {
  const { y } = toYMD(sim.today);
  const fechas = [y, y + 1].flatMap((anio) => pagos.meses.map((m) => fromYMD(anio, m, pagos.dia)));
  const d = fechas.filter((x) => x > sim.today).sort((a, b) => a - b)[0];
  return d === undefined ? '' : `Paga el ${fechaAR(sim, d)}`;
}

export function presupuesto(sim: Simulation): PresupuestoVista {
  const f = est<EstadoFiscal>(sim, 'fiscal');
  const p = est<EstadoPresupuesto>(sim, 'presupuesto');
  const cal = sim.contenido['fiscal.calibracion'] as { partidas: { id: string; nombre: string }[]; tributos: { id: string; nombre: string }[] };
  const { y } = toYMD(sim.today);
  const inicio = fromYMD(y, 1, 1);
  const mes = f.ultimoMes;
  const impuestos = Object.entries(mes?.recaudacion ?? {}).sort((a, b) => b[1] - a[1]);
  const dolares = (x: number) => `US$ ${Math.round(x / 1000).toLocaleString('es-AR')} mil millones`;
  return {
    fiscalPBI: cuentasPBI(f, est<EstadoEconomia>(sim, 'economia')),
    ley: p.vigente.origen === 'de_facto' ? 'Rige una disposición presupuestaria de facto, sin aprobación legislativa' : p.vigente.origen === 'prorroga' ? `Se gobierna ${p.vigente.anio} con la prórroga de la ${p.vigente.norma}` : `Rige la ${p.vigente.norma}`,
    transcurrido: (100 * (sim.today - inicio + 1)) / (fromYMD(y + 1, 1, 1) - inicio),
    proyecto: dictaduraVigente(sim.state,sim.today) ? (p.aprobado?.origen === 'de_facto' ? 'Plan de continuidad programado para '+p.aprobado.anio : 'Congreso suspendido: continúa el presupuesto vigente o prorrogado') : p.aprobado ? `El Congreso ya aprobó el Presupuesto ${p.aprobado.anio}` : p.proyecto?.anio === y + 1 ? 'El proyecto del año próximo está en el Congreso' : 'Todavía no mandaste el proyecto del año próximo: vence el 15 de septiembre',
    partidas: Object.entries(p.vigente.creditos).map(([id, credito]) => {
      const directa = DISCRECIONALES.includes(id);
      const pagado = f.ejecucion.anio === p.vigente.anio ? (f.ejecucion.pagado[id] ?? 0) : 0;
      return {
        id, nombre: cal.partidas.find((x) => x.id === id)?.nombre ?? id, credito: plata(credito), pagado: plata(pagado), usado: credito > 0 ? (100 * pagado) / credito : 0,
        agotada: f.ejecucion.agotadas.includes(id),
        nota: directa || !gobierna(sim) ? null : `Esta partida no admite recorte directo en este escenario: ${dictaduraVigente(sim.state, sim.today) ? 'se cambia con una norma con fuerza de ley' : 'hace falta una ley'}.`,
        puede: siGobierna(sim, [
          // What the President cannot touch alone goes through a law, with the item already chosen (D-115, D-118).
          ...(id === 'otros' ? [] : [{ nombre: dictaduraVigente(sim.state, sim.today) ? 'Modificar por una norma' : 'Modificar por ley', accion: 'fiscal.ley_de_gasto', params: { partida: id } }]),
          { nombre: 'Sumarle desde otra', accion: 'presupuesto.reestructurar', params: { hacia: id } },
          { nombre: 'Ampliar por DNU', accion: 'presupuesto.ampliar_por_dnu', params: { partida: id } },
          ...(directa ? [{ nombre: 'Reducir gasto mensual', accion: 'fiscal.reducir_gasto_discrecional', params: { partida: id } },{nombre:'Desafectar crédito para el Tesoro',accion:'presupuesto.desafectar',params:{partida:id}}] : []),
        ]),
      };
    }),
    ultimoMes: mes
      ? [
          { nombre: 'Entró (después de coparticipar)', valor: plata(mes.recursosNacion) }, { nombre: 'Se gastó', valor: plata(mes.gastoPrimario) }, { nombre: 'Resultado primario', valor: plata(mes.resultadoPrimario) },
          { nombre: 'Intereses de la deuda', valor: plata(mes.intereses) }, { nombre: 'Resultado financiero', valor: plata(mes.resultadoFinanciero) }, { nombre: 'A las provincias', valor: plata(mes.transferenciasAutomaticas) },
        ]
      : [],
    impuestos: impuestos.map(([id, v]) => ({
      nombre: id === 'derechos_exportacion' ? 'Retenciones' : id === 'derechos_importacion' ? 'Aranceles a la importación' : (cal.tributos.find((x) => x.id === id)?.nombre ?? id),
      valor: plata(v), parte: mes && mes.recaudacionTotal > 0 ? (100 * v) / mes.recaudacionTotal : 0,
    })),
    graficos: [{
      id: 'resultado', titulo: 'Resultado fiscal, por mes', unidad: '$', nota: 'En billones de pesos. Por debajo de cero, falta plata. Hacienda',
      series: [oficial(sim, 'resultado_fiscal', 'primario', 'Primario'), oficial(sim, 'resultado_fiscal', 'financiero', 'Con intereses')].map((s) => ({ ...s, puntos: s.puntos.map((x) => ({ ...x, valor: x.valor / 1e6 })) })),
    }],
    deuda: {
      total: f.indicadores.enDefault ? `${pct(f.indicadores.deudaPBI)} del PBI. El país está en default` : `${pct(f.indicadores.deudaPBI)} del PBI`,
      instrumentos: (f.deuda?.instrumentos ?? []).map((d) => ({ nombre: d.nombre.replace(/ \((ficticio|reestructuración)[^)]*\)/, ''), capital: d.moneda === 'USD' ? dolares(d.capital) : plata(d.capital), paga: proximoPago(sim, d.pagos), atrasada: d.estado !== 'normal' })),
    },
    puede: siGobierna(sim, [
      ...(dictaduraVigente(sim.state,sim.today) ? [{nombre:'Programar presupuesto de continuidad',accion:'presupuesto.plan_de_facto',params:{}}] : [{ nombre: 'Mandar el Presupuesto', accion: 'presupuesto.presentar_proyecto', params: {} }, { nombre: 'Cambiar un impuesto por ley', accion: 'fiscal.ley_tributaria', params: {} }]),
      { nombre: 'Pedirle al FMI', accion: 'fiscal.acuerdo_fmi', params: {} }, ...(f.indicadores.enDefault ? [{ nombre: 'Reestructurar la deuda', accion: 'fiscal.reestructurar_deuda', params: {} }] : []),
    ]),
  };
}

/** What the President can cut alone; the rest takes a law. */
const DISCRECIONALES = ['subsidios', 'transferencias_corrientes', 'capital', 'otros'];
const ETAPAS = { anunciada: 'anunciada', conciliacion: 'en conciliación obligatoria', en_curso: 'en la calle', terminada: 'terminada' } as const;

export function sociedad(sim: Simulation): SociedadVista {
  const enc = est<EstadoEncuestas>(sim, 'encuestas');
  const con = est<EstadoConflictos>(sim, 'conflictos');
  const datos = sim.contenido['conflictos.grupos'] as DatosGrupos;
  const { partidos } = est<EstadoPartidos>(sim, 'partidos');
  const ultima = enc.publicadas.at(-1);
  const conIntencion = [...enc.publicadas].reverse().find((x) => x.intencion);
  const aprobacion = serieDeAprobacion(enc.publicadas);
  return {
    poblacion: poblacionActual(sim),
    pazSocial: con.pazSocial,
    graficos: [
      { id: 'aprobacion', titulo: 'Cuántos te aprueban', unidad: '%', nota: 'Promedio de la última encuesta de cada encuestadora', series: [{ nombre: 'Aprobación', puntos: aprobacion.map((x) => ({ ...x, dia: aCalendario(sim, x.dia), etiqueta: fechaAR(sim, x.dia) })) }] },
      { id: 'pobreza', titulo: 'Pobreza e indigencia', unidad: '%', nota: 'INDEC, cada seis meses', series: [oficial(sim, 'pobreza', 'pobreza', 'Pobreza'), oficial(sim, 'pobreza', 'indigencia', 'Indigencia')] },
    ],
    encuesta: ultima ? `Última encuesta: ${fechaAR(sim, ultima.dia)}, ${ultima.muestra.toLocaleString('es-AR')} casos, más o menos ${ultima.margen.toLocaleString('es-AR')} puntos` : 'Todavía no se publicó ninguna encuesta',
    estratos: ultima ? est<EstadoPoblacion>(sim, 'poblacion').estratos.flatMap((x) => (ultima.porEstrato[x.id] === undefined ? [] : [{ nombre: x.nombre, aprobacion: ultima.porEstrato[x.id]! }])) : [],
    intencion: Object.entries(conIntencion?.intencion ?? {}).sort((a, b) => b[1] - a[1]).map(([id, v]) => ({ partido: id, nombre: partidos[id]?.nombre ?? id, porcentaje: v })),
    grupos: datos.grupos
      .map((g): GrupoVista => {
        const e = con.grupos[g.id]!;
        const m = Object.values(con.medidas).find((x) => x.grupo === g.id && x.etapa !== 'terminada');
        const dirigente = Object.values(sim.state.nucleo.actores).find((a) => a.roles.includes(`dirigente:${g.id}`));
        const perdido = g.concesion.tipo === 'politica' ? 0 : reclamoDe({ estado: sim.state, contenido: <T>(k: string) => sim.contenido[k] as T }, g);
        const laboral = m && datos.medidas[m.tipo as TipoMedida]!.laboral;
        return {
          id: g.id, nombre: g.nombre, descripcion: g.descripcion ?? '', dirigente: dirigente ? { id: dirigente.id, nombre: dirigente.nombre } : null, malestar: Math.round(e.malestar),
          pide: g.concesion.tipo === 'politica' ? `Pide ${legible(sim, g.concesion.pide ?? '')}` : perdido > 0 ? `Pide una mejora del ${pct(perdido)}` : 'No perdió ingresos: hoy no pide nada',
          tregua: e.tregua !== null && e.tregua > sim.today ? `Hay tregua hasta el ${fechaAR(sim, e.tregua)}` : null,
          medida: m ? `${datos.medidas[m.tipo as TipoMedida]!.nombre}, ${ETAPAS[m.etapa]}${m.etapa === 'anunciada' ? ` para el ${fechaAR(sim, m.desde)}` : ''}` : null,
          puede: siGobierna(sim, [
            ...(g.concesion.tipo === 'politica' ? [] : [{ nombre: 'Ofrecer una mejora', accion: 'conflictos.negociar', params: { grupo: g.id } }]),
            ...(m && laboral ? [{ nombre: 'Dictar la conciliación', accion: 'conflictos.dictar_conciliacion', params: { medida: m.id } }] : []),
            ...(m && m.etapa === 'en_curso' ? [{ nombre: 'Desalojar', accion: 'conflictos.desalojar', params: { medida: m.id } }] : []),
          ]),
        };
      })
      .sort((a, b) => Number(!!b.medida) - Number(!!a.medida) || b.malestar - a.malestar),
    puede: siGobierna(sim, [{ nombre: 'Encargar una encuesta', accion: 'encuestas.encargar', params: {} }]),
  };
}
