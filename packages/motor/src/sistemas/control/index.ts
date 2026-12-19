/**
 * Sistema `control` (D-113): a public work that stops brings an audit; what the
 * audit finds weakens the minister, and the governor who was left without the
 * work may break with the Government. A complaint is not a conviction: it can
 * be filed away, end in an acquittal, in a sanction or in a disqualification.
 * What was filed away can come back when someone else governs.
 *
 * It does not repeat what others do: the money leaves through `fiscal`, a
 * character is tried by `justicia` (the same criminal cases), the minister
 * resigns through `gabinete` and the governor moves in `provincias`. Crimes are
 * made up only about fictional people (D-108): if the minister existed, the one
 * accused is an invented second-line official.
 *
 * Conspiracies are exceptional: they grow with a Government that lost its
 * support, they always give two signs first, and they never come for free.
 *
 * Signals: control.expediente, control.conspiracion.
 */
import { z } from 'zod';
import { addMonths } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import { anioHistorico, dictaduraVigente, poderSupremo } from '../../core/regimen';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SimContext, SystemDef } from '../../core/system';
import { esPersonaReal, nombreConPartido, personajes, presidenteActual } from '../comun/gobierno';
import { factorDificultad } from '../dificultad';
import type { EstadoEjecutivo } from '../ejecutivo';
import type { EstadoFiscal } from '../fiscal/modelo';
import type { EstadoProvincias, ServicioProvincias } from '../provincias';
import { CERRADAS, delAnio, esquemaControl, ETAPAS_EXPEDIENTE, type DatosControl, type EstadoControl, type EtapaExpediente, type Expediente, type TipoExpediente } from './modelo';

type Ctx = ProcessContext<EstadoControl>;
type Epoca = DatosControl['conspiracion']['epocas'][number];
const datos = (ctx: Pick<SimContext, 'contenido'>) => ctx.contenido<DatosControl>('control.datos');
const est = (estado: GameState) => estado.control as EstadoControl;
const gobiernos = (estado: GameState) => (estado.provincias as EstadoProvincias).jurisdicciones;
const roles = (estado: GameState, id: string) => estado.nucleo.actores[id]?.roles ?? [];
const anio = (ctx: SimContext) => anioHistorico(ctx.estado, ctx.hoy);
const inicial = (x: string) => x.replace(/^./, (c) => c.toUpperCase());
const CAUSA: Cause = { tipo: 'proceso', id: 'control.expedientes' };
const CAUSA_CONSPIRACION: Cause = { tipo: 'proceso', id: 'control.conspiracion' };

export const expedientesDe = (estado: GameState): Expediente[] => (estado.control as EstadoControl | undefined)?.expedientes ?? [];

// ---------------------------------------------------------------- files

const organismo = (ctx: SimContext) => delAnio(datos(ctx).organismos, anio(ctx)).nombre;
const lugar = (ctx: SimContext, p: string) => ctx.servicio<ServicioProvincias>('provincias').get(p).nombre;
const laObra = (ctx: SimContext, e: Expediente) => `${e.obra} (${lugar(ctx, e.provincia)})`;
/** Whoever answers for it, as the player reads it. */
const quien = (ctx: SimContext, e: Expediente) => (e.acusado ? nombreConPartido(ctx.estado, e.acusado) : `${e.funcionario}, ${datos(ctx).funcionarios.cargo}`);

function paso(ctx: Ctx, e: Expediente, etapa: EtapaExpediente, texto: string, plazo: readonly [number, number] | null, efectos: Effect[] = []): void {
  e.etapa = etapa;
  e.proxima = plazo ? ctx.hoy + ctx.rngPropio.int(plazo[0], plazo[1]) : null;
  e.pasos.push({ dia: ctx.hoy, etapa, texto });
  const gob = gobiernos(ctx.estado)[e.provincia]?.gobernador;
  ctx.aplicar(
    [
      {
        op: 'hecho', tipo: 'expediente', etiquetas: [e.id, etapa, e.tipo, e.provincia], actores: [...new Set([e.acusado, e.ministro, gob].filter((x): x is string => !!x))],
        datos: { titulo: texto }, importancia: etapa === 'obra_frenada' ? 2 : 3,
      },
      ...efectos,
    ],
    CAUSA,
  );
  ctx.emitir('control.expediente', { id: e.id, etapa, texto, quien: quien(ctx, e) }, CAUSA);
}

/** Share of public works in spending, so that inflation does not count. */
function parteDeObras(estado: GameState): number {
  const g = (estado.fiscal as EstadoFiscal).gasto;
  const total = Object.values(g).reduce((s, x) => s + x, 0);
  return total > 0 ? (g.capital ?? 0) / total : 0;
}

function ministroDe(ctx: SimContext, areas: string[]): { cargo: string; ministro: string } | null {
  const m = (ctx.estado.ejecutivo as EstadoEjecutivo).ministerios;
  for (const a of areas) {
    const titular = m[a]?.titular;
    if (titular && personajes(ctx.estado)[titular]) return { cargo: `ministro:${a}`, ministro: titular };
  }
  return null;
}

function abrir(ctx: Ctx, pres: string, frenada: boolean): void {
  const d = datos(ctx).expedientes;
  const f = datos(ctx).funcionarios;
  const provincias = Object.entries(gobiernos(ctx.estado)).filter(([, j]) => j.gobernador && j.gobernador !== pres).map(([id]) => id).sort();
  if (provincias.length === 0) return;
  const rng = ctx.rngPropio;
  const provincia = rng.pick(provincias);
  const m = ministroDe(ctx, d.areas);
  const honestidad = m ? personajes(ctx.estado)[m.ministro]!.rasgos.honestidad : 50;
  const verdadero = rng.chance(clamp(d.verdadero + d.verdadero_por_punto * (50 - honestidad), 0, 1));
  const tipo = rng.pick(['desvio', 'sobreprecio', 'coima'] as TipoExpediente[]);
  const monto = Math.round(((ctx.estado.fiscal as EstadoFiscal).gasto.capital ?? 0) * rng.range(d.monto[0], d.monto[1]));
  // A dishonest fictional minister answers in person; otherwise it is somebody further down.
  const acusado = m && verdadero && honestidad < 50 && m.ministro !== pres && !esPersonaReal(ctx.estado, m.ministro) ? m.ministro : null;
  const s = ctx.propio;
  const e: Expediente = {
    id: `EX-${++s.contador}`, tipo, obra: rng.pick(delAnio(d.obras, anio(ctx)).nombres), provincia, cargo: m?.cargo ?? null, ministro: m?.ministro ?? null,
    funcionario: `${rng.pick(f.nombres)} ${rng.pick(f.apellidos)}`, acusado, verdadero, monto,
    etapa: 'obra_frenada', proxima: null, penal: null, frenado: false, presidente: pres, sinCongreso: dictaduraVigente(ctx.estado, ctx.hoy), reabierto: false, pasos: [],
  };
  s.expedientes.push(e);
  s.ultimo = ctx.hoy;
  paso(ctx, e, 'obra_frenada', `Quedó sin terminar ${laObra(ctx, e)}${frenada ? ': el Gobierno recortó la obra pública' : ''}.`, d.plazos.auditoria,
    verdadero && monto > 0 ? [{ op: 'desviar_fondos', monto: Math.round(monto * d.tipos[tipo]!.caja), provincia: null }] : []);
}

/** The governor left without the work breaks, if there was not much holding them. */
function ruptura(ctx: Ctx, e: Expediente): Effect[] {
  const d = datos(ctx).expedientes;
  const j = gobiernos(ctx.estado)[e.provincia];
  const pres = presidenteActual(ctx.estado);
  if (!j?.gobernador || !pres || j.gobernador === pres || j.alineamiento >= d.ruptura) return [];
  const texto = `${nombreConPartido(ctx.estado, j.gobernador)} se aparta del Gobierno nacional: en su provincia quedó sin terminar ${e.obra} y ahora hay una denuncia.`;
  return [
    { op: 'sumar', ruta: `provincias.jurisdicciones.${e.provincia}.alineamiento`, valor: -d.ruptura_golpe },
    { op: 'relacion', de: j.gobernador, hacia: pres, valor: -d.ruptura_golpe, texto: `${inicial(e.obra)}: sin terminar y con una denuncia`, dias: 730 },
    { op: 'hecho', tipo: 'gobernador_rompe', etiquetas: [e.id, e.provincia], actores: [j.gobernador], datos: { titulo: texto }, importancia: 4 },
    { op: 'senal', nombre: 'control.expediente', datos: { id: e.id, etapa: 'ruptura', texto, quien: personajes(ctx.estado)[j.gobernador]?.nombre ?? j.gobernador } },
  ];
}

function auditar(ctx: Ctx, e: Expediente, pres: string): void {
  const d = datos(ctx).expedientes;
  const t = d.tipos[e.tipo]!;
  const texto = `${inicial(organismo(ctx))} revisó ${laObra(ctx, e)} y encontró indicios de ${t.nombre}. ${t.texto}`;
  const m = e.ministro && e.ministro !== pres && e.cargo && personajes(ctx.estado)[e.ministro]?.activo && roles(ctx.estado, e.ministro).includes(e.cargo) ? { id: e.ministro, cargo: e.cargo } : null;
  const aclara = m && m.id !== e.acusado ? ` Nadie acusa a ${nombreConPartido(ctx.estado, m.id)}, pero la obra era de su área.` : '';
  paso(ctx, e, 'auditoria', texto, d.plazos.denuncia, [
    // It weakens the minister: the Cabinet system decides whether that ends in a resignation.
    ...(m ? [{ op: 'relacion', de: m.id, hacia: pres, valor: -14, texto: 'Lo dejaron solo con la auditoría', dias: 365 } as Effect] : []),
    {
      op: 'decision', actor: pres, tipo: `expediente:${e.id}`, titulo: `Una auditoría complica ${laObra(ctx, e)}`,
      descripcion: `${texto}${aclara}\n\nMonto observado: ${e.monto.toLocaleString('es-AR')} millones de pesos. Es un indicio, no una condena.`,
      opciones: [
        {
          id: 'colaborar', texto: 'Entregar todo y terminar la obra con control externo', aportes: { imagen: 0.4, estabilidad: 0.1 },
          efectos: [{ op: 'impacto_opinion', evento: 'imprevisto_bien_resuelto', factor: 0.7 }, { op: 'sumar', ruta: `provincias.jurisdicciones.${e.provincia}.alineamiento`, valor: 8 }],
        },
        ...(m
          ? [{
              id: 'apartar', texto: `Pedirle la renuncia a ${nombreConPartido(ctx.estado, m.id)} por no controlar`, aportes: { imagen: 0.3, estabilidad: -0.2 },
              efectos: [{ op: 'apartar_funcionario', personaje: m.id, cargo: m.cargo }, { op: 'impacto_opinion', evento: 'imprevisto_bien_resuelto', factor: 0.4 }] as Effect[],
            }]
          : []),
        // Nobody can stop it, but it is written down: it comes back when someone else governs (D-116).
        ...(poderSupremo(ctx.estado, ctx.hoy)
          ? [{
              id: 'cerrar', texto: 'Cerrar el expediente por decreto', aportes: { estabilidad: 0.2, imagen: -0.3 },
              efectos: [{ op: 'marcar_expediente', id: e.id, frenado: true, etapa: 'archivo', texto: 'El gobierno de facto cerró el expediente por decreto. Archivar no es absolver.' }, { op: 'impacto_opinion', evento: 'mal_manejo', factor: 0.6 }] as Effect[],
            }]
          : []),
        {
          id: 'frenar', texto: 'Pedir que el informe se tome su tiempo en un cajón', aportes: { estabilidad: 0.3, imagen: -0.1 },
          efectos: [{ op: 'marcar_expediente', id: e.id, frenado: true }, { op: 'acto_excepcional', tipo: 'freno_a_una_auditoria', peso: 1.5 }],
        },
      ],
      vence_en_dias: 12, por_defecto: 'colaborar',
    },
  ]);
}

/** Who takes it to court: the best-known opponent, with their party. */
function denunciante(ctx: SimContext, e: Expediente, pres: string): string {
  const suyo = personajes(ctx.estado)[pres]?.partido;
  const x = Object.values(personajes(ctx.estado))
    .filter((p) => p.activo && p.id !== e.acusado && p.partido !== suyo && !esPersonaReal(ctx.estado, p.id) && roles(ctx.estado, p.id).some((r) => /^(diputado|senador):/.test(r)))
    .sort((a, b) => b.notoriedad - a.notoriedad || (a.id < b.id ? -1 : 1))[0];
  return x ? nombreConPartido(ctx.estado, x.id) : 'Una asociación de vecinos';
}

function resolver(ctx: Ctx, e: Expediente): void {
  const d = datos(ctx).expedientes;
  const rng = ctx.rngPropio;
  const q = quien(ctx, e);
  if (e.verdadero && rng.chance(d.condena_si_verdadero)) {
    if (rng.chance(d.inhabilitacion)) return paso(ctx, e, 'inhabilitacion', `La Justicia condenó a ${q}: no puede volver a ocupar un cargo público.`, null, [{ op: 'impacto_opinion', evento: 'funcionario_condenado', factor: 0.5 }]);
    return paso(ctx, e, 'sancion', `Sanción administrativa para ${q}: multa y cesantía. No es una condena penal.`, null);
  }
  // Nobody stole, or it could not be proven; the minister may still answer for not having looked.
  const m = e.ministro;
  if (m && m !== presidenteActual(ctx.estado) && !esPersonaReal(ctx.estado, m) && personajes(ctx.estado)[m]?.activo && rng.chance(d.sancion_al_ministro)) {
    const meses = rng.int(d.inhabilitacion_meses[0], d.inhabilitacion_meses[1]);
    const cargo = roles(ctx.estado, m).find((r) => r.startsWith('ministro:'));
    return paso(ctx, e, 'sancion', `${nombreConPartido(ctx.estado, m)} recibió una sanción por no controlar ${laObra(ctx, e)}: ${meses} meses sin poder ocupar cargos ni ser candidato. No se le probó ningún delito.`, null, [
      ...(cargo ? [{ op: 'apartar_funcionario', personaje: m, cargo } as Effect] : []),
      { op: 'inhabilitar', personaje: m, hasta: addMonths(ctx.hoy, meses) },
    ]);
  }
  paso(ctx, e, 'absolucion', `Absolvieron a ${q}: ${e.verdadero ? 'la prueba no alcanzó' : 'no hubo delito'}.`, null);
}

function avanzar(ctx: Ctx, e: Expediente, pres: string): void {
  const d = datos(ctx).expedientes;
  if (e.etapa === 'obra_frenada') return auditar(ctx, e, pres);
  if (e.etapa === 'auditoria') {
    const archiva = e.frenado ? d.archivo_si_encubierto : e.verdadero ? 0 : d.archivo_si_falso;
    if (ctx.rngPropio.chance(archiva)) return paso(ctx, e, 'archivo', `Se archivó el expediente por ${laObra(ctx, e)}${e.frenado ? ' sin que nadie lo mirara' : ': no había con qué seguir'}. Archivar no es absolver.`, null);
    return paso(
      ctx, e, 'denuncia', `${denunciante(ctx, e, pres)} denunció a ${quien(ctx, e)} por ${d.tipos[e.tipo]!.nombre} en ${laObra(ctx, e)}. Es una denuncia: falta que la mire un juez.`, d.plazos.investigacion,
      [{ op: 'impacto_opinion', evento: 'critica_fundada', factor: e.frenado ? 1.4 : 0.8 }, ...ruptura(ctx, e)],
    );
  }
  if (e.etapa === 'denuncia') {
    const acusado = e.acusado && personajes(ctx.estado)[e.acusado]?.activo ? e.acusado : null;
    return paso(ctx, e, 'investigacion', `Un juez investiga a ${quien(ctx, e)}. Investigar no es condenar.`, acusado ? null : d.plazos.resolucion, acusado ? [{ op: 'denunciar_corrupcion', personaje: acusado, monto: e.monto }] : []);
  }
  if (e.etapa === 'investigacion') resolver(ctx, e);
}

function dia(ctx: Ctx): void {
  const pres = presidenteActual(ctx.estado);
  if (!pres) return;
  for (const e of ctx.propio.expedientes) if (e.proxima !== null && ctx.hoy >= e.proxima) avanzar(ctx, e, pres);
}

function mes(ctx: Ctx): void {
  const pres = presidenteActual(ctx.estado);
  if (!pres || !personajes(ctx.estado)[pres]) return;
  const s = ctx.propio;
  const { expedientes: d, pausa_entre_crisis } = datos(ctx);
  const parte = parteDeObras(ctx.estado);
  if (s.referencia?.presidente !== pres) s.referencia = { presidente: pres, parte };
  const sinCongreso = dictaduraVigente(ctx.estado, ctx.hoy);
  // What was filed away comes back when nobody is there to keep it in the drawer.
  for (const e of s.expedientes) {
    if (e.etapa !== 'archivo' || e.reabierto || !e.verdadero || (e.presidente === pres && e.sinCongreso === sinCongreso) || !ctx.rngPropio.chance(d.reaparece)) continue;
    e.reabierto = true;
    const de = personajes(ctx.estado)[e.presidente]?.nombre;
    const cuando = e.sinCongreso && !sinCongreso ? 'mientras no funcionaba el Congreso' : `durante el gobierno ${de ? `de ${de}` : 'anterior'}`;
    paso(ctx, e, 'denuncia', `Reapareció el expediente por ${laObra(ctx, e)}, archivado ${cuando}.`, d.plazos.investigacion);
  }
  s.expedientes = s.expedientes.filter((e) => !CERRADAS.includes(e.etapa) || ctx.hoy - e.pasos.at(-1)!.dia < d.archivo_dias);
  conspirar(ctx, pres, sinCongreso);

  if (s.ultimo !== null && ctx.hoy - s.ultimo < d.separacion) return;
  if (s.crisis !== null && ctx.hoy - s.crisis < pausa_entre_crisis) return;
  if (s.expedientes.filter((e) => !CERRADAS.includes(e.etapa)).length >= d.simultaneos) return;
  const frenada = s.referencia.parte > 0 && parte < s.referencia.parte * d.obra_frenada;
  const m = ministroDe(ctx, d.areas);
  const honestidad = m ? personajes(ctx.estado)[m.ministro]!.rasgos.honestidad : 50;
  const anual = d.por_anio * (frenada ? d.por_obra_frenada : 1) * (1 + (d.por_deshonestidad * Math.max(0, 50 - honestidad)) / 50) * factorDificultad(ctx.estado, 'presion');
  if (ctx.rngPropio.chance(Math.min(1, anual / 12))) abrir(ctx, pres, frenada);
}

/** The criminal case of a character is told here too, with its own words. */
const alPenal: SignalHandler = (s, ctx) => {
  const d = s.datos as { causa: string; imputado: string; evento: string };
  const lista = est(ctx.estado).expedientes;
  const causa: Cause = { tipo: 'senal', id: s.nombre };
  if (d.evento === 'denuncia') {
    const e = lista.find((x) => x.etapa === 'investigacion' && x.acusado === d.imputado && x.penal === null);
    if (e) ctx.aplicar([{ op: 'marcar_expediente', id: e.id, penal: d.causa }], causa);
    return;
  }
  const e = lista.find((x) => x.penal === d.causa && !CERRADAS.includes(x.etapa));
  const q = nombreConPartido(ctx.estado, d.imputado);
  const fin = (
    {
      sobreseimiento: ['archivo', `El juez cerró la causa contra ${q} antes del juicio: no había prueba suficiente.`],
      absolucion: ['absolucion', `Absolvieron a ${q}.`],
      firme: ['inhabilitacion', `La condena contra ${q} quedó firme: no puede ocupar cargos ni ser candidato.`],
      indulto: ['archivo', `Indultaron a ${q}. El perdón cierra la pena; no dice que no haya pasado.`],
    } as Record<string, [EtapaExpediente, string]>
  )[d.evento];
  if (e && fin) ctx.aplicar([{ op: 'marcar_expediente', id: e.id, etapa: fin[0], texto: fin[1] }], causa);
};

// ---------------------------------------------------------------- conspiracies

function conspirar(ctx: Ctx, pres: string, sinCongreso: boolean): void {
  const d = datos(ctx).conspiracion;
  const c = ctx.propio.conspiracion;
  const epoca = delAnio(d.epocas, anio(ctx));
  const g = (ctx.estado.ejecutivo as EstadoEjecutivo).gobernabilidad.total;
  if (g <= 0) return; // not measured yet
  const falta = (clave: keyof typeof d.pisos, v: number) => d.pesos[clave] * Math.max(0, d.pisos[clave] - v);
  // A de facto government has no legitimacy of origin to lose: what counts there is whether it can govern.
  const legitimidad = sinCongreso ? d.pisos.legitimidad : (ctx.estado.constitucion as { legitimidad: number }).legitimidad;
  const paz = (ctx.estado.conflictos as { pazSocial: number }).pazSocial;
  const meta = epoca.factor * (sinCongreso ? d.sin_congreso : 1) * (falta('gobernabilidad', g) + falta('legitimidad', legitimidad) + falta('paz_social', paz));
  c.tension = clamp(c.tension + d.velocidad * (clamp(meta, 0, 100) - c.tension), 0, 100);
  const dias = ctx.hoy - c.desde;
  if (c.etapa !== 'calma' && c.tension < d.umbrales.rumores * 0.7) {
    Object.assign(c, { etapa: 'calma', desde: ctx.hoy });
    ctx.aplicar([{ op: 'hecho', tipo: 'conspiracion', etiquetas: ['se_disuelve'], actores: [pres], datos: { titulo: 'Se apagaron los rumores de conspiración' }, importancia: 2 }], CAUSA_CONSPIRACION);
  } else if (c.etapa === 'calma') {
    if (c.tension < d.umbrales.rumores || (c.ultimoIntento !== null && ctx.hoy - c.ultimoIntento < d.calma_dias)) return;
    Object.assign(c, { etapa: 'rumores', desde: ctx.hoy });
    senal(ctx, pres, 'rumores', `Corren rumores: ${epoca.quienes} se reúne de noche`, `Todavía son rumores. Pero el Gobierno tiene poco apoyo (gobernabilidad ${Math.round(g)} de 100), y eso es lo que los alimenta.`);
  } else if (c.etapa === 'rumores') {
    if (dias < d.dias.rumores || c.tension < d.umbrales.conspiracion) return;
    Object.assign(c, { etapa: 'conspiracion', desde: ctx.hoy });
    ctx.propio.crisis = ctx.hoy;
    senal(ctx, pres, 'conspiracion', `Los informes hablan de ${epoca.nombre} en marcha`, 'Ya no son rumores: hay nombres en clave, reuniones y una proclama lista. Si nada cambia, pueden intentarlo.');
  } else if (dias >= d.dias.conspiracion && c.tension >= d.umbrales.intento && ctx.rngPropio.chance(d.intento_mensual)) intento(ctx, pres, epoca);
}

function senal(ctx: Ctx, pres: string, etapa: 'rumores' | 'conspiracion', titulo: string, texto: string): void {
  const alivio = datos(ctx).conspiracion.alivio;
  const opcion = (id: keyof typeof alivio, t: string, aportes: Record<string, number>, efectos: Effect[] = []) => ({ id, texto: t, aportes, efectos: [{ op: 'aliviar_conspiracion', puntos: alivio[id] } as Effect, ...efectos] });
  ctx.aplicar(
    [
      { op: 'hecho', tipo: 'conspiracion', etiquetas: [etapa], actores: [pres], datos: { titulo }, importancia: 4 },
      {
        op: 'decision', actor: pres, tipo: `conspiracion:${etapa}`, titulo, descripcion: texto, vence_en_dias: 10, por_defecto: 'desmentir',
        opciones: [
          opcion('convocar', 'Convocar a los partidos y hablar con todos, incluso con los que no te atienden', { estabilidad: 0.5, imagen: 0.1 }, [{ op: 'impacto_opinion', evento: 'conferencia', factor: 1 }]),
          opcion('relevar', 'Relevar a los mandos sospechosos', { estabilidad: 0.4 }, [{ op: 'acto_excepcional', tipo: 'relevo_de_mandos', peso: 1 }]),
          opcion('investigar', 'Investigar en silencio, sin alarmar a nadie', { estabilidad: 0.3 }),
          opcion('desmentir', 'Decir que son versiones de gente que duerme poco', { imagen: 0.1 }),
        ],
      },
    ],
    CAUSA_CONSPIRACION,
  );
  ctx.emitir('control.conspiracion', { etapa, texto: titulo }, CAUSA_CONSPIRACION);
}

/** The offices that follow the President (Ley 20.972). */
const SUCESION = ['vicepresidente', 'presidente_provisional_senado', 'presidente_diputados', 'presidente_corte'];
function intento(ctx: Ctx, pres: string, epoca: Epoca): void {
  const d = datos(ctx).conspiracion;
  const c = ctx.propio.conspiracion;
  // With nobody in the line of succession there is nobody to hand the office to: it cannot end there.
  const haySucesor = Object.values(ctx.estado.nucleo.actores).some((a) => a.id !== pres && a.roles.some((r) => SUCESION.includes(r)));
  const triunfa = haySucesor && c.tension + d.ruido * ctx.rngPropio.normal() > d.umbrales.triunfo;
  Object.assign(c, { etapa: 'calma', desde: ctx.hoy, ultimoIntento: ctx.hoy, tension: c.tension * 0.4 });
  ctx.propio.crisis = ctx.hoy;
  const titulo = triunfa ? `Hubo ${epoca.nombre}: el presidente tuvo que dejar el cargo` : `Fracasó ${epoca.nombre}: ${epoca.quienes} se rindió`;
  const detalle = triunfa ? 'No pudieron formar gobierno: asumió quien seguía en la línea sucesoria.' : 'El Gobierno siguió, con las instituciones más débiles y con más gente dispuesta a defenderlo en la calle.';
  ctx.aplicar(
    [
      { op: 'hecho', tipo: 'conspiracion', etiquetas: [triunfa ? 'triunfa' : 'fracasa'], actores: [pres], datos: { titulo, detalle }, importancia: 5 },
      { op: 'acto_excepcional', tipo: 'intento_de_golpe', peso: d.peso_intento },
      triunfa ? { op: 'senal', nombre: 'ejecutivo.vacancia', datos: { cargo: 'presidente', motivo: 'golpe' } } : { op: 'impacto_opinion', evento: 'imprevisto_bien_resuelto', factor: 2 },
    ],
    CAUSA_CONSPIRACION,
  );
  ctx.emitir('control.conspiracion', { etapa: triunfa ? 'triunfa' : 'fracasa', texto: titulo }, CAUSA_CONSPIRACION);
}

/** A big crisis of any other kind: the country gets a pause before the next one. */
const alCrisis: SignalHandler = (s, ctx) => {
  if (s.nombre === 'economia.corrida' && (s.datos as { evento?: string }).evento !== 'empieza') return;
  ctx.aplicar([{ op: 'marcar_crisis' }], { tipo: 'senal', id: s.nombre });
};

// ---------------------------------------------------------------- system

export const sistemaControl: SystemDef<EstadoControl> = {
  id: 'control',
  version: 1,
  dependeDe: ['actores', 'partidos', 'provincias', 'ejecutivo', 'fiscal', 'justicia', 'sociedad', 'conflictos', 'constitucion', 'dificultad', 'gabinete'],
  contenido: [{ tipo: 'control.datos', archivo: 'control/control.yaml', esquema: esquemaControl }],
  suscripciones: { 'justicia.penal': alPenal, 'economia.corrida': alCrisis, 'fiscal.default': alCrisis },
  tiposEfecto: [
    {
      op: 'marcar_expediente',
      esquema: () => z.object({ op: z.literal('marcar_expediente'), id: z.string(), frenado: z.boolean().optional(), penal: z.string().optional(), etapa: z.enum(ETAPAS_EXPEDIENTE).optional(), texto: z.string().optional() }).strict(),
      verificar() {},
      aplicar(x, causa, rt) {
        const e = est(rt.state).expedientes.find((y) => y.id === x.id);
        if (!e) return;
        if (x.frenado !== undefined) e.frenado = x.frenado as boolean;
        if (x.penal !== undefined) e.penal = x.penal as string;
        if (x.etapa === undefined) return;
        const texto = (x.texto as string | undefined) ?? '';
        Object.assign(e, { etapa: x.etapa, proxima: null });
        e.pasos.push({ dia: rt.today, etapa: e.etapa, texto });
        rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'expediente', etiquetas: [e.id, e.etapa, e.tipo, e.provincia], actores: e.acusado ? [e.acusado] : [], datos: { titulo: texto }, importancia: 3, causa });
      },
    },
    {
      op: 'aliviar_conspiracion',
      esquema: () => z.object({ op: z.literal('aliviar_conspiracion'), puntos: z.number() }).strict(),
      verificar() {},
      aplicar(x, _causa, rt) {
        const c = est(rt.state).conspiracion;
        c.tension = clamp(c.tension - (x.puntos as number), 0, 100);
      },
    },
    {
      op: 'marcar_crisis',
      esquema: () => z.object({ op: z.literal('marcar_crisis') }).strict(),
      verificar() {},
      aplicar(_x, _causa, rt) {
        est(rt.state).crisis = rt.today;
      },
    },
  ],
  estadoInicial: () => ({ expedientes: [], contador: 0, ultimo: null, referencia: null, crisis: null, conspiracion: { tension: 0, etapa: 'calma', desde: 0, ultimoIntento: null } }),
  procesos: [
    { id: 'control.expedientes', fase: 'eventos', frecuencia: { tipo: 'diaria' }, ejecutar: dia },
    { id: 'control.mes', fase: 'eventos', frecuencia: { tipo: 'mensual', dia: 18 }, ejecutar: mes },
  ],
};

export * from './modelo';
