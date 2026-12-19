import { esProvinciaEl, senadoresPorProvincia } from '../../core/jurisdicciones';
import type { RegimenHistorico } from '../../core/regimen';
import {ACCION_REFORMA,EFECTO_DICTAR_REFORMA,PROCESO_REFORMA,esquemaReformas,type Reforma} from './reformas';
/**
 * Sistema `congreso` (Etapa 2: composición; Etapa 5A: formación y sanción de las leyes; 5B: veto, sobre tablas y control de los decretos, ver tramite.ts). The 329 seats are built by
 * applying the REAL allocation rules (D'Hondt for Diputados, 2+1 for the
 * Senate, renewal by halves and thirds) to the scenario's FICTIONAL vote
 * shares of past elections (D-022). The elections renew them (recambio.ts, Etapa 5E).
 */
import { z } from 'zod';
import { fromYMD, toYMD, type Day } from '../../core/calendar';
import type { SystemDef } from '../../core/system';
import type { DatosActores } from '../actores/modelo';
import { dhondt, mayorias, repartoSenado, type Votos } from '../comun/electoral';
import type { DatosPartidos } from '../partidos';
import { REGIONES, ServicioProvincias, type DatosJurisdicciones } from '../provincias';

import { esquemaCalibracionCongreso, type Camara, type Proyecto } from './legislativo';
import { ACCIONES_ASAMBLEA, alQuedarAcefalo, PROCESO_ASAMBLEA, TIPOS_EFECTO_ASAMBLEA, type Asamblea } from './asamblea';
import { TIPOS_EFECTO_CONTROL } from './control';
import { EFECTO_PROVINCIA_NUEVA, EFECTO_RENOVAR, PROCESO_AUTORIDADES } from './recambio';
import { FACCIONES_D093, PARTIDOS_D093 } from '../partidos/nombres';
import { ACCIONES_BLOQUES, alCambiarElOficialismo, alResolverInterna, repartoDeFaccion, TIPOS_EFECTO_BLOQUES } from './bloques';
import { ACCIONES_TRAMITE, PROCESOS_TRAMITE, TIPOS_EFECTO_TRAMITE, alDecretar, alDejarLaBanca } from './tramite';


function esquemaDatosEscenario() {
  const reparto = z.record(z.string(), z.number().min(0).max(1));
  return z
    .object({
      /** ⚠ Proxy of the 3 % of the roll (Ley 19.945): fraction of valid votes. */
      umbral_diputados: z.number().min(0).max(1).default(0.03),
      /** Past elections that elected the sitting members. Keys: region or district id (district wins). */
      elecciones: z.array(z.object({ anio: z.number().int(), votos: z.record(z.string(), reparto) }).strict()).min(1),
      interbloques: z.array(z.object({ id: z.string(), nombre: z.string(), bloques: z.array(z.string()).min(2) }).strict()).default([]),
      /** Factions that start with a bloc of their own. */
      bloques_aparte: z.array(z.string()).default([]),
      /** Those of them that still sit with their party: one bloc to the eye, with a divided vote (D-095). */
      voto_dividido: z.array(z.string()).default([]),
      /** Number the next law will get (fictional continuation of the real numbering, D-012). */
      proxima_ley: z.number().int().min(1).default(27950),
    })
    .strict();
}
type DatosCongreso = z.infer<ReturnType<typeof esquemaDatosEscenario>>;

export interface Banca {
  id: string;
  camara: Camara;
  distrito: string;
  partido: string;
  bloque: string;
  /** Election year that filled it. */
  eleccion: number;
  inicio: Day;
  /** First day it is no longer this member's seat. */
  fin: Day;
  /** Key legislator (character) holding it; null = a member modelled only through the bloc. */
  titular: string | null;
}

export interface Bloque {
  id: string;
  nombre: string;
  partido: string;
  interbloque: string | null;
  /** Split only when voting: for everybody else it is one bloc with its party's (D-095). */
  unido?: boolean;
  /** Faction that split from the party's bloc (5C5), or null for the party's own bloc. */
  faccion: string | null;
}

export interface EstadoCongreso {
  bancas: Record<string, Banca>;
  bloques: Record<string, Bloque>;
  interbloques: Record<string, { id: string; nombre: string; bloques: string[] }>;
  /** Partido del presidente y su coalición: el "oficialismo". */
  oficialismo: string[];
  /** Seats by chamber: per bloc, per interbloc, `oficialismo` and `total`. */
  resumen: Record<Camara, Record<string, number>>;
  /** Bills (Etapa 5A), by id. */
  proyectos: Record<string, Proyecto>;
  reformas?: Reforma[];
  /** Bills presented per year, for their numbering. */
  contador: Record<string, number>;
  proximaLey: number;
  /** Extraordinary sessions convened by the Executive (CN art. 99 inc. 9), or null. */
  extraordinarias: { desde: Day; hasta: Day; temario: string[] } | null;
  /** Legislative Assembly convened (5D), or null. */
  asamblea: Asamblea | null;
  /** Officials who did not come when a chamber summoned them (CN art. 71). */
  desaires: { personaje: string; dia: Day }[];
}

export function bancasDe(estado: EstadoCongreso, camara: Camara): Banca[] {
  return Object.values(estado.bancas).filter((b) => b.camara === camara);
}

/** Members and majorities of a chamber as currently composed. */
export function mayoriasDe(estado: EstadoCongreso, camara: Camara) {
  return mayorias(bancasDe(estado, camara).length);
}

/** Whether a seat belongs to the President's camp: party or ally, unless its bloc split (5C5). */
export const esOficialista = (estado: EstadoCongreso, b: Banca): boolean => estado.oficialismo.includes(b.partido) && !estado.bloques[b.bloque]?.faccion;

export function calcularResumen(estado: EstadoCongreso): Record<Camara, Record<string, number>> {
  const resumen: Record<Camara, Record<string, number>> = { diputados: {}, senado: {} };
  for (const b of Object.values(estado.bancas)) {
    const r = resumen[b.camara];
    r.total = (r.total ?? 0) + 1;
    r[b.bloque] = (r[b.bloque] ?? 0) + 1;
    const ib = estado.bloques[b.bloque]?.interbloque;
    if (ib) r[ib] = (r[ib] ?? 0) + 1;
    if (esOficialista(estado, b)) r.oficialismo = (r.oficialismo ?? 0) + 1;
  }
  for (const c of ['diputados', 'senado'] as const) resumen[c].oficialismo ??= 0;
  return resumen;
}

export const sistemaCongreso: SystemDef<EstadoCongreso> = {
  id: 'congreso',
  version: 9,
  migraciones: {
    // D-093: the blocs take the new names of their parties.
    8: (viejo) => {
      const x = viejo as { bloques: Record<string, object> };
      const nombre = (id: string) => PARTIDOS_D093[id]?.nombre ?? FACCIONES_D093[id];
      return { ...x, bloques: Object.fromEntries(Object.entries(x.bloques).map(([k, b]) => [k, nombre(k) ? { ...b, nombre: `Bloque ${nombre(k)}` } : b])) };
    },
    // Etapa 5A: bills, law numbering and extraordinary sessions.
    1: (viejo) => ({ ...(viejo as object), proyectos: {}, contador: {}, proximaLey: 27950, extraordinarias: null }),
    // Etapa 5B: veto and insistence, "sobre tablas", review of decrees. Every earlier bill is a plain, unvetoed law project.
    2: (viejo) => {
      const v = viejo as { proyectos: Record<string, object> };
      const proyectos = Object.fromEntries(
        Object.entries(v.proyectos).map(([k, p]) => [k, { ...p, tipo: 'ley', vetado: false, insistencia: false, sobreTablas: null, control: null }]),
      );
      return { ...v, proyectos };
    },
    // Etapa 5C1: committed support.
    3: (viejo) => {
      const v = viejo as { proyectos: Record<string, object> };
      return { ...v, proyectos: Object.fromEntries(Object.entries(v.proyectos).map(([k, p]) => [k, { ...p, compromisos: {} }])) };
    },
    // Etapa 5D: motions against officials and the Legislative Assembly.
    7: (viejo) => {
      const v = viejo as { proyectos: Record<string, object> };
      return { ...v, asamblea: null, desaires: [], proyectos: Object.fromEntries(Object.entries(v.proyectos).map(([k, p]) => [k, { ...p, mocion: null }])) };
    },
    // Etapa 5C5: blocs that can split from their party.
    6: (viejo) => {
      const v = viejo as { bloques: Record<string, object> };
      return { ...v, bloques: Object.fromEntries(Object.entries(v.bloques).map(([k, b]) => [k, { ...b, faccion: null }])) };
    },
    // Etapa 5C4: governors against a bill.
    5: (viejo) => {
      const v = viejo as { proyectos: Record<string, object> };
      return { ...v, proyectos: Object.fromEntries(Object.entries(v.proyectos).map(([k, p]) => [k, { ...p, oposiciones: {} }])) };
    },
    // Etapa 5C3: the content of a bill becomes a list of measures. Earlier bills have exactly one.
    4: (viejo) => {
      const v = viejo as { proyectos: Record<string, Record<string, unknown>> };
      const proyectos = Object.fromEntries(
        Object.entries(v.proyectos).map(([k, { params, orientacion, ...p }]) => [
          k,
          {
            ...p,
            partes: [{ titulo: p.titulo, clave: p.clave, accion: p.accion, params, materias: p.materias, orientacion, intensidad: 1, moderada: null }],
            original: null, redaccion: null,
          },
        ]),
      );
      return { ...v, proyectos };
    },
  },
  dependeDe: ['provincias', 'partidos', 'actores', 'calendario'],
  contenido: [{ tipo: 'congreso.calibracion', archivo: 'congreso/calibracion.yaml', esquema: () => esquemaCalibracionCongreso() }, { tipo: 'congreso.reformas', archivo: 'congreso/reformas.yaml', esquema: esquemaReformas }],
  esquemaEscenario: () => esquemaDatosEscenario(),
  acciones: [ACCION_REFORMA,...ACCIONES_TRAMITE, ...ACCIONES_BLOQUES, ...ACCIONES_ASAMBLEA],
  tiposEfecto: [...TIPOS_EFECTO_TRAMITE, ...TIPOS_EFECTO_BLOQUES, ...TIPOS_EFECTO_CONTROL, ...TIPOS_EFECTO_ASAMBLEA, EFECTO_RENOVAR, EFECTO_PROVINCIA_NUEVA, EFECTO_DICTAR_REFORMA],
  procesos: [...PROCESOS_TRAMITE,PROCESO_REFORMA, PROCESO_ASAMBLEA, PROCESO_AUTORIDADES],
  suscripciones: { 'ejecutivo.decreto': alDecretar, 'ejecutivo.dejoLaBanca': alDejarLaBanca,
    'partidos.coalicion': alCambiarElOficialismo, 'ejecutivo.asuncion': alCambiarElOficialismo, 
    'ejecutivo.acefalia': (s, ctx) => {
      alCambiarElOficialismo(s, ctx);
      alQuedarAcefalo(s, ctx);
    },
    'partidos.internaResuelta': alResolverInterna },
  variables: [
    { ruta: 'congreso.bancas.*.partido', tipo: 'texto', escribible: false },
    { ruta: 'congreso.bancas.*.bloque', tipo: 'texto', escribible: false },
    { ruta: 'congreso.bancas.*.titular', tipo: 'texto', escribible: false },
    { ruta: 'congreso.resumen.*.*', tipo: 'numero', escribible: false, min: 0, descripcion: 'Bancas por cámara y bloque/interbloque/oficialismo' },
    { ruta: 'congreso.proyectos.*.etapa', tipo: 'texto', escribible: false, descripcion: 'Etapa del proyecto: comision, orden_del_dia, sancionado, promulgado, desechado o resuelto (decretos)' },
    { ruta: 'congreso.proximaLey', tipo: 'numero', escribible: false, descripcion: 'Número de la próxima ley' },
  ],

  estadoInicial({ escenario, contenido, fechaInicio }) {
    const datos = escenario.datos.congreso as DatosCongreso | undefined;
    const estado: EstadoCongreso = {
      bancas: {}, bloques: {}, interbloques: {}, oficialismo: [], resumen: { diputados: {}, senado: {} },
      proyectos: {}, contador: {}, proximaLey: datos?.proxima_ley ?? 27950, extraordinarias: null, asamblea: null, desaires: [],
    };
    if (!datos) return estado;
    const h = escenario.parametros.historico as RegimenHistorico | undefined;

    const prov = new ServicioProvincias(contenido['provincias.jurisdicciones'] as DatosJurisdicciones);
    const datosPartidos = escenario.datos.partidos as DatosPartidos | undefined;
    const partidos = new Map((datosPartidos?.partidos ?? []).map((p) => [p.id, p]));
    const personajes = (escenario.datos.actores as DatosActores | undefined)?.personajes ?? [];

    const crear = (camara: Camara, distrito: string, anio: number, reparto: Record<string, number>, duracion: number): void => {
      let k = 0;
      const orden = Object.entries(reparto).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      for (const [partido, n] of orden) {
        if (!partidos.has(partido)) throw new Error(`Elección ${anio} en ${distrito}: partido inexistente "${partido}"`);
        for (let i = 0; i < n; i++) {
          const id = `${camara === 'diputados' ? 'dip' : 'sen'}-${distrito}-${anio}-${++k}`;
          estado.bancas[id] = {
            id, camara, distrito, partido, bloque: partido, eleccion: anio,
            inicio: fromYMD(anio, 12, 10), fin: fromYMD(anio + duracion, 12, 10), titular: null,
          };
        }
      }
    };

    /** Before 1994 both seats went to whoever controlled the provincial legislature; the senators with a name keep theirs. */
    const soloMayoria = (r: Record<string, number>, distrito: string): Record<string, number> => {
      const conNombre = personajes.filter((p) => p.partido && p.cargos.includes(`senador:${distrito}`)).map((p) => p.partido!);
      const gana = Object.entries(r).find(([, n]) => n > 1)?.[0];
      const out: Record<string, number> = {};
      for (const partido of [...conNombre, ...(gana ? [gana, gana] : [])].slice(0, 2)) out[partido] = (out[partido] ?? 0) + 1;
      return out;
    };
    // Every vote key must be a real district or a game region: a typo must fail, not fall back silently.
    const clavesValidas = new Set<string>([...prov.ids(), ...REGIONES]);
    const anios = new Set<number>();
    for (const e of datos.elecciones) {
      if (anios.has(e.anio)) throw new Error(`congreso.yaml: la elección ${e.anio} figura dos veces`);
      anios.add(e.anio);
      for (const clave of Object.keys(e.votos)) {
        if (!clavesValidas.has(clave)) throw new Error(`congreso.yaml: elección ${e.anio}: "${clave}" no es un distrito ni una región`);
      }
    }
    for (const ib of datos.interbloques) {
      if (partidos.has(ib.id)) throw new Error(`congreso.yaml: el interbloque "${ib.id}" tiene el mismo id que un partido`);
    }

    for (const e of datos.elecciones) {
      for (const j of prov.todas()) {
        // A national territory has no seats (D-112).
        if (h && !esProvinciaEl(h.desde, h.ambito, j.id)) continue;
        const votos: Votos | undefined = e.votos[j.id] ?? e.votos[j.region];
        const vigente = (duracion: number) => fromYMD(e.anio, 12, 10) <= fechaInicio && fechaInicio < fromYMD(e.anio + duracion, 12, 10);
        const nDip = prov.diputadosQueRenueva(j.id, e.anio);
        const senado = prov.eligeSenadores(j.id, e.anio);
        if ((nDip > 0 && vigente(4)) || (senado && vigente(6))) {
          if (!votos) throw new Error(`Elección ${e.anio}: faltan votos para ${j.id} (ni por distrito ni por región "${j.region}")`);
        }
        if (nDip > 0 && vigente(4)) crear('diputados', j.id, e.anio, dhondt(votos as Votos, nDip, datos.umbral_diputados), 4);
        if (senado && vigente(6)) crear('senado', j.id, e.anio, h && senadoresPorProvincia(h.desde) === 2 ? soloMayoria(repartoSenado(votos as Votos), j.id) : repartoSenado(votos as Votos), 6);
      }
    }

    const nDip = Object.values(estado.bancas).filter((b) => b.camara === 'diputados').length;
    const nSen = Object.values(estado.bancas).filter((b) => b.camara === 'senado').length;
    if (!h && (nDip !== 257 || nSen !== 72)) {
      throw new Error(
        `Composición incompleta al ${toYMD(fechaInicio).y}: ${nDip}/257 diputados y ${nSen}/72 senadores. ` +
          'Faltan elecciones en los datos del escenario (congreso.yaml).',
      );
    }

    // Blocs: one per party (Etapa 5 brings splits and mergers), grouped into interblocs.
    for (const pid of new Set(Object.values(estado.bancas).map((b) => b.partido))) {
      const p = partidos.get(pid);
      estado.bloques[pid] = { id: pid, nombre: `Bloque ${p?.nombre ?? pid}`, partido: pid, interbloque: null, faccion: null };
    }
    for (const ib of datos.interbloques) {
      estado.interbloques[ib.id] = { ...ib, bloques: [...ib.bloques] };
      for (const b of ib.bloques) {
        const bloque = estado.bloques[b];
        if (bloque) bloque.interbloque = ib.id;
      }
    }

    // Key legislators sit in a seat of their own party and district (the most recent one available).
    const porEleccion = Object.values(estado.bancas).sort((a, b) => b.eleccion - a.eleccion || a.id.localeCompare(b.id));
    for (const p of personajes) {
      for (const cargo of p.cargos) {
        const m = /^(diputado|senador):(.+)$/.exec(cargo);
        if (!m) continue;
        const camara: Camara = m[1] === 'diputado' ? 'diputados' : 'senado';
        const banca = porEleccion.find((b) => b.camara === camara && b.distrito === m[2] && b.partido === p.partido && b.titular === null);
        if (!banca) throw new Error(`"${p.id}" tiene el cargo ${cargo} pero su partido (${String(p.partido)}) no tiene bancas libres en ese distrito`);
        banca.titular = p.id;
      }
    }

    for (const id of datos.bloques_aparte ?? []) {
      const partido = datosPartidos?.partidos.find((p) => p.facciones.some((f) => f.id === id));
      if (!partido) throw new Error(`congreso.yaml: bloques_aparte: no existe la facción "${id}"`);
      const f = partido.facciones.find((x) => x.id === id)!;
      const suyas = repartoDeFaccion(Object.values(estado.bancas), partido.id, f.peso, (t) => personajes.find((p) => p.id === t)?.faccion === id);
      estado.bloques[id] = { id, nombre: `Bloque ${f.nombre}`, partido: partido.id, interbloque: null, faccion: id, ...((datos.voto_dividido ?? []).includes(id) ? { unido: true } : {}) };
      for (const b of suyas) estado.bancas[b]!.bloque = id;
    }

    const presidente = personajes.find((p) => p.cargos.includes('presidente'));
    if (presidente?.partido) {
      const coal = datosPartidos?.coaliciones.find((c) => c.partidos.includes(presidente.partido as string));
      estado.oficialismo = coal ? [...coal.partidos] : [presidente.partido];
    }
    estado.resumen = calcularResumen(estado);
    return estado;
  },
};

export * from './legislativo';
export { candidatos as candidatosDeLaAsamblea, puedeSerDesignado, type Asamblea } from './asamblea';
export { gravedad } from './control';
export { AUTORIDAD, bancasVencidas } from './recambio';
export { bancasDeFaccion, conAcuerdo, conduccion, enSuCampo } from './bloques';
export { ACCIONES_TRAMITE, apoyoAlAcuerdo, PRESIDE, consentimientoDe, enmendar, habilitado, motivosVetoParcial, enTramite, poroteo, sesionando, votarEnBicameral, votarEnComision, votarEnRecinto } from './tramite';
