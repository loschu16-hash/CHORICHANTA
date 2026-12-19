/** A national territory becomes a province on the day of its law (D-112), and from then on it counts as one for everything. */
import { formatISO, fromYMD, toYMD } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { esProvinciaEl, JURISDICCIONES, senadoresPorProvincia } from '../../core/jurisdicciones';
import { diaHistorico, dictaduraVigente, historicoDe } from '../../core/regimen';
import type { ProcessContext } from '../../core/system';
import { dhondt, repartoSenado } from '../comun/electoral';
import type { EstadoCongreso } from '../congreso';
import type { EstadoElecciones } from '../elecciones';
import type { DatosJurisdicciones } from '../provincias';

const CAUSA: Cause = { tipo: 'proceso', id: 'historia.provincializacion' };

export function provincializar(ctx: ProcessContext<Record<string, never>>): void {
  const h = historicoDe(ctx.estado);
  if (!h?.asuncion) return;
  const fecha = formatISO(diaHistorico(ctx.estado, ctx.hoy));
  const congreso = ctx.estado.congreso as EstadoCongreso;
  for (const [id, j] of Object.entries(JURISDICCIONES)) {
    if (!j.territorio || fecha < j.provincia || h.desde >= j.provincia || !esProvinciaEl(fecha, h.ambito, id)) continue;
    const datos = ctx.contenido<DatosJurisdicciones>('provincias.jurisdicciones').jurisdicciones.find((x) => x.id === id)!;
    if (fecha === j.provincia) {
      ctx.aplicar([{ op: 'hecho', tipo: 'nueva_provincia', etiquetas: [id], datos: { titulo: `${datos.nombre} pasa de territorio nacional a provincia`, motivo: j.norma }, importancia: 4 }], CAUSA);
      ctx.emitir('historia.contexto', { texto: `${datos.nombre} ya es una provincia (${j.norma}): tendrá gobierno propio, legisladores y su parte de los impuestos.` }, CAUSA);
    }
    // Its seats wait for a Congress, if there is none.
    if (dictaduraVigente(ctx.estado, ctx.hoy) || Object.values(congreso.bancas).some((b) => b.distrito === id)) continue;
    const votos = (ctx.estado.elecciones as EstadoElecciones).base[id];
    if (!votos) continue;
    const { y, m } = toYMD(ctx.hoy);
    // The next 10 December after a legislative election (odd years in the engine's calendar).
    const anio = y % 2 === 1 && m < 10 ? y : y % 2 === 1 ? y + 2 : y + 1;
    ctx.aplicar([{ op: 'crear_bancas_de_provincia', distrito: id, diputados: dhondt(votos, datos.diputados_nacionales, 0, 0), senado: senadoresPorProvincia(fecha) === 2 ? { [Object.entries(repartoSenado(votos))[0]![0]]: 2 } : repartoSenado(votos), hasta: fromYMD(anio, 12, 10) }], CAUSA);
  }
}
