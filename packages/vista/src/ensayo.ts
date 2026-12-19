/** The concrete changes of a measure, in words, before signing it (D-111). */
import { ensayar, historicoDe, tasaDe, type DatosAyuda, type EstadoEconomia, type EstadoEjecutivo, type EstadoFiscal, type EstadoSectores, type Simulation, type SimulationConfig } from '@chorichanta/motor';
import { plata } from './formato';
import type { Params } from './fichas';
import { legible, paramsDelMotor } from './gobernar';

export interface CambioVista { que: string; antes: string; despues: string }
export interface EnsayoVista {
  cuando: string;
  /** Who decides, and when it starts (D-118). */
  quien: string | null;
  rige: string | null;
  /** Meetings of the week it uses, in words. */
  agenda: string;
  /** What may come later, and roughly when: never a forecast. */
  despues: { que: string; plazo: string }[];
  cambios: CambioVista[];
  /** What the engine would not do with it, said plainly. */
  aviso: string | null;
}

const num = (x: number, d = 1) => x.toLocaleString('es-AR', { maximumFractionDigits: d });
const TRIBUTO: Record<string, string> = { iva: 'IVA', ganancias: 'Ganancias', debitos_creditos: 'Impuesto al cheque', seguridad_social: 'Aportes y contribuciones', otros: 'Impuestos internos' };

/** Everything a measure can move at once, with its name. */
export function fotografia(sim: Simulation): Map<string, string> {
  const s = sim.state;
  const m = new Map<string, string>();
  const f = s.fiscal as EstadoFiscal;
  const e = s.economia as EstadoEconomia;
  const j = s.ejecutivo as EstadoEjecutivo;
  const { jurisdicciones: provincias } = sim.contenido['provincias.jurisdicciones'] as { jurisdicciones: { id: string; nombre: string }[] };
  const persona = (id: string | null) => (id ? (s.nucleo.actores[id]?.nombre ?? id) : 'Vacante');
  const leer = { estado: s, contenido: <T>(t: string) => sim.contenido[t] as T };
  for (const [id, v] of Object.entries(f.base.recaudacion)) {
    m.set(`Tasa de ${TRIBUTO[id] ?? id}`, tasaDe(leer, id));
    m.set(`Recaudación mensual de ${TRIBUTO[id] ?? id}`, plata(v));
  }
  m.set('Retenciones a la exportación', `${num(f.politica.retenciones)} %`);
  m.set('Aranceles a la importación', `${num(f.politica.aranceles)} %`);
  m.set('Déficit que se cubre con emisión', `${num(f.politica.financiamientoBcra * 100)} %`);
  const partidas = (sim.contenido['fiscal.calibracion'] as { partidas: { id: string; nombre: string }[] }).partidas;
  for (const p of partidas) m.set(`Gasto mensual: ${p.nombre}`, plata(f.gasto[p.id] ?? 0));
  m.set('Fondo de ATN', plata(f.fondoAtn));
  m.set('Deuda en dólares', `US$ ${num(Object.values(f.deuda?.instrumentos ?? {}).reduce((t, i) => t + (i.moneda === 'USD' ? i.capital : 0), 0), 0)} millones`);
  const creditos = (s.presupuesto as { vigente: { creditos: Record<string, number> } }).vigente.creditos;
  for (const p of partidas) m.set(`Crédito anual: ${p.nombre}`, plata(creditos[p.id] ?? 0));
  m.set('Tasa del Banco Central', `${num(e.politica.tasaPolitica)} % anual`);
  m.set('Ritmo del dólar oficial', `${num(e.politica.crawlMensual)} % mensual`);
  m.set('Cepo cambiario', e.politica.cepo ? 'Puesto' : 'Levantado');
  const h = historicoDe(s);
  const escala = h?.asuncion?.escala;
  // In the money of the time when it is documented; an index when it is not (D-119).
  m.set(h && !escala?.dolar ? 'Índice cambiario (base 100)' : 'Dólar oficial', h && !escala?.dolar ? num((e.cambio.oficial / e.base.oficialInicial) * 100) : `$ ${num(e.cambio.oficial * (escala?.dolar ?? 1), 2)}`);
  m.set(h && !escala?.reservas ? 'Reservas (base 100)' : 'Reservas', h && !escala?.reservas ? num((e.externo.reservas / e.base.reservas) * 100) : `US$ ${num(e.externo.reservas * (escala?.reservas ?? 1), 0)} millones`);
  m.set('Miembros de la Corte', String((s.justicia as { miembros: number }).miembros));
  m.set('Jefatura de Gabinete', persona(j.jefatura.titular));
  for (const x of Object.values(j.ministerios)) m.set(`Ministerio de ${x.nombre.replace(/^Ministerio de (la |los |las |l )?/, '')}`, persona(x.titular));
  for (const x of Object.values((s.sectores as EstadoSectores).empresas)) m.set(`Dueño de ${x.nombre}`, x.estatizada === null ? 'Privada' : 'El Estado');
  for (const [id, p] of Object.entries((s.provincias as { jurisdicciones: Record<string, { intervencion: unknown }> }).jurisdicciones)) m.set(`Gobierno de ${provincias.find((x) => x.id === id)?.nombre ?? id}`, p.intervencion ? 'Intervenido' : 'Propio');
  m.set('Estado de sitio', (s.constitucion as { estadoDeSitio: unknown }).estadoDeSitio ? 'Sí' : 'No');
  m.set('Legitimidad', `${num((s.constitucion as { legitimidad: number }).legitimidad)} de 100`);
  return m;
}

/** What is different between two pictures of the game, in words. */
export const diferencias = (a: Map<string, string>, b: Map<string, string>): CambioVista[] =>
  [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).map((k) => ({ que: k, antes: a.get(k) ?? 'No existe', despues: b.get(k) ?? 'No existe' }));

export function ensayo(sim: Simulation, config: SimulationConfig, accion: string, p: Params): EnsayoVista {
  const ayuda = (sim.contenido['registro.ayuda'] as DatosAyuda).medidas[accion];
  const contexto = { quien: ayuda?.quien ?? null, rige: ayuda?.cuando ?? null, despues: ayuda?.despues ?? [] };
  const yo = sim.playerActors()[0]!;
  const r = ensayar(sim, config, yo.id, accion, paramsDelMotor(sim, accion, p));
  if ('motivos' in r) return { ...contexto, agenda: '', cuando: 'Todavía no se puede confirmar', cambios: [], aviso: r.motivos.map((m) => legible(sim, m)).join(' ') };
  const cambios = diferencias(fotografia(r.antes), fotografia(r.despues));
  const usa = (r.antes.state.ejecutivo as EstadoEjecutivo).agenda.disponibles - (r.despues.state.ejecutivo as EstadoEjecutivo).agenda.disponibles;
  // What it does to the accounts, saying which result it is. Last month's figures plus what the measure moves.
  const [fa, fb] = [r.antes.state.fiscal as EstadoFiscal, r.despues.state.fiscal as EstadoFiscal];
  const suma = (x: Record<string, number>) => Object.values(x).reduce((t, y) => t + y, 0);
  const ahorro = suma(fa.gasto) - suma(fb.gasto);
  if (Math.abs(ahorro) > 1e-6) {
    cambios.push({ que: ahorro > 0 ? 'Ahorro por mes' : 'Costo por mes', antes: '—', despues: plata(Math.abs(ahorro)) });
    // Before the first month closes, the running estimate that Economía shows.
    const mes = (r.antes.state.economia as EstadoEconomia).pbi.nominalAnual / 1200;
    const u = fa.ultimoMes ?? { resultadoPrimario: fa.indicadores.resultadoPrimarioPBI * mes, resultadoFinanciero: fa.indicadores.resultadoFinancieroPBI * mes };
    const signo = (x: number) => `${x < 0 ? 'déficit' : 'superávit'} de ${plata(Math.abs(x))}`;
    cambios.push(
      { que: 'Resultado primario del mes (sin intereses; estimación del juego)', antes: signo(u.resultadoPrimario), despues: signo(u.resultadoPrimario + ahorro) },
      { que: 'Resultado financiero del mes (con intereses; estimación del juego)', antes: signo(u.resultadoFinanciero), despues: signo(u.resultadoFinanciero + ahorro) },
    );
  }
  const decisiones = r.despues.state.nucleo.decisiones.length - r.antes.state.nucleo.decisiones.length;
  return {
    ...contexto, agenda: usa > 0 ? `Usa ${usa === 1 ? 'una reunión' : `${usa} reuniones`} de tu agenda semanal.` : 'No usa reuniones de tu agenda.',
    cuando: r.cuando === 'traba' ? 'Se firma, pero hoy no se cumpliría' : r.cuando === 'promulgacion' ? 'Si el Congreso la aprueba como la presentás' : 'Apenas la confirmes',
    cambios: r.cuando === 'traba' ? [] : cambios,
    aviso: r.traba ?? (cambios.length === 0 ? (decisiones > 0 ? 'No cambia ninguna cuenta ahora: alguien tiene que contestar.' : 'No cambia ninguna cuenta en el momento. Puede tener efectos políticos o de más plazo.') : null),
  };
}
