/**
 * npm run inspeccionar -- [seccion] [--escenario id] [--cargar archivo]
 * Development tool (D-017): prints the state of the country in tables.
 * Sections: resumen (default), congreso, provincias, partidos, personajes, exterior, poblacion, todo.
 */
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  bancasDe, deserialize, formatLong, mayoriasDe, opinion, ServicioProvincias, Simulation, sistemasDelJuego,
  type CatalogoExterior, type EstadoActores, type EstadoCongreso, type EstadoExterior, type EstadoPartidos,
  type EstadoPoblacion, type EstadoProvincias,
} from '@chorichanta/motor';
import { cargarContenido } from './lib/cargar-contenido';
import { RAIZ_CONTENIDO } from './lib/rutas';

const { values: op, positionals } = parseArgs({
  allowPositionals: true,
  options: { escenario: { type: 'string', default: 'asuncion_2027' }, cargar: { type: 'string' } },
});
const seccion = positionals[0] ?? 'resumen';

const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
if (carga.problemas.length > 0) {
  console.error('El contenido tiene problemas. Corré `npm run contenido`.');
  process.exit(1);
}
const config = { sistemas: sistemasDelJuego(), contenido: carga.bundle, hashContenido: carga.hash };
const sim = op.cargar
  ? deserialize(await readFile(op.cargar, 'utf8'), config).sim
  : Simulation.create(config, { escenario: op.escenario });

const e = sim.state;
const partidos = e.partidos as EstadoPartidos;
const actores = e.actores as EstadoActores;
const provincias = e.provincias as EstadoProvincias;
const congreso = e.congreso as EstadoCongreso;
const exterior = e.exterior as EstadoExterior;
const poblacion = e.poblacion as EstadoPoblacion;
const prov = sim.service<ServicioProvincias>('provincias');
const catalogo = sim.service<CatalogoExterior>('exterior');

const nombre = (id: string | null) => (id ? (actores.personajes[id]?.nombre ?? id) : '—');
const sigla = (id: string | null) => (id ? (partidos.partidos[id]?.sigla ?? id) : '—');
const num = (n: number) => n.toLocaleString('es-AR');
const col = (s: string | number, w: number) => String(s).padEnd(w).slice(0, w);
const colR = (s: string | number, w: number) => String(s).padStart(w).slice(-w);
const titulo = (t: string) => console.log(`\n━━ ${t} ${'━'.repeat(Math.max(0, 70 - t.length))}`);
// Before the first simulated day `today` is the day before the start: show the start date instead.
const hoy = Math.max(sim.today, e.meta.fechaInicio);

function verCongreso(): void {
  titulo('Congreso de la Nación');
  for (const camara of ['diputados', 'senado'] as const) {
    const m = mayoriasDe(congreso, camara);
    const bancas = bancasDe(congreso, camara);
    console.log(`\n${camara === 'diputados' ? 'Cámara de Diputados' : 'Senado'} — ${m.miembros} bancas · quórum ${m.quorum} · 2/3 de miembros ${m.dosTerciosMiembros}`);
    const porBloque = Object.entries(congreso.resumen[camara]).filter(([k]) => congreso.bloques[k]).sort((a, b) => b[1] - a[1]);
    for (const [b, n] of porBloque) {
      const ib = congreso.bloques[b]?.interbloque;
      const barra = '█'.repeat(Math.round((n / m.miembros) * 60));
      console.log(`  ${col(congreso.bloques[b]?.nombre ?? b, 46)} ${colR(n, 4)}  ${barra}${ib ? `  (${congreso.interbloques[ib]?.nombre})` : ''}`);
    }
    const ofi = congreso.resumen[camara].oficialismo ?? 0;
    console.log(`  Oficialismo (${congreso.oficialismo.map(sigla).join(' + ')}): ${ofi} de ${m.miembros} — le faltan ${Math.max(0, m.quorum - ofi)} para el quórum propio`);
    const titulares = bancas.filter((b) => b.titular);
    console.log(`  Legisladores clave: ${titulares.map((b) => `${nombre(b.titular)} (${sigla(b.partido)}, ${prov.get(b.distrito).nombre}, mandato ${b.eleccion}–${b.eleccion + (camara === 'senado' ? 6 : 4)})`).join('; ')}`);
  }
}

function verProvincias(): void {
  titulo('Provincias y CABA');
  console.log(`  ${col('Jurisdicción', 28)} ${col('Gobierno', 26)} ${col('Partido', 6)} ${colR('Alin.', 5)} ${colR('Población', 11)} ${colR('Dip.', 4)}  Legislatura`);
  for (const j of prov.todas()) {
    const g = provincias.jurisdicciones[j.id];
    const leg = j.legislatura.tipo === 'bicameral' ? `${j.legislatura.diputados}+${j.legislatura.senadores}` : `${j.legislatura.diputados}`;
    console.log(`  ${col(j.nombre, 28)} ${col(nombre(g?.gobernador ?? null), 26)} ${col(sigla(g?.partido ?? null), 6)} ${colR(g?.alineamiento ?? 0, 5)} ${colR(num(j.poblacion), 11)} ${colR(j.diputados_nacionales, 4)}  ${leg}`);
  }
  console.log(`  Total: ${num(prov.todas().reduce((s, j) => s + j.poblacion, 0))} habitantes (Censo 2022)`);
}

function verPartidos(): void {
  titulo('Partidos (ficticios)');
  for (const p of Object.values(partidos.partidos)) {
    const ideo = Object.entries(p.ideologia).map(([k, v]) => `${k.slice(0, 4)} ${v > 0 ? '+' : ''}${v}`).join(' · ');
    console.log(`\n  ${p.nombre} (${p.sigla}) — líder: ${nombre(p.lider)} · cohesión ${p.cohesion}${p.coalicion ? ` · ${partidos.coaliciones[p.coalicion]?.nombre}` : ''}`);
    console.log(`    ${ideo}`);
    for (const f of Object.values(p.facciones)) console.log(`    · ${col(f.nombre, 42)} peso ${f.peso.toFixed(2)}  ${f.lider ? `(${nombre(f.lider)})` : ''}`);
  }
}

function verPersonajes(): void {
  titulo('Personajes');
  const yo = sim.playerActors()[0]?.id;
  for (const p of Object.values(actores.personajes)) {
    const r = p.rasgos;
    const marca = p.id === yo ? ' ← JUGADOR' : '';
    const ante = yo && yo !== p.id ? ` · opina del jugador: ${Math.round(opinion(actores, p.id, yo, hoy, (x) => partidos.partidos[x]?.coalicion ?? null))}` : '';
    console.log(`  ${col(p.nombre, 24)} ${col(sigla(p.partido), 5)} ${col(p.cargos.join(', '), 40)} lea ${colR(r.lealtad, 3)} amb ${colR(r.ambicion, 3)} pra ${colR(r.pragmatismo, 3)} hon ${colR(r.honestidad, 3)}${ante}${marca}`);
  }
}

function verExterior(): void {
  titulo('Relaciones exteriores');
  for (const ent of catalogo.entidades) {
    const x = exterior.entidades[ent.id];
    if (!x) continue;
    console.log(`  ${col(ent.nombre, 38)} ${colR(x.relacion, 4)}  ${col(`${x.conduccion.cargo}: ${x.conduccion.nombre}`, 50)} ${ent.bloques.join(', ')}`);
  }
}

function verPoblacion(): void {
  titulo('Población por estrato (reparto ficticio del escenario sobre el Censo 2022)');
  const tot: Record<string, number> = {};
  for (const j of Object.values(poblacion.jurisdicciones)) for (const [k, v] of Object.entries(j.estratos)) tot[k] = (tot[k] ?? 0) + v.personas;
  const total = Object.values(tot).reduce((s, v) => s + v, 0);
  for (const est of poblacion.estratos) {
    const n = tot[est.id] ?? 0;
    console.log(`  ${col(est.nombre, 30)} ${colR(num(n), 12)}  ${(100 * n / total).toFixed(1)} %`);
  }
  const pobres = (tot.indigencia ?? 0) + (tot.pobreza ?? 0);
  console.log(`  Pobreza total (incluye indigencia): ${(100 * pobres / total).toFixed(1)} %`);
}

console.log(`${e.meta.escenario.nombre} — ${formatLong(hoy)}`);
const SECCIONES: Record<string, () => void> = {
  congreso: verCongreso, provincias: verProvincias, partidos: verPartidos,
  personajes: verPersonajes, exterior: verExterior, poblacion: verPoblacion,
};
if (seccion === 'todo') Object.values(SECCIONES).forEach((f) => f());
else if (seccion === 'resumen') {
  verCongreso();
  verProvincias();
} else if (SECCIONES[seccion]) SECCIONES[seccion]();
else {
  console.error(`Sección desconocida: ${seccion}. Opciones: resumen, ${Object.keys(SECCIONES).join(', ')}, todo`);
  process.exit(1);
}
