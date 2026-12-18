/** Argentina year by year, from 1835 (13A, D-099): to look up before playing. */
import { epocasDe, gobernantesDelAnio, PRIMER_ANIO, type ContentBundle, type Gobernante } from '@chorichanta/motor';

export interface GobernanteVista {
  id: string;
  nombre: string;
  cargo: string;
  jurisdiccion: string;
  periodo: string;
  tipo: string;
  regimen: string;
  partido: string | null;
  termino: string;
  advertencias: string[];
  nota: string | null;
  ideologia: Gobernante['ideologia'];
}
export interface AnioVista {
  anio: number;
  desde: number;
  hasta: number;
  gobernantes: GobernanteVista[];
  partidos: { nombre: string; idea: string }[];
  instituciones: { nombre: string; nota: string | null }[];
  hechos: string[];
  /** The parties and institutions are not checked against sources yet. */
  aVerificar: boolean;
}

const JURISDICCION: Record<Gobernante['ambito'], string> = {
  buenos_aires: 'Buenos Aires, a cargo de las relaciones exteriores de la Confederación', confederacion: 'Confederación Argentina', estado_buenos_aires: 'Estado de Buenos Aires (separado)', nacion: 'República Argentina',
};
const TIPO: Record<Gobernante['tipo'], string> = { constitucional: 'Constitucional', de_facto: 'De facto: no constitucional', provisional: 'Provisional', interino: 'Interino' };
const fecha = (f: string) => f.split('-').reverse().join('/');

export function historiaDelAnio(contenido: ContentBundle, anio: number, hoy: string): AnioVista {
  const ultimo = Number(hoy.slice(0, 4));
  const a = Math.min(ultimo, Math.max(PRIMER_ANIO, Math.round(anio)));
  const e = epocasDe(contenido);
  const vale = (x: { desde: number; hasta?: number | undefined }) => x.desde <= a && (x.hasta === undefined || x.hasta >= a);
  return {
    anio: a, desde: PRIMER_ANIO, hasta: ultimo,
    gobernantes: gobernantesDelAnio(contenido, a, hoy).map((g) => ({
      id: g.id, nombre: g.nombre, cargo: g.cargo, jurisdiccion: JURISDICCION[g.ambito], periodo: `${fecha(g.desde)} – ${g.hasta ? fecha(g.hasta) : 'hoy'}`,
      tipo: TIPO[g.tipo], regimen: g.regimen, partido: g.partido ?? null, termino: g.termino, nota: g.nota ?? null,
      advertencias: [g.discrepancia, g.a_verificar].filter((x): x is string => !!x),
      // The short sheets (authorities of transition) leave out the lists.
      ideologia: { ...g.ideologia, secundarias: g.ideologia.secundarias ?? [], base: g.ideologia.base ?? [], aliados: g.ideologia.aliados ?? [], opositores: g.ideologia.opositores ?? [] },
    })),
    partidos: e.partidos.filter(vale).map((p) => ({ nombre: p.nombre, idea: p.idea })),
    instituciones: e.instituciones.filter(vale).map((i) => ({ nombre: i.nombre, nota: i.nota ?? null })),
    hechos: e.hechos.filter((h) => h.anio === a).map((h) => h.texto),
    aVerificar: e.estado === 'a_verificar',
  };
}
