import {fechaAR} from './fechas';
/**
 * Congress for the screen (10C, D-078): who sits where, what is being dealt
 * with, how each bill was voted and how the count looks today.
 */
import {
  dictaduraVigente, nombreConPartido,
  EFECTOS_REFORMA, camaraDeLegislador, conAcuerdo, conduccion, enTramite, habilitado, PRESIDE, poroteo, sesionando,
  type Banca, type CalibracionCongreso, type Camara, type EstadoActores, type EstadoCongreso, type EstadoPartidos, type Proyecto, type Simulation, type Votacion,
} from '@chorichanta/motor';
import type { Params } from './fichas';

export type Lado = 'si' | 'no' | 'duda' | 'ausente' | 'preside';
export interface BancaVista {
  id: string;
  bloque: string;
  /** Key legislator, if the seat has one. */
  persona: { id: string; nombre: string } | null;
  distrito: string;
}
export interface BloqueVista {
  id: string;
  nombre: string;
  sigla: string;
  partido: string;
  /** Split from its party's bloc. */
  disidente: boolean;
  bancas: number;
  oficialista: boolean;
  /** Seats that sit with it and vote on their own (D-095). */
  enContra: number;
  /** Not in the Government, but shares an interbloc with it. */
  aliado: boolean;
  conduce: string;
}
export interface CamaraVista {
  nombre: string;
  total: number;
  quorum: number;
  dosTercios: number;
  oficialismo: number;
  preside: string;
  /** From left to right, as they are drawn. */
  bloques: BloqueVista[];
  bancas: BancaVista[];
}
export interface ProyectoVista {
  id: string;
  titulo: string;
  grupo: 'firma' | 'tramite' | 'terminado';
  clase: string;
  situacion: string;
  autor: string;
  propio: boolean;
}
export interface Congreso {
  sesiones: string;
  camaras: Record<Camara, CamaraVista>;
  proyectos: ProyectoVista[];
  reformas?: {proyecto:string;articulo:number;texto:string;estado:string;convencion:string;efecto?:string;votos?:{si:number;no:number}}[];
}

export interface Cuenta {
  si: number;
  no: number;
  duda: number;
  ausente: number;
  preside: number;
}
export interface VotacionVista {
  titulo: string;
  camara: Camara;
  resultado: string;
  aprobado: boolean;
  /** Floor votes can be drawn seat by seat; a committee is only a tally. */
  recinto: boolean;
  cuenta: Cuenta;
  /** Seat → vote. Within a bloc, who voted what is only known for the key legislators. */
  bancas: Record<string, Lado>;
  porBloque: Record<string, Cuenta>;
  personas: { id: string; nombre: string; voto: Lado }[];
}
export interface ProyectoDetalle extends ProyectoVista {
  fundamentacion?: string;
  objecionesVeto?: string;
  medidas: string[];
  presentado: string;
  mayoria: string;
  /** What a yes and a no mean: for a decree under review, yes is to reject it. */
  si: string;
  no: string;
  /** Chamber whose turn it is, or null if there is nothing left to vote. */
  turno: Camara | null;
  /** How it looks today in each chamber that still has to vote. */
  poroteo: Partial<Record<Camara, VotacionVista>>;
  votaciones: VotacionVista[];
  compromisos: string[];
  oposiciones: string[];
  /** What the President can do about it: an action with part of its form filled in. */
  puede: { nombre: string; accion: string; params: Params }[];
}

const CAMARAS = ['diputados', 'senado'] as const;
const NOMBRE: Record<Camara, string> = { diputados: 'Diputados', senado: 'el Senado' };
const est = (sim: Simulation) => sim.state.congreso as EstadoCongreso;
const nombreDe = (sim: Simulation, id: string) => (sim.state.actores as EstadoActores).personajes[id]?.nombre ?? id;
const partidos = (sim: Simulation) => (sim.state.partidos as EstadoPartidos).partidos;
const provincia = (sim: Simulation, id: string) => (sim.contenido['provincias.jurisdicciones'] as { jurisdicciones: { id: string; nombre: string }[] }).jurisdicciones.find((j) => j.id === id)?.nombre ?? id;
const presidente = (sim: Simulation) => Object.values(sim.state.nucleo.actores).find((a) => a.roles.includes('presidente'))?.id ?? null;

function camara(sim: Simulation, c: Camara): CamaraVista {
  const e = est(sim);
  const bancas = Object.values(e.bancas).filter((b) => b.camara === c);
  // Left to right by what each bloc thinks of the economy: the seating everybody recognizes.
  const lugar = new Map(Object.values(e.bloques).map((b) => [b.id, conduccion(sim.state, b)?.ideologia.economia ?? 0]));
  // A bloc divided only when voting sits, and is counted, with its party's (D-095).
  const visible = (id: string) => (e.bloques[id]?.unido && e.bloques[e.bloques[id]!.partido] ? e.bloques[id]!.partido : id);
  const orden = (a: Banca, b: Banca) => lugar.get(visible(a.bloque))! - lugar.get(visible(b.bloque))! || visible(a.bloque).localeCompare(visible(b.bloque)) || a.bloque.localeCompare(b.bloque) || a.id.localeCompare(b.id);
  bancas.sort(orden);
  const bloques = [...new Set(bancas.map((b) => visible(b.bloque)))].map((id): BloqueVista => {
    const b = e.bloques[id]!;
    const suyas = bancas.filter((x) => visible(x.bloque) === id);
    return {
      id, nombre: b.nombre.replace(/^Bloque /, ''), sigla: partidos(sim)[b.partido]?.sigla ?? id, partido: b.partido, disidente: b.faccion !== null,
      bancas: suyas.length, enContra: suyas.filter((x) => x.bloque !== id).length, oficialista: e.oficialismo.includes(b.partido) && !b.faccion, aliado: !!presidente(sim) && conAcuerdo(sim.state, b, presidente(sim)!), conduce: nombreDe(sim, conduccion(sim.state, b)?.lider ?? ''),
    };
  });
  const preside = Object.values(sim.state.nucleo.actores).find((a) => a.roles.includes(PRESIDE[c]))?.id;
  return {
    nombre: c === 'diputados' ? 'Cámara de Diputados' : 'Senado',
    total: bancas.length, quorum: Math.floor(bancas.length / 2) + 1, dosTercios: Math.ceil((2 * bancas.length) / 3),
    oficialismo: bloques.filter((b) => b.oficialista).reduce((s, b) => s + b.bancas - b.enContra, 0),
    preside: preside ? nombreDe(sim, preside) : 'Vacante',
    bloques,
    bancas: bancas.map((b) => ({ id: b.id, bloque: visible(b.bloque), persona: b.titular ? { id: b.titular, nombre: nombreDe(sim, b.titular) } : null, distrito: provincia(sim, b.distrito) })),
  };
}

const CLASES: Record<Proyecto['tipo'], string> = { ley: 'Proyecto de ley', control: 'Decreto en revisión', consentimiento: 'Permiso a un legislador', mocion: 'Moción', acuerdo: 'Pliego' };

function situacion(sim: Simulation, p: Proyecto): string {
  const cal = sim.contenido['congreso.calibracion'] as CalibracionCongreso;
  const ultima = p.votaciones.at(-1);
  switch (p.etapa) {
    case 'comision': {
      const donde = p.tipo === 'control' ? 'En la Comisión Bicameral' : `En la comisión de ${cal.comisiones.find((x) => x.id === p.comision)?.nombre ?? 'giro'} ${p.camara === 'senado' ? 'del Senado' : 'de Diputados'}`;
      return `${donde}${ultima?.instancia === 'comision' && !ultima.aprobado ? ', donde no juntó las firmas' : ''}${espera(sim, p)}`;
    }
    case 'orden_del_dia':
      if (p.insistencia) return `${mayuscula(NOMBRE[p.camara])} tiene que decidir si insiste sobre el veto${espera(sim, p)}`;
      if (p.redaccion) return `${mayuscula(NOMBRE[p.camara])} elige entre el texto original y el cambiado${espera(sim, p)}`;
      if (p.tipo === 'control') return `Espera el voto de ${pendientes(p).map((c) => NOMBRE[c]).join(' y ')}${espera(sim, p)}`;
      return `Listo para votarse en ${NOMBRE[p.camara]}${espera(sim, p)}`;
    case 'sancionado':
      return `Sancionado. ${p.plazoPromulgacion === null ? 'Falta tu firma' : `Si no hacés nada, se promulga solo el ${fechaAR(sim, p.plazoPromulgacion)}`}`;
    case 'promulgado':
      return `Es ley${p.ley ? `: ${p.ley}` : ''}`;
    case 'desechado':
      return 'No se aprobó';
    case 'resuelto':
      if (p.control) return p.control.resultado === 'derogado' ? 'El Congreso lo derogó' : 'El Congreso lo dejó en pie';
      return ultima?.aprobado ? 'Se aprobó' : 'No se aprobó';
  }
}
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const espera = (sim: Simulation, p: Proyecto) => (habilitado(sim.state, sim.today, p.id) ? '' : '. Espera a que el Congreso vuelva a sesionar');
/** Chambers that still have to vote on it, the first one first. */
const pendientes = (p: Proyecto): Camara[] => {
  if (!enTramite(p)) return [];
  if (p.tipo === 'control') return CAMARAS.filter((c) => !p.control!.pronunciamientos[c]);
  if (p.tipo !== 'ley' || p.redaccion) return [p.camara];
  return p.camara === p.origen ? [p.camara, p.origen === 'diputados' ? 'senado' : 'diputados'] : [p.camara];
};

function ver(sim: Simulation, p: Proyecto): ProyectoVista {
  const autor = p.mocion?.impulsor ?? p.autor;
  return {
    id: p.id, titulo: p.titulo, clase: CLASES[p.tipo], situacion: situacion(sim, p), autor: nombreDe(sim, autor), propio: autor === sim.playerActors()[0]?.id,
    grupo: p.etapa === 'sancionado' ? 'firma' : enTramite(p) ? 'tramite' : 'terminado',
  };
}

const TERMINADOS = 25;

export function congreso(sim: Simulation): Congreso {
  const e = est(sim);
  const cal = sim.state.calendario as { periodos: Record<string, boolean> };
  const todos = Object.values(e.proyectos).reverse();
  const abiertos = todos.filter((p) => enTramite(p) || p.etapa === 'sancionado');
  const terminados = todos.filter((p) => !abiertos.includes(p)).sort((a, b) => (b.votaciones.at(-1)?.dia ?? b.presentado) - (a.votaciones.at(-1)?.dia ?? a.presentado));
  return {
    sesiones: dictaduraVigente(sim.state, sim.today) ? 'Congreso suspendido por la ruptura institucional' : cal.periodos.sesiones_ordinarias ? 'En sesiones ordinarias, hasta el 30 de noviembre' : sesionando(sim.state, sim.today) ? `En sesiones extraordinarias, hasta el ${fechaAR(sim, e.extraordinarias!.hasta)}` : 'En receso, hasta el 1 de marzo',
    camaras: { diputados: camara(sim, 'diputados'), senado: camara(sim, 'senado') },
    reformas:(e.reformas??[]).map(r=>({proyecto:r.proyecto,articulo:r.articulo,texto:r.texto,estado:r.estado,convencion:fechaAR(sim,r.convencion),...(r.efecto?{efecto:EFECTOS_REFORMA[r.efecto].nombre}:{}),...(r.votos?{votos:r.votos}:{})})),
    proyectos: [...abiertos, ...terminados.slice(0, TERMINADOS)].map((p) => ver(sim, p)),
  };
}

const nada = (): Cuenta => ({ si: 0, no: 0, duda: 0, ausente: 0, preside: 0 });
const INSTANCIA: Record<Votacion['instancia'], string> = {
  comision: 'Comisión', recinto: 'Recinto', sobre_tablas: 'Pedido de tratarlo sobre tablas', insistencia: 'Insistencia sobre el veto', bicameral: 'Comisión Bicameral', redaccion: 'Elección del texto',
};
const LADO = { si: 'si', no: 'no', abstencion: 'duda', ausente: 'ausente' } as const;

function contar(bancas: Banca[], lado: (b: Banca) => Lado): Pick<VotacionVista, 'cuenta' | 'bancas' | 'porBloque'> {
  const out = { cuenta: nada(), bancas: {} as Record<string, Lado>, porBloque: {} as Record<string, Cuenta> };
  for (const b of bancas) {
    const l = lado(b);
    out.bancas[b.id] = l;
    out.cuenta[l]++;
    (out.porBloque[b.bloque] ??= nada())[l]++;
  }
  return out;
}

function verVotacion(sim: Simulation, v: Votacion): VotacionVista {
  const recinto = v.instancia !== 'comision' && v.instancia !== 'bicameral';
  const personas = Object.entries(v.nominales).map(([id, voto]) => ({ id, nombre: nombreDe(sim, id), voto: LADO[voto] }));
  const porBloque = Object.fromEntries(Object.entries(v.porBloque).map(([b, [si, no, duda, ausente]]) => [b, { ...nada(), si, no, duda, ausente }]));
  const bancas: Record<string, Lado> = {};
  /** After an election the seats are others: an old vote can no longer be drawn on them. */
  let dibujable = false;
  if (recinto && v.quorum) {
    // The tally is by bloc: the seats of a bloc take its votes in order, after those whose vote is known by name.
    const quedan = structuredClone(porBloque);
    const suyas = Object.values(est(sim).bancas).filter((b) => b.camara === v.camara).sort((a, b) => a.id.localeCompare(b.id));
    for (const b of suyas) {
      const voto = b.titular ? v.nominales[b.titular] : undefined;
      if (!voto) continue;
      bancas[b.id] = LADO[voto];
      if (quedan[b.bloque]) quedan[b.bloque]![LADO[voto]]--;
    }
    for (const b of suyas) {
      if (bancas[b.id]) continue;
      const q = quedan[b.bloque];
      const l = q && (['si', 'duda', 'no', 'ausente'] as const).find((x) => q[x] > 0);
      if (!l) continue;
      bancas[b.id] = l;
      q[l]--;
    }
    const sinVoto = suyas.filter((b) => !bancas[b.id]);
    dibujable = sinVoto.length <= 1 && Object.values(quedan).every((q) => q.si === 0 && q.no === 0 && q.duda === 0 && q.ausente === 0);
    // In Diputados, whoever presides holds a seat and does not vote.
    for (const b of sinVoto) bancas[b.id] = 'preside';
  }
  return {
    titulo: `${INSTANCIA[v.instancia]}${v.instancia === 'bicameral' ? '' : v.camara === 'senado' ? ' (Senado)' : ' (Diputados)'}, ${fechaAR(sim, v.dia)}`,
    camara: v.camara, recinto: dibujable, aprobado: v.aprobado, bancas, porBloque, personas,
    cuenta: { ...nada(), si: v.si, no: v.no, duda: v.abstenciones, ausente: v.ausentes },
    resultado: !v.quorum ? `No hubo quórum: bajaron ${v.presentesQuorum} y hacían falta ${v.requerido}` : `${v.aprobado ? 'Salió' : 'No salió'}: ${v.si} a ${v.no}${v.desempate ? `, con desempate de ${nombreDe(sim, v.desempate)}` : ''}`,
  };
}

/** What a key legislator had in mind, from what the engine weighs: a deal, the governor, their ideas or the bloc (D-120). */
function razonDeVoto(sim: Simulation, p: Proyecto, v: Votacion, id: string, voto: Lado): string {
  if (voto === 'ausente') return 'No se sentó';
  if (id === p.autor) return 'Es su proyecto';
  if (p.compromisos[id] !== undefined) return voto === 'si' ? 'Cumplió lo que había prometido' : 'Había prometido apoyarlo y no cumplió';
  const banca = Object.values(est(sim).bancas).find((b) => b.titular === id);
  const suyo = Object.entries(p.compromisos).find(([, prov]) => prov && prov === banca?.distrito)?.[0];
  if (suyo && voto === 'si') return `Se lo pidió su gobernador, ${nombreDe(sim, suyo)}`;
  const contra = Object.entries(p.oposiciones).find(([, prov]) => prov && prov === banca?.distrito)?.[0];
  if (contra && voto === 'no') return `Su gobernador, ${nombreDe(sim, contra)}, lo rechaza`;
  const b = banca && v.porBloque[banca.bloque];
  const linea = b ? (b[0] > b[1] ? 'si' : b[1] > b[0] ? 'no' : null) : null;
  if (voto === 'duda') return 'No quiso quedar ni de un lado ni del otro';
  if (linea && linea !== voto) return 'Se apartó de su bloque: pesaron más sus ideas';
  return linea ? 'Acompañó a su bloque' : 'Votó según sus ideas';
}

export interface EscenaVotacion {
  id: string;
  camara: string;
  fecha: string;
  titulo: string;
  resultado: string;
  aprobado: boolean;
  /** The majority it needed, and who sat. */
  regla: string;
  quorum: string;
  miBloque: string | null;
  miVoto: Lado | null;
  cuenta: Cuenta;
  bancas: { id: string; voto: Lado; mia: boolean; quien: string }[];
  bloques: { nombre: string; mio: boolean; cuenta: Cuenta }[];
  personas: { id: string; nombre: string; voto: Lado; razon: string }[];
  /** What happens with it now: voting is not the same as being in force. */
  sigue: string;
}
const EN_EL_RECINTO: Votacion['instancia'][] = ['recinto', 'insistencia', 'redaccion'];
/** How many votes each bill has had: what is compared before and after a day. */
export const votacionesHechas = (sim: Simulation): Map<string, number> => new Map(Object.values(est(sim).proyectos).map((p) => [p.id, p.votaciones.length]));
/**
 * Votes of the day worth stopping for: for a legislator, every one of their chamber; for the President, those of their own
 * bills, of the insistence on a veto, of their decrees and of the motions against their Government (D-120).
 */
export function escenasDelDia(sim: Simulation, antes: Map<string, number>): EscenaVotacion[] {
  const yo = sim.playerActors()[0];
  if (!yo || dictaduraVigente(sim.state, sim.today)) return [];
  const suya = camaraDeLegislador(yo);
  const gobierna = yo.roles.includes('presidente');
  if (!suya && !gobierna) return [];
  return Object.values(est(sim).proyectos).flatMap((p) =>
    p.votaciones.slice(antes.get(p.id) ?? 0).filter((v) => EN_EL_RECINTO.includes(v.instancia) && (suya ? v.camara === suya : p.autor === yo.id || p.tipo === 'control' || p.tipo === 'mocion' || v.instancia === 'insistencia')).map((v, i) => escena(sim, p, v, `${p.id}:${(antes.get(p.id) ?? 0) + i}`)),
  );
}
function escena(sim: Simulation, p: Proyecto, v: Votacion, id: string): EscenaVotacion {
  const yo = sim.playerActors()[0]!;
  const mio = (sim.state.actores as EstadoActores).personajes[yo.id]?.partido ?? null;
  const vista = verVotacion(sim, v);
  const bancas = new Map(Object.values(est(sim).bancas).map((b) => [b.id, b]));
  const partidoDe = (b: string) => est(sim).bloques[b]?.partido ?? b;
  const nombre = (x: string) => partidos(sim)[x]?.nombre ?? x;
  const bloques = new Map<string, Cuenta>();
  for (const [b, c] of Object.entries(vista.porBloque)) {
    const k = partidoDe(b);
    const t = bloques.get(k) ?? nada();
    for (const l of ['si', 'no', 'duda', 'ausente', 'preside'] as const) t[l] += c[l];
    bloques.set(k, t);
  }
  const sala = camara(sim, v.camara).bancas;
  const propio = v.nominales[yo.id];
  return {
    id, camara: v.camara === 'diputados' ? 'Cámara de Diputados' : 'Senado', fecha: fechaAR(sim, v.dia), titulo: p.titulo, resultado: vista.resultado, aprobado: v.aprobado,
    regla: `${mayoria(p, sim)}: se necesitaban ${v.requerido}.`, quorum: v.quorum ? (v.presentesQuorum ? `Dieron quórum ${v.presentesQuorum}${v.si + v.no + v.abstenciones > v.presentesQuorum ? ', y después entraron los demás a votar' : ''}.` : '') : 'No hubo quórum.',
    miBloque: mio ? nombre(mio) : null, miVoto: propio ? LADO[propio] : null, cuenta: vista.cuenta,
    bancas: vista.recinto ? sala.map((b) => ({ id: b.id, voto: vista.bancas[b.id] ?? 'ausente', mia: partidoDe(b.bloque) === mio, quien: `${b.persona?.nombre ?? 'Banca'}, ${nombre(bancas.get(b.id)?.partido ?? '')}, ${b.distrito}` })) : [],
    bloques: [...bloques].map(([k, cuenta]) => ({ nombre: nombre(k), mio: k === mio, cuenta })).sort((a, b) => Number(b.mio) - Number(a.mio) || b.cuenta.si + b.cuenta.no - a.cuenta.si - a.cuenta.no),
    personas: vista.personas.map((x) => ({ ...x, nombre: nombreConPartido(sim.state, x.id), razon: x.id === yo.id ? 'Es tu voto' : razonDeVoto(sim, p, v, x.id, x.voto) })),
    sigue: situacion(sim, p),
  };
}

function mayoria(p: Proyecto, sim: Simulation): string {
  if (p.insistencia && (sim.state.congreso as EstadoCongreso).reformas?.filter(r=>r.estado==='aprobada'&&(r.efecto==='insistencia_total'||r.efecto==='insistencia_emitidos')).at(-1)?.efecto==='insistencia_total') return 'Para insistir hacen falta dos tercios de todos los miembros de cada Cámara';
  if (p.insistencia) return 'Para insistir hacen falta dos tercios de los votos en cada Cámara';
  if (p.tipo === 'control') return 'Hace falta la mayoría absoluta de los presentes';
  switch (p.redaccion ?? p.mayoria) {
    case 'simple': return 'Alcanza con más votos a favor que en contra';
    case 'absoluta_presentes': return 'Hace falta la mayoría absoluta de los presentes';
    case 'absoluta_total': return 'Hace falta la mayoría absoluta de toda la Cámara, incluidos los ausentes';
    case 'dos_tercios_total': return 'Dos tercios de todos los miembros (CN art. 30)';
    case 'dos_tercios': return 'Hacen falta dos tercios de los votos';
  }
}

export function proyecto(sim: Simulation, id: string): ProyectoDetalle {
  const p = est(sim).proyectos[id];
  if (!p) throw new Error(`Proyecto inexistente: "${id}"`);
  const gobierna = presidente(sim) !== null && presidente(sim) === sim.playerActors()[0]?.id;
  const bancas = Object.values(est(sim).bancas);
  const hoy = Object.fromEntries(
    pendientes(p).map((c) => {
      const lados = poroteo(sim.contexto, p, c);
      const suyas = bancas.filter((b) => b.camara === c);
      const r = contar(suyas, (b) => lados[b.id]!);
      const v: VotacionVista = {
        ...r, titulo: `Cómo está hoy en ${NOMBRE[c]}`, camara: c, recinto: true, aprobado: false,
        resultado: `${r.cuenta.si} a favor, ${r.cuenta.no} en contra y ${r.cuenta.duda} sin definir`,
        personas: suyas.flatMap((b) => (b.titular ? [{ id: b.titular, nombre: nombreDe(sim, b.titular), voto: lados[b.id]! }] : [])),
      };
      return [c, v];
    }),
  );
  const conProvincia = (o: Record<string, string | null>) => Object.entries(o).map(([quien, prov]) => `${nombreDe(sim, quien)}${prov ? ` (${provincia(sim, prov)})` : ''}`);
  const puede: ProyectoDetalle['puede'] = [];
  if (gobierna && !dictaduraVigente(sim.state, sim.today)) {
    if (p.etapa === 'sancionado') {
      puede.push({ nombre: 'Promulgar', accion: 'congreso.promulgar', params: { proyecto: id } });
      if (!p.vetado && (p.plazoPromulgacion === null || sim.today <= p.plazoPromulgacion)) puede.push({ nombre: 'Veto total', accion: 'congreso.vetar', params: { proyecto: id } });
      if (!p.vetado && p.partes.length > 1 && (p.plazoPromulgacion === null || sim.today <= p.plazoPromulgacion)) puede.push({ nombre: 'Veto parcial', accion: 'ejecutivo.vetar_parcial', params: { proyecto: id } });
    } else if (enTramite(p)) {
      if (p.tipo === 'ley') puede.push({ nombre: 'Pedir apoyo', accion: 'ejecutivo.pedir_apoyo', params: { proyecto: id } });
      if (p.tipo === 'acuerdo') puede.push({ nombre: 'Retirar el pliego', accion: 'justicia.retirar_pliego', params: { proyecto: id } });
      if (!habilitado(sim.state, sim.today, id)) puede.push({ nombre: 'Convocar a extraordinarias', accion: 'congreso.convocar_extraordinarias', params: { proyectos: [id] } });
    }
  }
  const yo = sim.playerActors()[0];
  if (yo && enTramite(p) && camaraDeLegislador(yo)) puede.push({ nombre: 'Anunciar tu voto', accion: 'congreso.votar', params: { proyecto: id } }, { nombre: 'Buscar votos', accion: 'carrera.buscar_voto', params: { proyecto: id } });
  if (yo && p.tipo === 'ley' && enTramite(p) && p.autor === presidente(sim) && yo.roles.some((r) => r.startsWith('gobernador:'))) puede.push({ nombre: 'Ofrecer apoyo por fondos', accion: 'carrera.pedir_fondos', params: { proyecto: id } });
  return {
    ...ver(sim, p), ...(p.objecionesVeto ? {objecionesVeto:p.objecionesVeto} : {}), ...(p.fundamentacion ? { fundamentacion: p.fundamentacion } : {}), medidas: p.partes.length > 1 ? p.partes.map((x) => x.titulo) : [], presentado: fechaAR(sim, p.presentado), mayoria: mayoria(p,sim),
    si: p.tipo === 'control' ? 'Voltear el decreto' : p.redaccion ? 'Texto original' : 'A favor',
    no: p.tipo === 'control' ? 'Dejarlo en pie' : p.redaccion ? 'Texto cambiado' : 'En contra',
    turno: pendientes(p)[0] ?? null, poroteo: hoy, votaciones: p.votaciones.map((v) => verVotacion(sim, v)).reverse(),
    compromisos: conProvincia(p.compromisos), oposiciones: conProvincia(p.oposiciones), puede,
  };
}
