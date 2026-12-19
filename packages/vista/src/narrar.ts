/**
 * What happened, in words: turns the engine's signals into the lines the
 * player reads. Shared by the CLI and the graphical interface.
 */
import { fechaAR } from './fechas';
import {
  DELITOS, nombreConPartido,
  type CatalogoExterior, type DatosGrupos, type DatosMedios, type EstadoCongreso, type EstadoPartidos, type Noticia, type Signal, type Simulation, type TipoMedida,
} from '@chorichanta/motor';
import { mill, pct, periodo } from './formato';

/** Short names of the debts of the scenario (the full ones are in `fiscal.yaml`). */
const DEUDA: Record<string, string> = { bonos_usd: 'los bonos en dólares', fmi: 'la deuda con el FMI', organismos: 'la deuda con los organismos internacionales', letras_tesoro: 'las letras del Tesoro' };

/** A function that tells a signal in one line (starting with an icon), or null if it is not worth telling. */
export function crearNarrador(sim: Simulation): (s: Signal) => string | null {
  const jugador = () => sim.playerActors()[0];
  const nombre = (id: string | null | undefined) => (id ? nombreConPartido(sim.state, id) : '—');
  const medios = () => sim.config.contenido['medios.medios'] as DatosMedios;
  const grupos = () => sim.config.contenido['conflictos.grupos'] as DatosGrupos;
  const proyecto = (id: string) => (sim.state.congreso as EstadoCongreso).proyectos[id];
  const articulos = (id: string) => (sim.contenido['constitucion.reglas'] as { reglas: { id: string; articulos: string }[] }).reglas.find((r) => r.id === id)?.articulos ?? id;
  const deuda = (id: string) => DEUDA[id] ?? `la deuda ${id}`;
  const accionNombre = (id: string) => sim.listActions().find((a) => a.id === id)?.nombre ?? id;

  return function narrar(s: Signal): string | null {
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
      case 'constitucion.violacion': return `⚖️  Acto ${d.nivel} (${[...new Set((d.reglas as string[]).map(articulos))].join('; ')}): ${d.motivo}`;
      case 'constitucion.incumplimiento': return `⚠️  Incumplimiento de ${articulos(d.regla)}${d.responsable ? ` (${nombre(d.responsable)})` : ''}`;
      case 'constitucion.estadoDeSitio': return `🚨 Estado de sitio ${d.accion}`;
      case 'ejecutivo.acefalia': return `🏛  ACEFALÍA: asume ${nombre(d.sucesor)}${d.interino ? ' (interino)' : ''}`;
      case 'informacion.publicacion': {
        const v = d.valores as Record<string, number>;
        const t: Record<string, string> = {
          ipc: `la inflación de ${periodo(d.periodo)} fue del ${pct(v.variacion)}`,
          emae: `la actividad de ${periodo(d.periodo)} varió ${pct(v.variacion)} en el mes`,
          desocupacion: `desocupación del ${periodo(d.periodo)}: ${pct(v.tasa)}`,
          resultado_fiscal: `resultado fiscal de ${periodo(d.periodo)}: primario ${mill(v.primario)} · financiero ${mill(v.financiero)}`,
          pobreza: `pobreza del ${periodo(d.periodo)}: ${pct(v.pobreza)} (indigencia ${pct(v.indigencia)})`,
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
      case 'partidos.interna': return `🗳  ${nombre(d.retador)} desafía a ${nombre(d.lider)} por la conducción de ${(sim.state.partidos as EstadoPartidos).partidos[d.partido]?.nombre}: la interna es el ${fechaAR(sim, d.fecha)}`;
      case 'partidos.internaResuelta': return `🗳  ${nombre(d.ganador)} ganó la interna de ${(sim.state.partidos as EstadoPartidos).partidos[d.partido]?.nombre} con el ${pct(d.porcentaje)}${d.cambio ? ': cambia la conducción' : ' y sigue al frente'}`;
      case 'partidos.coalicion': return `🧩 ${(sim.state.partidos as EstadoPartidos).partidos[d.partido]?.nombre} ${d.cambio === 'sale' ? 'rompió con' : 'se sumó a'} ${d.coalicion}`;
      case 'congreso.rupturaBloque': return `🧩 Se rompió el bloque de ${d.nombrePartido}: ${d.bloque} arma el suyo con ${d.diputados} diputados y ${d.senado} senadores`;
      case 'congreso.reunificacionBloque': return `🧩 El ${d.bloque} volvió al bloque de su partido`;
      case 'elecciones.postulacion': return `🗳  ${nombre(d.personaje)} se postula a presidente`;
      case 'campania.debate': return `🗳  Debate presidencial: para la mayoría, ganó ${nombre(d.gano)}${d.faltaron.length > 0 ? `. Faltó ${d.faltaron.map(nombre).join(' y ')}: quedó el atril vacío` : ''}`;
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
      case 'provinciales.convocatoria': return `🗳  ${d.provincia} vota gobernador el ${fechaAR(sim, d.fecha)}`;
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
          anunciada: `anuncia ${que === 'marcha' ? 'una' : 'su medida:'} ${que} para el ${fechaAR(sim, d.desde ?? s.dia)} (${d.medida})`, empieza: `${que}, con una adhesión del ${Math.round(100 * (d.adhesion ?? 0))} %`,
          conciliacion: `acata la conciliación obligatoria hasta el ${fechaAR(sim, d.hasta ?? s.dia)}`, acuerdo: `levanta su medida (${que}): hubo acuerdo`, levantada: `levanta su medida (${que})`, desalojo: `${que}: la policía desaloja`,
        };
        return `✊ ${g}: ${textos[d.evento as string]}`;
      }
      case 'conflictos.acuerdo': return `🤝 Acuerdo con ${grupos().grupos.find((x) => x.id === d.grupo)?.nombre}: una mejora del ${d.mejora} %`;
      case 'conflictos.desalojo': return d.violencia ? '🚨 El desalojo termina con heridos' : null;
      case 'encuestas.publicada': return `📈 ${d.encuestadora}: el ${d.aprobacion.toLocaleString('es-AR')} % aprueba al presidente (± ${d.margen.toLocaleString('es-AR')})`;
      case 'encuestas.privada': return '📈 Llegó la encuesta que encargaste';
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
      case 'control.expediente': return `⚖️  ${d.texto}`;
      case 'inteligencia.informe': return `📨 Informe reservado (${String(d.nivel).split(':')[0]!.toLowerCase()}): ${d.titulo}`;
      case 'inteligencia.verificado': return `📨 Verificaron un informe: ${d.titulo}. ${d.cierto ? 'Era cierto' : 'Era falso'}`;
      case 'control.conspiracion': return `🚨 ${d.texto}`;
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
      case 'fiscal.pagoDeuda': return d.montoUSD >= 500 ? `💵 Vencimiento de ${deuda(d.instrumento)}: se pagaron ${Math.round(d.montoUSD).toLocaleString('es-AR')} MUSD` : null;
      case 'modos.regimen': return '⚠ ' + d.texto;
      case 'modos.objetivo': return `📅 Objetivo ${d.cumplido ? 'cumplido' : 'no cumplido'}: ${d.texto.charAt(0).toLowerCase()}${d.texto.slice(1)}`;
      case 'economia.corrida': return d.evento === 'empieza' ? `💥 Corrida cambiaria: el Banco Central no tiene dólares para sostener el oficial, que se dispara` : `📊 Se calma el dólar: el oficial queda en $ ${d.oficial.toLocaleString('es-AR')}`;
      case 'fiscal.default': return `💥 DEFAULT: no hay reservas para pagar ${deuda(d.instrumento)} (${Math.round(d.montoUSD).toLocaleString('es-AR')} MUSD)`;
      case 'nucleo.decisionPendiente': return d.actor === jugador()?.id ? '📨 Tenés una decisión pendiente' : null;
      default: return null;
    }
  };
}
