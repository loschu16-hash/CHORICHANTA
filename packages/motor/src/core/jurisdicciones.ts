/**
 * When each of today's jurisdictions was a province, a national territory or neither (D-112). One table for the
 * map and for the engine: who votes, who shares taxes, who elects a governor. Dates are those of the laws.
 */
export interface EtapasDeJurisdiccion {
  /** From this day it is a province (or, for `caba`, the federal capital). */
  provincia: string;
  /** From this day it is a national territory, ruled by whoever the President appoints. */
  territorio?: string;
  norma?: string;
}
export const JURISDICCIONES: Record<string, EtapasDeJurisdiccion> = {
  jujuy: { provincia: '1834-11-18', norma: 'Autonomía de Jujuy, separada de Salta' },
  caba: { provincia: '1880-09-21', norma: 'Ley 1029, que hizo de la ciudad la Capital Federal' },
  chaco: { territorio: '1884-10-16', provincia: '1951-08-08', norma: 'Ley 14.037' },
  la_pampa: { territorio: '1884-10-16', provincia: '1951-08-08', norma: 'Ley 14.037' },
  misiones: { territorio: '1884-10-16', provincia: '1953-12-10', norma: 'Ley 14.294' },
  formosa: { territorio: '1884-10-16', provincia: '1955-06-28', norma: 'Ley 14.408' },
  neuquen: { territorio: '1884-10-16', provincia: '1955-06-28', norma: 'Ley 14.408' },
  rio_negro: { territorio: '1884-10-16', provincia: '1955-06-28', norma: 'Ley 14.408' },
  chubut: { territorio: '1884-10-16', provincia: '1955-06-28', norma: 'Ley 14.408' },
  santa_cruz: { territorio: '1884-10-16', provincia: '1955-06-28', norma: 'Ley 14.408' },
  tierra_del_fuego: { territorio: '1884-10-16', provincia: '1990-04-26', norma: 'Ley 23.775' },
};
/**
 * Senators each province had (D-120): two, chosen by its legislature, until the reform of 1994 added the one for the
 * second party. ⚠ The third ones took office between 1995 and 2001: the first date is used for all.
 */
export const senadoresPorProvincia = (fecha: string): 2 | 3 => (fecha < '1995-12-10' ? 2 : 3);
/** Buenos Aires governed itself apart from the Confederation between these days (it swore the Constitution on the second). */
export const ESTADO_DE_BUENOS_AIRES = { desde: '1852-09-11', hasta: '1860-10-21' };

/** Whether it is a province on that day ('aaaa-mm-dd') for a government of that scope. ISO dates compare as text. */
export function esProvinciaEl(fecha: string, ambito: string, id: string): boolean {
  if (id === 'buenos_aires' && ambito === 'confederacion' && fecha >= ESTADO_DE_BUENOS_AIRES.desde && fecha < ESTADO_DE_BUENOS_AIRES.hasta) return false;
  return fecha >= (JURISDICCIONES[id]?.provincia ?? '1800-01-01');
}
export const esTerritorioEl = (fecha: string, id: string): boolean => {
  const j = JURISDICCIONES[id];
  return !!j?.territorio && fecha >= j.territorio && fecha < j.provincia;
};
