/** What the president inherited and what was known on the first day, with its sources (D-109). */
import { diaHistorico, historicoDe, informesDeAsuncion, parseISO, formatAR, INDICADORES_SOCIALES, type IndicadorObservado, type InformeDeAsuncion, type Simulation } from '@chorichanta/motor';
import { periodo } from './formato';

export interface DatoAsuncionVista {
  nombre: string;
  periodo: string;
  /** null while it has not been published: the player does not know it yet. */
  valor: string | null;
  cobertura: string;
  publicacion: string;
  fuente: { nombre: string; url: string };
  cuestionado: boolean;
  calibra: boolean;
}
export interface AsuncionVista {
  fecha: string;
  sabido: DatoAsuncionVista[];
  despues: DatoAsuncionVista[];
  /** Rebuilt later: a reference for the reader, not news for the President. */
  reconstruido: DatoAsuncionVista[];
  arranque: { nombre: string; valor: string; origen: string }[];
  sinDatos: string[];
}

const NOMBRE: Record<IndicadorObservado, string> = { dolar: 'Dólar mayorista', desempleo: 'Desempleo', pobreza: 'Pobreza', indigencia: 'Indigencia', salario: 'Salario mínimo', actividad: 'Actividad (PBI)', poblacion: 'Población', inflacion: 'Inflación', reservas: 'Reservas', deuda: 'Deuda pública', resultado_fiscal: 'Resultado fiscal' };
const num = (x: number, d = 1) => x.toLocaleString('es-AR', { maximumFractionDigits: d });
export const periodoEnPalabras = (p: string): string => (p.length === 4 ? `año ${p}` : p.length === 10 ? formatAR(parseISO(p)) : periodo(p));

function enPalabras(i: InformeDeAsuncion): string {
  if (i.dato.tipo === 'no_documentado') return '';
  const v = i.dato.valores;
  return [
    v.mensual !== undefined && `${num(v.mensual)} % mensual`, v.interanual !== undefined && `${num(v.interanual)} % interanual`,
    v.millones_usd !== undefined && `US$ ${num(v.millones_usd, 0)} millones`, v.primario_pbi !== undefined && `primario ${num(v.primario_pbi)} % del PBI`,
    v.financiero_pbi !== undefined && `financiero ${num(v.financiero_pbi)} % del PBI`, v.pbi !== undefined && `${num(v.pbi)} % del PBI`,
    v.porcentaje !== undefined && `${num(v.porcentaje)} ${i.dato.unidad}`, v.nominal !== undefined && `${num(v.nominal, 2)} ${i.dato.unidad}`, v.personas !== undefined && `${num(v.personas, 0)} personas`,
  ].filter(Boolean).join(' · ');
}

export function asuncion(sim: Simulation): AsuncionVista | null {
  const h = historicoDe(sim.state);
  if (!h?.asuncion) return null;
  const informes = informesDeAsuncion(sim.contenido, sim.state, diaHistorico(sim.state, sim.today));
  const fila = (i: InformeDeAsuncion): DatoAsuncionVista => {
    if (i.dato.tipo === 'no_documentado') throw new Error('sin datos');
    return {
      nombre: NOMBRE[i.indicador], periodo: periodoEnPalabras(i.dato.periodo), valor: i.conocidoHoy ? enPalabras(i) : null, cobertura: i.dato.cobertura,
      publicacion: i.retrospectivo ? 'Serie reconstruida después' : i.publicado === null ? 'Sin fecha de publicación documentada' : `${i.conocidoHoy ? 'Publicado' : 'Se publica'} el ${formatAR(i.publicado)}${i.publicacionEstimada ? ' (fecha estimada)' : ''}`,
      fuente: i.fuente!, cuestionado: !!i.dato.cuestionado, calibra: i.dato.uso === 'motor',
    };
  };
  const conDatos = informes.filter((i) => i.dato.tipo === 'observado');
  return {
    fecha: formatAR(parseISO(h.desde)),
    sabido: conDatos.filter((i) => i.conocidoAlAsumir).map(fila),
    despues: conDatos.filter((i) => !i.conocidoAlAsumir && !i.retrospectivo).map(fila),
    reconstruido: conDatos.filter((i) => i.retrospectivo).map(fila),
    arranque: (Object.entries(h.asuncion.motor) as [IndicadorObservado, (typeof h.asuncion.motor)['inflacion']][]).map(([id, m]) => {
      // The inherited figure is not told before it is published.
      const oculto = conDatos.some((i) => i.indicador === id && !i.conocidoHoy && i.dato.tipo === 'observado' && i.dato.periodo === m.periodo);
      return { nombre: NOMBRE[id], valor: oculto ? 'Todavía no se publicó' : `${num(m.valor, id === 'dolar' ? 2 : 1)} ${m.unidad}`, origen: m.origen === 'observado' ? `Observado: ${periodoEnPalabras(m.periodo!)}` : 'Estimación de la simulación' };
    }),
    sinDatos: [...informes.filter((i) => i.dato.tipo === 'no_documentado').map((i) => i.indicador), ...INDICADORES_SOCIALES.filter((x) => !informes.some((i) => i.indicador === x))].map((x) => NOMBRE[x]),
  };
}
