/**
 * npm run balance — plays many games with automatic players and compares them
 * (Etapa 11A, D-082).
 *
 *   npm run balance                                  10 games per style, one term
 *   npm run balance -- --partidas 30 --estilos prudente,popular
 *   npm run balance -- --modo crisis
 *   npm run balance -- --dias 2923 --guardar build/balance.json
 */
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { sistemasDelJuego } from '@chorichanta/motor';
import { cargarContenido } from './lib/cargar-contenido';
import { ESTILOS } from './lib/estilos';
import { jugar, type Partida } from './lib/partida';
import { RAIZ_CONTENIDO } from './lib/rutas';

const { values: op } = parseArgs({
  options: {
    partidas: { type: 'string', default: '10' },
    dias: { type: 'string', default: '1470' },
    estilos: { type: 'string', default: ESTILOS.map((e) => e.id).join(',') },
    modo: { type: 'string', default: 'presidente' },
    guardar: { type: 'string' },
    /** Internal: "i/n", the share of the games this process plays. */
    parte: { type: 'string' },
  },
});
const estilos = op.estilos.split(',').map((id) => {
  const e = ESTILOS.find((x) => x.id === id);
  if (!e) throw new Error(`Estilo inexistente: "${id}". Hay: ${ESTILOS.map((x) => x.id).join(', ')}`);
  return e;
});
const trabajos = estilos.flatMap((e) => Array.from({ length: Number(op.partidas) }, (_, i) => ({ estilo: e, semilla: `balance-${i}` })));

if (op.parte) {
  const [i, n] = op.parte.split('/').map(Number) as [number, number];
  const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
  if (carga.problemas.length > 0) throw new Error('El contenido tiene problemas. Corré `npm run contenido`.');
  for (const [k, t] of trabajos.entries()) if (k % n === i) console.log(JSON.stringify(jugar(carga.bundle, t.estilo, t.semilla, Number(op.dias), op.modo)));
} else {
  const inicio = Date.now();
  const n = Math.min(trabajos.length, Math.max(1, availableParallelism() - 2));
  const partidas: Partida[] = [];
  await Promise.all(
    Array.from({ length: n }, (_, i) => new Promise<void>((ok, mal) => {
      const p = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), ...process.argv.slice(2), '--parte', `${i}/${n}`], { stdio: ['ignore', 'pipe', 'inherit'] });
      createInterface({ input: p.stdout }).on('line', (l) => partidas.push(JSON.parse(l) as Partida));
      p.on('close', (codigo) => (codigo === 0 ? ok() : mal(new Error(`Un proceso terminó con código ${codigo}`))));
    })),
  );
  informar(partidas);
  console.log(`\n${partidas.length} partidas en ${Math.round((Date.now() - inicio) / 1000)} s`);
  if (op.guardar) {
    await mkdir(dirname(op.guardar), { recursive: true });
    await writeFile(op.guardar, JSON.stringify(partidas), 'utf8');
  }
}

function informar(ps: Partida[]): void {
  const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
  const f = (x: number, d = 0) => (Number.isNaN(x) ? '—' : x.toFixed(d));
  const columnas: [string, (p: Partida[]) => string][] = [
    ['terminó', (p) => `${f(100 * media(p.map((x) => Number(x.terminoMandato))))}%`],
    ['se postuló', (p) => `${f(100 * media(p.map((x) => Number(x.compitio))))}%`],
    ['reelecto', (p) => `${f(100 * media(p.map((x) => Number(x.reelecto))))}%`],
    ['aprob.1', (p) => f(media(p.map((x) => x.aprobacion[0] ?? NaN).filter((x) => !Number.isNaN(x))))],
    ['aprob.2', (p) => f(media(p.map((x) => x.aprobacion[1] ?? NaN).filter((x) => !Number.isNaN(x))))],
    ['aprob.fin', (p) => f(media(p.map((x) => x.aprobacion.at(-1) ?? NaN)))],
    ['infl.mes', (p) => f(media(p.map((x) => x.inflacion)), 1)],
    ['infl.fin', (p) => f(media(p.map((x) => x.inflacionFinal)), 1)],
    ['pobreza', (p) => f(media(p.map((x) => x.pobreza)))],
    ['desoc.', (p) => f(media(p.map((x) => x.desocupacion)), 1)],
    ['actividad', (p) => f(media(p.map((x) => x.actividad)))],
    ['act.mín', (p) => f(media(p.map((x) => x.actividadMinima)))],
    ['sal.real', (p) => f(media(p.map((x) => x.salario)))],
    ['reservas', (p) => f(media(p.map((x) => x.reservas / 1000)))],
    ['res.mín', (p) => f(media(p.map((x) => x.reservasMinimas / 1000)))],
    ['riesgo', (p) => f(media(p.map((x) => x.riesgo)))],
    ['deuda', (p) => f(media(p.map((x) => x.deuda)))],
    ['primario', (p) => f(media(p.map((x) => x.primario)), 1)],
    ['default', (p) => `${f(100 * media(p.map((x) => Number(x.defaults > 0))))}%`],
    ['corridas', (p) => f(media(p.map((x) => x.corridas)), 1)],
    ['leyes', (p) => f(media(p.map((x) => x.leyes)), 1)],
    ['dip.', (p) => f(media(p.map((x) => x.diputados)))],
    ['protestas', (p) => f(media(p.map((x) => x.protestas)))],
    ['paz', (p) => f(media(p.map((x) => x.pazSocial)))],
    ['legit.', (p) => f(media(p.map((x) => x.legitimidad)))],
    ['ilegales', (p) => f(media(p.map((x) => x.ilegales)))],
    ['objetivos', (p) => (p[0]?.objetivos ?? []).map((_, i) => f(100 * media(p.map((x) => Number(x.objetivos[i] ?? false))))).join('/') + '%'],
    ['decis/mes', (p) => f(media(p.map((x) => x.decisionesPorMes)), 1)],
  ];
  const ids = [...new Set(ps.map((p) => p.estilo))];
  console.log(`${''.padEnd(12)}${ids.map((x) => x.padStart(12)).join('')}`);
  for (const [nombre, calcular] of columnas) console.log(`${nombre.padEnd(12)}${ids.map((id) => calcular(ps.filter((p) => p.estilo === id)).padStart(12)).join('')}`);
  for (const id of ids) {
    const salidas = new Map<string, number>();
    for (const p of ps) if (p.estilo === id && p.salida) salidas.set(p.salida, (salidas.get(p.salida) ?? 0) + 1);
    if (salidas.size) console.log(`${id}: ${[...salidas].map(([k, v]) => `${k} ×${v}`).join(', ')}`);
  }
}
