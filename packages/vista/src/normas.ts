/** Decrees and norms with the force of law the President signed (D-111): what they say, what they do and whether they are carried out. */
import { gobiernoLocalHistorico, marcoDeFacto, poderSupremo, type DatosFacto, type EstadoEjecutivo, type Norma, type Simulation } from '@chorichanta/motor';
import { fechaAR } from './fechas';

export interface NormaVista {
  id: string;
  titulo: string;
  resumen: string;
  fecha: string;
  situacion: string;
  texto: string | null;
  medidas: string[];
  /** Shown next to the norm when it says something and changes nothing. */
  aviso: string | null;
  marco: string | null;
  vigente: boolean;
  derogable: boolean;
  /** The form to replace it, already filled in. */
  modificar: { titulo: string; texto: string; partes: { accion: string; params: unknown }[]; reemplaza: string } | null;
}
export interface FactoVista { /** Nobody can stop what is signed (D-116); `alcance`, where. */ supremo: boolean; alcance: string; norma: string; nombre: string; autoridad: string; nota: string; limites: string[] }

const leer = (sim: Simulation) => ({ estado: sim.state, hoy: sim.today, contenido: <T>(t: string) => sim.contenido[t] as T });

export function facto(sim: Simulation): FactoVista | null {
  const m = marcoDeFacto(leer(sim));
  return m && { supremo: poderSupremo(sim.state, sim.today), alcance: gobiernoLocalHistorico(sim.state) ? 'en la provincia de Buenos Aires' : 'en todo el país', norma: m.norma, nombre: m.nombre, autoridad: m.autoridad, nota: m.nota, limites: m.limites.map((l) => l.motivo) };
}

export function normasFirmadas(sim: Simulation, cuantas = 40): NormaVista[] {
  const e = sim.state.ejecutivo as EstadoEjecutivo;
  const { marcos } = sim.contenido['ejecutivo.facto'] as DatosFacto;
  const hayMarco = facto(sim) !== null;
  const titulo = (id: string | null) => e.normas.find((n) => n.id === id)?.titulo ?? id;
  const situacion = (n: Norma) =>
    n.fin ? `${n.fin.por ? `Reemplazada por ${titulo(n.fin.por)}` : 'Derogada'} el ${fechaAR(sim, n.fin.dia)}`
    : n.suspendida ? 'Suspendida por la Justicia' : !n.vigente ? (n.eficaz ? 'Ya no rige' : 'No rigió: faltó el refrendo')
    : n.traba ? `Firmada, pero no se cumple. ${n.traba}` : n.medidas?.length === 0 ? 'Rige como declaración' : 'Rige y se cumple';
  return e.normas.slice(-cuantas).reverse().map((n) => ({
    id: n.id, titulo: n.titulo, resumen: n.resumen, fecha: fechaAR(sim, n.dia), situacion: situacion(n), texto: n.texto ?? null, medidas: (n.medidas ?? []).map((m) => m.titulo),
    aviso: n.medidas?.length === 0 ? 'El juego guarda el texto, pero ninguna regla cambia por él.' : null,
    marco: marcos.find((m) => m.id === n.marco)?.nombre ?? null, vigente: n.vigente, derogable: n.vigente && (n.tipo !== 'decreto_ley' || hayMarco),
    modificar: n.vigente && n.tipo === 'decreto_ley' && hayMarco ? { titulo: n.resumen, texto: n.texto ?? `Reemplaza a ${n.titulo}.`, partes: (n.medidas ?? []).map((m) => ({ accion: m.accion, params: m.params })), reemplaza: n.id } : null,
  }));
}
