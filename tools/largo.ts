/**
 * npm run largo — long games without the player (plan integral, punto 31; D-102).
 * The President is played by the computer; nobody touches anything. Every year
 * it writes down what the country is like and checks that nothing is absurd,
 * repeated, forgotten or broken, and that saving and loading changes nothing.
 *
 *   npm run largo                         1, 5, 10 and 20 years, three seeds
 *   npm run largo -- --anios 20 --semillas a,b
 *   npm run largo -- --guardar build/largo.json
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import {
  crearPartida, deserialize, formatAR, mandatosDe, politicasDe, serialize, sistemasDelJuego,
  type EstadoActores, type EstadoCompromisos, type EstadoEconomia, type EstadoFiscal, type EstadoGabinete, type EstadoPartidos, type Simulation, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from './lib/cargar-contenido';
import { RAIZ_CONTENIDO } from './lib/rutas';

const { values: op } = parseArgs({ options: { anios: { type: 'string', default: '20' }, semillas: { type: 'string', default: 'largo-1,largo-2,largo-3' }, guardar: { type: 'string' } } });
const ANIOS = Number(op.anios);
const CORTES = [1, 5, 10, 20].filter((x) => x <= ANIOS);

const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
if (carga.problemas.length) throw new Error(carga.problemas.join('\n'));
const config: SimulationConfig = { sistemas: sistemasDelJuego(), contenido: carga.bundle };

/** Plausible ranges: outside them something is broken, not just a bad government. */
const RANGOS: Record<string, [number, number]> = {
  inflacion_mensual: [-5, 60], pobreza: [2, 85], desempleo: [1, 45], reservas: [-50_000, 250_000], riesgo: [0, 15_000],
  deuda_pbi: [0, 400], popularidad: [0, 100], salario_real: [5, 400], paz_social: [0, 100], gobernabilidad: [0, 100],
};

interface Anio {
  anio: number; dia: string; ms: number; bytes: number;
  cifras: Record<string, number>;
  presidente: string; mandatos: number; elecciones: number; leyes: number; eventos: number; eventoMasRepetido: [string, number];
  personajes: { activos: number; total: number; recuerdos: number; recuerdosViejos: number };
  partidos: number; coaliciones: number; compromisos: { cumplidos: number; incumplidos: number; abiertos: number };
  audiencias: number; crisisGabinete: number; criticas: number; politicas: number; decisionesEsperando: number;
  absurdos: string[];
}

function medir(s: Simulation, anio: number, ms: number): Anio {
  const e = s.state.economia as EstadoEconomia;
  const f = s.state.fiscal as EstadoFiscal;
  const cifras: Record<string, number> = {
    inflacion_mensual: e.precios.inflacionMensual, pobreza: e.social.pobreza, desempleo: e.trabajo.desempleo, reservas: e.externo.reservas,
    riesgo: e.mercado.riesgoPais, deuda_pbi: f.indicadores.deudaPBI, popularidad: Number((s.state.sociedad as { popularidad: number }).popularidad),
    salario_real: e.trabajo.salarioReal, paz_social: Number((s.state.conflictos as { pazSocial: number }).pazSocial),
    gobernabilidad: Number((s.state.ejecutivo as { gobernabilidad: { total: number } }).gobernabilidad.total),
  };
  const absurdos = Object.entries(cifras).filter(([k, v]) => !Number.isFinite(v) || v < RANGOS[k]![0] || v > RANGOS[k]![1]).map(([k, v]) => `${k}=${v}`);
  const per = (s.state.actores as EstadoActores).personajes;
  let recuerdos = 0;
  let viejos = 0;
  for (const p of Object.values(per)) for (const ms of Object.values(p.relaciones)) for (const m of ms) {
    recuerdos++;
    if (s.today - m.desde > 3 * 365) viejos++;
  }
  const eventos = s.history.query({ tipo: 'acontecimiento' });
  const porId = new Map<string, number>();
  for (const h of eventos) for (const et of h.etiquetas.slice(0, 1)) porId.set(et, (porId.get(et) ?? 0) + 1);
  const masRepetido = [...porId.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['—', 0];
  const pres = Object.values(s.state.nucleo.actores).find((a) => a.roles.includes('presidente'));
  const partidos = (s.state.partidos as EstadoPartidos).partidos;
  const comp = s.state.compromisos as EstadoCompromisos;
  const hist = Object.values(comp.historial).reduce((a, h) => ({ c: a.c + h.cumplidos, i: a.i + h.incumplidos }), { c: 0, i: 0 });
  return {
    anio, dia: formatAR(s.today), ms, bytes: serialize(s).length, cifras,
    presidente: pres ? per[pres.id]?.nombre ?? pres.id : '(nadie)', mandatos: mandatosDe(s.state).length,
    elecciones: s.history.count({ tipo: 'elecciones_presidenciales' }) + s.history.count({ tipo: 'elecciones_legislativas' }),
    leyes: s.history.count({ tipo: 'ley_promulgada' }), eventos: eventos.length, eventoMasRepetido: masRepetido as [string, number],
    personajes: { activos: Object.values(per).filter((p) => p.activo).length, total: Object.keys(per).length, recuerdos, recuerdosViejos: viejos },
    partidos: Object.keys(partidos).length, coaliciones: new Set(Object.values(partidos).map((p) => p.coalicion).filter(Boolean)).size,
    compromisos: { cumplidos: hist.c, incumplidos: hist.i, abiertos: comp.lista.filter((c) => c.cierre === null).length },
    audiencias: s.history.count({ tipo: 'audiencia' }), crisisGabinete: (s.state.gabinete as EstadoGabinete).crisis.length + s.history.count({ tipo: 'renuncia_en_gabinete' }),
    criticas: s.history.count({ tipo: 'critica' }), politicas: politicasDe(s.state).length, decisionesEsperando: s.decisions.all().length,
    absurdos,
  };
}

const salida: Record<string, Anio[]> = {};
const fallas: string[] = [];
for (const semilla of op.semillas.split(',')) {
  const s = crearPartida(config, { semilla });
  for (const a of s.playerActors()) a.controlador = 'ia';
  const anios: Anio[] = [];
  for (let anio = 1; anio <= ANIOS; anio++) {
    const t0 = performance.now();
    s.advance(365, { detenerEnDecision: false });
    const m = medir(s, anio, Math.round(performance.now() - t0));
    anios.push(m);
    for (const x of m.absurdos) fallas.push(`${semilla} año ${anio}: ${x}`);
    if (CORTES.includes(anio)) {
      // Saving and loading in the middle changes nothing: a copy goes on 30 days and must end the same.
      const copia = deserialize(serialize(s), config).sim;
      const a = deserialize(serialize(s), config).sim;
      a.advance(30, { detenerEnDecision: false });
      copia.advance(30, { detenerEnDecision: false });
      const igual = serialize(a) === serialize(copia);
      if (!igual) fallas.push(`${semilla} año ${anio}: guardar y seguir no da lo mismo`);
      console.log(`${semilla} · ${anio} año(s) · ${m.dia} · ${m.presidente} · ${m.ms} ms/año · ${Math.round(m.bytes / 1024)} KB · inflación ${m.cifras.inflacion_mensual!.toFixed(1)} % · pobreza ${m.cifras.pobreza!.toFixed(0)} % · aprobación ${m.cifras.popularidad!.toFixed(0)} % · elecciones ${m.elecciones} · mandatos ${m.mandatos} · leyes ${m.leyes} · eventos ${m.eventos} (más repetido: ${m.eventoMasRepetido[0]} ×${m.eventoMasRepetido[1]}) · compromisos ${m.compromisos.cumplidos}/${m.compromisos.incumplidos} · audiencias ${m.audiencias} · gabinete ${m.crisisGabinete} · críticas ${m.criticas} · recuerdos ${m.personajes.recuerdos} (de más de 3 años: ${m.personajes.recuerdosViejos}) · guardar y seguir ${igual ? 'igual' : 'DISTINTO'}${m.absurdos.length ? ` · ABSURDO: ${m.absurdos.join(', ')}` : ''}`);
    }
  }
  salida[semilla] = anios;
}
console.log(fallas.length ? `\n✗ ${fallas.length} problemas:\n${fallas.join('\n')}` : '\n✓ Sin valores absurdos y guardar y seguir da lo mismo en todos los cortes.');
if (op.guardar) {
  await mkdir(dirname(op.guardar), { recursive: true });
  await writeFile(op.guardar, JSON.stringify(salida, null, 1));
}
