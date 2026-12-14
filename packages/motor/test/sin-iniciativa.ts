/**
 * Test helper: the same content with the AI legislators' own initiative turned off (5C2), for the tests
 * that check Congress's procedure in isolation (Etapas 4 and 5A–5C1) and need nobody else presenting bills.
 */
import type { CalibracionCongreso, ContentBundle } from '../src';

export function sinIniciativa(bundle: ContentBundle): ContentBundle {
  const cal = structuredClone(bundle['congreso.calibracion']) as CalibracionCongreso;
  cal.iniciativa.proyectos_por_anio = 0;
  return { ...bundle, 'congreso.calibracion': cal };
}
