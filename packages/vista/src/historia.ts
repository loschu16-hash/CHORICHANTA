/** Argentina year by year, from 1835 (13A, D-099): to look up before playing. */
import { perfilGobiernoHistorico, doctrinaDe, doctrinasDe, epocasDe, escenariosHistoricosDe, type EscenarioHistorico, gobernantesDe, gobernantesDelAnio, regimenHistorico, mediosDelAnio, POLOS, PRIMER_ANIO, type ContentBundle, type Doctrina, type Gobernante } from '@chorichanta/motor';

export interface GobernanteVista {
  id: string;
  nombre: string;
  cargo: string;
  jurisdiccion: string;
  periodo: string;
  tipo: string;
  regimen: string;
  congreso: string;
  gobierno: ReturnType<typeof perfilGobiernoHistorico>;
  partido: string | null;
  termino: string;
  advertencias: string[];
  nota: string | null;
  ideologia: Gobernante['ideologia'];
  /** Its current of government (Etapa 14): what the short sheet does not say. Its axes are an estimate for the simulation. */
  doctrina: (Omit<Doctrina, 'gobiernos' | 'ejes' | 'id'> & { ejes: { eje: string; valor: number; texto: string }[] }) | null;
}
export interface AnioVista {
  anio: number;
  desde: number;
  hasta: number;
  gobernantes: GobernanteVista[];
  todos: { id: string; nombre: string; desde: string; hasta:string|null; tipo: string; cargo:string; ambito:string }[];
  partidos: { nombre: string; idea: string }[];
  instituciones: { nombre: string; nota: string | null }[];
  hechos: string[];
  /** Media that existed that year. */
  medios: string[];
  /** Historical starting points of that year (designed, not yet playable). */
  escenarios: EscenarioHistorico[];
  /** The parties and institutions are not checked against sources yet. */
  aVerificar: boolean;
}

const JURISDICCION: Record<Gobernante['ambito'], string> = {
  buenos_aires: 'Buenos Aires, a cargo de las relaciones exteriores de la Confederación', confederacion: 'Confederación Argentina', estado_buenos_aires: 'Estado de Buenos Aires (separado)', nacion: 'República Argentina',
};
const TIPO: Record<Gobernante['tipo'], string> = { constitucional: 'Constitucional', de_facto: 'De facto: no constitucional', provisional: 'Provisional', interino: 'Interino' };
const fecha = (f: string) => f.split('-').reverse().join('/');

const EJE: Record<keyof typeof POLOS, string> = { economia: 'Economía', social: 'Lo social', institucional: 'Instituciones', federal: 'Provincias', internacional: 'El mundo' };

function vistaDoctrina(d: Doctrina | null): GobernanteVista['doctrina'] {
  if (!d) return null;
  const { id: _i, gobiernos: _g, ejes, ...resto } = d;
  return {
    ...resto,
    ejes: (Object.entries(ejes) as [keyof typeof POLOS, number][]).map(([eje, valor]) => ({ eje: EJE[eje], valor, texto: Math.abs(valor) < 15 ? 'al centro' : `más ${POLOS[eje][valor < 0 ? 0 : 1]}` })),
  };
}

export function historiaDelAnio(contenido: ContentBundle, anio: number, hoy: string): AnioVista {
  const ultimo = Number(hoy.slice(0, 4));
  const a = Math.min(ultimo, Math.max(PRIMER_ANIO, Math.round(anio)));
  const e = epocasDe(contenido);
  const vale = (x: { desde: number; hasta?: number | undefined }) => x.desde <= a && (x.hasta === undefined || x.hasta >= a);
  return {
    anio: a, desde: PRIMER_ANIO, hasta: ultimo,
    todos: gobernantesDe(contenido).map(g => ({id:g.id,nombre:g.nombre,desde:g.desde,hasta:g.hasta,tipo:TIPO[g.tipo],cargo:g.cargo,ambito:g.ambito})),
    gobernantes: gobernantesDelAnio(contenido, a, hoy).map((g) => ({
      id: g.id, nombre: g.nombre, cargo: g.cargo, jurisdiccion: JURISDICCION[g.ambito], periodo: `${fecha(g.desde)} – ${g.hasta ? fecha(g.hasta) : 'hoy'}`,
      gobierno:perfilGobiernoHistorico(regimenHistorico(g),regimenHistorico(g).congreso!=='nacional'),
      tipo: TIPO[g.tipo], regimen: g.regimen, congreso: ({ nacional:'Congreso nacional operativo', clausurado:'Congreso clausurado', sin_congreso:'Sin Congreso nacional al inicio' })[regimenHistorico(g).congreso], partido: g.partido ?? null, termino: g.termino, nota: g.nota ?? null,
      advertencias: [g.discrepancia, g.a_verificar].filter((x): x is string => !!x),
      // The short sheets (authorities of transition) leave out the lists.
      ideologia: { ...g.ideologia, secundarias: g.ideologia.secundarias ?? [], base: g.ideologia.base ?? [], aliados: g.ideologia.aliados ?? [], opositores: g.ideologia.opositores ?? [] },
      doctrina: vistaDoctrina(doctrinaDe(contenido, g.id)),
    })),
    partidos: e.partidos.filter(vale).map((p) => ({ nombre: p.nombre, idea: p.idea })),
    instituciones: e.instituciones.filter(vale).map((i) => ({ nombre: i.nombre, nota: i.nota ?? null })),
    hechos: e.hechos.filter((h) => h.anio === a).map((h) => h.texto),
    medios: mediosDelAnio(contenido, a).map((m) => m.nota),
    escenarios: escenariosHistoricosDe(contenido).filter((s) => Number(s.fecha.slice(0, 4)) === a),
    aVerificar: e.estado === 'a_verificar' || doctrinasDe(contenido).estado === 'a_verificar',
  };
}

