/**
 * npm run sim — development CLI (D-017). Runs the simulation without UI.
 *
 *   npm run sim -- --dias 400 --semilla prueba
 *   npm run sim -- --dias 30 --guardar partidas/a.json
 *   npm run sim -- --cargar partidas/a.json --dias 60
 *
 * Options: --escenario <id>  --dias <n>  --semilla <texto>
 *          --guardar <archivo>  --cargar <archivo>  --todo (show every signal)
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import {
  deserialize, formatAR, NOMBRES_DIA, serialize, Simulation, sistemasDelJuego, weekday,
  type Signal, type SimulationConfig,
} from '@chorichanta/motor';
import { cargarContenido } from './lib/cargar-contenido';
import { RAIZ_CONTENIDO } from './lib/rutas';

const { values: op } = parseArgs({
  options: {
    escenario: { type: 'string', default: 'asuncion_2027' },
    dias: { type: 'string', default: '30' },
    semilla: { type: 'string' },
    guardar: { type: 'string' },
    cargar: { type: 'string' },
    todo: { type: 'boolean', default: false },
  },
});

const dias = Number(op.dias);
if (!Number.isInteger(dias) || dias < 0) {
  console.error('--dias debe ser un entero >= 0');
  process.exit(1);
}

const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
if (carga.problemas.length > 0) {
  console.error('El contenido tiene problemas. Corré `npm run contenido` para verlos.');
  process.exit(1);
}
const config: SimulationConfig = { sistemas: sistemasDelJuego(), contenido: carga.bundle, hashContenido: carga.hash };

let sim: Simulation;
if (op.cargar) {
  const { sim: cargada, advertencias } = deserialize(await readFile(op.cargar, 'utf8'), config);
  sim = cargada;
  for (const a of advertencias) console.warn(`⚠ ${a}`);
  console.log(`Partida cargada: ${op.cargar} (último día simulado: ${formatAR(sim.today)})`);
} else {
  sim = Simulation.create(config, { escenario: op.escenario, ...(op.semilla ? { semilla: op.semilla } : {}) });
  console.log(`Escenario: ${sim.state.meta.escenario.nombre} · semilla "${sim.state.meta.semilla}"`);
}

const RELEVANTES = ['calendario.feriado', 'calendario.fechaInstitucional', 'calendario.periodoInicia', 'calendario.periodoTermina', 'calendario.nuevoAnio'];

function describir(s: Signal): string | null {
  const d = s.datos as Record<string, unknown>;
  switch (s.nombre) {
    case 'calendario.feriado': {
      const traslado = typeof d.fechaOriginal === 'number' ? ` (trasladado del ${formatAR(d.fechaOriginal)})` : '';
      const tipo = d.tipo === 'no_laborable' ? 'Día no laborable' : 'Feriado';
      return `${tipo}: ${String(d.nombre)}${traslado}`;
    }
    case 'calendario.fechaInstitucional':
      return `▸ ${String(d.nombre)} [${String(d.fuente)}]`;
    case 'calendario.periodoInicia':
      return `Empieza: ${String(d.nombre)}`;
    case 'calendario.periodoTermina': // se emite el primer día fuera del período
      return `Terminó: ${String(d.nombre)}`;
    case 'calendario.nuevoAnio':
      return `═══ Año ${String(d.anio)} ═══`;
    default:
      return op.todo ? `${s.nombre} ${JSON.stringify(s.datos)}` : null;
  }
}

sim.observe('*', (s) => {
  if (!op.todo && !RELEVANTES.includes(s.nombre)) return;
  const texto = describir(s);
  if (texto) console.log(`${NOMBRES_DIA[weekday(s.dia)].slice(0, 3)} ${formatAR(s.dia)}  ${texto}`);
});

const t0 = performance.now();
const r = sim.advance(dias);
const ms = performance.now() - t0;

console.log(`\nSimulados ${r.dias} día(s) en ${ms.toFixed(1)} ms (${(ms / Math.max(1, r.dias)).toFixed(3)} ms/día).`);
if (r.motivo === 'decision') console.log(`Pausa automática: ${r.decisiones.length} decisión(es) pendiente(s) del jugador.`);
console.log(`Último día simulado: ${formatAR(sim.today)}. Hechos en memoria: ${sim.history.size}. Cambios en el libro: ${sim.ledger.size}.`);

if (op.guardar) {
  await mkdir(dirname(op.guardar), { recursive: true });
  await writeFile(op.guardar, serialize(sim), 'utf8');
  console.log(`Partida guardada en ${op.guardar}`);
}
