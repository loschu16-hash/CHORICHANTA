/**
 * Sistema `diplomacia` (Etapa 8B, D-064, D-065): ambassadors with the Senate's
 * agreement, official visits with Congress's leave, disputes with other
 * countries, and where the country stands when the world fights. It moves the
 * relations of the system `exterior`, which adds `aportes` to what each
 * government thinks of ours.
 *
 * Treaties live in tratados.ts (8C); sanctions, summits and credit, in multilateral.ts (8D).
 *
 * Signals: diplomacia.embajador, diplomacia.visita, diplomacia.conflicto, diplomacia.posicion.
 */
import { z } from 'zod';
import type { ActionDef, Encuadre } from '../../core/actions';
import type { Actor } from '../../core/actors';
import { formatISO, parseISO, toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { EffectError, type Effect, type EffectRuntime } from '../../core/effects';
import { poderSupremo } from '../../core/regimen';
import type { GameState } from '../../core/state';
import type { ProcessContext, SignalHandler, SimContext, SystemDef } from '../../core/system';
import type { EstadoActores } from '../actores';
import { condenadoFirme } from '../comun/condena';
import { alPromulgarse, apoyoAlAcuerdo, legislar, motivosParaLegislar, type EstadoCongreso, type MedidaPorLey } from '../congreso';
import { congresoSesionando } from '../constitucion';
import { decretar, type EstadoEjecutivo } from '../ejecutivo';
import { alCambiarVigencia } from '../ejecutivo/vigencia';
import { afinidadExterior, type CatalogoExterior, type DatosMundo, type EstadoExterior } from '../exterior';
import { presidenteActual } from '../provincias/dinamica';
import {
  aporteDeEmbajada, chanceDeAcuerdo, esquemaDiplomacia, factorDeConflicto, POSTURAS, type DatosDiplomacia, type Embajada, type EstadoDiplomacia, type MotivoConflicto, type Postura,
} from './modelo';
import {
  ACCIONES_TRATADOS, alAsumirOtroConTratados, comercioDelDia, comercioPorTratados, esquemaTratados, MEDIDAS_LEY_TRATADOS, mesDeNegociaciones, relacionPorTratados, TIPOS_EFECTO_TRATADOS, tratadosIniciales,
  type DatosTratados,
} from './tratados';
import { ACCIONES_MULTILATERALES, aporteDelRumbo, creditosDeHoy, cumbresDeHoy, esquemaMultilateral, mesDeSanciones, TIPOS_EFECTO_MULTILATERALES, type DatosMultilateral } from './multilateral';

const dip = (estado: GameState) => estado.diplomacia as EstadoDiplomacia;
const ext = (estado: GameState) => (estado.exterior as EstadoExterior).entidades;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const roles = (estado: GameState, id: string) => estado.nucleo.actores[id]?.roles ?? [];
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
type ConContenido = { contenido<T>(t: string): T };
const datosDe = (ctx: ConContenido) => ctx.contenido<DatosDiplomacia>('diplomacia.datos');
const lugar = (ctx: ConContenido, id: string) => ctx.contenido<CatalogoExterior>('exterior.catalogo').entidades.find((e) => e.id === id)?.nombre ?? id;
const motivoDe = (ctx: ConContenido, id: string): MotivoConflicto => datosDe(ctx).conflictos.motivos.find((m) => m.id === id)!;
const CAUSA: Cause = { tipo: 'proceso', id: 'diplomacia.dia' };
const ROL = 'embajador:';
type Ctx = ProcessContext<EstadoDiplomacia>;

const mover = (entidad: string, valor: number): Effect => ({ op: 'sumar', ruta: `exterior.entidades.${entidad}.relacion`, valor });
const acto = (): Encuadre => ({ instrumento: 'acto_politico', materias: ['exterior'] });
const impacto = (evento: string, factor = 1): Effect => ({ op: 'impacto_opinion', evento, factor });

/** −1..1: how a person's ideas sit with who governs there; investors and creditors aside. */
function sintonia(ctx: Pick<SimContext, 'estado'> & ConContenido, entidad: string, persona: string): number {
  const g = ctx.contenido<DatosMundo>('exterior.mundo').gobiernos[entidad]!;
  const suya = ext(ctx.estado)[entidad]!.conduccion.ideologia ?? g.ideologia ?? null;
  return afinidadExterior({ ...g.intereses, negocios: 0 }, suya, per(ctx.estado)[persona]?.ideologia ?? null, 0);
}

// ---------------------------------------------------------------- ambassadors

const CLAVE = 'acuerdo:embajada:';
const DE_CARRERA = 'carrera';
const pliegos = (estado: GameState, destino: string) => Object.values((estado.congreso as EstadoCongreso).proyectos).filter((p) => p.tipo === 'acuerdo' && p.clave.startsWith(`${CLAVE}${destino}:`));

interface ParamsEmbajador { destino: string; personaje: string | null }

const pliego = (ctx: SimContext, p: ParamsEmbajador, autor: string) => {
  const persona = p.personaje ? per(ctx.estado)[p.personaje]! : null;
  return {
    titulo: `Acuerdo para designar a ${persona ? persona.nombre : 'un diplomático de carrera'} en la embajada ante ${lugar(ctx, p.destino)}`,
    clave: `${CLAVE}${p.destino}:${p.personaje ?? DE_CARRERA}`, mayoria: 'simple' as const, orientacion: persona ? { ...persona.ideologia } : {}, autor,
    accion: 'diplomacia.proponer_embajador', materias: ['exterior'],
  };
};

/** Who can be sent: an active character without any other office. */
const disponible = (estado: GameState, id: string) => !!per(estado)[id]?.activo && roles(estado, id).length === 0 && !condenadoFirme(estado, id);

function motivosEmbajador(ctx: SimContext, p: ParamsEmbajador): string[] {
  const { estado } = ctx;
  const k = datosDe(ctx).embajadas;
  const e = dip(estado).embajadas[p.destino];
  if (!e) return [`No hay una embajada argentina en "${p.destino}"`];
  if (p.personaje === null ? e.tipo === 'carrera' : e.personaje === p.personaje) return ['Ya ocupa esa embajada'];
  if (p.personaje !== null && !disponible(estado, p.personaje)) return ['Tiene que ser alguien en actividad y sin otro cargo'];
  const previos = pliegos(estado, p.destino);
  if (previos.some((x) => x.etapa === 'orden_del_dia')) return ['El Senado ya tiene un pliego para esa embajada'];
  if (p.personaje !== null && Object.keys(dip(estado).embajadas).some((d) => pliegos(estado, d).some((x) => x.etapa === 'orden_del_dia' && x.clave.endsWith(`:${p.personaje}`)))) return ['El Senado ya tiene su pliego para otra embajada'];
  const rechazo = previos.filter((x) => x.clave.endsWith(`:${p.personaje ?? DE_CARRERA}`) && x.desechadoEn !== null).at(-1);
  // ⚠ Not a rule: keeps the Senate from voting the same name every month.
  return rechazo && ctx.hoy - rechazo.desechadoEn! < k.dias_para_insistir ? ['El Senado rechazó su pliego hace poco'] : [];
}

/** What a name would add in that embassy, against what is there today. */
function mejora(ctx: SimContext, p: ParamsEmbajador): number {
  const d = datosDe(ctx);
  const valor = (tipo: Embajada['tipo'], personaje: string | null) =>
    aporteDeEmbajada(d, { tipo, personaje, autor: null, desde: 0, enConsulta: false }, personaje ? per(ctx.estado)[personaje]?.rasgos ?? null : null, personaje ? sintonia(ctx, p.destino, personaje) : 0);
  const hoy = dip(ctx.estado).embajadas[p.destino]!;
  return valor(p.personaje ? 'politico' : 'carrera', p.personaje) - valor(hoy.tipo, hoy.personaje);
}

/** Empties an embassy and takes the role from whoever had it. */
const vaciar = (estado: GameState, destino: string): Effect[] => {
  const antes = dip(estado).embajadas[destino]!.personaje;
  return [{ op: 'vaciar_embajada', destino }, ...(antes && roles(estado, antes).includes(ROL + destino) ? [{ op: 'roles' as const, actor: antes, quitar: [ROL + destino] }] : [])];
};

const enviarEmbajador = (estado: GameState, destino: string, personaje: string | null, autor: string): Effect[] => [
  ...vaciar(estado, destino), { op: 'nombrar_embajador', destino, personaje, autor },
  ...(personaje ? [{ op: 'roles' as const, actor: personaje, agregar: [ROL + destino] }] : []),
  { op: 'hecho', tipo: 'embajador_designado', etiquetas: [destino, personaje ? 'politico' : 'carrera'], actores: personaje ? [personaje] : [], importancia: 2 },
];

// ---------------------------------------------------------------- visits

const CLAVE_PERMISO = 'diplomacia.permiso_de_salida';
/** With all the power of the State nobody has to give permission (D-116). */
const conPermiso = (estado: GameState, fecha: Day) => dip(estado).permiso === toYMD(fecha).y || poderSupremo(estado, estado.meta.dia);
const relacionCon = (estado: GameState, id: string) => ext(estado)[id]!.relacion;

function motivosVisita(ctx: Pick<SimContext, 'estado' | 'hoy' | 'contenido'>, entidad: string, fecha: Day): string[] {
  const s = dip(ctx.estado);
  const k = datosDe(ctx).visitas;
  if (!s.embajadas[entidad]) return [`No hay relaciones con "${entidad}" que admitan una visita`];
  if (s.visitas.some((v) => v.entidad === entidad)) return ['Ya hay una visita acordada'];
  if (s.ultimaVisita[entidad] !== undefined && ctx.hoy - s.ultimaVisita[entidad]! < k.espera) return ['Hubo una visita hace menos de un año'];
  if (relacionCon(ctx.estado, entidad) < k.relacion_minima) return [`${ext(ctx.estado)[entidad]!.conduccion.nombre} no quiere esa foto: la relación está demasiado mal`];
  if ((s.conflictos[entidad]?.nivel ?? 0) >= 3) return ['Los embajadores están retirados: primero hay que bajar el conflicto'];
  const falta = fecha - ctx.hoy;
  if (falta < k.anticipacion[0] || falta > k.anticipacion[1]) return [`Las visitas se acuerdan con entre ${k.anticipacion[0]} y ${k.anticipacion[1]} días de anticipación`];
  return s.visitas.some((v) => Math.abs(v.fecha - fecha) < 5) ? ['La agenda de esos días ya está ocupada'] : [];
}
const fechaDe = (iso: string): Day | null => {
  try { return parseISO(iso); } catch { return null; }
};
const conFecha = (iso: string, f: (d: Day) => string[]) => { const d = fechaDe(iso); return d === null ? ['Fecha inválida'] : f(d); };

interface ParamsVisita { destino: string; fecha: string }
const pVisita = z.object({ destino: z.string(), fecha: z.string() }).strict();

/** −1..1: what a photo with that leader does for the President's own ideas. */
const gustoPorVisita = (ctx: SimContext, actor: string, entidad: string) => clamp(sintonia(ctx, entidad, actor), -1, 1);

/** The AI President looks for one trip at a time, and not in a row. */
function destinoPreferido(ctx: SimContext, actor: Actor): { destino: string; gusto: number; prestigio: number } | null {
  const s = dip(ctx.estado);
  const k = datosDe(ctx).visitas;
  if (s.visitas.length > 0 || Object.values(s.ultimaVisita).some((d) => ctx.hoy - d < 60)) return null;
  return Object.keys(s.embajadas)
    .filter((id) => motivosVisita(ctx, id, ctx.hoy + 30).length === 0)
    .map((destino) => ({ destino, gusto: gustoPorVisita(ctx, actor.id, destino), prestigio: k.prestigio[destino] ?? 0.2 }))
    .sort((a, b) => b.gusto + b.prestigio - (a.gusto + a.prestigio) || a.destino.localeCompare(b.destino))[0] ?? null;
}
const leyPermiso = (anio: number) => ({ titulo: `Permiso para que el presidente salga del país en ${anio}`, clave: `${CLAVE_PERMISO}:${anio}`, materias: ['exterior'], orientacion: 'permiso_de_salida' });
const ENCUADRE_DNU: Encuadre = { instrumento: 'dnu', materias: ['exterior'] };

// ---------------------------------------------------------------- disputes

/** What each answer does, whoever gives it. */
function efectosDePostura(ctx: Pick<SimContext, 'estado'> & ConContenido, entidad: string, postura: Postura, autor: string): Effect[] {
  const k = datosDe(ctx).conflictos;
  const c = dip(ctx.estado).conflictos[entidad]!;
  const soberania = motivoDe(ctx, c.motivo).soberania;
  const comun: Effect[] = [
    { op: 'responder_conflicto', entidad, postura },
    { op: 'hecho', tipo: 'respuesta_diplomatica', etiquetas: [entidad, c.motivo, postura], actores: [autor], importancia: 2 },
  ];
  if (postura === 'negociar') return comun;
  const firme: Effect[] = [impacto('firmeza_exterior', soberania ? 1.5 : 0.7)];
  return [...comun, mover(entidad, k[postura].relacion), ...(postura === 'ceder' ? [impacto('cedio_ante_otro_pais', soberania ? 2 : 0.7)] : postura === 'ignorar' ? [] : firme)];
}

/** What each answer is worth to a character: their ideas about that country, how they look, and calm. */
function aportesDePostura(ctx: Pick<SimContext, 'estado'> & ConContenido, entidad: string, postura: Postura, actor: string): Record<string, number> {
  const cerca = sintonia(ctx, entidad, actor);
  const { soberania } = motivoDe(ctx, dip(ctx.estado).conflictos[entidad]!.motivo);
  switch (postura) {
    case 'ceder': return { ideologia: 0.4 * cerca, imagen: soberania ? -0.8 : -0.3, estabilidad: 0.2 };
    case 'negociar': return { ideologia: 0.3 * cerca, estabilidad: 0.25, imagen: soberania ? -0.15 : 0 };
    case 'protestar': return { ideologia: -0.5 * cerca, imagen: soberania ? 0.6 : 0.3 };
    case 'retirar': return { ideologia: -0.6 * cerca, imagen: soberania ? 0.4 : 0.1, estabilidad: -0.5 };
    case 'ignorar': return { imagen: soberania ? -0.4 : -0.1 };
  }
}

const TEXTO_POSTURA: Record<Postura, string> = {
  ceder: 'Ceder y dar por cerrado el asunto', negociar: 'Mandar a la Cancillería a negociar', protestar: 'Presentar una protesta formal', retirar: 'Llamar a consultas al embajador', ignorar: 'No decir nada',
};

function abrirConflicto(ctx: Pick<SimContext, 'estado' | 'hoy' | 'contenido' | 'aplicar' | 'emitir'>, entidad: string, motivo: MotivoConflicto, causa: Cause, nivel: 1 | 2 = 1): void {
  const s = dip(ctx.estado);
  if (!s.embajadas[entidad] || s.conflictos[entidad]) return;
  ctx.aplicar(
    [{ op: 'abrir_conflicto', entidad, motivo: motivo.id, nivel }, { op: 'hecho', tipo: 'conflicto_diplomatico', etiquetas: [entidad, motivo.id], datos: { texto: motivo.texto }, importancia: 3 }],
    causa,
  );
  const pres = presidenteActual(ctx.estado);
  if (pres) {
    ctx.aplicar(
      [{
        op: 'decision', actor: pres, tipo: `conflicto:${entidad}`, titulo: `Conflicto con ${lugar(ctx, entidad)}: ${motivo.texto}`,
        // An empty embassy has nobody to call back.
        opciones: POSTURAS.filter((x) => x !== 'retirar' || s.embajadas[entidad]!.tipo !== 'vacante').map((x) => ({ id: x, texto: TEXTO_POSTURA[x], efectos: efectosDePostura(ctx, entidad, x, pres), aportes: aportesDePostura(ctx, entidad, x, pres) })),
        vence_en_dias: datosDe(ctx).conflictos.respuesta_dias, por_defecto: 'ignorar',
      }],
      causa,
    );
  }
  ctx.emitir('diplomacia.conflicto', { entidad, lugar: lugar(ctx, entidad), texto: motivo.texto, evento: 'empieza', nivel }, causa);
}

/** Month by month, each open dispute is settled, dies down or gets worse. */
function mesDeConflictos(ctx: Ctx): void {
  const d = datosDe(ctx);
  const k = d.conflictos;
  const rng = ctx.rngPropio;
  const s = ctx.propio;
  const canciller = titular(ctx.estado, 'ministro:relaciones_exteriores');
  const competencia = canciller ? per(ctx.estado)[canciller]?.rasgos.competencia ?? null : null;
  for (const [entidad, c] of Object.entries(s.conflictos)) {
    const negocia = c.postura === 'negociar';
    const cierra = rng.chance(negocia ? chanceDeAcuerdo(d, competencia, relacionCon(ctx.estado, entidad)) : k.apagarse);
    if (cierra) {
      ctx.aplicar([{ op: 'cerrar_conflicto', entidad, fin: negocia ? 'acuerdo' : 'olvido' }, ...(negocia ? [mover(entidad, 2)] : [])], CAUSA);
    } else if (!negocia && c.nivel < 3 && rng.chance(k.escalar)) {
      ctx.aplicar([{ op: 'escalar_conflicto', entidad }, ...(c.nivel === 2 ? [mover(entidad, k.retiro_ajeno.relacion)] : [])], CAUSA);
    }
  }
  for (const m of k.motivos) {
    for (const entidad of m.paises) {
      if (rng.chance((m.anual / 12) * factorDeConflicto(d, relacionCon(ctx.estado, entidad)))) abrirConflicto(ctx, entidad, m, CAUSA);
    }
  }
}

// ---------------------------------------------------------------- actions

export const MEDIDAS_LEY_DIPLOMACIA: Record<string, MedidaPorLey> = { [CLAVE_PERMISO]: (_ctx, p: { anio: number }) => [{ op: 'permitir_salida', anio: p.anio }] };

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'diplomacia.proponer_embajador',
    sistema: 'diplomacia',
    nombre: 'Proponer un embajador',
    descripcion:
      'El pliego va al Senado, que da el acuerdo por mayoría (CN art. 99 inc. 7). Un diplomático de carrera es una apuesta segura; un dirigente sin cargo puede rendir mucho más o ser un papelón, y se va cuando termina el presidente que lo nombró (Ley 20.957 art. 5).',
    roles: ['presidente'],
    etiquetas: ['exterior'],
    parametros: z.object({ destino: z.string(), personaje: z.string().nullable().default(null) }).strict(),
    disponible: (ctx, _a, p: ParamsEmbajador) => motivosEmbajador(ctx, p),
    encuadre: acto,
    ejecutar: (ctx, actor, p: ParamsEmbajador) => poderSupremo(ctx.estado, ctx.hoy) ? [
      // No Senate to ask: the ambassador is named the same day (D-116).
      ...enviarEmbajador(ctx.estado, p.destino, p.personaje, actor.id),
      { op: 'senal', nombre: 'diplomacia.embajador', datos: { destino: p.destino, lugar: lugar(ctx, p.destino), personaje: p.personaje } },
    ] : [{ op: 'abrir_acuerdo', ...pliego(ctx, p, actor.id), en_dias: datosDe(ctx).embajadas.dias_publicacion }],
    ia: {
      candidatos(ctx, actor) {
        if (!actor.roles.includes('presidente')) return [];
        const libres = Object.keys(per(ctx.estado)).filter((id) => disponible(ctx.estado, id));
        return Object.entries(dip(ctx.estado).embajadas)
          .filter(([, e]) => e.tipo === 'vacante')
          .flatMap(([destino]) => [null, ...libres].map((personaje) => ({ destino, personaje })))
          .filter((p) => motivosEmbajador(ctx, p).length === 0 && mejora(ctx, p) > 0 && apoyoAlAcuerdo(ctx, pliego(ctx, p, actor.id)) >= 0.5)
          .map((p) => ({ params: p, aportes: { estabilidad: clamp(0.25 + mejora(ctx, p) / 30, 0, 0.8), imagen: 0.1, ideologia: p.personaje ? 0.2 * sintonia(ctx, p.destino, actor.id) : 0 } }));
      },
    },
  },
  {
    id: CLAVE_PERMISO,
    sistema: 'diplomacia',
    nombre: 'Conseguir el permiso para salir del país',
    descripcion: 'El presidente necesita permiso del Congreso para ausentarse (CN art. 99 inc. 18). Suele ser una ley por año; si no sale, se hizo por DNU, y es discutible mientras el Congreso sesiona.',
    roles: ['presidente'],
    etiquetas: ['exterior', 'congreso'],
    parametros: z.object({ instrumento: z.enum(['ley', 'dnu']).default('ley') }).strict(),
    disponible(ctx, actor, p: { instrumento: 'ley' | 'dnu' }) {
      const { y } = toYMD(ctx.hoy);
      if (conPermiso(ctx.estado, ctx.hoy)) return [`Ya tiene permiso para ${y}`];
      return p.instrumento === 'ley' ? motivosParaLegislar(ctx, leyPermiso(y), y, actor) : [];
    },
    encuadre: (_c, _a, p: { instrumento: 'ley' | 'dnu' }) => (p.instrumento === 'ley' ? { instrumento: 'ley', materias: ['exterior'] } : ENCUADRE_DNU),
    ejecutar(ctx, actor, p: { instrumento: 'ley' | 'dnu' }) {
      const anio = toYMD(ctx.hoy).y;
      if (p.instrumento === 'ley') return legislar(ctx, actor, CLAVE_PERMISO, { anio }, leyPermiso(anio));
      return decretar(ctx, actor, CLAVE_PERMISO, p, ENCUADRE_DNU, {
        tipo: 'dnu', resumen: `Autoriza al presidente a salir del país en ${anio}`,
        reversion: { deshacer: [{ op: 'permitir_salida', anio: null }], rehacer: [{ op: 'permitir_salida', anio }], si: { ruta: 'diplomacia.permiso', aplicada: anio, anterior: anio - 1 } },
        politica: (norma) => [{ op: 'permitir_salida', anio }, { op: 'acto_excepcional', tipo: 'dnu', peso: 0.5, norma }],
      });
    },
    ia: {
      candidatos(ctx, actor) {
        if (!actor.roles.includes('presidente') || conPermiso(ctx.estado, ctx.hoy) || !destinoPreferido(ctx, actor)) return [];
        const { y } = toYMD(ctx.hoy);
        if (Object.values((ctx.estado.congreso as EstadoCongreso).proyectos).some((x) => x.clave === `${CLAVE_PERMISO}:${y}`)) return [];
        // It was already decreed this year and did not work (a signature was missing, a court or Congress took it down): insisting changes nothing (11D).
        if ((ctx.estado.ejecutivo as EstadoEjecutivo).normas.some((n) => n.medida === CLAVE_PERMISO && n.anio === y)) return [];
        // Without Congress in session, the decree is out of the question's reach; otherwise they ask, as the Constitution says.
        return [{ params: { instrumento: congresoSesionando(ctx) ? ('ley' as const) : ('dnu' as const) }, aportes: { imagen: 0.2, estabilidad: 0.3 } }];
      },
    },
  },
  {
    id: 'diplomacia.visitar',
    sistema: 'diplomacia',
    nombre: 'Viajar en visita oficial',
    descripcion: 'Mejora la relación, más si hay sintonía, y baja un conflicto abierto. Sin permiso del Congreso, salir del país durante las sesiones es inconstitucional (CN art. 99 inc. 18).',
    roles: ['presidente'],
    etiquetas: ['exterior'],
    parametros: pVisita,
    disponible: (ctx, _a, p: ParamsVisita) => conFecha(p.fecha, (f) => motivosVisita(ctx, p.destino, f)),
    encuadre: (ctx, _a, p: ParamsVisita) => ({ ...acto(), facultad: 'salida_del_pais', datos: { permiso: conPermiso(ctx.estado, fechaDe(p.fecha) ?? ctx.hoy) } }),
    ejecutar: (ctx, actor, p: ParamsVisita) => [
      { op: 'acordar_visita', entidad: p.destino, aca: false, fecha: parseISO(p.fecha), autor: actor.id },
      { op: 'hecho', tipo: 'visita_acordada', etiquetas: [p.destino], actores: [actor.id], datos: { fecha: p.fecha, permiso: conPermiso(ctx.estado, parseISO(p.fecha)) }, importancia: 1 },
    ],
    ia: {
      candidatos(ctx, actor) {
        const fecha = ctx.hoy + 30;
        const x = actor.roles.includes('presidente') && conPermiso(ctx.estado, fecha) ? destinoPreferido(ctx, actor) : null;
        return x ? [{ params: { destino: x.destino, fecha: formatISO(fecha) }, aportes: { imagen: 0.1 + 0.3 * x.prestigio, ideologia: 0.3 * x.gusto, estabilidad: 0.1 } }] : [];
      },
    },
  },
  {
    id: 'diplomacia.invitar',
    sistema: 'diplomacia',
    nombre: 'Invitar a un mandatario extranjero',
    descripcion: 'Que vengan rinde menos que ir, pero no hace falta permiso del Congreso. Si la relación está mal, no aceptan.',
    roles: ['presidente'],
    etiquetas: ['exterior'],
    parametros: pVisita,
    disponible: (ctx, _a, p: ParamsVisita) => conFecha(p.fecha, (f) => [...motivosVisita(ctx, p.destino, f), ...(relacionCon(ctx.estado, p.destino) < 0 ? ['Con la relación así, no van a venir'] : [])].slice(0, 1)),
    encuadre: acto,
    ejecutar: (_ctx, actor, p: ParamsVisita) => [{ op: 'acordar_visita', entidad: p.destino, aca: true, fecha: parseISO(p.fecha), autor: actor.id }],
  },
  {
    id: 'diplomacia.responder',
    sistema: 'diplomacia',
    nombre: 'Cambiar la respuesta a un conflicto diplomático',
    descripcion: 'Ceder lo cierra y se paga en imagen; negociar lo arregla de a poco, según el canciller; protestar y retirar al embajador gustan adentro y enojan afuera.',
    roles: ['presidente'],
    etiquetas: ['exterior'],
    parametros: z.object({ pais: z.string(), postura: z.enum(POSTURAS) }).strict(),
    disponible(ctx, actor, p: { pais: string; postura: Postura }) {
      const c = dip(ctx.estado).conflictos[p.pais];
      if (!c) return ['No hay un conflicto abierto con ese país'];
      if (ctx.decisionesDe(actor.id).some((x) => x.tipo === `conflicto:${p.pais}`)) return ['Primero hay que responder a lo que acaba de pasar'];
      if (p.postura === 'ignorar') return ['Para no decir nada no hace falta hacer nada'];
      if (p.postura === 'retirar' && dip(ctx.estado).embajadas[p.pais]!.tipo === 'vacante') return ['No hay un embajador para llamar a consultas'];
      return c.postura === p.postura ? ['Ya es la postura del Gobierno'] : [];
    },
    encuadre: acto,
    ejecutar: (ctx, actor, p: { pais: string; postura: Postura }) => efectosDePostura(ctx, p.pais, p.postura, actor.id),
    ia: {
      // After a while without an answer, or once it got serious, they sit down to talk.
      candidatos: (ctx, actor) =>
        !actor.roles.includes('presidente') ? [] : Object.entries(dip(ctx.estado).conflictos)
          .filter(([, c]) => c.postura !== 'negociar' && (c.nivel >= 2 || ctx.hoy - c.desde > 120))
          .map(([pais, c]) => ({ params: { pais, postura: 'negociar' as const }, aportes: { ...aportesDePostura(ctx, pais, 'negociar', actor.id), estabilidad: 0.2 + 0.15 * c.nivel } })),
    },
  },
];

// ---------------------------------------------------------------- signals

const alVotarElPliego: SignalHandler = (s, ctx) => {
  const d = s.datos as { clave: string; aprobado: boolean; autor: string };
  if (!d.clave.startsWith(CLAVE) || !d.aprobado) return;
  const [destino, quien] = d.clave.slice(CLAVE.length).split(':') as [string, string];
  const personaje = quien === DE_CARRERA ? null : quien;
  const causa: Cause = { tipo: 'senal', id: 'congreso.acuerdo', ...(s.causa ? { origen: s.causa } : {}) };
  if (personaje && !disponible(ctx.estado, personaje)) {
    // They took another job while the Senate made up its mind.
    ctx.aplicar([{ op: 'hecho', tipo: 'acuerdo_sin_vacante', etiquetas: [destino], actores: [personaje], importancia: 2 }], causa);
    return;
  }
  ctx.aplicar(
    enviarEmbajador(ctx.estado, destino, personaje, d.autor),
    causa,
  );
  ctx.emitir('diplomacia.embajador', { destino, lugar: lugar(ctx, destino), personaje }, causa);
};

/** Ley 20.957 art. 5: those who are not career diplomats leave with the President who sent them. Trips are off too. */
const alAsumirOtro: SignalHandler = (s, ctx) => {
  if (!(s.datos as { cambia: boolean }).cambia) return;
  const causa: Cause = { tipo: 'senal', id: 'ejecutivo.asuncion', ...(s.causa ? { origen: s.causa } : {}) };
  const { embajadas, visitas } = dip(ctx.estado);
  ctx.aplicar(
    [...Object.entries(embajadas).filter(([, e]) => e.tipo === 'politico').flatMap(([destino]) => vaciar(ctx.estado, destino)), ...visitas.map((v) => ({ op: 'terminar_visita', entidad: v.entidad, hecha: false }))],
    causa,
  );
};

const alEstallarUnaCrisis: SignalHandler = (s, ctx) => {
  const d = s.datos as { id: string; accion: string };
  const x = datosDe(ctx).posiciones[d.id];
  const pres = presidenteActual(ctx.estado);
  if (d.accion !== 'inicia' || !x || !pres) return;
  const rumbo = (per(ctx.estado)[pres]?.ideologia.internacional ?? 0) / 100;
  ctx.aplicar(
    [{
      op: 'decision', actor: pres, tipo: `posicion:${d.id}`, titulo: x.titulo,
      opciones: x.opciones.map((o) => ({
        id: o.id, texto: o.texto,
        efectos: [
          ...Object.entries(o.relaciones).map(([id, v]) => mover(id, v)),
          { op: 'hecho', tipo: 'posicion_internacional', etiquetas: [d.id, o.id], actores: [pres], datos: { texto: o.texto }, importancia: 3 },
          { op: 'senal', nombre: 'diplomacia.posicion', datos: { crisis: d.id, opcion: o.id, texto: o.texto, rumbo: o.rumbo } },
        ],
        // Who has no strong ideas about the world prefers not to fight with anyone.
        aportes: { ideologia: aporteDelRumbo(rumbo, o.rumbo), estabilidad: o.rumbo === 0 ? 0.3 : 0 },
      })),
      vence_en_dias: 15, por_defecto: x.opciones.find((o) => o.rumbo === 0)?.id ?? x.opciones[0]!.id,
    }],
    { tipo: 'senal', id: 'exterior.crisis', ...(s.causa ? { origen: s.causa } : {}) },
  );
};

const alExpropiar: SignalHandler = (s, ctx) => {
  const { pais } = s.datos as { pais: string | null };
  if (pais) abrirConflicto(ctx, pais, motivoDe(ctx, 'expropiacion'), { tipo: 'senal', id: 'sectores.expropiacion', ...(s.causa ? { origen: s.causa } : {}) }, 2);
};

// ---------------------------------------------------------------- daily life

function visitasDeHoy(ctx: Ctx): void {
  const k = datosDe(ctx).visitas;
  for (const v of ctx.propio.visitas.filter((x) => x.fecha <= ctx.hoy)) {
    const c = ctx.propio.conflictos[v.entidad];
    const base = { entidad: v.entidad, lugar: lugar(ctx, v.entidad), nombre: ext(ctx.estado)[v.entidad]!.conduccion.nombre, aca: v.aca };
    if (relacionCon(ctx.estado, v.entidad) < k.relacion_minima || c?.nivel === 3) {
      ctx.aplicar([{ op: 'terminar_visita', entidad: v.entidad, hecha: false }, { op: 'hecho', tipo: 'visita_cancelada', etiquetas: [v.entidad], importancia: 3 }], CAUSA);
      ctx.emitir('diplomacia.visita', { ...base, hecha: false }, CAUSA);
      continue;
    }
    const puntos = (k.base + k.afinidad * sintonia(ctx, v.entidad, v.autor)) * (v.aca ? k.recibir : 1);
    ctx.aplicar(
      [
        { op: 'terminar_visita', entidad: v.entidad, hecha: true, rebaja: k.descuento_conflicto }, mover(v.entidad, puntos), impacto('visita_oficial', k.prestigio[v.entidad] ?? 0.2),
        { op: 'hecho', tipo: 'visita_oficial', etiquetas: [v.entidad, v.aca ? 'recibida' : 'viaje'], actores: [v.autor], importancia: 2 },
      ],
      CAUSA,
    );
    ctx.emitir('diplomacia.visita', { ...base, hecha: true }, CAUSA);
  }
}

/** A friendly government proposes a visit of its own. */
function iniciativasAjenas(ctx: Ctx): void {
  const k = datosDe(ctx).visitas;
  const pres = presidenteActual(ctx.estado);
  const fecha = ctx.hoy + 45;
  for (const entidad of Object.keys(ctx.propio.embajadas)) {
    if (k.no_proponen.includes(entidad) || !ctx.rngPropio.chance((k.iniciativa_mensual * Math.max(0, relacionCon(ctx.estado, entidad))) / 100) || !pres || motivosVisita(ctx, entidad, fecha).length > 0) continue;
    if (ctx.decisionesDe(pres).some((x) => x.tipo.startsWith('invitacion:'))) continue;
    ctx.aplicar(
      [{
        op: 'decision', actor: pres, tipo: `invitacion:${entidad}`, titulo: `${ext(ctx.estado)[entidad]!.conduccion.nombre} (${lugar(ctx, entidad)}) propone venir en visita oficial`,
        opciones: [
          { id: 'recibir', texto: 'Recibir la visita', efectos: [{ op: 'acordar_visita', entidad, aca: true, fecha, autor: pres }], aportes: { imagen: 0.3, ideologia: 0.4 * sintonia(ctx, entidad, pres), estabilidad: 0.1 } },
          { id: 'postergar', texto: 'Decir que la agenda está complicada', efectos: [mover(entidad, -2)], aportes: {} },
        ],
        vence_en_dias: 10, por_defecto: 'postergar',
      }],
      CAUSA,
    );
  }
}

function embajadoresQueSeVan(ctx: Ctx): void {
  for (const [destino, e] of Object.entries(ctx.propio.embajadas)) {
    if (!e.personaje) continue;
    const suyos = roles(ctx.estado, e.personaje);
    if (per(ctx.estado)[e.personaje]?.activo && suyos.length === 1 && suyos[0] === ROL + destino && !condenadoFirme(ctx.estado, e.personaje)) continue;
    ctx.aplicar(vaciar(ctx.estado, destino), CAUSA);
  }
}

function calcularAportes(ctx: Pick<SimContext, 'estado'> & ConContenido): void {
  const d = datosDe(ctx);
  const t = ctx.contenido<DatosTratados>('diplomacia.tratados');
  const s = dip(ctx.estado);
  for (const [id, e] of Object.entries(s.embajadas)) {
    s.aportes[id] = aporteDeEmbajada(d, e, e.personaje ? per(ctx.estado)[e.personaje]?.rasgos ?? null : null, e.personaje ? sintonia(ctx, id, e.personaje) : 0) + d.embajadas.aportes.conflicto * (s.conflictos[id]?.nivel ?? 0) + relacionPorTratados(t, s.tratados, id);
  }
}

function cerrar(rt: EffectRuntime, entidad: string, fin: string, causa: Cause): void {
  const s = dip(rt.state);
  const { motivo, nivel } = s.conflictos[entidad]!;
  delete s.conflictos[entidad];
  s.embajadas[entidad]!.enConsulta = false;
  rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'conflicto_diplomatico_cerrado', etiquetas: [entidad, motivo, fin], actores: [], importancia: 2, causa });
  rt.bus.emit({ nombre: 'diplomacia.conflicto', datos: { entidad, evento: 'termina', nivel, motivo, fin }, dia: rt.today, causa });
}

// ---------------------------------------------------------------- system

export const sistemaDiplomacia: SystemDef<EstadoDiplomacia> = {
  id: 'diplomacia',
  version: 3,
  migraciones: {
    // Etapa 8D: nobody sanctions anybody yet.
    2: (viejo) => ({ ...(viejo as object), sanciones: {}, medidas: {}, creditos: [], ultimoCredito: {} }),
    // Etapa 8C: the treaties are filled in on the first day played.
    1: (viejo) => ({ ...(viejo as object), tratados: {}, comercio: { exportaciones: {}, importaciones: 1 } }),
  },
  dependeDe: ['exterior', 'congreso', 'ejecutivo', 'actores', 'provincias', 'constitucion', 'sectores', 'sociedad'],
  contenido: [{ tipo: 'diplomacia.datos', archivo: 'diplomacia/diplomacia.yaml', esquema: esquemaDiplomacia }, { tipo: 'diplomacia.tratados', archivo: 'diplomacia/tratados.yaml', esquema: esquemaTratados }, { tipo: 'diplomacia.multilateral', archivo: 'diplomacia/multilateral.yaml', esquema: esquemaMultilateral }],
  acciones: [...ACCIONES, ...ACCIONES_TRATADOS, ...ACCIONES_MULTILATERALES],
  suscripciones: {
    'congreso.acuerdo': alVotarElPliego,
    'congreso.leyPromulgada': alPromulgarse({ ...MEDIDAS_LEY_DIPLOMACIA, ...MEDIDAS_LEY_TRATADOS }),
    'ejecutivo.asuncion': (s, ctx) => { alAsumirOtro(s, ctx); alAsumirOtroConTratados(s, ctx); },
    'ejecutivo.vigencia': alCambiarVigencia('diplomacia'),
    'exterior.crisis': alEstallarUnaCrisis,
    'sectores.expropiacion': alExpropiar,
  },
  tiposEfecto: [
    ...TIPOS_EFECTO_TRATADOS,
    ...TIPOS_EFECTO_MULTILATERALES,
    {
      op: 'nombrar_embajador',
      esquema: () => z.object({ op: z.literal('nombrar_embajador'), destino: z.string(), personaje: z.string().nullable(), autor: z.string() }).strict(),
      verificar(e, rt) {
        if (!dip(rt.state).embajadas[e.destino as string]) throw new EffectError(`nombrar_embajador: no hay embajada en "${String(e.destino)}"`);
        if (e.personaje && !disponible(rt.state, e.personaje as string)) throw new EffectError('nombrar_embajador: tiene otro cargo');
      },
      aplicar(e, _causa, rt) {
        const personaje = e.personaje as string | null;
        dip(rt.state).embajadas[e.destino as string] = { tipo: personaje ? 'politico' : 'carrera', personaje, autor: e.autor as string, desde: rt.today, enConsulta: false };
      },
    },
    {
      op: 'vaciar_embajada',
      esquema: () => z.object({ op: z.literal('vaciar_embajada'), destino: z.string() }).strict(),
      verificar(e, rt) {
        if (!dip(rt.state).embajadas[e.destino as string]) throw new EffectError(`vaciar_embajada: no hay embajada en "${String(e.destino)}"`);
      },
      aplicar(e, _causa, rt) {
        dip(rt.state).embajadas[e.destino as string] = { tipo: 'vacante', personaje: null, autor: null, desde: rt.today, enConsulta: false };
      },
    },
    {
      op: 'permitir_salida',
      esquema: () => z.object({ op: z.literal('permitir_salida'), anio: z.number().int().nullable() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        dip(rt.state).permiso = e.anio as number | null;
      },
    },
    {
      op: 'acordar_visita',
      esquema: () => z.object({ op: z.literal('acordar_visita'), entidad: z.string(), aca: z.boolean(), fecha: z.number().int(), autor: z.string() }).strict(),
      verificar(e, rt) {
        const s = dip(rt.state);
        if (!s.embajadas[e.entidad as string]) throw new EffectError(`acordar_visita: destino inexistente "${String(e.entidad)}"`);
        if (s.visitas.some((v) => v.entidad === e.entidad)) throw new EffectError('acordar_visita: ya hay una visita acordada');
      },
      aplicar(e, _causa, rt) {
        dip(rt.state).visitas.push({ entidad: e.entidad as string, aca: e.aca as boolean, fecha: e.fecha as Day, autor: e.autor as string });
      },
    },
    {
      // Held or not, it leaves the agenda. Meeting face to face also takes heat off an open dispute.
      op: 'terminar_visita',
      esquema: () => z.object({ op: z.literal('terminar_visita'), entidad: z.string(), hecha: z.boolean(), rebaja: z.number().int().min(0).default(0) }).strict(),
      verificar() {},
      aplicar(e, causa, rt) {
        const s = dip(rt.state);
        const id = e.entidad as string;
        s.visitas = s.visitas.filter((v) => v.entidad !== id);
        if (!e.hecha) return;
        const rebaja = e.rebaja as number;
        s.ultimaVisita[id] = rt.today;
        const c = s.conflictos[id];
        if (c && c.nivel <= rebaja) cerrar(rt, id, 'acuerdo', causa);
        else if (c) c.nivel = (c.nivel - rebaja) as 1 | 2;
      },
    },
    {
      op: 'abrir_conflicto',
      esquema: () => z.object({ op: z.literal('abrir_conflicto'), entidad: z.string(), motivo: z.string(), nivel: z.number().int().min(1).max(3) }).strict(),
      verificar(e, rt) {
        if (dip(rt.state).conflictos[e.entidad as string]) throw new EffectError('abrir_conflicto: ya hay uno abierto con ese país');
      },
      aplicar(e, _causa, rt) {
        dip(rt.state).conflictos[e.entidad as string] = { motivo: e.motivo as string, desde: rt.today, nivel: e.nivel as 1 | 2 | 3, postura: null };
      },
    },
    {
      op: 'responder_conflicto',
      esquema: () => z.object({ op: z.literal('responder_conflicto'), entidad: z.string(), postura: z.enum(POSTURAS) }).strict(),
      verificar(e, rt) {
        if (!dip(rt.state).conflictos[e.entidad as string]) throw new EffectError('responder_conflicto: ya no hay conflicto');
      },
      aplicar(e, causa, rt) {
        const s = dip(rt.state);
        const id = e.entidad as string;
        const embajada = s.embajadas[id]!;
        s.conflictos[id]!.postura = e.postura as Postura;
        embajada.enConsulta = e.postura === 'retirar' && embajada.tipo !== 'vacante';
        if (e.postura === 'ceder') cerrar(rt, id, 'cesion', causa);
      },
    },
    {
      op: 'escalar_conflicto',
      esquema: () => z.object({ op: z.literal('escalar_conflicto'), entidad: z.string() }).strict(),
      verificar(e, rt) {
        if ((dip(rt.state).conflictos[e.entidad as string]?.nivel ?? 3) >= 3) throw new EffectError('escalar_conflicto: no puede empeorar');
      },
      aplicar(e, causa, rt) {
        const c = dip(rt.state).conflictos[e.entidad as string]!;
        c.nivel = (c.nivel + 1) as 2 | 3;
        rt.bus.emit({ nombre: 'diplomacia.conflicto', datos: { entidad: e.entidad, evento: 'escala', nivel: c.nivel, motivo: c.motivo }, dia: rt.today, causa });
      },
    },
    {
      op: 'cerrar_conflicto',
      esquema: () => z.object({ op: z.literal('cerrar_conflicto'), entidad: z.string(), fin: z.enum(['acuerdo', 'olvido', 'cesion']) }).strict(),
      verificar(e, rt) {
        if (!dip(rt.state).conflictos[e.entidad as string]) throw new EffectError('cerrar_conflicto: no hay conflicto');
      },
      aplicar: (e, causa, rt) => cerrar(rt, e.entidad as string, e.fin as string, causa),
    },
  ],

  estadoInicial({ contenido, fechaInicio }) {
    const d = contenido['diplomacia.datos'] as DatosDiplomacia;
    const catalogo = new Set((contenido['exterior.catalogo'] as CatalogoExterior).entidades.map((e) => e.id));
    const { destinos, vacantes, aportes } = d.embajadas;
    const citados = [...destinos, ...Object.keys(d.visitas.prestigio), ...d.visitas.no_proponen, ...d.conflictos.motivos.flatMap((m) => m.paises), ...Object.values(d.posiciones).flatMap((p) => p.opciones.flatMap((o) => Object.keys(o.relaciones)))];
    for (const id of citados) if (!catalogo.has(id)) throw new Error(`diplomacia.yaml: entidad inexistente "${id}"`);
    for (const id of [...vacantes, ...d.conflictos.motivos.flatMap((m) => m.paises)]) if (!destinos.includes(id)) throw new Error(`diplomacia.yaml: "${id}" no tiene embajada`);
    for (const id of Object.keys(d.posiciones)) if (!(contenido['exterior.mundo'] as DatosMundo).crisis.some((c) => c.id === id)) throw new Error(`diplomacia.yaml: crisis inexistente "${id}"`);
    const t = contenido['diplomacia.tratados'] as DatosTratados;
    for (const id of [...Object.keys(t.ruptura_mercosur), ...t.tratados.flatMap((x) => [...x.con, ...Object.keys(x.exportaciones), ...Object.keys(x.enoja)])]) if (!catalogo.has(id)) throw new Error(`tratados.yaml: entidad inexistente "${id}"`);
    const m = contenido['diplomacia.multilateral'] as DatosMultilateral;
    for (const id of [...m.sanciones.paises, ...Object.keys(m.sanciones.confianza), ...m.credito.organismos, ...m.cumbres.flatMap((c) => c.opciones.flatMap((o) => Object.keys(o.relaciones)))]) if (!catalogo.has(id)) throw new Error(`multilateral.yaml: entidad inexistente "${id}"`);
    const tratados = tratadosIniciales(t, fechaInicio);
    return {
      tratados, comercio: comercioPorTratados(t, tratados, fechaInicio, fechaInicio),
      embajadas: Object.fromEntries(destinos.map((id) => [id, { tipo: vacantes.includes(id) ? 'vacante' : 'carrera', personaje: null, autor: null, desde: fechaInicio, enConsulta: false }])),
      conflictos: {}, visitas: [], ultimaVisita: {}, permiso: null, sanciones: {}, medidas: {}, creditos: [], ultimoCredito: {},
      aportes: Object.fromEntries(destinos.map((id) => [id, (vacantes.includes(id) ? aportes.vacante : aportes.carrera) + relacionPorTratados(t, tratados, id)])),
    };
  },

  procesos: [
    {
      id: 'diplomacia.dia',
      fase: 'instituciones',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        comercioDelDia(ctx);
        embajadoresQueSeVan(ctx);
        visitasDeHoy(ctx);
        creditosDeHoy(ctx);
        cumbresDeHoy(ctx);
        if (toYMD(ctx.hoy).d === 15) {
          mesDeConflictos(ctx);
          mesDeSanciones(ctx);
          mesDeNegociaciones(ctx);
          iniciativasAjenas(ctx);
        }
        calcularAportes(ctx);
      },
    },
  ],
};

export * from './modelo';
export { aporteDelRumbo, comercioConSanciones, topeDeCredito, type DatosMultilateral, type MedidaPropia } from './multilateral';
export { avanceMensual, comercioPorTratados, relacionPorTratados, vigencia, type DatosTratados, type EstadoTratado, type EtapaTratado, type Tratado } from './tratados';
