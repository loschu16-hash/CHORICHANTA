/**
 * What the player can do, as forms (D-076). The fields come from each action's
 * own schema, how they are asked from `fichas.ts`, and every answer about what
 * can be done, and whether it is legal, from the engine's `preview`.
 */
import { aCalendario, aMotor } from './fechas';
import { facto } from './normas';
import { ACCIONES_SUPREMAS, dictaduraVigente, poderSupremo, requiereCongreso, motivoHistorico } from '@chorichanta/motor';
import type { ActionDef, Simulation } from '@chorichanta/motor';
import type { EstadoCampania } from '@chorichanta/motor';
import { z } from 'zod';
import { contenido, DOLARES, FICHAS, PESOS, VALORES, type Opcion, type Params, type TipoCampo } from './fichas';

export interface Campo {
  id: string;
  nombre: string;
  tipo: TipoCampo;
  opcional: boolean;
  ayuda?: string;
  unidad?: string;
  min?: number;
  max?: number;
  maxLength?: number;
  defecto?: unknown;
  opciones?: Opcion[];
  /** `medidas`: each one with its own fields. */
  medidas?: { accion: string; campos: Campo[] }[];
}
export interface Medida {
  accion: string;
  params: Params;
}
export interface Hallazgo {
  nivel: string;
  motivo: string;
  fuentes: { articulos: string; resumen: string }[];
}
export interface Examen {
  id: string;
  nombre: string;
  descripcion: string;
  campos: Campo[];
  estado: 'incompleta' | 'no_disponible' | 'disponible';
  /** What is missing, or why it cannot be done. */
  motivos: string[];
  legalidad: { /** What it is signed under while there is no Congress (D-111). */ facto: string | null; nivel: string; hallazgos: Hallazgo[] } | null;
  /** It cannot be undone: ask twice. */
  grave: boolean;
}
export interface AccionDelCatalogo {
  id: string;
  nombre: string;
  descripcion: string;
  /** Why it cannot be done today, whatever is chosen; null if it can be tried. */
  motivo: string | null;
}
export type Catalogo = { area: string; acciones: AccionDelCatalogo[] }[];

const AREA_DEL_SISTEMA: Record<string, string> = {
  modos: 'Consejo de transición', palabra: 'Hablarle al país', medios: 'Hablarle al país', encuestas: 'Hablarle al país',
  ejecutivo: 'Casa Rosada', inteligencia: 'Casa Rosada', historia: 'Provincias', partidos: 'Partidos y elecciones', elecciones: 'Partidos y elecciones', provinciales: 'Partidos y elecciones',
  economia: 'Economía', fiscal: 'Economía', sectores: 'Economía', presupuesto: 'Presupuesto',
  congreso: 'Congreso', justicia: 'Justicia', conflictos: 'Calle', provincias: 'La Nación', diplomacia: 'Mundo', carrera: 'Tu provincia', campania: 'Campaña',
};
/** Actions that belong, for the player, somewhere else than in the system that defines them. */
const AREA_PROPIA: Record<string, string> = {
  'elecciones.postularse': 'Campaña', 'carrera.hablar': 'Hablarle al país', 'carrera.pedir_fondos': 'La Nación', 'carrera.buscar_voto': 'Congreso', 'justicia.reclamar_fondos': 'La Nación', 'justicia.demandar': 'La Nación',
  'fiscal.asignar_atn': 'Provincias', 'ejecutivo.reunion_gobernador': 'Provincias', 'ejecutivo.convocar_acuerdo_federal': 'Provincias', 'ejecutivo.enviar_ley_convenio': 'Provincias',
  'ejecutivo.pedir_adhesion': 'Provincias', 'ejecutivo.intervencion_federal': 'Provincias', 'ejecutivo.finalizar_intervencion': 'Provincias',
  'ejecutivo.pedir_apoyo': 'Congreso', 'ejecutivo.vetar_parcial': 'Congreso', 'ejecutivo.discurso_apertura': 'Hablarle al país', 'congreso.renunciar': 'Casa Rosada',
};
const ORDEN = ['Consejo de transición', 'Campaña', 'Tu provincia', 'La Nación', 'Casa Rosada', 'Economía', 'Presupuesto', 'Congreso', 'Provincias', 'Calle', 'Hablarle al país', 'Mundo', 'Justicia', 'Partidos y elecciones'];
const GRAVES = new Set(['congreso.renunciar', 'partidos.salir_de_coalicion', 'congreso.romper_bloque']);

/** What fits in an omnibus bill: actions that go to Congress by law, with these parameters already decided. */
const EN_OMNIBUS: Record<string, Params> = {
  'fiscal.ley_tributaria': {}, 'fiscal.ley_de_gasto': {}, 'fiscal.fijar_retenciones': { instrumento: 'ley' }, 'fiscal.acuerdo_fmi': { instrumento: 'ley' }, 'sectores.expropiar': { instrumento: 'ley' }, 'justicia.ley_corte': {},
};

/** What a norm with the force of law can carry besides: acts the President signs alone (D-111). */
const EN_NORMA: Record<string, Params> = { ...EN_OMNIBUS, 'fiscal.reducir_gasto_discrecional': {}, 'presupuesto.desafectar': {}, 'presupuesto.ampliar_por_dnu': {}, 'ejecutivo.dnu_ley_de_ministerios': {}, 'ejecutivo.remover_cargo': {}, 'ejecutivo.intervencion_federal': {}, 'justicia.nombrar_juez': {}, 'justicia.remover_juez': {}, 'ejecutivo.acta_institucional': {}, 'fiscal.financiar_con_emision': {} };
/** There are no bills nor DNU here: each one is said for what it does. */
const NOMBRE_EN_NORMA: Record<string, string> = {
  'fiscal.ley_tributaria': 'Subir o bajar un impuesto', 'fiscal.ley_de_gasto': 'Subir o bajar el gasto de una partida', 'justicia.ley_corte': 'Cambiar el número de jueces de la Corte', 'presupuesto.ampliar_por_dnu': 'Ampliar el crédito de una partida',
  'ejecutivo.dnu_ley_de_ministerios': 'Crear o suprimir un ministerio', 'fiscal.financiar_con_emision': 'Financiar el déficit con emisión', 'ejecutivo.intervencion_federal': 'Reemplazar a un gobernador por un interventor',
};
/** With all the power of the State there is no Senate to ask (D-116): the direct way replaces these. */
const SOBRAN_CON_PODER_SUPREMO = new Set(['justicia.proponer_juez', 'justicia.designar_en_comision', 'justicia.retirar_pliego', 'diplomacia.permiso_de_salida']);
const medidasDe = (accion: string): Record<string, Params> => (accion === 'ejecutivo.dictar_norma' ? EN_NORMA : EN_OMNIBUS);

interface Esquema {
  type?: string | string[];
  enum?: string[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  maxLength?: number;
}
const esquemas = new WeakMap<ActionDef<any>, { campos: Record<string, Esquema>; requeridos: string[] }>();
/** The parameters of an action, as its schema declares them. */
export function esquemaDe(a: ActionDef<any>): { campos: Record<string, Esquema>; requeridos: string[] } {
  let e = esquemas.get(a);
  if (!e) {
    const j = (a.parametros ? z.toJSONSchema(a.parametros as z.ZodType, { io: 'input', unrepresentable: 'any' }) : {}) as { properties?: Record<string, Esquema>; required?: string[] };
    e = { campos: j.properties ?? {}, requeridos: j.required ?? [] };
    esquemas.set(a, e);
  }
  return e;
}

const buscar = (sim: Simulation, id: string) => sim.listActions().find((x) => x.id === id);
const vacio = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.some((x) => x !== ''));

function campoDe(sim: Simulation, a: ActionDef<any>, id: string, e: Esquema, p: Params): Campo | null {
  const f = FICHAS[a.id]?.[id];
  if (!f) throw new Error(`Falta la ficha del parámetro "${id}" de ${a.id}`);
  if (f.si && !f.si(p)) return null;
  const escala = f.escala ?? 1;
  const tipo: TipoCampo =
    f.tipo ?? (e.type === 'array' ? 'varios' : f.opciones || e.enum ? 'lista' : e.type === 'number' || e.type === 'integer' ? 'numero' : e.type === 'boolean' ? 'si_no' : 'texto');
  const esFecha = tipo === 'fecha' || tipo === 'fechas';
  const min = esFecha ? aCalendario(sim, f.desde?.(sim) ?? sim.today + 1) : (e.minimum ?? e.exclusiveMinimum);
  const defecto = f.defecto?.(sim) ?? e.default ?? undefined;
  return {
    id, tipo, nombre: f.nombre,
    // What has a usual value is always answered. What is only asked sometimes is optional for the schema, but not when it is asked; the chamber always is.
    opcional: !esquemaDe(a).requeridos.includes(id) && (e.default ?? null) === null && (!f.si || id === 'camara'),
    ...(f.ayuda ? { ayuda: f.ayuda } : {}),
    ...(e.maxLength !== undefined ? {maxLength:e.maxLength} : {}),
    ...(f.unidad ? { unidad: f.unidad } : {}),
    ...(min !== undefined ? { min: min / (esFecha ? 1 : escala) } : {}),
    ...(e.maximum !== undefined && e.maximum < Number.MAX_SAFE_INTEGER ? { max: e.maximum / escala } : {}),
    ...(defecto !== undefined ? { defecto } : {}),
    ...(tipo === 'lista' || tipo === 'varios' ? { opciones: f.opciones ? f.opciones(sim, p) : (e.enum ?? []).map((v) => ({ id: v, nombre: VALORES[v] ?? v })) } : {}),
  };
}

const camposDe = (sim: Simulation, a: ActionDef<any>, p: Params): Campo[] => Object.entries(esquemaDe(a).campos).flatMap(([id, e]) => campoDe(sim, a, id, e, p) ?? []);

/** 'Ministerio de Pesca y Río' → 'pesca_y_rio' (the engine's ids only allow a–z and _). */
const idDeNombre = (n: string) =>
  n.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^\s*ministerio (de la |de los |de las |del |de )?/, '').replace(/[^a-z]+/g, '_').replace(/^_+|_+$/g, '');

/** What the form holds → what the engine takes: without what is empty or no longer asked, and in its units. */
export function paramsDelMotor(sim: Simulation, accion: string, p: Params): Params {
  const a = buscar(sim, accion);
  if (!a) return p;
  const out: Params = {};
  for (const c of camposDe(sim, a, p)) {
    const v = p[c.id];
    if (vacio(v)) continue;
    const escala = FICHAS[accion]![c.id]!.escala;
    if (c.tipo === 'medidas') out[c.id] = (v as Medida[]).map((m) => ({ accion: m.accion, params: { ...paramsDelMotor(sim, m.accion, m.params), ...medidasDe(accion)[m.accion] } }));
    else if (c.tipo === 'fechas') out[c.id] = (v as string[]).filter(Boolean).map((x) => aMotor(sim, x));
    else if (c.tipo === 'fecha' && typeof v === 'string') out[c.id] = aMotor(sim, v);
    else out[c.id] = escala && typeof v === 'number' ? v * escala : v;
  }
  if (accion === 'ejecutivo.dnu_ley_de_ministerios' && out.operacion === 'crear' && typeof out.nombre === 'string') out.id = idDeNombre(out.nombre);
  return out;
}

/** What was asked, read back: «Cepo cambiario: no». Long texts are left out. */
export function detalleDe(sim: Simulation, accion: string, motor: unknown): string {
  const a = buscar(sim, accion);
  if (!a || !motor || typeof motor !== 'object') return '';
  const p = motor as Params;
  try {
    return camposDe(sim, a, p).flatMap((c) => {
      const v = p[c.id];
      if (vacio(v) || c.tipo === 'texto_largo' || c.tipo === 'fecha' || c.tipo === 'fechas') return [];
      if (c.tipo === 'medidas') return [`${(v as unknown[]).length} ${(v as unknown[]).length === 1 ? 'medida' : 'medidas'}`];
      const escala = FICHAS[accion]![c.id]!.escala ?? 1;
      const valor = c.tipo === 'si_no' ? (v ? 'sí' : 'no') : typeof v === 'number' ? `${(v / escala).toLocaleString('es-AR')}${c.unidad ? ` ${c.unidad}` : ''}` : Array.isArray(v) ? `${v.length} elegidos` : (c.opciones?.find((o) => o.id === v)?.nombre ?? String(v));
      return [`${c.nombre}: ${valor}`];
    }).join('. ');
  } catch {
    return ''; // What was chosen no longer exists.
  }
}

/** What is still missing or out of range, in words. */
function faltantes(campos: Campo[], p: Params): string[] {
  return campos.flatMap((c) => {
    const v = p[c.id];
    if (vacio(v)) return c.opcional ? [] : [`Falta completar: ${c.nombre.toLowerCase()}`];
    if (c.tipo === 'numero' && typeof v === 'number') {
      if (c.min !== undefined && v < c.min) return [`${c.nombre}: como mínimo, ${c.min.toLocaleString('es-AR')}`];
      if (c.max !== undefined && v > c.max) return [`${c.nombre}: como máximo, ${c.max.toLocaleString('es-AR')}`];
    }
    if (c.tipo === 'medidas') {
      const medidas = v as Medida[];
      return [...(medidas.length < 1 && !c.opcional ? ['Elegí al menos una medida'] : []), ...medidas.flatMap((m, i) => faltantes(c.medidas?.[i]?.campos ?? [], m.params))];
    }
    return [];
  });
}

/** The engine names actions by id and amounts by unit code: here they are said in words. */
export function legible(sim: Simulation, texto: string): string {
  return texto
    .replace(/\b[a-z]+\.[a-z_]+\b/g, (id) => {
      const a = buscar(sim, id);
      return a ? `«${a.nombre}»` : id;
    })
    .replace(/,? ?\(Etapa [^)]*\)/g, '')
    .replace(/\bMARS\b/g, PESOS)
    .replace(/\bMUSD\b/g, DOLARES);
}

const SIN_OPCIONES: Record<string, string> = {
  'ejecutivo.derogar_norma': 'Todavía no tenés decretos ni normas propias para derogar',
  'gestion.reglamentar': 'No hay leyes esperando reglamento',
  'inteligencia.verificar': 'No hay informes sin verificar',
  'congreso.promulgar': 'No hay leyes esperando tu firma',
  'congreso.vetar': 'No hay leyes esperando tu firma',
  'justicia.indultar': 'No hay nadie con una causa o una condena para indultar',
};
/** Everything the player's office lets them do, by area. */
export function catalogo(sim: Simulation): Catalogo {
  const yo = sim.playerActors()[0];
  if (!yo) return [];
  const areas = new Map<string, AccionDelCatalogo[]>();
  for (const a of sim.listActions()) {
    const deFacto = dictaduraVigente(sim.state, sim.today);
    if(motivoHistorico(sim.state,sim.today,a.id,{}))continue;
    if ((a.sistema === 'modos' || a.id === 'presupuesto.plan_de_facto' || a.id === 'ejecutivo.dictar_norma') && !deFacto) continue;
    if (deFacto && requiereCongreso(a)) continue;
    const supremo = poderSupremo(sim.state, sim.today);
    if (supremo ? SOBRAN_CON_PODER_SUPREMO.has(a.id) : ACCIONES_SUPREMAS.includes(a.id)) continue;
    const pv = sim.preview(yo.id, a.id, {});
    // Campaigning is open to anybody, so it is only offered to who is in a campaign (12C).
    if (pv.estado === 'imposible' || (a.sistema === 'campania' && (sim.state.campania as EstadoCampania).etapa === 'ninguna')) continue;
    const campos = camposDe(sim, a, {});
    const sinNada = campos.find((c) => !c.opcional && c.opciones?.length === 0);
    const motivo = sinNada
      ? SIN_OPCIONES[a.id] ?? `Hoy no hay ninguna opción para elegir en «${sinNada.nombre}»`
      : esquemaDe(a).requeridos.length === 0 && pv.estado === 'no_disponible' ? pv.motivos.map((m) => legible(sim, m)).join('. ') : null;
    const area = AREA_PROPIA[a.id] ?? AREA_DEL_SISTEMA[a.sistema] ?? 'Otras';
    areas.set(area, [...(areas.get(area) ?? []), { id: a.id, nombre: a.nombre, descripcion: legible(sim, a.descripcion ?? ''), motivo }]);
  }
  const lugar = (area: string) => (ORDEN.includes(area) ? ORDEN.indexOf(area) : ORDEN.length);
  const grave = (x: AccionDelCatalogo) => Number(GRAVES.has(x.id));
  return [...areas].map(([area, acciones]) => ({ area, acciones: acciones.sort((x, y) => grave(x) - grave(y)) })).sort((x, y) => lugar(x.area) - lugar(y.area));
}

/** The form of an action with what is filled in so far, and what the engine says about it. Changes nothing. */
export function examinar(sim: Simulation, accion: string, p: Params): Examen {
  const a = buscar(sim, accion);
  const yo = sim.playerActors()[0];
  if (!a || !yo) throw new Error(`Acción inexistente: "${accion}"`);
  const campos = camposDe(sim, a, p);
  for (const c of campos) {
    if (c.tipo !== 'medidas') continue;
    const entran = medidasDe(accion);
    c.opciones = Object.keys(entran).map((id) => ({ id, nombre: (accion === 'ejecutivo.dictar_norma' && NOMBRE_EN_NORMA[id]) || buscar(sim, id)!.nombre }));
    c.medidas = ((p[c.id] as Medida[] | undefined) ?? []).map((m) => {
      const def = m.accion in entran ? buscar(sim, m.accion) : undefined;
      return { accion: m.accion, campos: def ? camposDe(sim, def, m.params).filter((x) => !(x.id in entran[m.accion]!) && x.id !== 'camara') : [] };
    });
  }
  const base = { id: a.id, nombre: a.nombre, descripcion: legible(sim, a.descripcion ?? ''), campos, grave: GRAVES.has(a.id) };
  const probar = (params: Params) => sim.preview(yo.id, a.id, paramsDelMotor(sim, a.id, params));

  // With everything else filled in, the engine can be asked about each option of a list on its own.
  for (const c of campos) {
    if (c.tipo !== 'lista' || !FICHAS[a.id]![c.id]!.opciones || faltantes(campos.filter((x) => x !== c), p).length > 0) continue;
    c.opciones = c.opciones!.map((o) => {
      const pv = probar({ ...p, [c.id]: o.id });
      return pv.estado === 'disponible' ? o : { ...o, motivo: legible(sim, pv.motivos[0] ?? 'No se puede') };
    });
  }

  const faltan = faltantes(campos, p);
  if (faltan.length > 0) return { ...base, estado: 'incompleta', motivos: faltan, legalidad: null };
  const pv = probar(p);
  if (pv.estado !== 'disponible') return { ...base, estado: 'no_disponible', motivos: pv.motivos.map((m) => legible(sim, m)), legalidad: null };
  const { reglas } = contenido<{ reglas: { id: string; articulos: string; resumen: string }[] }>(sim, 'constitucion.reglas');
  return {
    ...base, estado: 'disponible', motivos: [],
    legalidad: {
      facto: facto(sim)?.nombre ?? null,
      nivel: pv.veredicto.nivel,
      hallazgos: pv.veredicto.hallazgos.map((h) => ({
        nivel: h.nivel,
        motivo: legible(sim, h.motivo),
        fuentes: h.fuentes.map((f) => {
          const r = reglas.find((x) => x.id === f);
          return { articulos: r?.articulos ?? f, resumen: r?.resumen.trim() ?? '' };
        }),
      })),
    },
  };
}
