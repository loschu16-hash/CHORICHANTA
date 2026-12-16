/**
 * npm run inspeccionar -- [seccion] [--escenario id] [--cargar archivo]
 * Development tool (D-017): prints the state of the country in tables.
 * Sections: resumen (default), congreso, provincias, partidos, personajes, exterior, poblacion, economia, fiscal, sectores, todo.
 */
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  formatAR,
  bancasDe, deserialize, formatLong, mayoriasDe, opinion, ServicioProvincias, Simulation, sistemasDelJuego,
  type CatalogoExterior, type DatosIndicadores, type EstadoActores, type EstadoCongreso, type EstadoEconomia, type EstadoExterior, type EstadoFiscal, type EstadoInformacion, type EstadoPartidos, type EstadoPresupuesto, type EstadoSectores,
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
  // Etapa 5A: bills and their votes.
  const proyectos = Object.values(congreso.proyectos);
  const ex = congreso.extraordinarias;
  if (ex) console.log(`\nSesiones extraordinarias hasta el ${formatAR(ex.hasta)}: ${ex.temario.join(', ')}`);
  console.log(`\nProyectos de ley y decretos en revisión: ${proyectos.length === 0 ? 'ninguno' : ''}`);
  for (const p of proyectos) {
    const enTramite = p.etapa === 'comision' || p.etapa === 'orden_del_dia';
    const donde = enTramite && p.tipo === 'ley' ? ` en ${p.camara === 'senado' ? 'el Senado' : 'Diputados'}` : '';
    const extra = [
      p.insistencia ? 'vetado: insistencia por dos tercios' : p.vetado ? 'vetado, con insistencia' : '',
      p.redaccion ? `origen elige la redacción (insistir necesita ${p.redaccion.replace(/_/g, ' ')})` : '',
      p.partes.length > 1 ? `partes: ${p.partes.map((x) => x.clave).join(', ')}` : '',
      p.sobreTablas ? 'pedido sobre tablas' : '',
      Object.keys(p.compromisos ?? {}).length ? `apoyos comprometidos: ${Object.keys(p.compromisos).map(nombre).join(', ')}` : '',
      Object.keys(p.oposiciones).length ? `gobernadores en contra: ${Object.keys(p.oposiciones).map(nombre).join(', ')}` : '',
      p.control ? `dictamen bicameral: ${p.control.dictamen ?? 'pendiente'}; ${Object.entries(p.control.pronunciamientos).map(([c, r]) => `${c}: ${r}`).join(', ') || 'sin pronunciamientos'}${p.control.resultado ? ` → ${p.control.resultado}` : ''}` : '',
    ].filter(Boolean);
    console.log(`  ${p.id} · ${p.titulo} — ${p.etapa.replace(/_/g, ' ')}${donde}${p.ley ? ` (${p.ley})` : ''}${extra.length ? ` [${extra.join('; ')}]` : ''}`);
    for (const v of p.votaciones) {
      const q = v.quorum ? `${v.si} sí · ${v.no} no · ${v.abstenciones} abst. · ${v.ausentes} aus.` : `sin quórum (${v.presentesQuorum} presentes)`;
      console.log(`      ${formatAR(v.dia)} ${v.camara} · ${v.instancia}: ${q} → ${v.aprobado ? 'aprobado' : 'no aprobado'}`);
    }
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

function verEconomia(): void {
  const eco = e.economia as EstadoEconomia;
  const info = e.informacion as EstadoInformacion;
  const n1 = (x: number, d = 1) => x.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  titulo('Economía real (lo que el jugador NO ve directamente, D-010)');
  const filas: [string, string][] = [
    ['Política', `tasa ${n1(eco.politica.tasaPolitica)} % TNA · crawl ${n1(eco.politica.crawlMensual)} % mensual · cepo ${eco.politica.cepo ? 'sí' : 'no'}`],
    ['Precios', `inflación ${n1(eco.precios.inflacionMensual, 2)} % mensual · expectativa ${n1(eco.precios.expectativa, 2)} % · nivel ${n1(eco.precios.nivel)}`],
    ['Cambio', `oficial ${n1(eco.cambio.oficial, 0)} · paralelo ${n1(eco.cambio.paralelo, 0)} · brecha ${n1(eco.cambio.brecha)} % · TCR ${n1(eco.cambio.tcr)} · atraso ${n1(eco.cambio.atraso)} %`],
    ['Dinero', `base ${num(Math.round(eco.monetario.baseMonetaria))} MARS · excedente ${n1(eco.monetario.excedente)} % · tasa real ${n1(eco.monetario.tasaReal, 2)} % mensual`],
    ['Externo', `reservas ${num(Math.round(eco.externo.reservas))} MUSD · X ${num(Math.round(eco.externo.exportaciones))} · M ${num(Math.round(eco.externo.importaciones))} · servicios ${num(Math.round(eco.externo.serviciosYRentas))} · capitales ${num(Math.round(eco.externo.flujoFinanciero))} · IED ${num(Math.round(eco.externo.inversionExtranjera))} (MUSD/mes)`],
    ['Actividad', `EMAE ${n1(eco.actividad.emae)} · potencial ${n1(eco.actividad.potencial)} · brecha ${n1(eco.actividad.brechaProducto)} % · industria ${n1(eco.actividad.industria)} · consumo ${n1(eco.actividad.consumo)} · inversión ${n1(eco.actividad.inversion)}`],
    ['Trabajo', `desempleo ${n1(eco.trabajo.desempleo)} % · salario real ${n1(eco.trabajo.salarioReal)}`],
    ['Social', `pobreza ${n1(eco.social.pobreza)} % · indigencia ${n1(eco.social.indigencia)} %`],
    ['Mercado', `confianza ${n1(eco.mercado.confianza)} · riesgo país ${n1(eco.mercado.riesgoPais, 0)} pb · PBI ${num(Math.round(eco.pbi.anualUSD))} MUSD`],
  ];
  for (const [k, v] of filas) console.log(`  ${col(k, 10)} ${v}`);
  titulo('Estadísticas oficiales publicadas (lo que ve todo el mundo)');
  const defs = sim.service<DatosIndicadores>('informacion').indicadores;
  for (const d of defs) {
    const u = info.ultimo[d.id];
    const valores = u ? Object.entries(u.valores).map(([k, v]) => `${k} ${n1(v)}`).join(' · ') : 'sin datos';
    const prox = info.pendientes.find((p) => p.indicador === d.id);
    console.log(`  ${col(d.nombre.split(' (')[0]!, 44)} ${col(u?.periodo ?? '—', 8)} ${valores}${prox ? `  [próximo: ${prox.periodo}]` : ''}`);
  }
}

function verSectores(): void {
  const s = e.sectores as EstadoSectores;
  const n1 = (x: number) => x.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  titulo('Sectores productivos (base 100 al inicio; su promedio ponderado es el EMAE)');
  for (const [k, v] of Object.entries(s.indices)) console.log(`  ${col(k, 18)} actividad ${colR(n1(v), 6)} · empleo ${colR(n1(s.empleo[k] ?? 0), 6)} · participación ${Math.round((s.base.participacion[k] ?? 0) * 100)} %`);
  console.log(`  Recursos propios por región (1 = inicio): ${Object.entries(s.regiones).map(([r, v]) => `${r} ${v.toFixed(3)}`).join(' · ')}`);
  titulo('Sistema bancario');
  const b = s.bancos;
  console.log(`  Depósitos en pesos ${num(Math.round(b.depositosPesos))} MARS · en dólares ${num(Math.round(b.depositosUSD))} MUSD · crédito ${num(Math.round(b.credito))} MARS (real ${n1(b.creditoReal)})${b.enCorrida ? ' · CORRIDA BANCARIA' : ''}`);
  titulo('Comercio por socio (MUSD por mes)');
  for (const [k, v] of Object.entries(s.comercio.exportaciones)) console.log(`  ${col(k, 18)} exportaciones ${colR(num(Math.round(v)), 7)} · importaciones ${colR(num(Math.round(s.comercio.importaciones[k] ?? 0)), 7)}`);
  titulo('Empresas estratégicas');
  for (const x of Object.values(s.empresas)) console.log(`  ${col(x.nombre, 40)} ${col(x.sector, 16)} ${col(x.provincia, 14)} ${x.accionista}${x.pais ? ` (${x.pais})` : ''} · ${num(x.valor)} MUSD`);
}

function verFiscal(): void {
  const f = e.fiscal as EstadoFiscal;
  const m = (x: number) => num(Math.round(x));
  titulo('Tesoro nacional (MARS por mes, ritmo actual)');
  const ind = f.indicadores;
  if (sim.today < e.meta.fechaInicio) console.log('  (los indicadores se calculan al simular el primer día)');
  console.log(`  Recaudación ${m(Object.values(f.recaudacion).reduce((s, v) => s + v, 0))} (presión ${ind.presionTributaria.toFixed(1)} % del PBI) · resultado primario ${ind.resultadoPrimarioPBI.toFixed(2)} % · financiero ${ind.resultadoFinancieroPBI.toFixed(2)} % del PBI`);
  console.log(`  Financiamiento acumulado: deuda en pesos ${m(f.financiamiento.deudaPesos)} · emisión ${m(f.financiamiento.emision)} · Fondo ATN ${m(f.fondoAtn)} · capacidad fiscal ${ind.capacidadFiscal.toFixed(1)}`);
  for (const [k, v] of Object.entries(f.recaudacion)) console.log(`    + ${col(k, 26)} ${colR(m(v), 14)}`);
  for (const [k, v] of Object.entries(f.gasto)) console.log(`    − ${col(k, 26)} ${colR(m(v), 14)}`);
  console.log(`    − ${col('intereses (dólares)', 26)} ${colR(m(f.hoy.intereses * 30.4375), 14)}`);
  titulo('Deuda pública');
  console.log(`  Total ${num(Math.round(ind.deudaUSD))} MUSD equivalentes (${ind.deudaPBI.toFixed(1)} % del PBI)${ind.enDefault ? ' · EN DEFAULT' : ''}`);
  for (const d of f.deuda?.instrumentos ?? []) {
    const unidad = d.moneda === 'USD' ? 'MUSD' : 'MARS';
    console.log(`  ${col(d.nombre, 52)} ${colR(m(d.capital), 13)} ${unidad} · ${d.tasa.toFixed(1)} % · vence ${d.vence}${d.estado === 'default' ? ` · DEFAULT (atrasos ${m(d.atrasos)})` : ''}`);
  }
  const pr = e.presupuesto as EstadoPresupuesto;
  titulo(`Presupuesto ${pr.vigente.anio} — ${pr.vigente.origen === 'prorroga' ? `prórroga de la ${pr.vigente.norma}` : pr.vigente.norma}`);
  for (const [k, cred] of Object.entries(pr.vigente.creditos)) {
    const pagado = f.ejecucion.pagado[k] ?? 0;
    const impago = f.ejecucion.impago[k] ?? 0;
    console.log(`  ${col(k, 26)} crédito ${colR(m(cred), 13)} · pagado ${colR(m(pagado), 13)} (${cred > 0 ? Math.round((pagado / cred) * 100) : 0} %)${impago > 0 ? ` · impago ${m(impago)}` : ''}`);
  }
  console.log(`  Reestructurado en el año: ${m(pr.reestructurado)} (tope 5 %) · proyecto: ${pr.proyecto ? `${pr.proyecto.anio}, enviado` : 'sin enviar'}`);
  titulo('Provincias: coparticipación y cuentas (último mes cerrado)');
  for (const j of prov.todas()) {
    const c = f.provincias[j.id];
    if (!c) continue;
    const u = c.ultimoMes;
    console.log(`  ${col(j.nombre, 22)} copa ${colR(u ? m(u.coparticipacion) : '—', 12)} · propios ${colR(u ? m(u.propios) : '—', 12)} · resultado ${colR(u ? m(u.resultado) : '—', 11)} · caja ${colR(m(c.saldo), 12)}${c.desequilibrio ? '  ⚠ desequilibrio' : ''}${c.atnAnio > 0 ? `  ATN ${m(c.atnAnio)}` : ''}`);
  }
}

console.log(`${e.meta.escenario.nombre} — ${formatLong(hoy)}`);
const SECCIONES: Record<string, () => void> = {
  congreso: verCongreso, provincias: verProvincias, partidos: verPartidos,
  personajes: verPersonajes, exterior: verExterior, poblacion: verPoblacion, economia: verEconomia, fiscal: verFiscal, sectores: verSectores,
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
