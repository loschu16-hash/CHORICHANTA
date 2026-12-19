/**
 * Sistema `ejecutivo` (Etapa 3): the Presidency and its cabinet (INS-02).
 * Every action here has consequences on systems that already exist
 * (characters, provinces, calendar, foreign relations, constitution) and goes
 * through the common pipeline with its legal framing (D-024). Decrees need the
 * countersignature of AI-controlled ministers (CN art. 100, D-027).
 *
 * Signals: ejecutivo.decreto, ejecutivo.acefalia. Listens to ejecutivo.vacancia
 * (emitted by Congress/Judiciary when a president resigns, is removed or dies;
 * those triggers arrive in Etapas 5 and 6).
 */
import { anioHistorico, fechaTexto, ministerioHistoricoDisponible, historicoDe, poderSupremo } from '../../core/regimen';
import { z } from 'zod';
import type { ActionDef, Encuadre, LegalityLevel } from '../../core/actions';
import type { Actor } from '../../core/actors';
import { fromYMD, parseISO, toYMD } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { applyEffects, EffectError, type Effect, type RolesEffect } from '../../core/effects';
import type { GameState } from '../../core/state';
import type { SimContext, SystemDef } from '../../core/system';
import type { DatosActores, EstadoActores } from '../actores/modelo';
import { condenadoFirme } from '../comun/condena';
import { afinidad } from '../comun/ideologia';
import { alPromulgarse, consentimientoDe, motivosVetoParcial, type CalibracionCongreso, type EstadoCongreso } from '../congreso';
import { congresoSesionando } from '../constitucion/controles';
import type { DatosObligaciones } from '../constitucion/modelo';
import type { EstadoCalendario } from '../calendario';
import type { EstadoExterior } from '../exterior';
import { aliados, type EstadoPartidos } from '../partidos';
import { ServicioProvincias, type EstadoProvincias } from '../provincias';
import { opinionEntre, presidenteActual } from '../provincias/dinamica';
import {
  calcularGobernabilidad, CARGO_JGM, cargoMinistro, esquemaEscenarioEjecutivo, refrendaria, titularDeRol,
  type DatosEjecutivo, type EstadoEjecutivo, type Ministerio, type Norma,
} from './modelo';
import { ACCIONES_CONVENIO, MEDIDAS_LEY_CONVENIO } from './convenio';
import { ACCIONES_NEGOCIACION } from './negociacion';
import { ACCIONES_FACTO, alDictarse, CONTROL_DE_FACTO, EFECTOS_FACTO, esquemaFacto, marcoDeFacto, PROCESO_CUMPLIMIENTO } from './facto';
import { alCambiarVigencia, type CambioVigencia, type Reversion } from './vigencia';

/** Seats in Congress. */
const ESCANO = /^(diputado|senador):/;

const ej = (estado: GameState) => estado.ejecutivo as EstadoEjecutivo;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;

/** Elected or exclusive offices whose holders cannot simply be appointed to the cabinet. */
const CARGO_ELECTIVO = /^(juez_corte|presidente_corte|jurista|presidente|vicepresidente|gobernador:|interventor:|diputado:|senador:|dirigente:|periodista:)/;

function ministerioDeCargo(estado: GameState, cargo: string): Ministerio | undefined {
  if (cargo === CARGO_JGM) return ej(estado).jefatura;
  const m = /^ministro:(.+)$/.exec(cargo);
  return m ? ej(estado).ministerios[m[1] as string] : undefined;
}

// ---------------------------------------------------------------- decrees

export interface Decretar {
  tipo: 'decreto' | 'dnu';
  resumen: string;
  /** Needs every minister's countersignature without being a DNU (CN art. 100 inc. 13: partial promulgation). */
  acuerdoGeneral?: boolean;
  /** How to undo it if it is taken down later (6A). */
  reversion?: Reversion;
  /** Effects of the measure, applied only if the decree is countersigned. */
  politica: (normaId: string) => Effect[];
}

/**
 * Issues a decree: numbering, countersignatures (CN art. 100) and, only if
 * every required minister signs, the measure itself.
 */
export function decretar(ctx: SimContext, actor: Actor, accionId: string, params: unknown, encuadre: Encuadre, d: Decretar): Effect[] {
  const estado = ctx.estado;
  const e = ej(estado);
  const pv = ctx.previsualizar(actor.id, accionId, params);
  const legalidad: LegalityLevel | 'sin_evaluar' = pv.estado === 'disponible' ? pv.veredicto.nivel : 'sin_evaluar';

  // DNU: general agreement of ministers + Chief of Cabinet (CN arts. 99 inc. 3, 100 inc. 13).
  // Simple decree: the competent minister; if vacant, the Chief of Cabinet.
  const competente = encuadre.ministerio ? e.ministerios[encuadre.ministerio] : undefined;
  const activos=[...(ministerioHistoricoDisponible(estado,ctx.hoy,CARGO_JGM)?[e.jefatura]:[]),...Object.values(e.ministerios)];
  const respaldo=historicoDe(estado)&&!ministerioHistoricoDisponible(estado,ctx.hoy,CARGO_JGM)?activos.find(m=>m.titular)??e.jefatura:e.jefatura;
  const requeridos: Ministerio[] =
    d.tipo === 'dnu' || d.acuerdoGeneral
      ? activos
      : [competente?.titular ? competente : respaldo];
  const firmantes: string[] = [];
  const negativas: string[] = [];
  /** Offices whose countersignature was required but nobody holds (the act lacks it too). */
  const vacantes = requeridos.filter((m) => !m.titular).map((m) => m.nombre);
  for (const { titular: m } of requeridos) {
    if (!m) continue;
    const p = per(estado)[m];
    const juega = estado.nucleo.actores[m]?.controlador === 'jugador';
    if (juega || (p && refrendaria(p, opinionEntre(estado, m, actor.id, ctx.hoy), legalidad))) firmantes.push(m);
    else negativas.push(m);
  }
  // With all the power of the State no signature but one is needed (D-116). Whoever refused, remembers it.
  const supremo = poderSupremo(estado, ctx.hoy);
  const eficaz = supremo || (negativas.length === 0 && vacantes.length === 0 && firmantes.length > 0);

  const anio = toYMD(ctx.hoy).y;
  const numero = (e.contador[String(anio)] ?? 0) + 1;
  const id = `${d.tipo}-${anio}-${numero}`;
  const norma: Norma = {
    id,
    titulo: `${d.tipo === 'dnu' ? (marcoDeFacto(ctx)?.norma ?? 'DNU') : 'Decreto'} ${numero}/${anioHistorico(estado, ctx.hoy)}`,
    tipo: d.tipo,
    numero,
    anio,
    dia: ctx.hoy,
    medida: accionId,
    resumen: d.resumen,
    firmante: actor.id,
    refrendos: firmantes,
    negativas,
    vacantes,
    eficaz,
    vigente: eficaz,
    suspendida: false,
    reversion: d.reversion ?? null,
    legalidad,
  };
  const efectos: Effect[] = [{ op: 'registrar_norma', norma }];
  if (eficaz) {
    for (const m of negativas) efectos.push({ op: 'relacion', de: m, hacia: actor.id, valor: -10, texto: `Firmó sin su acuerdo el ${norma.titulo}`, dias: 365 });
    return [...efectos, ...d.politica(id)];
  }
  for (const m of negativas) {
    efectos.push(
      { op: 'relacion', de: actor.id, hacia: m, valor: -20, texto: `Se negó a refrendar el ${norma.titulo}`, dias: 365 },
      { op: 'hecho', tipo: 'negativa_refrendo', etiquetas: [id, `legalidad:${legalidad}`], actores: [m, actor.id], importancia: 3 },
    );
  }
  return efectos;
}

// ---------------------------------------------------------------- helpers

function personajesConPartido(estado: GameState): { id: string; propio: boolean }[] {
  const pres = presidenteActual(estado);
  const ps = per(estado);
  const yo = pres ? ps[pres] : undefined;
  const partidos = estado.partidos as EstadoPartidos | undefined;
  const coal = yo?.partido ? partidos?.partidos[yo.partido]?.coalicion ?? null : null;
  return Object.values(ps)
    .filter((p) => p.id !== pres && p.activo)
    .map((p) => ({
      id: p.id,
      propio: !!yo?.partido && (p.partido === yo.partido || (!!coal && !!p.partido && partidos?.partidos[p.partido]?.coalicion === coal)),
    }));
}

const sinAgenda = (ctx: SimContext): string[] => (ej(ctx.estado).agenda.disponibles > 0 ? [] : ['No quedan turnos en la agenda presidencial de esta semana']);
const costoAgenda: Effect = { op: 'sumar', ruta: 'ejecutivo.agenda.disponibles', valor: -1 };

// ---------------------------------------------------------------- actions

const pCargo = z.object({ cargo: z.string(), personaje: z.string() }).strict();
const pFechas = z.object({ fechas: z.array(z.string()).min(1).max(3) }).strict();
const pIntervencion = z
  .object({
    provincia: z.string(),
    /** CN art. 6. */
    causal: z.enum(['garantizar_forma_republicana', 'repeler_invasion_exterior', 'sedicion', 'invasion_de_otra_provincia']),
    interventor: z.string(),
  })
  .strict();
const pSitio = z.object({ alcance: z.string(), dias: z.number().int().min(1).max(90) }).strict();

export const ACCIONES_EJECUTIVO: ActionDef<any>[] = [
  {
    id: 'ejecutivo.ofrecer_cargo',
    sistema: 'ejecutivo',
    nombre: 'Ofrecer un cargo en el Gabinete',
    descripcion: 'CN art. 99 inc. 7: el presidente nombra y remueve por sí solo al Jefe de Gabinete y a los ministros. La persona puede aceptar o no.',
    roles: ['presidente'],
    parametros: pCargo,
    disponible(ctx, _actor, p: z.infer<typeof pCargo>) {
      const motivos = [...sinAgenda(ctx)];
      const m = ministerioDeCargo(ctx.estado, p.cargo);
      if (!m) motivos.push(`No existe el cargo "${p.cargo}"`);
      const a = ctx.estado.nucleo.actores[p.personaje];
      const pj = per(ctx.estado)[p.personaje];
      if (condenadoFirme(ctx.estado, p.personaje)) motivos.push(`${pj?.nombre ?? 'Esa persona'} está en inhabilitación: no puede ocupar cargos públicos mientras dure`);
      else if (!a || !pj?.activo) motivos.push('Esa persona no está disponible');
      else if (a.roles.some((r) => ESCANO.test(r))) {
        if (consentimientoDe(ctx.estado, p.personaje) !== 'otorgado' && !poderSupremo(ctx.estado, ctx.hoy)) {
          motivos.push('CN art. 72: un legislador necesita el consentimiento de su Cámara para aceptar un cargo del Ejecutivo (congreso.pedir_consentimiento)');
        }
      } else if (a.roles.some((r) => CARGO_ELECTIVO.test(r))) motivos.push('Tiene un cargo electivo o incompatible');
      else if (a.roles.some((r) => r === CARGO_JGM || r.startsWith('ministro:'))) motivos.push('Ya integra el Gabinete');
      if (ctx.estado.nucleo.decisiones.some((d) => d.tipo === `oferta_cargo:${p.cargo}`)) motivos.push('Ya hay un ofrecimiento pendiente para ese cargo');
      return motivos;
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['gabinete'] }),
    ejecutar(ctx, actor, p: z.infer<typeof pCargo>) {
      const pj = per(ctx.estado)[p.personaje]!;
      const yo = per(ctx.estado)[actor.id];
      const ideologia = yo ? Math.max(-1, Math.min(1, (afinidad(pj.ideologia, yo.ideologia) - 0.75) * 4)) : 0;
      const m = ministerioDeCargo(ctx.estado, p.cargo)!;
      return [
        costoAgenda,
        {
          op: 'decision',
          actor: p.personaje,
          tipo: `oferta_cargo:${p.cargo}`,
          titulo: `El presidente te ofrece ${m.nombre}`,
          opciones: [
            {
              id: 'aceptar',
              texto: 'Aceptar',
              efectos: [{ op: 'asumir_cargo', personaje: p.personaje, cargo: p.cargo }],
              aportes: { ascenso: p.cargo === CARGO_JGM ? 0.8 : 0.6, imagen: 0.3, ideologia, estabilidad: 0.1 },
            },
            {
              id: 'rechazar',
              texto: 'Rechazar',
              efectos: [{ op: 'hecho', tipo: 'rechazo_cargo', etiquetas: [p.cargo], actores: [p.personaje, actor.id] }],
              aportes: { ideologia: -ideologia },
            },
          ],
          // More than a week: an AI character thinks once a week, and must get to answer.
          vence_en_dias: 10,
          por_defecto: 'rechazar',
        },
      ];
    },
    ia: {
      // A vacant office is filled (11D): without its signature, decrees have no effect. Whoever said no is not asked again for a while.
      candidatos(ctx, actor) {
        const e = ej(ctx.estado);
        const vacantes = [e.jefatura.titular ? null : CARGO_JGM, ...Object.values(e.ministerios).map((m) => (m.titular ? null : cargoMinistro(m.id)))].filter((x): x is string => x !== null && ministerioHistoricoDisponible(ctx.estado,ctx.hoy,x));
        if (vacantes.length === 0) return [];
        const yo = per(ctx.estado)[actor.id]!;
        const libres = Object.values(per(ctx.estado))
          .filter((x) => x.activo && x.id !== actor.id && !ctx.estado.nucleo.actores[x.id]?.roles.some((r) => !r.startsWith('lider:')))
          .map((x) => ({ id: x.id, valor: x.rasgos.competencia / 100 + opinionEntre(ctx.estado, actor.id, x.id, ctx.hoy) / 100 + afinidad(x.ideologia, yo.ideologia) }))
          .sort((a, b) => b.valor - a.valor || a.id.localeCompare(b.id));
        return vacantes.flatMap((cargo) =>
          libres
            .filter((x) => !ctx.historial.last({ tipo: 'rechazo_cargo', etiqueta: cargo, actor: x.id, desde: ctx.hoy - 180 }))
            .slice(0, 1)
            .map((x) => ({ params: { cargo, personaje: x.id }, aportes: { estabilidad: 0.7, imagen: 0.2 }, urgente: true })),
        );
      },
    },
  },
  {
    id: 'ejecutivo.remover_cargo',
    sistema: 'ejecutivo',
    nombre: 'Remover a un integrante del Gabinete',
    roles: ['presidente'],
    parametros: z.object({ cargo: z.string(), fundamento: z.string().trim().max(800).optional() }).strict(),
    disponible: (ctx, _a, p: { cargo: string }) => (ministerioDeCargo(ctx.estado, p.cargo)?.titular ? [] : ['Ese cargo no tiene titular']),
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['gabinete'] }),
    ejecutar: (_ctx, actor, p: { cargo: string; fundamento?: string }) => [{ op: 'dejar_cargo', cargo: p.cargo, motivo: 'remocion' }, ...(p.fundamento ? [{ op: 'hecho', tipo: 'fundamento_remocion', etiquetas: [p.cargo], actores: [actor.id], datos: { titulo: 'Fundamentación de remoción', motivo: p.fundamento }, importancia: 3 }] : [])],
  },
  {
    id: 'ejecutivo.decretar_no_laborables',
    sistema: 'ejecutivo',
    nombre: 'Decretar días no laborables con fines turísticos',
    descripcion: 'Ley 27.399 art. 7: hasta tres por año, en lunes o viernes. Cambia el calendario: plazos en días hábiles, actividad (Etapa 4).',
    roles: ['presidente'],
    parametros: pFechas,
    disponible(ctx, _a, p: z.infer<typeof pFechas>) {
      const motivos: string[] = [];
      const yaDecretados = new Set((ctx.estado.calendario as EstadoCalendario).decretados.map((x) => x.dia));
      const vistos = new Set<number>();
      for (const f of p.fechas) {
        let d: number;
        try {
          d = parseISO(f);
        } catch {
          motivos.push(`Fecha inválida: ${f}`);
          continue;
        }
        if (d <= ctx.hoy) motivos.push(`El ${fechaTexto(ctx.estado, d)} no es una fecha futura`);
        if (yaDecretados.has(d)) motivos.push(`El ${fechaTexto(ctx.estado, d)} ya es no laborable`);
        if (vistos.has(d)) motivos.push(`El ${fechaTexto(ctx.estado, d)} está repetido`);
        vistos.add(d);
      }
      return motivos;
    },
    encuadre: (_c, _a, p: z.infer<typeof pFechas>) => ({
      instrumento: 'decreto',
      materias: ['feriados'],
      facultad: 'dias_no_laborables',
      ministerio: 'interior',
      datos: { dias: p.fechas.map((f) => parseISO(f)) },
    }),
    ejecutar(ctx, actor, p: z.infer<typeof pFechas>) {
      const dias = p.fechas.map((f) => parseISO(f));
      return decretar(ctx, actor, 'ejecutivo.decretar_no_laborables', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        resumen: `Días no laborables con fines turísticos: ${dias.map((d) => fechaTexto(ctx.estado, d)).join(', ')}`,
        politica: (norma) => [{ op: 'decretar_no_laborables', dias, decreto: norma }],
      });
    },
  },
  {
    id: 'ejecutivo.intervencion_federal',
    sistema: 'ejecutivo',
    nombre: 'Intervención federal a una provincia',
    descripcion: 'CN arts. 6, 75 inc. 31 y 99 inc. 20. Desplaza a las autoridades provinciales. Solo el Congreso puede disponerla mientras sesiona.',
    roles: ['presidente'],
    parametros: pIntervencion,
    disponible(ctx, _a, p: z.infer<typeof pIntervencion>) {
      const j = (ctx.estado.provincias as EstadoProvincias).jurisdicciones[p.provincia];
      const motivos: string[] = [];
      if (!j) motivos.push('Jurisdicción inexistente');
      else if (j.intervencion) motivos.push('Ya está intervenida');
      const a = ctx.estado.nucleo.actores[p.interventor];
      if (!a || !per(ctx.estado)[p.interventor]?.activo) motivos.push('Interventor inexistente');
      else if (a.roles.some((r) => CARGO_ELECTIVO.test(r))) motivos.push('El interventor no puede tener un cargo electivo');
      return motivos;
    },
    encuadre: (_c, _a, p: z.infer<typeof pIntervencion>) => ({
      instrumento: 'decreto',
      materias: ['federal'],
      facultad: 'intervencion_federal',
      ministerio: 'interior',
      datos: { provincia: p.provincia, causal: p.causal },
    }),
    ejecutar(ctx, actor, p: z.infer<typeof pIntervencion>) {
      const prov = ctx.servicio<ServicioProvincias>('provincias');
      const j = (ctx.estado.provincias as EstadoProvincias).jurisdicciones[p.provincia]!;
      const enReceso = !congresoSesionando(ctx);
      return decretar(ctx, actor, 'ejecutivo.intervencion_federal', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        resumen: `Intervención federal a ${prov.get(p.provincia).nombre} (${p.causal.replaceAll('_', ' ')})`,
        politica: (norma) => {
          const efectos: Effect[] = [
            { op: 'intervenir_provincia', provincia: p.provincia, interventor: p.interventor, norma },
            { op: 'acto_excepcional', tipo: 'intervencion_federal', peso: 8, norma },
            { op: 'hecho', tipo: 'intervencion_federal', etiquetas: [p.provincia, p.causal], actores: [actor.id, p.interventor], importancia: 5 },
          ];
          if (j.gobernador) efectos.push({ op: 'relacion', de: j.gobernador, hacia: actor.id, valor: -80, texto: 'Le intervino la provincia', dias: 1460 });
          // Every other governor reads it as an attack on federalism, more so the more federalist.
          for (const [otra, g] of Object.entries((ctx.estado.provincias as EstadoProvincias).jurisdicciones)) {
            if (otra === p.provincia || !g.gobernador) continue;
            const fed = per(ctx.estado)[g.gobernador]?.ideologia.federal ?? 0;
            efectos.push({ op: 'relacion', de: g.gobernador, hacia: actor.id, valor: -Math.round(5 + Math.max(0, fed) / 10), texto: `Intervino ${prov.get(p.provincia).nombre}`, dias: 365 });
          }
          // Art. 99 inc. 20: during the recess the Executive must convene Congress at the same time.
          if (enReceso) efectos.push({ op: 'hecho', tipo: 'convocatoria_congreso', etiquetas: ['intervencion_federal', p.provincia], actores: [actor.id], importancia: 3 });
          return efectos;
        },
      });
    },
  },
  {
    id: 'ejecutivo.finalizar_intervencion',
    sistema: 'ejecutivo',
    nombre: 'Finalizar una intervención federal y restituir autoridades',
    roles: ['presidente'],
    parametros: z.object({ provincia: z.string() }).strict(),
    disponible: (ctx, _a, p: { provincia: string }) =>
      (ctx.estado.provincias as EstadoProvincias).jurisdicciones[p.provincia]?.intervencion ? [] : ['No está intervenida'],
    encuadre: () => ({ instrumento: 'decreto', materias: ['federal'], ministerio: 'interior' }),
    ejecutar(ctx, actor, p: { provincia: string }) {
      return decretar(ctx, actor, 'ejecutivo.finalizar_intervencion', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        resumen: `Fin de la intervención federal en ${ctx.servicio<ServicioProvincias>('provincias').get(p.provincia).nombre}`,
        politica: () => [{ op: 'restituir_provincia', provincia: p.provincia }],
      });
    },
  },
  {
    id: 'ejecutivo.estado_de_sitio',
    sistema: 'ejecutivo',
    nombre: 'Declarar el estado de sitio por conmoción interior',
    descripcion: 'CN arts. 23 y 99 inc. 16. Suspende garantías constitucionales. Solo el Congreso puede declararlo mientras sesiona.',
    roles: ['presidente'],
    parametros: pSitio,
    disponible(ctx, _a, p: z.infer<typeof pSitio>) {
      const motivos: string[] = [];
      if ((ctx.estado.constitucion as { estadoDeSitio: unknown }).estadoDeSitio) motivos.push('Ya hay un estado de sitio vigente');
      if (p.alcance !== 'nacional' && !(ctx.estado.provincias as EstadoProvincias).jurisdicciones[p.alcance]) motivos.push('Alcance inválido: "nacional" o una jurisdicción');
      return motivos;
    },
    encuadre: (_c, _a, p: z.infer<typeof pSitio>) => ({
      instrumento: 'decreto', materias: ['garantias'], facultad: 'estado_de_sitio', ministerio: 'interior', datos: { alcance: p.alcance },
    }),
    ejecutar(ctx, actor, p: z.infer<typeof pSitio>) {
      return decretar(ctx, actor, 'ejecutivo.estado_de_sitio', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        resumen: `Estado de sitio (${p.alcance}) por ${p.dias} días`,
        politica: (norma) => {
          const efectos: Effect[] = [
            { op: 'estado_de_sitio', accion: 'declarar', alcance: p.alcance, dias: p.dias, norma },
            { op: 'acto_excepcional', tipo: 'estado_de_sitio', peso: 6, norma },
            { op: 'hecho', tipo: 'estado_de_sitio', etiquetas: [p.alcance], actores: [actor.id], importancia: 5 },
          ];
          // Those who value institutions take it badly, at home and abroad.
          for (const pj of Object.values(per(ctx.estado))) {
            if (pj.id === actor.id || !pj.activo || pj.ideologia.institucional <= 30) continue;
            efectos.push({ op: 'relacion', de: pj.id, hacia: actor.id, valor: -Math.round(pj.ideologia.institucional / 4), texto: 'Declaró el estado de sitio', dias: 365 });
          }
          for (const [id, ent] of Object.entries((ctx.estado.exterior as EstadoExterior | undefined)?.entidades ?? {})) {
            if ((ent.conduccion.ideologia?.institucional ?? 0) > 40) efectos.push({ op: 'sumar', ruta: `exterior.entidades.${id}.relacion`, valor: -8 });
          }
          return efectos;
        },
      });
    },
  },
  {
    id: 'ejecutivo.levantar_estado_de_sitio',
    sistema: 'ejecutivo',
    nombre: 'Levantar el estado de sitio',
    roles: ['presidente'],
    parametros: z.object({}).strict(),
    disponible: (ctx) => ((ctx.estado.constitucion as { estadoDeSitio: unknown }).estadoDeSitio ? [] : ['No hay estado de sitio vigente']),
    encuadre: () => ({ instrumento: 'decreto', materias: ['garantias'], ministerio: 'interior' }),
    ejecutar(ctx, actor, p) {
      return decretar(ctx, actor, 'ejecutivo.levantar_estado_de_sitio', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        resumen: 'Se levanta el estado de sitio',
        politica: () => [{ op: 'estado_de_sitio', accion: 'levantar' }],
      });
    },
  },
  {
    id: 'ejecutivo.vetar_parcial',
    sistema: 'ejecutivo',
    nombre: 'Vetar parcialmente una ley ómnibus',
    descripcion:
      'Promulga el resto de la ley y devuelve al Congreso las medidas observadas, que pueden volver con la insistencia de los dos tercios (CN arts. 80 y 83). El decreto lleva el refrendo de todos los ministros (CN art. 100 inc. 13) y pasa por la Comisión Bicameral como un DNU.',
    roles: ['presidente'],
    etiquetas: ['veto'],
    parametros: z.object({ proyecto: z.string(), observadas: z.array(z.string()).min(1), motivo: z.string().trim().max(800).optional() }).strict(),
    disponible: (ctx, _a, p: { proyecto: string; observadas: string[] }) => {
      const ley = (ctx.estado.congreso as EstadoCongreso).proyectos[p.proyecto];
      if (ley?.plazoPromulgacion !== null && ley?.plazoPromulgacion !== undefined && ctx.hoy > ley.plazoPromulgacion) return ['Venció el plazo del veto presidencial'];
      return motivosVetoParcial(ley, p.observadas);
    },
    encuadre: () => ({ instrumento: 'decreto', materias: ['congreso'] }),
    ejecutar(ctx, actor, p: { proyecto: string; observadas: string[]; motivo?: string }) {
      const ley = (ctx.estado.congreso as EstadoCongreso).proyectos[p.proyecto]!;
      const observadas = ley.partes.filter((x) => p.observadas.includes(x.clave));
      return decretar(ctx, actor, 'ejecutivo.vetar_parcial', p, this.encuadre!(ctx, actor, p), {
        tipo: 'decreto',
        acuerdoGeneral: true,
        resumen: `Promulga parcialmente el ${ley.id} y observa: ${observadas.map((x) => x.titulo).join('; ')}${p.motivo ? '. Motivo: ' + p.motivo : ''}`,
        politica: () => [
          {
            op: 'vetar_parcial', proyecto: p.proyecto, observadas: observadas.map((x) => x.clave), presidente: actor.id,
            revisar_en_dias: ctx.contenido<CalibracionCongreso>('congreso.calibracion').tramite.dias_estudio,
          },
        ],
      });
    },
  },
  {
    id: 'ejecutivo.dnu_ley_de_ministerios',
    sistema: 'ejecutivo',
    nombre: 'Modificar la Ley de Ministerios por DNU',
    descripcion: 'Crear o suprimir un ministerio. Práctica habitual de cada gobierno; como todo DNU, requiere acuerdo general de ministros.',
    roles: ['presidente'],
    parametros: z.object({ operacion: z.enum(['crear', 'suprimir']), id: z.string().regex(/^[a-z_]+$/), nombre: z.string().optional() }).strict(),
    disponible(ctx, _a, p: { operacion: string; id: string; nombre?: string }) {
      const existe = !!ej(ctx.estado).ministerios[p.id];
      if (p.operacion === 'crear' && existe) return ['Ese ministerio ya existe'];
      if (p.operacion === 'crear' && !p.nombre) return ['Falta el nombre del ministerio'];
      if (p.operacion === 'suprimir' && !existe) return ['Ese ministerio no existe'];
      return [];
    },
    encuadre: () => ({ instrumento: 'dnu', materias: ['administrativa'] }),
    ejecutar(ctx, actor, p: { operacion: 'crear' | 'suprimir'; id: string; nombre?: string }) {
      const nombre = p.nombre ?? ej(ctx.estado).ministerios[p.id]?.nombre ?? p.id;
      return decretar(ctx, actor, 'ejecutivo.dnu_ley_de_ministerios', p, this.encuadre!(ctx, actor, p), {
        tipo: 'dnu',
        reversion: {
          deshacer: [{ op: 'modificar_ministerios', operacion: p.operacion === 'crear' ? 'suprimir' : 'crear', id: p.id, nombre }],
          rehacer: [{ op: 'modificar_ministerios', operacion: p.operacion, id: p.id, nombre }],
        },
        resumen: `${p.operacion === 'crear' ? 'Se crea' : 'Se suprime'} el ${nombre}`,
        politica: (norma) => [
          { op: 'modificar_ministerios', operacion: p.operacion, id: p.id, nombre },
          { op: 'acto_excepcional', tipo: 'dnu', peso: 1.5, norma },
        ],
      });
    },
  },
  {
    id: 'ejecutivo.reunion_gobernador',
    sistema: 'ejecutivo',
    nombre: 'Invitar a un gobernador a la Casa Rosada',
    descripcion: 'Usa un turno de agenda. El gobernador decide si va o si lo desaira, según su relación y sus intereses.',
    roles: ['presidente'],
    parametros: z.object({ provincia: z.string() }).strict(),
    disponible(ctx, _a, p: { provincia: string }) {
      const j = (ctx.estado.provincias as EstadoProvincias).jurisdicciones[p.provincia];
      const motivos = [...sinAgenda(ctx)];
      if (!j?.gobernador) motivos.push('La provincia no tiene gobernador en funciones');
      if (ctx.estado.nucleo.decisiones.some((d) => d.tipo === `invitacion:${p.provincia}`)) motivos.push('Ya hay una invitación pendiente');
      return motivos;
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['federal'] }),
    ejecutar(ctx, actor, p: { provincia: string }) {
      const gob = (ctx.estado.provincias as EstadoProvincias).jurisdicciones[p.provincia]!.gobernador!;
      const op = opinionEntre(ctx.estado, gob, actor.id, ctx.hoy);
      const ruta = `provincias.jurisdicciones.${p.provincia}.alineamiento`;
      return [
        costoAgenda,
        {
          op: 'decision',
          actor: gob,
          tipo: `invitacion:${p.provincia}`,
          titulo: 'El presidente te invita a la Casa Rosada',
          opciones: [
            {
              id: 'asistir',
              texto: 'Ir a la reunión',
              efectos: [
                { op: 'sumar', ruta, valor: 8 },
                { op: 'relacion', de: gob, hacia: actor.id, valor: 12, texto: 'Lo recibió en la Casa Rosada', dias: 180 },
                { op: 'relacion', de: actor.id, hacia: gob, valor: 8, texto: 'Vino a la reunión', dias: 180 },
                { op: 'hecho', tipo: 'reunion_casa_rosada', etiquetas: [p.provincia], actores: [gob, actor.id] },
              ],
              aportes: { fondos_provincia: 0.5, estabilidad: 0.3, imagen: op > 0 ? 0.2 : -0.2 },
            },
            {
              id: 'desairar',
              texto: 'Desairar la invitación',
              efectos: [
                { op: 'sumar', ruta, valor: -5 },
                { op: 'relacion', de: actor.id, hacia: gob, valor: -12, texto: 'Lo dejó plantado', dias: 180 },
                { op: 'hecho', tipo: 'desaire_gobernador', etiquetas: [p.provincia], actores: [gob, actor.id], importancia: 2 },
              ],
              aportes: { imagen: op < -10 ? 0.5 : 0, ideologia: op < -10 ? 0.3 : -0.2, fondos_provincia: -0.2 },
            },
          ],
          vence_en_dias: 7,
          por_defecto: 'desairar',
        },
      ];
    },
  },
  {
    id: 'ejecutivo.discurso_apertura',
    sistema: 'ejecutivo',
    nombre: 'Discurso de apertura de sesiones ordinarias',
    descripcion: 'CN art. 99 inc. 8: obligación anual ante la Asamblea Legislativa (hasta el 1.º de marzo). El tono deja huella en la relación con propios y opositores.',
    roles: ['presidente'],
    parametros: z.object({ tono: z.enum(['conciliador', 'confrontativo', 'epico']) }).strict(),
    disponible(ctx, actor) {
      // The window is the one of the obligation itself (content/constitucion/obligaciones.yaml),
      // so the action and the obligation can never disagree (e.g. in leap years).
      const { y } = toYMD(ctx.hoy);
      const o = ctx.contenido<DatosObligaciones>('constitucion.obligaciones').obligaciones.find((x) => x.accion === 'ejecutivo.discurso_apertura');
      const motivos: string[] = [];
      if (o?.vence.tipo === 'anual' && typeof o.ventana_dias === 'number') {
        const vence = fromYMD(y, o.vence.mes, o.vence.dia);
        const desde = vence - o.ventana_dias + 1;
        if (ctx.hoy < desde || ctx.hoy > vence) motivos.push(`Solo entre el ${fechaTexto(ctx.estado, desde)} y el ${fechaTexto(ctx.estado, vence)}`);
      }
      if (ctx.historial.count({ tipo: 'accion', etiqueta: 'ejecutivo.discurso_apertura', actor: actor.id, desde: ctx.hoy - 60 }) > 0) {
        motivos.push(`Ya dio el discurso de ${y}`);
      }
      return motivos;
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['congreso'] }),
    ejecutar(ctx, actor, p: { tono: 'conciliador' | 'confrontativo' | 'epico' }) {
      const VALORES = { conciliador: { propio: -2, otro: 6 }, confrontativo: { propio: 5, otro: -10 }, epico: { propio: 3, otro: -3 } } as const;
      const TEXTO = { conciliador: 'Discurso conciliador ante la Asamblea', confrontativo: 'Discurso de confrontación ante la Asamblea', epico: 'Discurso épico (y larguísimo) ante la Asamblea' };
      const efectos: Effect[] = [{ op: 'hecho', tipo: 'discurso_apertura', etiquetas: [p.tono], actores: [actor.id], importancia: 3 }];
      for (const x of personajesConPartido(ctx.estado)) {
        const v = x.propio ? VALORES[p.tono].propio : VALORES[p.tono].otro;
        efectos.push({ op: 'relacion', de: x.id, hacia: actor.id, valor: v, texto: TEXTO[p.tono], dias: 120 });
      }
      if (p.tono === 'epico') efectos.push({ op: 'sumar', ruta: `actores.personajes.${actor.id}.notoriedad`, valor: 5 });
      return efectos;
    },
  },
  {
    id: 'ejecutivo.informe_jgm',
    sistema: 'ejecutivo',
    nombre: 'Informe mensual del Jefe de Gabinete al Congreso',
    descripcion: 'CN art. 101.',
    roles: [CARGO_JGM],
    parametros: z.object({}).strict(),
    disponible(ctx) {
      const { y, m } = toYMD(ctx.hoy);
      const motivos = congresoSesionando(ctx) ? [] : ['El Congreso está en receso'];
      const inicioMes = ctx.hoy - (toYMD(ctx.hoy).d - 1);
      if (ctx.historial.count({ tipo: 'accion', etiqueta: 'ejecutivo.informe_jgm', desde: inicioMes }) > 0) motivos.push(`Ya informó en ${m}/${y}`);
      return motivos;
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['congreso'] }),
    ejecutar: (_ctx, actor) => [
      { op: 'hecho', tipo: 'informe_jgm', actores: [actor.id] },
      { op: 'sumar', ruta: `actores.personajes.${actor.id}.notoriedad`, valor: 1 },
    ],
    ia: { candidatos: () => [{ params: {}, aportes: { estabilidad: 0.5, imagen: 0.2 } }] },
  },
];

// ---------------------------------------------------------------- effect types

function rolesDe(estado: GameState, actor: string): string[] {
  return estado.nucleo.actores[actor]?.roles ?? [];
}

/**
 * The Cabinet an AI President starts with (5E): people without an office, from
 * their own camp or without a party, whom they think best of. ⚠ They always
 * accept; offices nobody can fill stay vacant. A player appoints their own.
 */
function gabineteInicial(estado: GameState, presidente: string, hoy: number): Effect[] {
  const e = ej(estado);
  const partidos = estado.partidos as EstadoPartidos;
  const mio = per(estado)[presidente]?.partido ?? null;
  const campo = mio ? aliados(partidos, mio) : [];
  const libres = Object.values(per(estado))
    .filter((p) => p.activo && p.id !== presidente && estado.nucleo.actores[p.id]?.controlador === 'ia' && (!p.partido || campo.includes(p.partido)))
    .filter((p) => !rolesDe(estado, p.id).some((r) => CARGO_ELECTIVO.test(r)))
    .sort((a, b) => opinionEntre(estado, presidente, b.id, hoy) - opinionEntre(estado, presidente, a.id, hoy) || a.id.localeCompare(b.id));
  return [CARGO_JGM, ...Object.keys(e.ministerios).map(cargoMinistro)].filter(cargo=>ministerioHistoricoDisponible(estado,hoy,cargo)).flatMap((cargo, i) => (libres[i] ? [{ op: 'asumir_cargo', personaje: libres[i]!.id, cargo } as Effect] : []));
}

const CAUSA_ACEFALIA: Cause = { tipo: 'senal', id: 'ejecutivo.vacancia' };
/** Line of succession (CN art. 88, Ley 20.972). The Supreme Court arrives in Etapa 6. */
export const LINEA_SUCESORIA = ['vicepresidente', 'presidente_provisional_senado', 'presidente_diputados', 'presidente_corte'] as const;

export const sistemaEjecutivo: SystemDef<EstadoEjecutivo> = {
  id: 'ejecutivo',
  version: 4,
  migraciones: {
    // Etapa 7B: social peace is part of governability.
    3: (viejo) => {
      const v = viejo as EstadoEjecutivo;
      return { ...v, gobernabilidad: { ...v.gobernabilidad, social: 0 } };
    },
    // Etapa 6A: decrees that a court can suspend or annul. Those of earlier saves do not say how to undo them.
    2: (viejo) => {
      const v = viejo as EstadoEjecutivo;
      return { ...v, normas: v.normas.map((n) => ({ ...n, suspendida: false, reversion: null })) };
    },
    // Etapa 4B: governability gets a fiscal component (recomputed at the close of every day).
    1: (viejo) => {
      const e = viejo as EstadoEjecutivo;
      return { ...e, gobernabilidad: { ...e.gobernabilidad, fiscal: 0 } };
    },
  },
  dependeDe: ['actores', 'partidos', 'provincias', 'congreso', 'constitucion', 'exterior', 'calendario'],
  esquemaEscenario: (h) => esquemaEscenarioEjecutivo(h),
  variables: [
    { ruta: 'ejecutivo.agenda.disponibles', tipo: 'numero', escribible: false, min: 0, descripcion: 'Turnos de agenda presidencial que quedan esta semana' },
    { ruta: 'ejecutivo.gobernabilidad.*', tipo: 'numero', escribible: false, min: 0, max: 100, descripcion: 'Capacidad real de gobernar (D-026)' },
    { ruta: 'ejecutivo.jefatura.titular', tipo: 'texto', escribible: false },
    { ruta: 'ejecutivo.ministerios.*.titular', tipo: 'texto', escribible: false },
    { ruta: 'ejecutivo.presidenciaInterina', tipo: 'booleano', escribible: false },
  ],
  contenido: [{ tipo: 'ejecutivo.facto', archivo: 'ejecutivo/gobierno_de_facto.yaml', esquema: esquemaFacto }],
  controlesLegalidad: [CONTROL_DE_FACTO],
  acciones: [...ACCIONES_EJECUTIVO, ...ACCIONES_NEGOCIACION, ...ACCIONES_CONVENIO, ...ACCIONES_FACTO],

  tiposEfecto: [
    ...EFECTOS_FACTO,
    {
      op: 'registrar_norma',
      esquema: () => z.object({ op: z.literal('registrar_norma'), norma: z.record(z.string(), z.unknown()) }).strict(),
      verificar(e, rt) {
        const n = e.norma as unknown as Norma;
        if (ej(rt.state).normas.some((x) => x.id === n.id)) throw new EffectError(`registrar_norma: ya existe ${n.id}`);
      },
      aplicar(e, causa, rt) {
        const n = e.norma as unknown as Norma;
        const estado = ej(rt.state);
        estado.normas.push({ ...n, refrendos: [...n.refrendos], negativas: [...n.negativas], vacantes: [...n.vacantes] });
        estado.contador[String(n.anio)] = n.numero;
        rt.history.add({
          id: rt.nextId('hecho'),
          dia: rt.today,
          tipo: n.eficaz ? 'decreto' : 'decreto_sin_refrendo',
          etiquetas: [n.tipo, n.medida, `legalidad:${n.legalidad}`],
          actores: [n.firmante, ...n.refrendos, ...n.negativas],
          datos: { norma: n.id, titulo: n.titulo, resumen: n.resumen },
          importancia: n.tipo === 'dnu' ? 3 : 2,
          causa,
        });
        rt.bus.emit({ nombre: 'ejecutivo.decreto', datos: { norma: n.id, titulo: n.titulo, eficaz: n.eficaz, negativas: n.negativas, vacantes: n.vacantes }, dia: rt.today, causa });
      },
    },
    {
      op: 'asumir_cargo',
      esquema: () => z.object({ op: z.literal('asumir_cargo'), personaje: z.string(), cargo: z.string() }).strict(),
      verificar(e, rt) {
        if (!ministerioDeCargo(rt.state, e.cargo as string)) throw new EffectError(`asumir_cargo: el cargo "${String(e.cargo)}" ya no existe`);
        if (!rt.state.nucleo.actores[e.personaje as string]) throw new EffectError(`asumir_cargo: actor inexistente "${String(e.personaje)}"`);
      },
      aplicar(e, causa, rt) {
        const cargo = e.cargo as string;
        const nuevo = e.personaje as string;
        const m = ministerioDeCargo(rt.state, cargo)!;
        const pres = presidenteActual(rt.state);
        const efectos: Effect[] = [];
        if (m.titular && m.titular !== nuevo) {
          if (rolesDe(rt.state, m.titular).includes(cargo)) efectos.push({ op: 'roles', actor: m.titular, quitar: [cargo] });
          if (pres && per(rt.state)[m.titular]) efectos.push({ op: 'relacion', de: m.titular, hacia: pres, valor: -30, texto: 'Lo reemplazaron en el Gabinete', dias: 365 });
        }
        // CN art. 105: a minister cannot keep the seat; the next on the list takes it.
        const escanos = rolesDe(rt.state, nuevo).filter((r) => ESCANO.test(r));
        efectos.push({ op: 'roles', actor: nuevo, agregar: [cargo], ...(escanos.length ? { quitar: escanos } : {}) });
        if (escanos.length) {
          efectos.push({ op: 'hecho', tipo: 'deja_la_banca', etiquetas: [cargo], actores: [nuevo], importancia: 3 });
          efectos.push({ op: 'senal', nombre: 'ejecutivo.dejoLaBanca', datos: { personaje: nuevo } });
          const partidos = rt.state.partidos as EstadoPartidos;
          const partido = per(rt.state)[nuevo]?.partido;
          const lider = partido ? partidos.partidos[partido]?.lider : null;
          const suyo = pres ? per(rt.state)[pres]?.partido : null;
          // ⚠ A calibrar: the leader of an opposition party takes the defection badly.
          if (lider && lider !== nuevo && pres && partido && suyo && !aliados(partidos, suyo).includes(partido)) {
            efectos.push({ op: 'relacion', de: lider, hacia: nuevo, valor: -50, texto: 'Se fue al Gobierno', dias: 1460 });
            efectos.push({ op: 'relacion', de: lider, hacia: pres, valor: -15, texto: 'Le llevó un legislador', dias: 365 });
          }
        }
        if (pres && per(rt.state)[nuevo] && pres !== nuevo) efectos.push({ op: 'relacion', de: nuevo, hacia: pres, valor: 25, texto: `Lo nombró en ${m.nombre}`, dias: 365 });
        m.titular = nuevo;
        applyEffects(rt, efectos, causa, 'ejecutivo');
      },
    },
    {
      // Etapa 14 (D-101): a meeting asked for by someone else takes a turn of this week's agenda, if any is left.
      op: 'usar_agenda',
      esquema: () => z.object({ op: z.literal('usar_agenda') }).strict(),
      verificar() {},
      aplicar(_e, _causa, rt) {
        const a = (rt.state.ejecutivo as EstadoEjecutivo).agenda;
        a.disponibles = Math.max(0, a.disponibles - 1);
      },
    },
    {
      op: 'dejar_cargo',
      esquema: () => z.object({ op: z.literal('dejar_cargo'), cargo: z.string(), motivo: z.enum(['remocion', 'renuncia', 'censura', 'destitucion', 'justicia']) }).strict(),
      verificar(e, rt) {
        if (!ministerioDeCargo(rt.state, e.cargo as string)?.titular) throw new EffectError(`dejar_cargo: "${String(e.cargo)}" no tiene titular`);
      },
      aplicar(e, causa, rt) {
        const cargo = e.cargo as string;
        const m = ministerioDeCargo(rt.state, cargo)!;
        const saliente = m.titular!;
        const pres = presidenteActual(rt.state);
        const efectos: Effect[] = [];
        if (rolesDe(rt.state, saliente).includes(cargo)) efectos.push({ op: 'roles', actor: saliente, quitar: [cargo] });
        if (e.motivo === 'remocion' && pres && per(rt.state)[saliente]) {
          efectos.push({ op: 'relacion', de: saliente, hacia: pres, valor: -35, texto: `Lo echaron de ${m.nombre}`, dias: 365 });
          const fac = per(rt.state)[saliente]!.faccion;
          const lider = fac ? Object.values((rt.state.partidos as EstadoPartidos).partidos).flatMap((p) => Object.values(p.facciones)).find((f) => f.id === fac)?.lider : null;
          if (lider && lider !== saliente && lider !== pres && per(rt.state)[lider]) {
            efectos.push({ op: 'relacion', de: lider, hacia: pres, valor: -10, texto: `Echó a ${per(rt.state)[saliente]!.nombre}, de su espacio`, dias: 180 });
          }
        }
        efectos.push({ op: 'hecho', tipo: `${e.motivo as string}_funcionario`, etiquetas: [cargo], actores: [saliente], importancia: 2 });
        m.titular = null;
        applyEffects(rt, efectos, causa, 'ejecutivo');
      },
    },
    {
      /** A decree stops being in force (or comes back): a court's ruling or Congress's rejection. The owner of the measure undoes it. */
      op: 'cambiar_vigencia',
      esquema: () => z.object({ op: z.literal('cambiar_vigencia'), norma: z.string(), cambio: z.enum(['suspendida', 'restablecida', 'nula', 'derogada']) }).strict(),
      verificar(e, rt) {
        if (!ej(rt.state).normas.some((n) => n.id === e.norma)) throw new EffectError(`cambiar_vigencia: norma inexistente "${String(e.norma)}"`);
      },
      aplicar(e, causa, rt) {
        const n = ej(rt.state).normas.find((x) => x.id === e.norma)!;
        const cambio = e.cambio as CambioVigencia;
        const regia = n.vigente;
        if (cambio === 'restablecida' ? !n.suspendida : !n.vigente && !n.suspendida) return;
        if (cambio === 'suspendida' && n.suspendida) return;
        n.vigente = cambio === 'restablecida';
        n.suspendida = cambio === 'suspendida';
        if (cambio === 'nula') {
          rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'decreto_anulado', etiquetas: [n.id, n.medida], actores: [n.firmante], datos: { titulo: n.titulo }, importancia: 4, causa });
        }
        // Annulled while already suspended: the measure was undone when the injunction arrived.
        if (n.vigente === regia) return;
        rt.bus.emit({ nombre: 'ejecutivo.vigencia', datos: { norma: n.id, titulo: n.titulo, medida: n.medida, cambio }, dia: rt.today, causa });
        const efectos: Effect[] = [];
        if (!n.vigente && n.medida === 'ejecutivo.intervencion_federal') {
          for (const [id, j] of Object.entries((rt.state.provincias as EstadoProvincias).jurisdicciones)) if (j.intervencion?.norma === n.id) efectos.push({ op: 'restituir_provincia', provincia: id });
        }
        if (!n.vigente && n.medida === 'ejecutivo.estado_de_sitio' && (rt.state.constitucion as { estadoDeSitio: { norma: string } | null }).estadoDeSitio?.norma === n.id) {
          efectos.push({ op: 'estado_de_sitio', accion: 'levantar' });
        }
        applyEffects(rt, efectos, causa, 'ejecutivo');
      },
    },
    {
      // CN arts. 90, 91 and 93: the elected formula takes office. If the President changes, the Cabinet resigns.
      op: 'asumir_formula',
      esquema: () => z.object({ op: z.literal('asumir_formula'), presidente: z.string(), vicepresidente: z.string(), porcentaje: z.number() }).strict(),
      verificar(e, rt) {
        for (const id of [e.presidente, e.vicepresidente]) if (!rt.state.nucleo.actores[id as string]) throw new EffectError(`asumir_formula: actor inexistente "${String(id)}"`);
      },
      aplicar(e, causa, rt) {
        const [nuevo, vice] = [e.presidente as string, e.vicepresidente as string];
        const estado = ej(rt.state);
        const anterior = titularDeRol(rt.state, 'presidente');
        const viceAnterior = titularDeRol(rt.state, 'vicepresidente');
        const cambia = anterior !== nuevo;
        const cartera = [estado.jefatura, ...Object.values(estado.ministerios)];
        const efectos: Effect[] = [];
        if (cambia) {
          for (const m of cartera) {
            if (!m.titular) continue;
            const cargo = m === estado.jefatura ? CARGO_JGM : cargoMinistro(m.id);
            if (rolesDe(rt.state, m.titular).includes(cargo)) efectos.push({ op: 'roles', actor: m.titular, quitar: [cargo] });
            m.titular = null;
          }
          if (anterior) efectos.push({ op: 'roles', actor: anterior, quitar: ['presidente'] });
        }
        if (viceAnterior && viceAnterior !== vice) efectos.push({ op: 'roles', actor: viceAnterior, quitar: ['vicepresidente'] });
        for (const [id, rol] of [[nuevo, 'presidente'], [vice, 'vicepresidente']] as const) {
          const deja = rolesDe(rt.state, id).filter((r) => ESCANO.test(r) || r.startsWith('gobernador:') || r === 'presidente_provisional_senado' || r === 'presidente_diputados' || (r === 'vicepresidente' && rol === 'presidente'));
          efectos.push({ op: 'roles', actor: id, agregar: [rol], quitar: deja });
          if (deja.some((r) => ESCANO.test(r))) efectos.push({ op: 'senal', nombre: 'ejecutivo.dejoLaBanca', datos: { personaje: id } });
          const provincia = deja.find((r) => r.startsWith('gobernador:'))?.slice('gobernador:'.length);
          if (provincia) efectos.push({ op: 'senal', nombre: 'ejecutivo.dejoLaGobernacion', datos: { personaje: id, provincia } });
          const faltaFama = (rol === 'presidente' ? 100 : 85) - (per(rt.state)[id]?.notoriedad ?? 0);
          if (faltaFama > 0) efectos.push({ op: 'sumar', ruta: `actores.personajes.${id}.notoriedad`, valor: faltaFama });
        }
        efectos.push({ op: 'nuevo_mandato', porcentaje: e.porcentaje as number, cambia });
        applyEffects(rt, efectos, causa, 'ejecutivo');
        estado.presidenciaInterina = false;
        estado.agenda.disponibles = estado.agenda.semanal;
        if (cambia && rt.state.nucleo.actores[nuevo]!.controlador === 'ia') applyEffects(rt, gabineteInicial(rt.state, nuevo, rt.today), causa, 'ejecutivo');
        rt.history.add({
          id: rt.nextId('hecho'), dia: rt.today, tipo: 'asuncion_presidencial', etiquetas: [cambia ? 'cambio_de_gobierno' : 'reeleccion'], actores: [nuevo, vice], datos: { anterior }, importancia: 5, causa,
        });
        rt.bus.emit({ nombre: 'ejecutivo.asuncion', datos: { presidente: nuevo, vicepresidente: vice, anterior, cambia }, dia: rt.today, causa });
      },
    },
    {
      // Ley 20.972 art. 4: the Assembly's choice takes office and leaves the seat or the province.
      op: 'designar_presidente',
      esquema: () => z.object({ op: z.literal('designar_presidente'), personaje: z.string(), votos: z.number().int(), presentes: z.number().int() }).strict(),
      verificar(e, rt) {
        if (!rt.state.nucleo.actores[e.personaje as string]) throw new EffectError(`designar_presidente: actor inexistente "${String(e.personaje)}"`);
      },
      aplicar(e, causa, rt) {
        const nuevo = e.personaje as string;
        const interino = titularDeRol(rt.state, 'presidente');
        const roles = rolesDe(rt.state, nuevo);
        const deja = roles.filter((r) => ESCANO.test(r) || r.startsWith('gobernador:') || r === 'presidente_provisional_senado' || r === 'presidente_diputados');
        const efectos: Effect[] = [];
        if (interino && interino !== nuevo) efectos.push({ op: 'roles', actor: interino, quitar: ['presidente'] });
        efectos.push(
          { op: 'roles', actor: nuevo, agregar: roles.includes('presidente') ? [] : ['presidente'], quitar: deja },
          { op: 'hecho', tipo: 'presidente_designado', etiquetas: ['asamblea'], actores: [nuevo], datos: { votos: e.votos, presentes: e.presentes }, importancia: 5 },
        );
        if (deja.some((r) => ESCANO.test(r))) efectos.push({ op: 'senal', nombre: 'ejecutivo.dejoLaBanca', datos: { personaje: nuevo } });
        const provincia = deja.find((r) => r.startsWith('gobernador:'))?.slice('gobernador:'.length);
        if (provincia) efectos.push({ op: 'senal', nombre: 'ejecutivo.dejoLaGobernacion', datos: { personaje: nuevo, provincia } });
        applyEffects(rt, efectos, causa, 'ejecutivo');
        ej(rt.state).presidenciaInterina = false;
        rt.bus.emit({ nombre: 'ejecutivo.acefalia', datos: { saliente: interino, sucesor: nuevo, por: 'asamblea', interino: false, asambleaLegislativa: false }, dia: rt.today, causa });
      },
    },
    {
      op: 'modificar_ministerios',
      esquema: () =>
        z.object({ op: z.literal('modificar_ministerios'), operacion: z.enum(['crear', 'suprimir']), id: z.string(), nombre: z.string() }).strict(),
      verificar(e, rt) {
        const existe = !!ej(rt.state).ministerios[e.id as string];
        if (e.operacion === 'crear' && existe) throw new EffectError(`modificar_ministerios: ya existe "${String(e.id)}"`);
        if (e.operacion === 'suprimir' && !existe) throw new EffectError(`modificar_ministerios: no existe "${String(e.id)}"`);
      },
      aplicar(e, causa, rt) {
        const estado = ej(rt.state);
        const id = e.id as string;
        if (e.operacion === 'crear') {
          estado.ministerios[id] = { id, nombre: e.nombre as string, titular: null };
          return;
        }
        const titular = estado.ministerios[id]!.titular;
        const efectos: Effect[] = [];
        if (titular) {
          if (rolesDe(rt.state, titular).includes(cargoMinistro(id))) efectos.push({ op: 'roles', actor: titular, quitar: [cargoMinistro(id)] });
          const pres = presidenteActual(rt.state);
          if (pres && per(rt.state)[titular]) efectos.push({ op: 'relacion', de: titular, hacia: pres, valor: -25, texto: 'Le suprimieron el ministerio', dias: 365 });
        }
        delete estado.ministerios[id];
        applyEffects(rt, efectos, causa, 'ejecutivo');
      },
    },
  ],

  estadoInicial({ escenario }) {
    const datos = escenario.datos.ejecutivo as DatosEjecutivo | undefined;
    const vacio: EstadoEjecutivo = {
      jefatura: { id: 'jefatura', nombre: 'Jefatura de Gabinete de Ministros', titular: null },
      ministerios: {},
      agenda: { semanal: 5, disponibles: 5 },
      normas: [],
      contador: {},
      presidenciaInterina: false,
      gobernabilidad: { total: 0, legislativo: 0, territorial: 0, gabinete: 0, fiscal: 0, social: 0 },
    };
    if (!datos) return vacio;
    const personajes = new Map(((escenario.datos.actores as DatosActores | undefined)?.personajes ?? []).map((p) => [p.id, p]));
    const exigir = (titular: string | null, cargo: string): void => {
      if (titular && !personajes.get(titular)?.cargos.includes(cargo)) throw new Error(`ejecutivo.yaml: "${titular}" debe ser un personaje con el cargo ${cargo}`);
    };
    exigir(datos.jefatura_de_gabinete.titular, CARGO_JGM);
    const ministerios: Record<string, Ministerio> = {};
    for (const m of datos.ministerios) {
      exigir(m.titular, cargoMinistro(m.id));
      ministerios[m.id] = { id: m.id, nombre: m.nombre, titular: m.titular };
    }
    return {
      ...vacio,
      jefatura: { id: 'jefatura', nombre: datos.jefatura_de_gabinete.nombre, titular: datos.jefatura_de_gabinete.titular },
      ministerios,
      agenda: { semanal: datos.agenda_semanal, disponibles: datos.agenda_semanal },
    };
  },

  suscripciones: {
    'congreso.leyPromulgada': alPromulgarse(MEDIDAS_LEY_CONVENIO),
    /**
     * Both chambers rejected a decree (Ley 26.122 art. 24; CN art. 75 incs. 29 and 31): it is repealed,
     * leaving the rights acquired while in force untouched: from that day on the measure is undone, if it can be.
     */
    'congreso.decretoRechazado': (s, ctx) => {
      const d = s.datos as { norma: string; medida: string };
      const norma = ej(ctx.estado).normas.find((n) => n.id === d.norma);
      if (!norma || (!norma.vigente && !norma.suspendida)) return;
      const causa: Cause = { tipo: 'senal', id: 'congreso.decretoRechazado', ...(s.causa ? { origen: s.causa } : {}) };
      const efectos: Effect[] = [
        { op: 'hecho', tipo: 'decreto_derogado', etiquetas: [norma.id, norma.medida], actores: [norma.firmante], datos: { norma: norma.id, titulo: norma.titulo }, importancia: 4 },
        // 5C2 (D-044): Congress repealing a decree is an institutional rebuke that costs legitimacy (⚠ weight to calibrate).
        { op: 'acto_excepcional', tipo: 'decreto_derogado', peso: 3, norma: norma.id },
        { op: 'cambiar_vigencia', norma: norma.id, cambio: 'derogada' },
      ];
      ctx.aplicar(efectos, causa);
    },
    'ejecutivo.vigencia': alCambiarVigencia('ejecutivo'),
    'ejecutivo.dictada': alDictarse,
    // Acefalía (CN art. 88, Ley 20.972): the next in line takes office.
    'ejecutivo.vacancia': (s, ctx) => {
      const d = s.datos as { cargo: 'presidente' | 'vicepresidente'; motivo: string };
      const causa: Cause = { ...CAUSA_ACEFALIA, origen: s.causa ?? { tipo: 'senal', id: 'desconocida' } };
      if (d.cargo === 'vicepresidente') {
        const vice = titularDeRol(ctx.estado, 'vicepresidente');
        if (vice) ctx.aplicar([{ op: 'roles', actor: vice, quitar: ['vicepresidente'] }, { op: 'hecho', tipo: 'vacancia_vicepresidencia', etiquetas: [d.motivo], actores: [vice], importancia: 4 }], causa);
        return;
      }
      const saliente = titularDeRol(ctx.estado, 'presidente');
      const efectos: RolesEffect[] = saliente ? [{ op: 'roles', actor: saliente, quitar: ['presidente'] }] : [];
      for (const rol of LINEA_SUCESORIA) {
        const sucesor = titularDeRol(ctx.estado, rol);
        if (!sucesor || sucesor === saliente) continue;
        const interino = rol !== 'vicepresidente';
        efectos.push({ op: 'roles', actor: sucesor, agregar: ['presidente'], quitar: rol === 'vicepresidente' ? ['vicepresidente'] : [] });
        ctx.aplicar(
          [
            ...efectos,
            { op: 'hecho', tipo: 'acefalia', etiquetas: [d.motivo, rol], actores: [sucesor, ...(saliente ? [saliente] : [])], datos: { interino }, importancia: 5 },
          ],
          causa,
        );
        ej(ctx.estado).presidenciaInterina = interino;
        ctx.emitir('ejecutivo.acefalia', { saliente, sucesor, por: rol, interino, asambleaLegislativa: interino }, causa);
        return;
      }
      ctx.aplicar([...efectos, { op: 'hecho', tipo: 'acefalia_total', etiquetas: [d.motivo], actores: saliente ? [saliente] : [], importancia: 5 }], causa);
      ctx.emitir('ejecutivo.acefalia', { saliente, sucesor: null, por: null, interino: true, asambleaLegislativa: true }, causa);
    },
  },

  procesos: [
    PROCESO_CUMPLIMIENTO,
    {
      id: 'ejecutivo.agenda',
      fase: 'calendario',
      frecuencia: { tipo: 'semanal', dia_semana: 1 },
      ejecutar(ctx) {
        ctx.propio.agenda.disponibles = ctx.propio.agenda.semanal;
      },
    },
    {
      id: 'ejecutivo.gobernabilidad',
      fase: 'cierre',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const prov = ctx.servicio<ServicioProvincias>('provincias');
        ctx.propio.gobernabilidad = calcularGobernabilidad(ctx.estado, ctx.hoy, (id) => prov.get(id).poblacion);
      },
    },
  ],
};

export * from './modelo';
export { ACCIONES_NEGOCIACION } from './negociacion';
export * from './facto';
export { alCambiarVigencia, type CambioVigencia, type Reversion } from './vigencia';
