import { aCalendario, fechaAR } from './fechas';
/** The provinces for the map (10D, D-079): who governs, how they get along with the President, and the money. */
import {
  provinciaHistoricaDisponible, gobiernoLocalHistorico, categoriaTerritorial, motivoHistorico, historicoDe, diaHistorico, dictaduraVigente, anioHistorico, enTramite, formatAR, fromYMD, parseISO, toYMD,
  type Banca, type EstadoActores, type EstadoCongreso, type EstadoEncuestas, type EstadoFiscal, type EstadoPartidos, type EstadoProvincias, type EstadoProvinciales, type Simulation,
} from '@chorichanta/motor';
import type { Params } from './fichas';
import { plata } from './formato';

/** −2 (at war) .. 2 (ally); the screen puts the words. */
export type Trato = -2 | -1 | 0 | 1 | 2;

export interface ProvinciaVista {
  id: string;
  nombre: string;
  categoria?:ReturnType<typeof categoriaTerritorial>;
  capital: string;
  poblacion: number;
  gobernador: { id: string; nombre: string } | null;
  /** Federal intervention: who governs instead, and until when it was decreed if known. */
  intervenida: boolean;
  partido: string;
  nombrePartido: string;
  trato: Trato;
  mandato: string;
  elecciones: string;
  cuentas: { enRojo: boolean; copa: string; resultado: string; saldo: string } | null;
  /** ATN this year: the amount, in words and per inhabitant (pesos), to compare provinces. */
  atn: { texto: string; porHabitante: number };
  congreso: { diputados: number; senadores: number; propios: number };
  /** Last private poll, if the President ordered one. */
  aprobacion: string | null;
  puede: { nombre: string; accion: string; params: Params }[];
}

const trato = (a: number): Trato => (a > 45 ? 2 : a > 15 ? 1 : a >= -15 ? 0 : a >= -45 ? -1 : -2);

export function provincias(sim: Simulation): ProvinciaVista[] {
  const s = sim.state;
  const { jurisdicciones } = s.provincias as EstadoProvincias;
  const { personajes } = s.actores as EstadoActores;
  const { partidos } = s.partidos as EstadoPartidos;
  const fiscal = s.fiscal as EstadoFiscal;
  const prov = s.provinciales as EstadoProvinciales;
  const con = s.congreso as EstadoCongreso;
  const encuesta = (s.encuestas as EstadoEncuestas).privadas.at(-1);
  const datos = (sim.contenido['provincias.jurisdicciones'] as { jurisdicciones: { id: string; nombre: string; capital: string; poblacion: number }[] }).jurisdicciones;
  const yo = sim.playerActors()[0];
  const gobierna = !!yo?.roles.includes('presidente');
  const bancas = new Map<string, Banca[]>();
  for (const b of Object.values(con.bancas)) bancas.set(b.distrito, [...(bancas.get(b.distrito) ?? []), b]);
  const hayLeyes = Object.values(con.proyectos).some((p) => p.tipo === 'ley' && enTramite(p));

  const anioVisto = (y: number) => toYMD(aCalendario(sim, fromYMD(y, 12, 10))).y;
  return datos.filter(x=>provinciaHistoricaDisponible(s,sim.today,x.id)).map(({ id, nombre, capital, poblacion }): ProvinciaVista => {
    const j = jurisdicciones[id]!;
    const c = fiscal.provincias[id];
    const m = prov.mandatos[id];
    const fecha = prov.balotajes[id]?.fecha ?? prov.fechas[id];
    const electo = prov.electos[id];
    const quien = j.intervencion?.interventor ?? j.gobernador;
    const suyas = bancas.get(id) ?? [];
    const puede: ProvinciaVista['puede'] = [];
    if (gobierna && !(id==='buenos_aires'&&gobiernoLocalHistorico(s))) {
      if (j.intervencion) puede.push({ nombre: 'Terminar la intervención', accion: 'ejecutivo.finalizar_intervencion', params: { provincia: id } });
      else {
        puede.push({ nombre: historicoDe(s) && anioHistorico(s, sim.today) < 1898 ? 'Invitar a una reunión' : 'Invitar a la Casa Rosada', accion: 'ejecutivo.reunion_gobernador', params: { provincia: id } });
        if (hayLeyes && j.gobernador) puede.push({ nombre: 'Pedir apoyo para una ley', accion: 'ejecutivo.pedir_apoyo', params: { a: j.gobernador } });
        puede.push({ nombre: 'Mandar ATN', accion: 'fiscal.asignar_atn', params: { provincia: id } });
        if (fecha !== undefined && fecha > sim.today) puede.push({ nombre: 'Respaldar a un candidato', accion: 'provinciales.respaldar', params: { provincia: id } });
        puede.push({ nombre: 'Intervenir la provincia', accion: 'ejecutivo.intervencion_federal', params: { provincia: id } });
      }
    }
    return {
      // La Plata was founded on 19 November 1882: until then the capital of the province was the city of Buenos Aires.
      id, nombre, capital: id === 'buenos_aires' && historicoDe(s) && diaHistorico(s, sim.today) < parseISO('1882-11-19') ? 'Ciudad de Buenos Aires' : capital, poblacion, ...(historicoDe(s)?{categoria:categoriaTerritorial(s,sim.today,id)}:{}),
      gobernador: id==='buenos_aires'&&gobiernoLocalHistorico(s)&&yo?{id:yo.id,nombre:yo.nombre}:quien ? { id: quien, nombre: personajes[quien]?.nombre ?? quien } : null,
      intervenida: !!j.intervencion,
      partido: j.partido ?? '', nombrePartido: (id === 'buenos_aires' && gobiernoLocalHistorico(s) ? historicoDe(s)?.partido : null) ?? partidos[j.partido ?? '']?.nombre ?? 'Sin partido',
      trato: trato(j.alineamiento),
      mandato: !m || j.intervencion ? '' : `Gobierna desde ${anioVisto(m.inicio)}${m.seguidos > 1 ? `, en su ${m.seguidos}.º mandato seguido` : ''}`,
      elecciones: electo ? `Ganó ${electo.nombre}: asume el próximo período` : fecha !== undefined && fecha > sim.today ? `Vota gobernador el ${formatAR(diaHistorico(s,fecha))}` : m ? `Vota gobernador en ${anioVisto(m.inicio + 4)}` : '',
      cuentas: c?.ultimoMes ? { enRojo: c.desequilibrio, copa: plata(c.ultimoMes.coparticipacion), resultado: plata(c.ultimoMes.resultado), saldo: plata(c.saldo) } : null,
      atn: { texto: plata(c?.atnAnio ?? 0), porHabitante: Math.round(((c?.atnAnio ?? 0) * 1e6) / poblacion) },
      congreso: dictaduraVigente(s,sim.today)?{diputados:0,senadores:0,propios:0}:{ diputados: suyas.filter((b) => b.camara === 'diputados').length, senadores: suyas.filter((b) => b.camara === 'senado').length, propios: suyas.filter((b) => b.partido === j.partido).length },
      aprobacion: encuesta?.aprobacion[id] === undefined ? null : `${encuesta.aprobacion[id].toLocaleString('es-AR')} % (tu encuesta del ${fechaAR(sim, encuesta.dia)})`,
      puede:puede.filter(x=>!motivoHistorico(s,sim.today,x.accion,x.params)&&!(dictaduraVigente(s,sim.today)&&x.accion==='ejecutivo.pedir_apoyo')),
    };
  });
}
