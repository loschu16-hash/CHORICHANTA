/**
 * npm run jugar — play as the player-controlled actor from the terminal
 * (development tool, D-017; the real interface arrives in Etapa 10).
 *
 *   npm run jugar
 *   npm run jugar -- --comandos "estado; hacer ejecutivo.reunion_gobernador provincia=santa_fe; avanzar 7"
 *   npm run jugar -- --cargar partidas/a.json
 *
 * Parameters: clave=valor (numbers are parsed), clave[]=a,b for lists, or a JSON object.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import * as readline from 'node:readline/promises';
import { parseArgs } from 'node:util';
import {
  corte, DELITOS, finDelMandato, mayoriaCorte, reclamoDe, MERCADOS, parseISO, proximaEleccionExterior, deserialize, formatAR, formatLong, serialize, Simulation, sistemasDelJuego,
  type EstadoProvinciales, type CatalogoExterior, type DatosMundo, type EstadoExterior, type DatosDiplomacia, type EstadoDiplomacia, type DatosPalabra, type EstadoPalabra, type DatosTratados, type DatosMedios, type EstadoMedios, type DatosGrupos, type EstadoConflictos, type EstadoJusticia, type EstadoEncuestas, type EstadoPoblacion, type EstadoActores, type EstadoConstitucion, type EstadoEconomia, type EstadoEjecutivo, type EstadoFiscal, type EstadoInformacion, type EstadoPartidos, type EstadoPresupuesto, type EstadoProvincias,
} from '@chorichanta/motor';
import { crearNarrador, mill, pct } from '@chorichanta/vista';
import { cargarContenido } from './lib/cargar-contenido';
import { RAIZ_CONTENIDO } from './lib/rutas';

const { values: op } = parseArgs({
  options: {
    escenario: { type: 'string', default: 'asuncion_2027' },
    semilla: { type: 'string' },
    cargar: { type: 'string' },
    comandos: { type: 'string' },
  },
});

const carga = await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego());
if (carga.problemas.length > 0) {
  console.error('El contenido tiene problemas. Corré `npm run contenido`.');
  process.exit(1);
}
const config = { sistemas: sistemasDelJuego(), contenido: carga.bundle, hashContenido: carga.hash };
const sim = op.cargar
  ? deserialize(await readFile(op.cargar, 'utf8'), config).sim
  : Simulation.create(config, { escenario: op.escenario, ...(op.semilla ? { semilla: op.semilla } : {}) });

const jugador = () => sim.playerActors()[0];
const nombre = (id: string | null | undefined) => (id ? ((sim.state.actores as EstadoActores).personajes[id]?.nombre ?? id) : '—');
const medios = () => sim.config.contenido['medios.medios'] as DatosMedios;
const grupos = () => sim.config.contenido['conflictos.grupos'] as DatosGrupos;
const accionNombre = (id: string) => sim.listActions().find((a) => a.id === id)?.nombre ?? id;


const narrar = crearNarrador(sim);
sim.observe('*', (s) => {
  const t = narrar(s);
  if (t) console.log(`  ${formatAR(s.dia)}  ${t}`);
});

// ---- Commands ----------------------------------------------------------
function parsearParams(tokens: string[]): Record<string, unknown> {
  const texto = tokens.join(' ').trim();
  if (texto.startsWith('{')) return JSON.parse(texto) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const t of tokens) {
    const i = t.indexOf('=');
    if (i < 0) continue;
    let k = t.slice(0, i);
    const v = t.slice(i + 1);
    if (k.endsWith('[]')) {
      k = k.slice(0, -2);
      out[k] = v.split(',').filter(Boolean);
    } else out[k] = v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v;
  }
  return out;
}

function estado(): void {
  const c = sim.state.constitucion as EstadoConstitucion;
  const e = sim.state.ejecutivo as EstadoEjecutivo;
  const g = e.gobernabilidad;
  const yo = jugador();
  console.log(`\n${formatLong(Math.max(sim.today, sim.state.meta.fechaInicio))} — jugás como ${yo?.nombre ?? '—'} (${yo?.roles.join(', ') || 'sin cargo'})`);
  const gob = sim.today < sim.state.meta.fechaInicio ? 'se calcula al simular el primer día' : `${g.total} (Congreso ${g.legislativo}, territorio ${g.territorial}, gabinete ${g.gabinete}, fiscal ${g.fiscal}, paz social ${g.social})`;
  console.log(`  Legitimidad ${c.legitimidad} · Gobernabilidad ${gob}`);
  const enc = sim.state.encuestas as EstadoEncuestas;
  console.log(`  Aprobación según las encuestas: ${enc.percibida === null ? 's/d' : pct(enc.percibida)}`);
  // What the president can see: daily markets and the last OFFICIAL figures (D-010), not the real economy.
  const eco = sim.state.economia as EstadoEconomia;
  const ult = (sim.state.informacion as EstadoInformacion).ultimo;
  const dato = (id: string, clave: string) => (ult[id] ? `${pct(ult[id].valores[clave])} (${ult[id].periodo})` : 's/d');
  console.log(`  Mercados hoy: oficial $${eco.cambio.oficial.toFixed(0)} · paralelo $${eco.cambio.paralelo.toFixed(0)} (brecha ${pct(eco.cambio.brecha)}) · reservas ${(eco.externo.reservas / 1000).toFixed(1)} mil MUSD · riesgo país ${eco.mercado.riesgoPais.toFixed(0)} pb`);
  console.log(`  Política: tasa ${eco.politica.tasaPolitica} % TNA · devaluación ${pct(eco.politica.crawlMensual)} mensual · ${eco.politica.cepo ? 'con cepo' : 'sin cepo'} · retenciones ${pct((sim.state.fiscal as EstadoFiscal).politica.retenciones)}`);
  console.log(`  INDEC: inflación ${dato('ipc', 'variacion')} · actividad ${dato('emae', 'variacion')} · desocupación ${dato('desocupacion', 'tasa')} · pobreza ${dato('pobreza', 'pobreza')}`);
  // The Treasury's own accounts are known inside the government, day by day.
  const fi = sim.state.fiscal as EstadoFiscal;
  console.log(`  Tesoro: resultado primario ${pct(fi.indicadores.resultadoPrimarioPBI)} del PBI · deuda ${pct(fi.indicadores.deudaPBI)} del PBI${fi.indicadores.enDefault ? ' (EN DEFAULT)' : ''} · Fondo ATN ${mill(fi.fondoAtn)} · provincias en desequilibrio: ${Object.values(fi.provincias).filter((p) => p.desequilibrio).length}`);
  const pr = sim.state.presupuesto as EstadoPresupuesto;
  console.log(`  Presupuesto ${pr.vigente.anio}: ${pr.vigente.origen === 'prorroga' ? `prórroga de la ${pr.vigente.norma}` : pr.vigente.norma}${fi.ejecucion.agotadas.length ? ` · sin crédito: ${fi.ejecucion.agotadas.join(', ')}` : ''}${fi.indicadores.deudaFlotante > 0 ? ` · deuda flotante ${mill(fi.indicadores.deudaFlotante)}` : ''}`);
  console.log(`  Agenda: ${e.agenda.disponibles}/${e.agenda.semanal} turnos esta semana${c.estadoDeSitioVigente ? ' · ESTADO DE SITIO VIGENTE' : ''}`);
  const interv = Object.entries((sim.state.provincias as EstadoProvincias).jurisdicciones).filter(([, j]) => j.intervencion);
  if (interv.length) console.log(`  Provincias intervenidas: ${interv.map(([id]) => id).join(', ')}`);
  const pend = yo ? sim.decisions.forActor(yo.id) : [];
  if (pend.length) console.log(`  Decisiones pendientes: ${pend.length} (comando: decisiones)`);
}

function acciones(): void {
  const yo = jugador();
  if (!yo) return;
  for (const a of sim.listActions()) {
    const pv = sim.preview(yo.id, a.id, {});
    if (pv.estado === 'imposible') continue;
    console.log(`  ${a.id.padEnd(38)} ${a.nombre}`);
    if (a.descripcion) console.log(`      ${a.descripcion}`);
  }
}

function veredicto(v: { nivel: string; hallazgos: { nivel: string; fuentes: string[]; motivo: string }[] }): void {
  console.log(`  Legalidad: ${v.nivel}`);
  for (const h of v.hallazgos) console.log(`   · [${h.nivel}] ${h.fuentes.join(', ')}: ${h.motivo}`);
}

async function ejecutar(linea: string): Promise<boolean> {
  const [cmd, ...resto] = linea.trim().split(/\s+/);
  const yo = jugador();
  switch (cmd) {
    case undefined:
    case '':
      return true;
    case 'ayuda':
      console.log('  estado · acciones · previa <accion> [params] · hacer <accion> [params] [--riesgo] · decisiones · decidir <id> <opcion>');
      console.log('  avanzar [días] · gabinete · mundo · embajadas · tratados · gobernadores · grupos · medios · noticias · frases · encuestas · corte · causas · normas · guardar <archivo> · salir');
      return true;
    case 'estado':
      estado();
      return true;
    case 'acciones':
      acciones();
      return true;
    case 'previa':
    case 'hacer': {
      if (!yo || !resto[0]) return console.log('  Uso: hacer <accion> [params]'), true;
      const riesgo = resto.includes('--riesgo');
      const params = parsearParams(resto.slice(1).filter((t) => t !== '--riesgo'));
      if (cmd === 'previa') {
        const pv = sim.preview(yo.id, resto[0], params);
        if (pv.estado === 'disponible') veredicto(pv.veredicto);
        else console.log(`  ${pv.estado}: ${pv.motivos.join('; ')}`);
        return true;
      }
      const r = sim.act(yo.id, resto[0], params, { aceptarRiesgo: riesgo });
      if (r.estado === 'ejecutada') console.log(`  ✓ ${accionNombre(resto[0])}${r.veredicto.nivel !== 'sin_evaluar' ? ` (legalidad: ${r.veredicto.nivel})` : ''}`);
      else if (r.estado === 'requiere_confirmacion') {
        veredicto(r.veredicto);
        console.log('  Para hacerlo igual, repetí el comando con --riesgo.');
      } else console.log(`  ${r.estado}: ${r.motivos.join('; ')}`);
      return true;
    }
    case 'decisiones':
      for (const d of yo ? sim.decisions.forActor(yo.id) : []) {
        console.log(`  ${d.id}: ${d.titulo}${d.vence !== null ? ` (vence ${formatAR(d.vence)})` : ''}`);
        if (d.descripcion) for (const linea of d.descripcion.split('\n').filter(Boolean)) console.log(`     ${linea}`);
        for (const o of d.opciones) console.log(`     - ${o.id}: ${o.texto}`);
      }
      return true;
    case 'decidir': {
      const r = yo && resto[0] && resto[1] ? sim.decide(resto[0], resto[1], yo.id) : { ok: false, motivo: 'Uso: decidir <id> <opcion>' };
      console.log(r.ok ? '  ✓ Decidido' : `  ${r.motivo}`);
      return true;
    }
    case 'avanzar': {
      const n = Number(resto[0] ?? 1);
      const r = sim.advance(Number.isInteger(n) && n > 0 ? n : 1);
      if (r.motivo === 'decision') console.log('  ⏸  Pausa: hay una decisión para vos.');
      estado();
      return true;
    }
    case 'gabinete': {
      const e = sim.state.ejecutivo as EstadoEjecutivo;
      console.log(`  ${e.jefatura.nombre}: ${nombre(e.jefatura.titular)}`);
      for (const m of Object.values(e.ministerios)) console.log(`  ${m.nombre}: ${nombre(m.titular)}`);
      return true;
    }
    case 'medios': {
      const s = sim.state.medios as EstadoMedios;
      console.log(`  Publicidad oficial: ${Math.round(s.pauta.total).toLocaleString('es-AR')} MARS por mes`);
      for (const m of medios().medios) {
        const e = s.medios[m.id]!;
        const tono = e.tono > 0.5 ? 'oficialista' : e.tono > 0.15 ? 'amable' : e.tono > -0.15 ? 'equilibrado' : e.tono > -0.5 ? 'crítico' : 'opositor';
        console.log(`  ${m.nombre} (${m.formato.replace('television', 'televisión')}) — ${tono}; credibilidad ${e.credibilidad.toFixed(0)}; recibe el ${pct(100 * (s.pauta.partes[m.id] ?? 0))} de la pauta`);
      }
      return true;
    }
    case 'noticias':
      for (const n of (sim.state.medios as EstadoMedios).noticias.slice(-(Number(resto[0]) || 15))) console.log(`  ${formatAR(n.dia)} · ${medios().medios.find((m) => m.id === n.medio)?.nombre}: ${n.titular}`);
      return true;
    case 'mundo': {
      const e = sim.state.exterior as EstadoExterior;
      const datos = sim.config.contenido['exterior.mundo'] as DatosMundo;
      const catalogo = sim.config.contenido['exterior.catalogo'] as CatalogoExterior;
      if (!e.mundo) return console.log('  Todavía no pasó ningún día.'), true;
      const m = e.mundo;
      console.log(`  Precios (100 = al empezar): ${MERCADOS.map((k) => `${datos.mercados[k].nombre.toLowerCase()} ${(100 * m.mercados[k]).toFixed(0)}`).join(' · ')}`);
      console.log(`  Tasa de referencia en dólares: ${pct(m.tasa)} · clima financiero: ${m.aversion > 0.2 ? 'pánico' : m.aversion > 0.07 ? 'nervioso' : 'tranquilo'}`);
      for (const c of m.crisis) console.log(`  ⚠ ${datos.crisis.find((x) => x.id === c.id)?.nombre}, desde el ${formatAR(c.inicio)}`);
      for (const { id, nombre: lugar } of catalogo.entidades) {
        const x = e.entidades[id]!;
        const g = e.gobiernos[id]!;
        const vota = proximaEleccionExterior(datos.gobiernos[id]!, sim.today);
        const actividad = m.economias[id];
        console.log(`  ${lugar}: ${x.conduccion.nombre} (${x.conduccion.cargo}) — relación ${x.relacion.toFixed(0)}${actividad ? `; actividad ${(100 * actividad).toFixed(0)}` : ''}${g.electo ? `; electo: ${g.electo.conduccion.nombre}` : vota ? `; renueva el ${formatAR(parseISO(vota))}` : ''}`);
      }
      return true;
    }
    case 'embajadas': {
      const s = sim.state.diplomacia as EstadoDiplomacia;
      const datos = sim.config.contenido['diplomacia.datos'] as DatosDiplomacia;
      const catalogo = sim.config.contenido['exterior.catalogo'] as CatalogoExterior;
      console.log(`  Permiso para salir del país: ${s.permiso ?? 'ninguno'}`);
      if (Object.keys(s.sanciones).length) console.log(`  Nos sancionan: ${Object.keys(s.sanciones).join(', ')}`);
      if (Object.keys(s.medidas).length) console.log(`  Sancionamos: ${Object.entries(s.medidas).map(([k, m]) => `${k} (${m.medida})`).join(', ')}`);
      for (const c of s.creditos) console.log(`  Crédito de ${c.organismo} en camino: ${c.monto} MUSD, el ${formatAR(c.fecha)}`);
      for (const [id, e] of Object.entries(s.embajadas)) {
        const c = s.conflictos[id];
        const v = s.visitas.find((x) => x.entidad === id);
        const quien = e.tipo === 'vacante' ? 'vacante' : e.personaje ? nombre(e.personaje) : 'diplomático de carrera';
        console.log(`  ${catalogo.entidades.find((x) => x.id === id)?.nombre} (${id}): ${quien}${e.enConsulta ? ', en consulta' : ''}; aporta ${s.aportes[id]!.toFixed(0)}${c ? `; conflicto de nivel ${c.nivel}: ${datos.conflictos.motivos.find((m) => m.id === c.motivo)?.texto} (${c.postura ?? 'sin respuesta'})` : ''}${v ? `; visita el ${formatAR(v.fecha)}` : ''}`);
      }
      return true;
    }
    case 'tratados': {
      const s = sim.state.diplomacia as EstadoDiplomacia;
      for (const t of (sim.config.contenido['diplomacia.tratados'] as DatosTratados).tratados) {
        const e = s.tratados[t.id];
        if (e) console.log(`  ${t.nombre} (${t.id}): ${e.etapa === 'ninguno' ? 'sin negociar' : e.etapa === 'negociando' ? `en negociación, ${e.avance.toFixed(0)} %` : `${e.etapa} desde el ${formatAR(e.desde)}`}${t.clase === 'comun' ? '' : '; cede poderes: mayoría absoluta'}`);
      }
      return true;
    }
    case 'frases': {
      const s = sim.state.palabra as EstadoPalabra;
      for (const f of s.frases.slice(-15)) console.log(`  ${formatAR(f.dia)} · ${nombre(f.quien)}: "${f.texto}"`);
      for (const p of s.promesas) console.log(`  Promesa de ${nombre(p.quien)}: ${(sim.config.contenido['palabra.datos'] as DatosPalabra).promesas.opciones.find((o) => o.id === p.id)?.corta} (se mide el ${formatAR(p.vence)})`);
      return true;
    }
    case 'gobernadores': {
      const e = sim.state.provinciales as EstadoProvinciales;
      for (const [id, j] of Object.entries((sim.state.provincias as EstadoProvincias).jurisdicciones)) {
        const m = e.mandatos[id];
        const fecha = e.fechas[id];
        console.log(`  ${id}: ${j.intervencion ? `intervenida (${nombre(j.intervencion.interventor)})` : nombre(j.gobernador)} (${(sim.state.partidos as EstadoPartidos).partidos[j.partido ?? '']?.sigla ?? 'sin partido'}), desde ${m?.inicio ?? '—'}${m && m.seguidos > 1 ? `, ${m.seguidos}.º mandato` : ''}; alineamiento ${j.alineamiento}${e.electos[id] ? `; electo: ${e.electos[id]!.nombre}` : fecha !== undefined ? `; vota el ${formatAR(fecha)}` : ''}`);
      }
      return true;
    }
    case 'grupos': {
      const c = sim.state.conflictos as EstadoConflictos;
      console.log(`  Paz social: ${c.pazSocial.toFixed(0)} de 100`);
      for (const g of grupos().grupos) {
        const e = c.grupos[g.id]!;
        const m = Object.values(c.medidas).find((x) => x.grupo === g.id && x.etapa !== 'terminada');
        const perdido = reclamoDe({ estado: sim.state, contenido: <T,>(k: string) => sim.config.contenido[k] as T }, g);
        const pide = g.concesion.tipo === 'politica' ? `pide ${g.concesion.pide}` : perdido > 0 ? `pide una mejora del ${perdido} %` : 'no perdió ingresos';
        console.log(`  ${g.nombre} (${g.id}) — malestar ${e.malestar.toFixed(0)}; ${pide}${e.tregua !== null && e.tregua > sim.today ? `; tregua hasta el ${formatAR(e.tregua)}` : ''}${m ? `; ${grupos().medidas[m.tipo]!.nombre.toLowerCase()} (${m.id}): ${m.etapa.replace('_', ' ')}` : ''}`);
      }
      return true;
    }
    case 'encuestas': {
      const enc = sim.state.encuestas as EstadoEncuestas;
      const estratos = (sim.state.poblacion as EstadoPoblacion).estratos;
      const p = (sim.state.partidos as EstadoPartidos).partidos;
      for (const e of enc.publicadas.slice(-3)) {
        console.log(`  ${formatAR(e.dia)} · ${e.encuestadora}: aprobación ${pct(e.aprobacion)} (± ${e.margen}, ${e.muestra} casos)`);
        console.log(`      ${estratos.map((x) => `${x.nombre} ${pct(e.porEstrato[x.id])}`).join(' · ')}`);
        if (e.intencion) console.log(`      Intención de voto: ${Object.entries(e.intencion).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${p[k]?.sigla ?? k} ${pct(v)}`).join(' · ')}`);
      }
      const propia = enc.privadas.at(-1);
      if (propia) console.log(`  Encuesta propia del ${formatAR(propia.dia)} (± ${propia.margen} por provincia): ${Object.entries(propia.aprobacion).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v)}`).join(' · ')}`);
      if (enc.publicadas.length === 0) console.log('  Todavía no se publicó ninguna encuesta.');
      return true;
    }
    case 'causas': {
      const j = sim.state.justicia as EstadoJusticia;
      const abiertas = [...Object.values(j.causas).map((c) => [c.id, `el ${c.caratula}`, c.etapa, c.instancia, c.resultado]), ...Object.values(j.patrimoniales).map((c) => [c.id, c.caratula, c.etapa, '', c.resultado])];
      for (const [id, que, etapa, instancia, resultado] of abiertas) console.log(`  ${id}: ${que} — ${resultado ?? `${etapa} ${instancia}`}`);
      for (const c of Object.values(j.penales)) console.log(`  ${c.id}: ${nombre(c.imputado)}, por ${DELITOS[c.delito].nombre} — ${c.resultado ?? c.etapa}`);
      if (abiertas.length + Object.keys(j.penales).length === 0) console.log('  No hay causas.');
      return true;
    }
    case 'corte': {
      const j = sim.state.justicia as EstadoJusticia;
      const ps = (sim.state.actores as EstadoActores).personajes;
      console.log(`  Corte Suprema: ${corte(sim.state).length} de ${j.miembros} miembros; decide con ${mayoriaCorte(sim.state)} votos iguales`);
      for (const id of corte(sim.state)) console.log(`  · ${ps[id]!.nombre}${sim.state.nucleo.actores[id]!.roles.includes('presidente_corte') ? ' (preside)' : ''} — hasta el ${formatAR(finDelMandato(sim.state, id))}${j.mandatos[id]?.norma ? ', en comisión' : ''}`);
      console.log(`  Juristas para proponer: ${Object.values(sim.state.nucleo.actores).filter((a) => a.roles.includes('jurista')).map((a) => `${a.nombre} (${a.id})`).join(', ') || 'ninguno'}`);
      console.log(`  Juzgados federales sin juez: ${pct(100 * j.tribunales.vacancia)}`);
      return true;
    }
    case 'normas':
      for (const n of (sim.state.ejecutivo as EstadoEjecutivo).normas) {
        console.log(`  ${n.titulo} (${formatAR(n.dia)}) — ${n.resumen} · ${n.eficaz ? 'vigente' : 'sin eficacia'} · legalidad: ${n.legalidad}`);
      }
      return true;
    case 'guardar':
      if (!resto[0]) return console.log('  Uso: guardar <archivo>'), true;
      await mkdir(dirname(resto[0]), { recursive: true });
      await writeFile(resto[0], serialize(sim), 'utf8');
      console.log(`  Guardado en ${resto[0]}`);
      return true;
    case 'salir':
      return false;
    default:
      console.log(`  Comando desconocido: ${cmd}. Escribí "ayuda".`);
      return true;
  }
}

// The game starts with the inauguration: simulate the first day before handing over control.
if (sim.today < sim.state.meta.fechaInicio) sim.advance(1);
estado();
if (op.comandos) {
  for (const c of op.comandos.split(';')) {
    console.log(`\n> ${c.trim()}`);
    if (!(await ejecutar(c))) break;
  }
} else {
  console.log('Escribí "ayuda" para ver los comandos.');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  // If the input ends (window closed, piped commands), the game ends instead of hanging.
  const cerrado = new Promise<null>((r) => rl.once('close', () => r(null)));
  try {
    for (;;) {
      const pregunta = rl.question(`\n${formatAR(Math.max(sim.today, sim.state.meta.fechaInicio))} > `).catch(() => null);
      const linea = await Promise.race([pregunta, cerrado]);
      if (linea === null || !(await ejecutar(linea))) break;
    }
  } finally {
    rl.close();
  }
}
