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
  corte, DELITOS, finDelMandato, mayoriaCorte, reclamoDe, type EstadoProvinciales, MERCADOS, parseISO, proximaEleccionExterior, type CatalogoExterior, type DatosMundo, type EstadoExterior, type DatosDiplomacia, type EstadoDiplomacia, type DatosPalabra, type EstadoPalabra, type DatosTratados, type DatosMedios, type EstadoMedios, type Noticia, type DatosGrupos, type EstadoConflictos, type TipoMedida, type EstadoJusticia, type EstadoEncuestas, type EstadoPoblacion,
  deserialize, formatAR, formatLong, serialize, Simulation, sistemasDelJuego,
  type EstadoActores, type EstadoCongreso, type EstadoConstitucion, type EstadoEconomia, type EstadoEjecutivo, type EstadoFiscal, type EstadoInformacion, type EstadoPartidos, type EstadoPresupuesto, type EstadoProvincias, type Signal,
} from '@chorichanta/motor';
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
const proyecto = (id: string) => (sim.state.congreso as EstadoCongreso).proyectos[id];
const accionNombre = (id: string) => sim.listActions().find((a) => a.id === id)?.nombre ?? id;

const mill = (x: number | undefined) => (x === undefined ? 's/d' : `$${(x / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 2 })} billones`);
const pct = (x: number | undefined) => (x === undefined ? 's/d' : `${x.toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`);

// ---- Narration of what happens while time passes -----------------------
function narrar(s: Signal): string | null {
  const d = (s.datos ?? {}) as Record<string, any>;
  switch (s.nombre) {
    case 'calendario.fechaInstitucional': return `📅 ${d.nombre}`;
    case 'calendario.feriado': return d.tipo === 'no_laborable' ? null : `🎉 Feriado: ${d.nombre}`;
    case 'actores.penso': {
      const partes: string[] = [];
      if (d.accion) partes.push(accionNombre(d.accion.id));
      for (const x of d.decisiones ?? []) {
        const dec = sim.history.query({ tipo: 'decision', actor: d.personaje }, 5).find((h) => h.datos?.decision === x.decision);
        partes.push(`${dec?.datos?.titulo ?? 'decisión'} → ${x.opcion}`);
      }
      return partes.length ? `🗣  ${nombre(d.personaje)}: ${partes.join('; ')}` : null;
    }
    case 'ejecutivo.decreto': {
      if (d.eficaz) return `📜 ${d.titulo}`;
      const motivos = [
        ...(d.negativas.length ? [`no lo refrendó ${d.negativas.map(nombre).join(', ')}`] : []),
        ...(d.vacantes.length ? [`sin titular en ${d.vacantes.join(', ')}`] : []),
      ];
      return `📜 ${d.titulo} — SIN EFICACIA (CN art. 100): ${motivos.join('; ')}`;
    }
    case 'constitucion.violacion': return `⚖️  Acto ${d.nivel} (${d.reglas.join(', ')}): ${d.motivo}`;
    case 'constitucion.incumplimiento': return `⚠️  Incumplimiento de ${d.regla}${d.responsable ? ` (${nombre(d.responsable)})` : ''}`;
    case 'constitucion.estadoDeSitio': return `🚨 Estado de sitio ${d.accion}`;
    case 'ejecutivo.acefalia': return `🏛  ACEFALÍA: asume ${nombre(d.sucesor)}${d.interino ? ' (interino)' : ''}`;
    case 'informacion.publicacion': {
      const v = d.valores as Record<string, number>;
      const t: Record<string, string> = {
        ipc: `IPC ${d.periodo}: ${pct(v.variacion)} mensual`,
        emae: `actividad (EMAE) ${d.periodo}: ${pct(v.variacion)} mensual`,
        desocupacion: `desocupación ${d.periodo}: ${pct(v.tasa)}`,
        resultado_fiscal: `resultado fiscal ${d.periodo}: primario ${mill(v.primario)} · financiero ${mill(v.financiero)}`,
        pobreza: `pobreza ${d.periodo}: ${pct(v.pobreza)} (indigencia ${pct(v.indigencia)})`,
      };
      return t[d.indicador] ? `📊 INDEC: ${t[d.indicador]}` : null;
    }
    case 'presupuesto.prorrogado': return `📒 Sin ley de Presupuesto ${d.anio}: se prorroga la ${d.norma} (Ley 24.156 art. 27)`;
    case 'presupuesto.proyectoPresentado': return `📒 Se envió al Congreso el proyecto de Presupuesto ${d.anio}`;
    case 'presupuesto.aprobado': return `📒 El Congreso aprobó el Presupuesto ${d.anio} (${d.norma})`;
    case 'congreso.proyectoPresentado': return `🏛  Proyecto ${d.proyecto} presentado por ${nombre(proyecto(d.proyecto)?.mocion?.impulsor ?? proyecto(d.proyecto)?.autor)}: ${proyecto(d.proyecto)?.titulo ?? ''}`;
    case 'congreso.sinQuorum': return `🏛  ${d.camara === 'senado' ? 'El Senado' : 'Diputados'} no consiguió quórum para el ${d.proyecto}`;
    case 'congreso.votacion': {
      const p = proyecto(d.proyecto);
      const v = p?.votaciones.at(-1);
      const cuenta = v ? ` (${v.si} a ${v.no}, ${v.abstenciones} abstenciones)` : '';
      const camara = d.camara === 'senado' ? 'El Senado' : 'Diputados';
      // For a decree under review, what is voted is its rejection (Ley 26.122).
      if (p?.tipo === 'control') {
        if (d.sinMayoria) return `🏛  ${camara} no reunió mayoría para aprobar ni para rechazar el ${p.titulo}${cuenta}`;
        return `🏛  ${camara} ${d.aprobado ? 'rechazó' : 'aprobó'} el ${p.titulo}${cuenta}`;
      }
      if (p?.tipo === 'acuerdo') return `🏛  ${camara} ${d.aprobado ? 'dio' : 'negó'} el ${p.titulo.replace(/^A/, 'a')}${cuenta}`;
      if (p?.tipo === 'consentimiento') return `🏛  ${camara} ${d.aprobado ? 'dio' : 'negó'} el ${p.titulo.replace(/^C/, 'c')}${cuenta}`;
      if (d.redaccion) return `🏛  ${camara} ${d.aprobado ? 'insistió en el texto original' : 'aceptó los cambios'} del ${d.proyecto}: queda sancionado${cuenta}`;
      const que = v?.instancia === 'insistencia' ? (d.aprobado ? 'insistió con' : 'no reunió los dos tercios para insistir con') : d.aprobado ? 'aprobó' : 'rechazó';
      return `🏛  ${camara} ${que} el ${d.proyecto}${cuenta}`;
    }
    case 'congreso.veto': return `✋ El presidente vetó ${d.parcial ? 'una parte de la ley' : 'el proyecto'} (${d.proyecto}): vuelve a ${proyecto(d.proyecto)?.origen === 'senado' ? 'el Senado' : 'Diputados'}, que necesita dos tercios para insistir`;
    case 'congreso.decretoRechazado': return `🏛  Las dos Cámaras rechazaron el ${proyecto(d.proyecto)?.titulo ?? d.norma}: queda derogado (Ley 26.122 art. 24)`;
    case 'congreso.enmienda': return `✏️  La comisión de ${d.camara === 'senado' ? 'el Senado' : 'Diputados'} cambió el ${d.proyecto}: ${d.texto.join('; ')}`;
    case 'fiscal.respuestaConvenio': return `🤝 ${d.provincia}: ${d.respuesta === 'si' ? (d.etapa === 'firma' ? 'firmó el acuerdo' : 'aprobó la ley') : (d.etapa === 'firma' ? 'no firmó el acuerdo' : 'no aprobó la ley')} de coparticipación`;
    case 'fiscal.coparticipacionNueva': return `🗺  Las 23 provincias aprobaron la ${d.ley}: rige una nueva coparticipación`;
    case 'partidos.interna': return `🗳  ${nombre(d.retador)} desafía a ${nombre(d.lider)} por la conducción de ${(sim.state.partidos as EstadoPartidos).partidos[d.partido]?.nombre}: la interna es el ${formatAR(d.fecha)}`;
    case 'partidos.internaResuelta': return `🗳  ${nombre(d.ganador)} ganó la interna de ${(sim.state.partidos as EstadoPartidos).partidos[d.partido]?.nombre} con el ${pct(d.porcentaje)}${d.cambio ? ': cambia la conducción' : ' y sigue al frente'}`;
    case 'partidos.coalicion': return `🧩 ${(sim.state.partidos as EstadoPartidos).partidos[d.partido]?.nombre} ${d.cambio === 'sale' ? 'rompió con' : 'se sumó a'} ${d.coalicion}`;
    case 'congreso.rupturaBloque': return `🧩 Se rompió el bloque de ${d.nombrePartido}: ${d.bloque} arma el suyo con ${d.diputados} diputados y ${d.senado} senadores`;
    case 'congreso.reunificacionBloque': return `🧩 El ${d.bloque} volvió al bloque de su partido`;
    case 'elecciones.postulacion': return `🗳  ${nombre(d.personaje)} se postula a presidente`;
    case 'elecciones.candidaturas': return `🗳  Fórmulas ${d.anio}: ${d.formulas.map((f: any) => `${nombre(f.presidente)}–${nombre(f.vicepresidente)} (${f.nombre})`).join(' · ')}`;
    case 'elecciones.legislativas': {
      const total = Object.values(d.votos as Record<string, number>).reduce((s, v) => s + v, 0);
      const orden = Object.entries(d.votos as Record<string, number>).sort((a, b) => b[1] - a[1]);
      return `🗳  Elecciones legislativas ${d.anio}: ${orden.map(([p, v]) => `${(sim.state.partidos as EstadoPartidos).partidos[p]?.sigla ?? p} ${pct((100 * v) / total)} (${d.diputados[p] ?? 0} dip., ${d.senado[p] ?? 0} sen.)`).join(' · ')}`;
    }
    case 'elecciones.presidencial': {
      const total = Object.values(d.votos as Record<string, number>).reduce((s, v) => s + v, 0);
      const quien = (id: string) => nombre(d.formulas.find((f: any) => f.id === id)?.presidente);
      const orden = Object.entries(d.votos as Record<string, number>).sort((a, b) => b[1] - a[1]);
      return `🗳  Presidencial ${d.anio}, ${d.vuelta === 1 ? 'primera' : 'segunda'} vuelta: ${orden.map(([f, v]) => `${quien(f)} ${pct((100 * v) / total)}`).join(' · ')} → ${d.ganador ? `presidente electo: ${quien(d.ganador)}` : 'hay segunda vuelta'}`;
    }
    case 'ejecutivo.asuncion': return `🏛  ${d.cambia ? 'Asume' : 'Empieza su segundo mandato'} ${nombre(d.presidente)}, con ${nombre(d.vicepresidente)} como vice`;
    case 'congreso.autoridad': return `🏛  ${d.camara === 'senado' ? 'El Senado elige presidente provisional' : 'Diputados elige presidente'} a ${nombre(d.personaje)}`;
    case 'justicia.demanda': return `⚖️  ${d.provincia ? `${d.provincia} demanda a la Nación ante la Corte` : 'Presentaron una demanda'} contra el ${d.caratula}`;
    case 'justicia.fallo': {
      const quien = ({ primera: 'Un juez federal', camara: 'La Cámara', corte: 'La Corte' } as Record<string, string>)[d.instancia as string];
      const n = Object.values(d.votos as Record<string, string>);
      const votos = n.length ? ` (${n.filter((v) => v === 'anular').length} a ${n.filter((v) => v === 'confirmar').length})` : '';
      if (d.tipo === 'pago') return `⚖️  ${quien} ${d.contra ? 'condenó al Estado a pagar' : 'rechazó el reclamo'} por ${d.caratula}${votos}`;
      const que = d.tipo === 'cautelar' ? (d.contra ? 'ordenó suspender' : 'no suspendió') : d.tipo === 'prorroga' ? (d.contra ? 'prorrogó la suspensión de' : 'dejó vencer la suspensión de') : d.tipo === 'rechazo_280' ? `no trató el recurso: queda ${d.contra ? 'anulado' : 'firme'}` : d.contra ? 'declaró nulo' : 'confirmó';
      return `⚖️  ${quien} ${que} el ${d.caratula}${votos}`;
    }
    case 'provinciales.convocatoria': return `🗳  ${d.provincia} vota gobernador el ${formatAR(d.fecha)}`;
    case 'provinciales.resultado': {
      const total = Object.values(d.votos as Record<string, number>).reduce((s, v) => s + v, 0);
      const siglas = (sim.state.partidos as EstadoPartidos).partidos;
      const orden = Object.entries(d.votos as Record<string, number>).sort((a, b) => b[1] - a[1]).slice(0, 4);
      return `🗳  ${d.provincia}: ${orden.map(([p, v]) => `${siglas[p]?.sigla ?? p} ${pct((100 * v) / total)}`).join(' · ')} → ${d.ganador ? `gana ${d.nombre}${d.cambia ? ' y cambia el signo político' : ''}` : 'hay segunda vuelta'}`;
    }
    case 'provinciales.asume': return d.sigue ? null : `🏛  ${nombre(d.personaje)} asume la gobernación de ${d.provincia}${d.motivo === 'sucesion' ? ', para completar el mandato' : ''}`;
    case 'diplomacia.embajador': return `🌐 ${d.personaje ? nombre(d.personaje) : 'Un diplomático de carrera'} asume la embajada ante ${d.lugar}`;
    case 'diplomacia.visita': return d.hecha ? `🌐 ${d.aca ? `Vino de visita ${d.nombre}` : `El presidente viajó a ver a ${d.nombre}`} (${d.lugar})` : `🌐 ${d.lugar} canceló la visita oficial`;
    case 'diplomacia.conflicto': {
      const donde = (sim.config.contenido['exterior.catalogo'] as CatalogoExterior).entidades.find((x) => x.id === d.entidad)?.nombre ?? d.entidad;
      return d.evento === 'empieza' ? `🌐 Conflicto con ${donde}: ${d.texto}` : d.evento === 'escala' ? `🌐 Empeora el conflicto con ${donde}${d.nivel === 3 ? ': retiraron a su embajador' : ''}` : `🌐 Se cerró el conflicto con ${donde}`;
    }
    case 'diplomacia.tratado': return `🌐 ${({ negociando: 'Empieza a negociarse', acordado: 'Hay texto acordado, falta la firma', firmado: 'El presidente firmó', declarado: 'El Congreso declaró que conviene', vigente: 'Entra en vigor', denunciado: 'La Argentina denuncia', abandonado: 'Queda en la nada' } as Record<string, string>)[d.evento as string]}: ${d.nombre}`;
    case 'diplomacia.sancion': return d.evento === 'propia' ? `🌐 La Argentina ${d.medida === 'embargo' ? 'embarga el comercio con' : 'le pone un arancel a'} ${d.lugar}` : `🌐 ${d.lugar} ${d.evento === 'recibida' ? 'sanciona a la Argentina' : 'levanta sus sanciones'}`;
    case 'diplomacia.credito': return `🌐 ${d.lugar} desembolsa ${d.monto} MUSD`;
    case 'diplomacia.cumbre': return `🌐 ${d.nombre}: ${d.texto}`;
    case 'diplomacia.posicion': return `🌐 Posición argentina: ${d.texto}`;
    case 'palabra.discurso': return `🎙  ${nombre(d.quien)}: "${d.texto}"`;
    case 'palabra.promesa': return `🎙  ${nombre(d.quien)} ${d.cumplida ? 'cumplió' : 'no cumplió'} su promesa: ${d.promesa}`;
    case 'palabra.frase': return `💬 ${nombre(d.quien)}: "${d.texto}"`;
    case 'eventos.ocurre': return `🎭 ${d.titulo}${d.decide ? '' : `. ${d.texto}`}`;
    case 'exterior.crisis': return d.accion === 'inicia' ? `🌍 ${d.nombre}` : `🌍 Se termina: ${String(d.nombre).toLowerCase()}`;
    case 'exterior.eleccion': return `🌍 ${d.lugar}: ${d.sigue ? 'sigue' : 'gana'} ${d.nombre}${d.cambia ? ', de la oposición' : ''}`;
    case 'exterior.asume': return `🌍 ${d.nombre} asume: ${d.cargo} (${d.lugar})`;
    case 'medios.noticia': {
      const n = (d.noticias as Noticia[])[0];
      return n ? `📰 ${medios().medios.find((m) => m.id === n.medio)?.nombre}: "${n.titular}"` : null;
    }
    case 'medios.investigacion': return d.evento === 'destapa' ? `🔎 ${nombre(d.periodista)} destapa un caso de corrupción de ${nombre(d.objetivo)}` : null;
    case 'medios.cadena': return `📺 ${nombre(d.presidente)} habla por cadena nacional${d.bien ? '' : ', y media audiencia cambia de plataforma'}`;
    case 'conflictos.medida': {
      const g = grupos().grupos.find((x) => x.id === d.grupo)?.nombre ?? d.grupo;
      const que = grupos().medidas[d.tipo as TipoMedida]!.nombre.toLowerCase();
      const textos: Record<string, string> = {
        anunciada: `anuncia ${que === 'marcha' ? 'una' : 'su medida:'} ${que} para el ${formatAR(d.desde ?? s.dia)} (${d.medida})`, empieza: `${que}, con una adhesión del ${Math.round(100 * (d.adhesion ?? 0))} %`,
        conciliacion: `acata la conciliación obligatoria hasta el ${formatAR(d.hasta ?? s.dia)}`, acuerdo: `levanta su medida (${que}): hubo acuerdo`, levantada: `levanta su medida (${que})`, desalojo: `${que}: la policía desaloja`,
      };
      return `✊ ${g}: ${textos[d.evento as string]}`;
    }
    case 'conflictos.acuerdo': return `🤝 Acuerdo con ${grupos().grupos.find((x) => x.id === d.grupo)?.nombre}: una mejora del ${d.mejora} %`;
    case 'conflictos.desalojo': return d.violencia ? '🚨 El desalojo termina con heridos' : null;
    case 'encuestas.publicada': return `📈 ${d.encuestadora}: el ${d.aprobacion.toLocaleString('es-AR')} % aprueba al presidente (± ${d.margen.toLocaleString('es-AR')})`;
    case 'encuestas.privada': return '📈 Llegó la encuesta que encargaste (comando: encuestas)';
    case 'justicia.reclamo': return `⚖️  ${d.provincia} demanda a la Nación ante la Corte por ${d.caratula}`;
    case 'justicia.penal': {
      const que: Record<string, string> = {
        denuncia: 'tiene una causa penal', procesado: 'quedó procesado', condenado: 'fue condenado en primera instancia', confirmada: 'tiene la condena confirmada por Casación', firme: 'tiene condena firme',
        pedido: 'debería dejar el cargo para cumplir la condena: la Justicia lo pidió', cumple: 'queda inhabilitado y fuera de la política', absolucion: 'fue absuelto', sobreseimiento: 'fue sobreseído', indulto: 'fue indultado',
      };
      return `⚖️  ${nombre(d.imputado)} ${que[d.evento as string]} (${DELITOS[d.delito as keyof typeof DELITOS].nombre}, ${d.causa})`;
    }
    case 'justicia.juez': {
      const motivos: Record<string, string> = { edad: 'cumplió 75 años', fin_de_comision: 'venció su designación en comisión', rechazo: 'el Senado rechazó su pliego', fallo: 'la Justicia anuló su designación', destitucion: 'fue destituido en juicio político' };
      const eventos: Record<string, string> = { asume: 'jura como juez de la Corte Suprema', en_comision: 'asume en la Corte en comisión', continua: 'sigue en la Corte', preside: 'preside la Corte Suprema', cesa: `deja la Corte: ${motivos[d.motivo as string]}` };
      return `⚖️  ${nombre(d.personaje)} ${eventos[d.evento as string]}`;
    }
    case 'justicia.desacato': return `🚨 ${nombre(d.presidente)} desobedece un fallo judicial`;
    case 'ejecutivo.vigencia': return `📜 El ${d.titulo} ${({ suspendida: 'queda suspendido', restablecida: 'vuelve a regir', nula: 'queda anulado', derogada: 'queda derogado' } as Record<string, string>)[d.cambio as string]}`;
    case 'congreso.mocion': {
      const que = { interpelacion: 'la interpelación', censura: d.fase === 'interpelacion' ? 'la interpelación para censurarlo' : 'la remoción', juicio_politico: d.fase === 'acusacion' ? 'acusarlo en juicio político' : 'destituirlo' }[d.clase as string];
      return `⚖️  ${d.camara === 'senado' ? 'El Senado' : 'Diputados'} ${d.aprobado ? 'aprobó' : 'rechazó'} ${que}: ${nombre(d.objetivo)} (${d.si} a ${d.no})`;
    }
    case 'congreso.asambleaConvocada': return `🏛  Asamblea Legislativa en 48 horas: ${d.clase === 'renuncia' ? `trata la renuncia de ${nombre(d.personaje)}` : 'elige presidente'}`;
    case 'congreso.asamblea': return d.clase === 'renuncia' ? `🏛  La Asamblea ${d.acepta ? 'aceptó' : 'rechazó'} la renuncia de ${nombre(d.personaje)} (${d.si} a ${d.no})` : `🏛  La Asamblea designó presidente a ${nombre(d.personaje)} con ${d.votos} votos de ${d.presentes}`;
    case 'congreso.apoyo': return `🤝 ${nombre(d.personaje)} se comprometió a apoyar el ${d.proyecto}${d.provincia ? ' con los legisladores de su provincia' : ''}`;
    case 'congreso.leyPromulgada': return `📜 Se promulgó la ${d.ley}: ${d.titulo}`;
    case 'fiscal.creditoAgotado': return `📒 Se agotó el crédito de ${d.partida}: lo que falta no se paga (Ley 24.156 art. 29)`;
    case 'fiscal.pagoDeuda': return d.montoUSD >= 500 ? `💵 Vencimiento de ${d.instrumento}: se pagaron ${Math.round(d.montoUSD).toLocaleString('es-AR')} MUSD` : null;
    case 'fiscal.default': return `💥 DEFAULT: no hay reservas para pagar ${d.instrumento} (${Math.round(d.montoUSD).toLocaleString('es-AR')} MUSD)`;
    case 'nucleo.decisionPendiente': return d.actor === jugador()?.id ? '📨 Tenés una decisión pendiente (comando: decisiones)' : null;
    default: return null;
  }
}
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
