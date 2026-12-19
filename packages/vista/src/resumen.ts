import { asuncion, type AsuncionVista } from './asuncion';
import { facto, normasFirmadas, type FactoVista, type NormaVista } from './normas';
import {poblacionActual,type PoblacionVista} from './poblacion';
/**
 * The President's desk in one serializable object. It only holds what the
 * player can know: markets, official statistics, polls and the government's
 * own accounts, never the real variables behind them (D-010).
 */
import {
  ESTADO_DE_BUENOS_AIRES, TERRITORIO_DE_LOS_ANDES, gobernadoresDeTerritorio, nombreConPartido, fronteraDe, JURISDICCIONES, parseISO, perfilGobiernoHistorico, corteHistoricaDisponible, indicadoresHistoricos, marcoActual, categoriaTerritorial, mapaHistoricoDe, anioHistorico, type EstadoProvincias, dictaduraVigente, consejoDe, consejoDisponible, historicoDe, diaHistorico, desfaseHistorico, monedaHistorica, formatISO, type RegimenHistorico, PASOS_CONSEJO,
  diaDeElecciones, duracionPresidencial, formatAR, gestionDe, opinionEntre, formatLong, fromYMD, toYMD,
  type DatosMedios, type EstadoActores, type EstadoCongreso, type EstadoConstitucion, type EstadoEconomia, type EstadoEjecutivo, type EstadoElecciones,
  type EstadoEncuestas, type EstadoFiscal, type EstadoInformacion, type EstadoMedios, type EstadoModos, type EstadoPartidos, type EstadoSociedad, type Simulation,
} from '@chorichanta/motor';
import { ultimaEleccion } from './elecciones';
import { pct, periodo, plata } from './formato';
import { cargoEnPalabras } from './fichas';
import { objetivos, type ObjetivoVista } from './modos';
import { perfil, type PerfilVista } from './perfil';

export interface Dato {
  id: string;
  nombre: string;
  valor: string;
  /** Period, source or context of the value. */
  nota?: string;
  /** Evolution, oldest first; only for figures that are published as a series. */
  serie?: { etiqueta: string; valor: number }[];
  alarma?: boolean;
}
export interface Decision {
  id: string;
  /** What kind it is ('evento:carpincho', 'voto:...'): the screen picks its picture by it. */
  tipo: string;
  titulo: string;
  descripcion: string;
  opciones: { id: string; texto: string }[];
  /** Days left to answer; null = no deadline. */
  faltan: number | null;
  vence: string | null;
  porDefecto: string | null;
}
export interface Hito {
  dia: number;
  nombre: string;
}
export interface Resumen {
  poblacion?: PoblacionVista | null;
  asuncion?: AsuncionVista | null;
  /** What the President signs under while there is no Congress, and what was signed (D-111). */
  facto?: FactoVista | null;
  normas?: NormaVista[];
  dia: number;
  fecha: string;
  desfase:number;
  gobiernoHistorico?:ReturnType<typeof perfilGobiernoHistorico>;
  mapaHistorico?:{corte:number;nombre:string;categorias:Record<string,string>;frontera:string|null;territorios:{id:string;nombre:string;categoria:string;nota:string}[]};
  empezo: boolean;
  jugador: { id: string; nombre: string; cargo: string; partido: string; gobierna: boolean };
  presidente: string;
  mandato: { desde: number; hasta: number; anios: number[]; hitos: Hito[] };
  grupos: { nombre: string; datos: Dato[] }[];
  decisiones: Decision[];
  dictadura: boolean;
  historico?: RegimenHistorico;
  corteHistorica?:boolean;
  anioHistorico?:number;
  referenciasEconomicas?: ReturnType<typeof indicadoresHistoricos>;
  marcoHistorico?: NonNullable<ReturnType<typeof marcoActual>> & {eleccion:string|null;asuncion:string|null};
  consejo?: { retorno: string; pasos: { id: string; nombre: string; descripcion: string; dia: string | null; motivo: string | null; disponible: boolean; espera: number }[] };
  leyesFirma: { id: string; titulo: string; vence: string | null; veto: boolean; parcial: boolean }[];
  agenda: { disponibles: number; semanal: number };
  /** Last national election held: when it changes, there is a result to show. */
  ultimaEleccion: string | null;
  modo: string;
  idModo: string;
  objetivos: ObjetivoVista[];
  /** What the player says and what they do (13B). */
  perfil: PerfilVista | null;
  /** Newest first; the same headline in several media is one entry. */
  titulares: { dia: string; medios: string[]; titular: string; enfoque: string }[];
}

const SERIE = 24;
const TITULARES = 8;
const num = (x: number, decimales = 0) => x.toLocaleString('es-AR', { maximumFractionDigits: decimales, minimumFractionDigits: decimales });

/** Mean of each pollster's last figure, day by day. */
export function serieDeAprobacion(publicadas: EstadoEncuestas['publicadas']): { dia: number; valor: number }[] {
  const ultima = new Map<string, number>();
  const serie: { dia: number; valor: number }[] = [];
  for (const e of [...publicadas].sort((a, b) => a.dia - b.dia)) {
    ultima.set(e.encuestadora, e.aprobacion);
    const valor = [...ultima.values()].reduce((s, v) => s + v, 0) / ultima.size;
    if (serie.at(-1)?.dia === e.dia) serie.pop();
    serie.push({ dia: e.dia, valor });
  }
  return serie;
}

function titulares(sim: Simulation): Resumen['titulares'] {
  const medios = (sim.config.contenido['medios.medios'] as DatosMedios).medios;
  const out: Resumen['titulares'] = [];
  for (const n of [...(sim.state.medios as EstadoMedios).noticias].reverse()) {
    const medio = medios.find((m) => m.id === n.medio)?.nombre ?? n.medio;
    const dia = formatAR(diaHistorico(sim.state,n.dia));
    const igual = out.find((t) => t.dia === dia && t.titular === n.titular);
    if (igual) igual.medios.push(medio);
    else if (out.length === TITULARES) break;
    else out.push({ dia, medios: [medio], titular: n.titular, enfoque: n.enfoque });
  }
  return out;
}

/** What the player sees first when they are not the President: their province, or how known they are. */
function lugarPropio(sim: Simulation): Resumen['grupos'] {
  const yo = sim.playerActors()[0];
  if (!yo || yo.roles.includes('presidente')) return [];
  const s = sim.state;
  const personaje = (s.actores as EstadoActores).personajes[yo.id];
  const pres = Object.values(s.nucleo.actores).find((a) => a.roles.includes('presidente'));
  const trato = pres ? opinionEntre(s, pres.id, yo.id, sim.today) : 0;
  const vos: Dato[] = [
    { id: 'conocido', nombre: 'Cuánto te conocen', valor: `${num(personaje?.notoriedad ?? 0)} de 100` },
    { id: 'trato', nombre: 'Cómo te ve el presidente', valor: trato > 45 ? 'Aliado' : trato > 15 ? 'Amigo' : trato >= -15 ? 'Neutral' : trato >= -45 ? 'Molesto' : 'Enemigo', nota: pres ? `Gobierna ${pres.nombre}` : '' },
  ];
  const provincia = yo.roles.find((r) => r.startsWith('gobernador:'))?.slice('gobernador:'.length);
  if (!provincia) return [{ nombre: 'Tu carrera', datos: vos }];
  const c = (s.fiscal as EstadoFiscal).provincias[provincia]!;
  const x = (s.sociedad as EstadoSociedad).vida[provincia]?.servicios;
  const g = empezoLaProvincia(s) ? gestionDe(sim.contexto, provincia) : 0;
  const caja = c.saldo / Math.max(1, c.gasto);
  return [{
    nombre: 'Tu provincia',
    datos: [
      { id: 'gestion', nombre: 'Tu gestión, según la gente', valor: g > 0.5 ? 'Muy buena' : g > 0.15 ? 'Buena' : g > -0.15 ? 'Regular' : g > -0.5 ? 'Mala' : 'Muy mala', alarma: g < -0.5 },
      { id: 'caja', nombre: 'Caja de la provincia', valor: plata(c.saldo), nota: caja >= 0 ? `Alcanza para ${num(caja, 1)} meses de gastos` : 'Debés sueldos y proveedores', alarma: caja < 0 },
      ...(c.ultimoMes ? [{ id: 'mes', nombre: 'El último mes', valor: plata(c.ultimoMes.resultado), nota: `Coparticipación: ${plata(c.ultimoMes.coparticipacion)}`, alarma: c.ultimoMes.resultado < 0 }] : []),
      ...(x ? (['salud', 'educacion', 'vivienda', 'seguridad'] as const).map((k) => ({ id: k, nombre: { salud: 'Hospitales', educacion: 'Escuelas', vivienda: 'Vivienda', seguridad: 'Seguridad' }[k], valor: `${num(x[k])} de 100` })) : []),
      ...vos,
    ],
  }];
}
const empezoLaProvincia = (s: Simulation['state']) => Object.keys((s.sociedad as EstadoSociedad).vida).length > 0;

/** What was not a province yet, and since when it will be (D-112). */
function territorios(sim: Simulation): { id: string; nombre: string; categoria: string; nota: string }[] {
  const { jurisdicciones } = sim.contenido['provincias.jurisdicciones'] as { jurisdicciones: { id: string; nombre: string }[] };
  const fecha = (iso: string) => formatAR(parseISO(iso));
  const iso = formatISO(diaHistorico(sim.state, sim.today));
  const andes = iso >= TERRITORIO_DE_LOS_ANDES.desde && iso < TERRITORIO_DE_LOS_ANDES.hasta;
  const gobierna = (id: string) => { const g = gobernadoresDeTerritorio(sim.state)[id]; return g ? ` Lo gobierna ${nombreConPartido(sim.state, g.persona)}, hasta el ${formatAR(g.hasta)}.` : ' Su gobernador lo nombra el Presidente.'; };
  return [...jurisdicciones.flatMap(({ id, nombre }) => {
    const categoria: string = categoriaTerritorial(sim.state, sim.today, id);
    const j = JURISDICCIONES[id];
    if (categoria === 'estado_separado') return [{ id, nombre, categoria, nota: `Se gobierna aparte de la Confederación hasta el ${fecha(ESTADO_DE_BUENOS_AIRES.hasta)}. No tiene legisladores en Paraná.` }];
    if (!j?.territorio || (categoria !== 'territorio_nacional' && categoria !== 'frontera')) return [];
    return [{ id, nombre, categoria, nota: categoria === 'frontera' ? `Fuera del control efectivo del Estado. La Ley 1532 la organizará como territorio el ${fecha(j.territorio)}.` : `Territorio nacional: no vota gobernador, no tiene legisladores ni coparticipación.${gobierna(id)} Será provincia el ${fecha(j.provincia)} (${j.norma}).` }];
  }), ...(andes ? [{ id: TERRITORIO_DE_LOS_ANDES.id, nombre: TERRITORIO_DE_LOS_ANDES.nombre, categoria: 'territorio_nacional', nota: `Territorio nacional en la Puna (${TERRITORIO_DE_LOS_ANDES.norma}).${gobierna(TERRITORIO_DE_LOS_ANDES.id)} En ${TERRITORIO_DE_LOS_ANDES.hasta.slice(0, 4)} se reparte entre Jujuy, Salta y Catamarca.` }] : [])];
}

export function resumir(sim: Simulation): Resumen {
  const s = sim.state;
  const dia = Math.max(sim.today, s.meta.fechaInicio);
  const empezo = sim.today >= s.meta.fechaInicio;
  const personajes = (s.actores as EstadoActores).personajes;
  const partidos = (s.partidos as EstadoPartidos).partidos;
  const nombre = (id: string | null | undefined) => (id ? (personajes[id]?.nombre ?? s.nucleo.actores[id]?.nombre ?? id) : 'Vacante');
  const yo = sim.playerActors()[0];
  const presidente = Object.values(s.nucleo.actores).find((a) => a.roles.includes('presidente'));

  const electo = (s.elecciones as EstadoElecciones).mandatos.at(-1);
  const inicio = electo?.inicio ?? 2027;
  const duracion=duracionPresidencial(s.elecciones as EstadoElecciones);
  const anios = [0, 1, 2, 3, 4].map((i) => inicio + i);
  const balotaje = (s.elecciones as EstadoElecciones).balotaje;
  const consejo = consejoDe(s);
  const escala = historicoDe(s)?.asuncion?.escala;
  const dictadura = dictaduraVigente(s, sim.today);
  const historico = historicoDe(s);
  const marco=marcoActual(s,dia);
  const reloj=(s.elecciones as EstadoElecciones).calendarioHistorico;
  const tieneConsejo = consejoDisponible(s,sim.today);
  const hitos: Hito[] = [
    ...(dictaduraVigente(s, sim.today) ? [{dia: consejo.retorno, nombre: 'Transición democrática'}] : []),
    { dia: diaDeElecciones(inicio + 2), nombre: 'Legislativas' },
    { dia: diaDeElecciones(inicio + duracion), nombre: 'Presidenciales' },
    ...(balotaje ? [{ dia: balotaje.fecha, nombre: 'Segunda vuelta' }] : []),
  ];

  const eco = s.economia as EstadoEconomia;
  const fis = s.fiscal as EstadoFiscal;
  const info = s.informacion as EstadoInformacion;
  const eje = s.ejecutivo as EstadoEjecutivo;
  const con = s.constitucion as EstadoConstitucion;
  const enc = s.encuestas as EstadoEncuestas;
  const gob = eje.gobernabilidad;
  const meta = objetivos(sim);

  const oficial = (id: string, clave: string, titulo: string): Dato => {
    const ultimo = info.ultimo[id];
    return {
      id, nombre: titulo, valor: ultimo ? pct(ultimo.valores[clave]) : 'Sin datos',
      nota: ultimo ? (historico ? `${historico.asuncion && ultimo.dia < s.meta.fechaInicio ? 'Dato histórico' : historico.asuncion && ultimo.periodo < historico.desde.slice(0,7) ? 'Dato heredado' : 'Registro simulado'} · ${historico.asuncion ? `${periodo(ultimo.periodo)}, publicado el ` : ''}${formatAR(diaHistorico(s,ultimo.dia))}` : `INDEC, ${periodo(ultimo.periodo)}`) : 'Todavía no se publicó',
      serie: (info.series[id] ?? []).slice(-SERIE).flatMap((p) => (p.valores[clave] === undefined ? [] : [{ etiqueta: historico&&!historico.asuncion?formatAR(diaHistorico(s,p.dia)):periodo(p.periodo), valor: p.valores[clave]! }])),
    };
  };
  const aprobacion = serieDeAprobacion(enc.publicadas).slice(-SERIE);

  const camaras = (s.congreso as EstadoCongreso).proyectos;
  const enTramite = Object.values(camaras).filter((p) => p.etapa === 'comision' || p.etapa === 'orden_del_dia').length;

  return {
    poblacion: poblacionActual(sim),
    asuncion: asuncion(sim),
    ...(dictadura ? { facto: facto(sim), normas: normasFirmadas(sim) } : {}),
    dia,
    fecha: formatLong(diaHistorico(s,dia)),
    desfase:desfaseHistorico(s),
    ...(historico?{gobiernoHistorico:perfilGobiernoHistorico(historico,dictadura)}:{}),
    ...(historico?{mapaHistorico:{...mapaHistoricoDe(anioHistorico(s,dia)),categorias:Object.fromEntries(Object.keys((s.provincias as EstadoProvincias).jurisdicciones).map(id=>[id,categoriaTerritorial(s,dia,id)])),frontera:fronteraDe(formatISO(diaHistorico(s,dia))),territorios:territorios(sim)}}:{}),
    ...(historico?{corteHistorica:corteHistoricaDisponible(s,dia),anioHistorico:toYMD(diaHistorico(s,dia)).y}:{}),
    ...(historico ? { historico:{...historico,...(historico.contexto?{contexto:{...historico.contexto,moneda:monedaHistorica(formatISO(diaHistorico(s,dia)))}}:{})} } : {}),
    ...(historico?{referenciasEconomicas:indicadoresHistoricos(sim.contenido,toYMD(diaHistorico(s,dia)).y)}:{}),
    ...(marco?{marcoHistorico:{...marco,eleccion:reloj&&!dictadura?formatAR(diaHistorico(s,reloj.eleccion)):null,asuncion:reloj&&!dictadura?formatAR(diaHistorico(s,reloj.asuncion)):null}}:{}),
    empezo,
    jugador: {
      id: yo?.id ?? '',
      nombre: yo?.nombre ?? 'Sin personaje',
      cargo: historico && yo?.id === presidente?.id ? historico.cargo : dictaduraVigente(s, sim.today) ? 'Gobierno de facto' : yo?.roles.length ? cargoEnPalabras(sim, yo.roles[0]!) : 'Sin cargo público',
      partido: historico && yo?.id === presidente?.id ? historico.partido ?? '' : partidos[personajes[yo?.id ?? '']?.partido ?? '']?.nombre ?? '',
      gobierna: !!yo && yo.id === presidente?.id,
    },
    presidente: nombre(presidente?.id),
    mandato: { desde: fromYMD(inicio, 12, 10), hasta: fromYMD(inicio + duracion, 12, 10), anios, hitos: historico ? [] : hitos },
    grupos: [
      ...lugarPropio(sim),
      {
        nombre: 'El Gobierno',
        datos: [
          { id: 'aprobacion', nombre: 'Aprobación', valor: enc.percibida === null ? 'Sin datos' : pct(enc.percibida), nota: enc.percibida === null ? 'Todavía no hay encuestas' : 'Promedio de las encuestadoras', serie: aprobacion.map((p) => ({ etiqueta: formatAR(diaHistorico(s,p.dia)), valor: p.valor })) },
          { id: 'gobernabilidad', nombre: 'Gobernabilidad', valor: empezo ? `${num(gob.total)} de 100` : 'Sin datos', ...(empezo ? { nota: `${dictadura ? 'Congreso suspendido' : 'Congreso ' + num(gob.legislativo)}, gobernadores ${num(gob.territorial)}, calle ${num(gob.social)}`, alarma: gob.total < 35 } : {}) },
          { id: 'legitimidad', nombre: 'Legitimidad', valor: `${num(con.legitimidad)} de 100`, ...(con.estadoDeSitioVigente ? { nota: 'Rige el estado de sitio', alarma: true } : {}) },
          { id: 'congreso', nombre: dictadura ? 'Actividad legislativa' : 'Proyectos en el Congreso', valor: dictadura ? 'Suspendida' : num(enTramite) },
        ],
      },
      {
        nombre: 'Precios y trabajo',
        datos: [
          oficial('ipc', 'variacion', 'Inflación mensual'),
          oficial('emae', 'variacion', 'Actividad, variación mensual'),
          oficial('desocupacion', 'tasa', 'Desocupación'),
          oficial('pobreza', 'pobreza', 'Pobreza'),
        ],
      },
      {
        nombre: 'Dólar y cuentas',
        datos: [
          { id: 'oficial', nombre: !historico||escala?.dolar?'Dólar oficial':'Índice cambiario', valor: !historico?`$ ${num(eco.cambio.oficial)}`:escala?.dolar?`$ ${num(eco.cambio.oficial*escala.dolar,2)}`:num(eco.cambio.oficial/eco.base.oficialInicial*100,1), nota: eco.cambio.corrida ? 'Corrida: se escapa solo' : eco.politica.cepo ? 'Con cepo' : 'Sin cepo', alarma: eco.cambio.corrida },
          { id: 'paralelo', nombre: !historico||escala?.dolar?'Dólar paralelo':'Índice paralelo', valor: !historico?`$ ${num(eco.cambio.paralelo)}`:escala?.dolar?`$ ${num(eco.cambio.paralelo*escala.dolar,2)}`:num(eco.cambio.paralelo/eco.base.oficialInicial*100,1), nota: `Brecha del ${pct(eco.cambio.brecha)}`, alarma: eco.cambio.brecha > 60 },
          { id: 'reservas', nombre: 'Reservas', valor: historico?(escala?.reservas?`US$ ${num(eco.externo.reservas*escala.reservas/1000,1)} mil millones`:`${num(eco.externo.reservas/eco.base.reservas*100,1)} (base 100)`):`US$ ${num(eco.externo.reservas / 1000, 1)} mil millones`, alarma: eco.externo.reservas < 10_000 },
          { id: 'riesgo', nombre: 'Riesgo país', valor: `${num(eco.mercado.riesgoPais)} puntos`, alarma: eco.mercado.riesgoPais > 2000 },
          { id: 'primario', nombre: 'Resultado primario', valor: `${pct(fis.indicadores.resultadoPrimarioPBI)} del PBI`, nota: 'Estimación anualizada; negativo = déficit', alarma: fis.indicadores.resultadoPrimarioPBI < 0 },
          { id: 'financiero', nombre: 'Resultado financiero', valor: `${pct(fis.indicadores.resultadoFinancieroPBI)} del PBI`, nota: 'Con los intereses de la deuda; negativo = déficit', alarma: fis.indicadores.resultadoFinancieroPBI < 0 },
          { id: 'deuda', nombre: 'Deuda pública', valor: `${pct(fis.indicadores.deudaPBI)} del PBI`, nota: 'Stock de deuda sobre PBI anual' },
          { id: 'presion', nombre: 'Presión tributaria', valor: `${pct(fis.indicadores.presionTributaria)} del PBI`, nota: 'Estimación anualizada' },
          { id: 'emision', nombre: 'Emisión para financiar al Tesoro', valor: `${pct(fis.indicadores.emisionPBI)} del PBI`, nota: 'Estimación anualizada' },
        ],
      },
    ],
    dictadura,
    ...(tieneConsejo ? { consejo: { retorno: historico && consejo.retorno > sim.today + 36500 ? 'Sin fecha fijada' : formatAR(diaHistorico(s,consejo.retorno)), pasos: PASOS_CONSEJO.map(p => {
      const realizado = consejo.pasos[p.id];
      const previo = p.previo ? consejo.pasos[p.previo] : undefined;
      const espera = previo ? Math.max(0, previo.dia + (sim.contenido['modos.transicion'] as {espera_consulta:number}).espera_consulta - sim.today) : 0;
      return { id: p.id, nombre: p.nombre, descripcion: p.descripcion, dia: realizado ? formatAR(diaHistorico(s,realizado.dia)) : null, motivo: realizado?.motivo ?? null, disponible: !!yo && yo.id === presidente?.id && !realizado && (!p.previo || (!!previo && !espera)), espera };
    }) } } : {}),
    leyesFirma: yo?.id === presidente?.id && !dictaduraVigente(s, sim.today) ? Object.values(camaras).filter(p => p.etapa === 'sancionado').map(p => ({
      id: p.id, titulo: p.titulo, vence: p.plazoPromulgacion === null ? null : formatAR(diaHistorico(s,p.plazoPromulgacion)),
      veto: !p.vetado && (p.plazoPromulgacion === null || sim.today <= p.plazoPromulgacion),
      parcial: !p.vetado && p.partes.length > 1 && (p.plazoPromulgacion === null || sim.today <= p.plazoPromulgacion),
    })) : [],
    decisiones: (yo ? sim.decisions.forActor(yo.id) : []).map((d) => ({
      id: d.id, tipo: d.tipo, titulo: d.titulo, descripcion: d.descripcion ?? '',
      opciones: d.opciones.map((o) => ({ id: o.id, texto: o.texto })),
      faltan: d.vence === null ? null : Math.max(0, d.vence - sim.today),
      vence: d.vence === null ? null : formatAR(diaHistorico(s,d.vence)),
      porDefecto: d.porDefecto ?? null,
    })),
    agenda: { disponibles: eje.agenda.disponibles, semanal: eje.agenda.semanal },
    ultimaEleccion: ultimaEleccion(sim),
    modo: historico ? 'Historia alternativa' : meta.modo,
    idModo: (s.modos as EstadoModos).modo,
    objetivos: historico ? [] : meta.lista,
    perfil: yo ? perfil(sim, yo.id) : null,
    titulares: titulares(sim),
  };
}
