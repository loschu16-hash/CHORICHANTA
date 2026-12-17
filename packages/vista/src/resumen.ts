/**
 * The President's desk in one serializable object. It only holds what the
 * player can know: markets, official statistics, polls and the government's
 * own accounts, never the real variables behind them (D-010).
 */
import {
  diaDeElecciones, formatAR, formatLong, fromYMD,
  type DatosMedios, type EstadoActores, type EstadoCongreso, type EstadoConstitucion, type EstadoEconomia, type EstadoEjecutivo, type EstadoElecciones,
  type EstadoEncuestas, type EstadoFiscal, type EstadoInformacion, type EstadoMedios, type EstadoPartidos, type Simulation,
} from '@chorichanta/motor';
import { ultimaEleccion } from './elecciones';
import { pct, periodo } from './formato';
import { objetivos, type ObjetivoVista } from './modos';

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
  dia: number;
  fecha: string;
  empezo: boolean;
  jugador: { id: string; nombre: string; cargo: string; partido: string; gobierna: boolean };
  presidente: string;
  mandato: { desde: number; hasta: number; anios: number[]; hitos: Hito[] };
  grupos: { nombre: string; datos: Dato[] }[];
  decisiones: Decision[];
  agenda: { disponibles: number; semanal: number };
  /** Last national election held: when it changes, there is a result to show. */
  ultimaEleccion: string | null;
  modo: string;
  objetivos: ObjetivoVista[];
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

const CARGOS: Record<string, string> = {
  presidente: 'Presidencia de la Nación', vicepresidente: 'Vicepresidencia', jefe_gabinete: 'Jefatura de Gabinete', gobernador: 'Gobernación', ministro: 'Ministerio', senador: 'Senado', diputado: 'Diputados',
};

function titulares(sim: Simulation): Resumen['titulares'] {
  const medios = (sim.config.contenido['medios.medios'] as DatosMedios).medios;
  const out: Resumen['titulares'] = [];
  for (const n of [...(sim.state.medios as EstadoMedios).noticias].reverse()) {
    const medio = medios.find((m) => m.id === n.medio)?.nombre ?? n.medio;
    const dia = formatAR(n.dia);
    const igual = out.find((t) => t.dia === dia && t.titular === n.titular);
    if (igual) igual.medios.push(medio);
    else if (out.length === TITULARES) break;
    else out.push({ dia, medios: [medio], titular: n.titular, enfoque: n.enfoque });
  }
  return out;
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
  const anios = [0, 1, 2, 3, 4].map((i) => inicio + i);
  const balotaje = (s.elecciones as EstadoElecciones).balotaje;
  const hitos: Hito[] = [
    { dia: diaDeElecciones(inicio + 2), nombre: 'Legislativas' },
    { dia: diaDeElecciones(inicio + 4), nombre: 'Presidenciales' },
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
      nota: ultimo ? `INDEC, ${periodo(ultimo.periodo)}` : 'Todavía no se publicó',
      serie: (info.series[id] ?? []).slice(-SERIE).flatMap((p) => (p.valores[clave] === undefined ? [] : [{ etiqueta: periodo(p.periodo), valor: p.valores[clave]! }])),
    };
  };
  const aprobacion = serieDeAprobacion(enc.publicadas).slice(-SERIE);

  const camaras = (s.congreso as EstadoCongreso).proyectos;
  const enTramite = Object.values(camaras).filter((p) => p.etapa === 'comision' || p.etapa === 'orden_del_dia').length;

  return {
    dia,
    fecha: formatLong(dia),
    empezo,
    jugador: {
      id: yo?.id ?? '',
      nombre: yo?.nombre ?? 'Sin personaje',
      cargo: yo?.roles.length ? (CARGOS[yo.roles[0]!.split(':')[0]!] ?? yo.roles[0]!) : 'Sin cargo público',
      partido: partidos[personajes[yo?.id ?? '']?.partido ?? '']?.nombre ?? '',
      gobierna: !!yo && yo.id === presidente?.id,
    },
    presidente: nombre(presidente?.id),
    mandato: { desde: fromYMD(inicio, 12, 10), hasta: fromYMD(inicio + 4, 12, 10), anios, hitos },
    grupos: [
      {
        nombre: 'El Gobierno',
        datos: [
          { id: 'aprobacion', nombre: 'Aprobación', valor: enc.percibida === null ? 'Sin datos' : pct(enc.percibida), nota: enc.percibida === null ? 'Todavía no hay encuestas' : 'Promedio de las encuestadoras', serie: aprobacion.map((p) => ({ etiqueta: formatAR(p.dia), valor: p.valor })) },
          { id: 'gobernabilidad', nombre: 'Gobernabilidad', valor: empezo ? `${num(gob.total)} de 100` : 'Sin datos', ...(empezo ? { nota: `Congreso ${num(gob.legislativo)}, gobernadores ${num(gob.territorial)}, calle ${num(gob.social)}`, alarma: gob.total < 35 } : {}) },
          { id: 'legitimidad', nombre: 'Legitimidad', valor: `${num(con.legitimidad)} de 100`, ...(con.estadoDeSitioVigente ? { nota: 'Rige el estado de sitio', alarma: true } : {}) },
          { id: 'congreso', nombre: 'Proyectos en el Congreso', valor: num(enTramite) },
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
          { id: 'oficial', nombre: 'Dólar oficial', valor: `$ ${num(eco.cambio.oficial)}`, nota: eco.cambio.corrida ? 'Corrida: se escapa solo' : eco.politica.cepo ? 'Con cepo' : 'Sin cepo', alarma: eco.cambio.corrida },
          { id: 'paralelo', nombre: 'Dólar paralelo', valor: `$ ${num(eco.cambio.paralelo)}`, nota: `Brecha del ${pct(eco.cambio.brecha)}`, alarma: eco.cambio.brecha > 60 },
          { id: 'reservas', nombre: 'Reservas', valor: `US$ ${num(eco.externo.reservas / 1000, 1)} mil millones`, alarma: eco.externo.reservas < 10_000 },
          { id: 'riesgo', nombre: 'Riesgo país', valor: `${num(eco.mercado.riesgoPais)} puntos`, alarma: eco.mercado.riesgoPais > 2000 },
          { id: 'primario', nombre: 'Resultado primario', valor: `${pct(fis.indicadores.resultadoPrimarioPBI)} del PBI`, ...(fis.indicadores.enDefault ? { nota: 'El país está en default', alarma: true } : {}) },
        ],
      },
    ],
    decisiones: (yo ? sim.decisions.forActor(yo.id) : []).map((d) => ({
      id: d.id, titulo: d.titulo, descripcion: d.descripcion ?? '',
      opciones: d.opciones.map((o) => ({ id: o.id, texto: o.texto })),
      faltan: d.vence === null ? null : Math.max(0, d.vence - sim.today),
      vence: d.vence === null ? null : formatAR(d.vence),
      porDefecto: d.porDefecto ?? null,
    })),
    agenda: { disponibles: eje.agenda.disponibles, semanal: eje.agenda.semanal },
    ultimaEleccion: ultimaEleccion(sim),
    modo: meta.modo,
    objetivos: meta.lista,
    titulares: titulares(sim),
  };
}
