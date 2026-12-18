/**
 * Test helper: the same content with the AI legislators' own initiative turned off (5C2), for the tests
 * that check Congress's procedure in isolation (Etapas 4 and 5A–5C1) and need nobody else presenting bills.
 */
import type { CalibracionCongreso, ContentBundle, DatosAudiencias, DatosCriticas, DatosGabinete, DatosDiplomacia, DatosMultilateral, DatosPalabra, DatosTratados } from '../src';

export function sinIniciativa(bundle: ContentBundle): ContentBundle {
  const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
  cal.iniciativa.proyectos_por_anio = 0;
  // Nor embassies to fill, disputes, visits nobody asked for or treaties (8B, 8C).
  const dip = structuredClone(bundle['diplomacia.datos']) as DatosDiplomacia;
  dip.embajadas.vacantes = [];
  Object.assign(dip.visitas, { iniciativa_mensual: 0, relacion_minima: 101 });
  for (const m of dip.conflictos.motivos) m.anual = 0;
  const tra = structuredClone(bundle['diplomacia.tratados']) as DatosTratados;
  for (const t of tra.tratados) Object.assign(t, { relacion_minima: 101, estado_inicial: t.estado_inicial === 'vigente' ? 'vigente' : 'ninguno' });
  // Nor phrases (9B).
  const pal = { ...structuredClone(bundle['palabra.datos']) as DatosPalabra, frases: [] };
  // Nor anything out of the ordinary (9A).
  // Nor summits, sanctions or loans (8D).
  const mul = structuredClone(bundle['diplomacia.multilateral']) as DatosMultilateral;
  mul.cumbres = [];
  mul.sanciones.mensual = 0;
  mul.credito.organismos = [];
  // Nor requests for meetings, cabinet quarrels or criticism (Etapa 14).
  const aud = { ...structuredClone(bundle['audiencias.datos']) as DatosAudiencias, por_semana: 0, invitacion: 0 };
  const gab = { ...structuredClone(bundle['gabinete.datos']) as DatosGabinete, chance: 0 };
  const cri = { ...structuredClone(bundle['criticas.datos']) as DatosCriticas, legales: false, acusacion: 0, espera_opinion: 100000 };
  return { ...bundle, 'audiencias.datos': aud, 'gabinete.datos': gab, 'criticas.datos': cri, 'congreso.calibracion': cal, 'diplomacia.datos': dip, 'diplomacia.tratados': tra, 'diplomacia.multilateral': mul, 'eventos.catalogo': [], 'palabra.datos': pal };
}
