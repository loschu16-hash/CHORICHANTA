import { eleccionesProvincialesHistoricasDisponibles, provinciaHistoricaDisponible } from '../../core/regimen';
/**
 * Sistema `provinciales` (Etapa 7D, D-060, D-061): governors are elected. Each
 * province sets its date (with the Nation or apart), applies its own limit to
 * re-election and, in four of them, a run-off. When a governor leaves before
 * time, the deputy governor completes the term.
 *
 * Signals: provinciales.convocatoria, provinciales.resultado, provinciales.asume.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { formatISO, fromYMD, parseISO, toYMD, weekday, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import { EffectError, type Effect } from '../../core/effects';
import type { GameState, Scenario } from '../../core/state';
import type { ProcessContext, SimContext, SystemDef } from '../../core/system';
import { armarPersonaje, type DatosArquetipos, type EstadoActores, type Personaje } from '../actores';
import { condenadoFirme } from '../comun/condena';
import { desempenoActual, diaDeElecciones, padronDe, participacionPorLista, type CalibracionElecciones, type EstadoElecciones } from '../elecciones';
import type { EstadoFiscal } from '../fiscal';
import { aliados, type EstadoPartidos } from '../partidos';
import { ROLES_DIRIGENTE } from '../partidos/dinamica';
import type { EstadoProvincias, ServicioProvincias } from '../provincias';
import { opinionEntre, provinciaDeGobernador } from '../provincias/dinamica';
import type { EstadoSociedad } from '../sociedad';
import {
  conVentaja, domingoDelMes, eligeGobernador, escrutar, esquemaProvinciales, gestion, puedeSeguir, type CandidatoProvincial, type DatosProvinciales, type EstadoProvinciales, type ReglaProvincial,
} from './modelo';

const prov = (estado: GameState) => estado.provinciales as EstadoProvinciales;
const gobiernos = (estado: GameState) => (estado.provincias as EstadoProvincias).jurisdicciones;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const part = (estado: GameState) => estado.partidos as EstadoPartidos;
const roles = (estado: GameState, id: string) => estado.nucleo.actores[id]?.roles ?? [];
const calDe = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosProvinciales>('provinciales.reglas');
const titular = (estado: GameState, rol: string) => Object.values(estado.nucleo.actores).find((a) => a.roles.includes(rol))?.id ?? null;
const CAUSA: Cause = { tipo: 'proceso', id: 'provinciales.dia' };
type Ctx = ProcessContext<EstadoProvinciales>;

const reglaDe = (ctx: { contenido<T>(t: string): T }, p: string): ReglaProvincial => calDe(ctx).jurisdicciones[p]!;
/** Year of the next election for governor, this one included. */
const proximaEleccion = (r: ReglaProvincial, anio: number): number => [0, 1, 2, 3].map((k) => anio + k).find((a) => eligeGobernador(r, a))!;
const fechaHabitual = (r: ReglaProvincial, anio: number): Day => (r.fecha === 'nacional' ? diaDeElecciones(anio) : domingoDelMes(anio, r.fecha.mes, r.fecha.domingo));

// ---------------------------------------------------------------- the vote

const servicios = (estado: GameState, p: string) => {
  const s = (estado.sociedad as EstadoSociedad).vida[p]?.servicios;
  return s ? (s.salud + s.educacion + s.vivienda + s.seguridad) / 4 : 50;
};
/** −1..1: how people in a province judge their governor. */
export function gestionDe(ctx: { estado: GameState; hoy: Day; contenido<T>(t: string): T }, p: string): number {
  const s = prov(ctx.estado);
  const cuenta = (ctx.estado.fiscal as EstadoFiscal).provincias[p]!;
  const anios = Math.max(0, (ctx.hoy - fromYMD(s.mandatos[p]?.inicio ?? toYMD(ctx.hoy).y, 12, 10)) / 365);
  const base = gestion(calDe(ctx).gestion, s.referencia[p] ?? servicios(ctx.estado, p), servicios(ctx.estado, p), clamp(-cuenta.saldo / Math.max(1, 6 * cuenta.gasto), 0, 1), anios);
  // What the governor does to be liked (12B). Read from the state: `carrera` runs on top of this system.
  return clamp(base + ((ctx.estado.carrera as { imagen: Record<string, number> } | undefined)?.imagen[p] ?? 0), -1, 1);
}
const campoDelPresidente = (estado: GameState): string[] => {
  const pres = titular(estado, 'presidente');
  const suyo = pres ? per(estado)[pres]?.partido : null;
  return suyo ? aliados(part(estado), suyo) : [];
};

/** What pushes each candidate, chance aside. */
function empuje(ctx: Pick<SimContext, 'estado' | 'hoy' | 'contenido'>, p: string, c: CandidatoProvincial, fecha: Day): number {
  const { estado } = ctx;
  const v = calDe(ctx).voto;
  const gob = gobiernos(estado)[p]!;
  const persona = c.personaje ? per(estado)[c.personaje] : undefined;
  let x = (v.notoriedad * (persona?.notoriedad ?? 15)) / 100;
  if (gob.partido === c.partido) x += v.gestion * gestionDe(ctx, p);
  if (c.personaje !== null && gob.gobernador === c.personaje) x += v.titular;
  const marcha = desempenoActual(ctx, p);
  if (campoDelPresidente(estado).includes(c.partido)) x += (fecha === diaDeElecciones(toYMD(fecha).y) ? v.arrastre_junto : v.arrastre_separado) * marcha;
  if (prov(estado).respaldos[p] === c.partido) x += v.respaldo * marcha;
  return x;
}

/** A coalition goes to a province with one candidate: its votes are those of all its parties. */
const socios = (estado: GameState, p: string, partido: string) => aliados(part(estado), partido).filter((x) => prov(estado).base[p]![x] !== undefined);
const juntos = (estado: GameState, p: string, partido: string) => socios(estado, p, partido).reduce((t, x) => t + prov(estado).base[p]![x]!, 0);

function votar(ctx: Ctx, p: string, lista: CandidatoProvincial[], fecha: Day): Record<string, number> {
  const base = Object.fromEntries(lista.map((c) => [c.partido, juntos(ctx.estado, p, c.partido)]));
  const reparto = participacionPorLista(base, lista.map((c) => ({ partido: c.partido, empuje: empuje(ctx, p, c, fecha) + ctx.rngPropio.normal(0, calDe(ctx).voto.ruido) })));
  const { validos } = padronDe(ctx.contenido<CalibracionElecciones>('elecciones.calibracion').padron, ctx.servicio<ServicioProvincias>('provincias').get(p).poblacion);
  return Object.fromEntries(Object.entries(reparto).map(([k, s]) => [k, Math.round(s * validos)]));
}

// ---------------------------------------------------------------- candidates

/** Who can be the candidate of a party in a province: not whoever holds an office that cannot wait, nor who is running for President. */
function elegibles(ctx: Pick<SimContext, 'estado' | 'contenido'>, p: string, partido: string, anio: number): Personaje[] {
  const { estado } = ctx;
  const s = prov(estado);
  const formulas = (estado.elecciones as EstadoElecciones).formulas.flatMap((f) => [f.presidente, f.vicepresidente]);
  const gob = gobiernos(estado)[p]!.gobernador;
  return Object.values(per(estado)).filter((x) => {
    if (x.partido !== partido || x.provincia !== p || !x.activo || anio - x.nacimiento < 30 || condenadoFirme(estado, x.id) || formulas.includes(x.id)) return false;
    if (roles(estado, x.id).some((r) => /^(presidente|vicepresidente|jefe_gabinete|ministro:.+|interventor:.+|presidente_diputados|presidente_provisional_senado)$/.test(r) || (r.startsWith('gobernador:') && r !== `gobernador:${p}`))) return false;
    return x.id !== gob || puedeSeguir(reglaDe(ctx, p), s.mandatos[p]?.personaje === x.id ? s.mandatos[p]!.seguidos : 0);
  });
}

function oficializar(ctx: Ctx, p: string, anio: number): void {
  const s = ctx.propio;
  const gob = gobiernos(ctx.estado)[p]!.gobernador;
  const juega = (id: string) => ctx.estado.nucleo.actores[id]?.controlador === 'jugador';
  const lista: CandidatoProvincial[] = [];
  for (const [partido] of Object.entries(s.base[p]!).sort((a, b) => a[0].localeCompare(b[0]))) {
    const datos = part(ctx.estado).partidos[partido];
    // In a coalition, the governor's party heads the list; otherwise, the one with the most votes there.
    const peso = (x: string) => (gobiernos(ctx.estado)[p]!.partido === x ? 1 : 0) + s.base[p]![x]!;
    if (socios(ctx.estado, p, partido).some((x) => peso(x) > peso(partido) || (peso(x) === peso(partido) && x < partido))) continue;
    if (!datos || juntos(ctx.estado, p, partido) < calDe(ctx).voto.piso_candidato || (datos.ambito === 'provincial' && !datos.provincias.includes(p))) continue;
    // Nobody makes a player run without asking.
    const posibles = elegibles(ctx, p, partido, anio).filter((x) => !juega(x.id) || s.postulados.includes(x.id));
    const elegido =
      posibles.find((x) => s.postulados.includes(x.id)) ?? posibles.find((x) => x.id === gob) ?? posibles.sort((a, b) => b.notoriedad - a.notoriedad || a.id.localeCompare(b.id))[0];
    lista.push({ partido, personaje: elegido?.id ?? null, nombre: elegido?.nombre ?? inventarNombre(ctx) });
  }
  s.candidatos[p] = lista;
  s.postulados = s.postulados.filter((x) => per(ctx.estado)[x]?.provincia !== p);
  ctx.aplicar([{ op: 'hecho', tipo: 'candidatos_a_gobernador', etiquetas: [p, String(anio)], actores: lista.flatMap((c) => c.personaje ?? []), importancia: 2 }], CAUSA);
}

/** ⚠ Fictional people (D-012), from lists of names and surnames. */
function inventarNombre(ctx: Ctx): string {
  const { nombres, apellidos } = calDe(ctx);
  const usados = new Set([...Object.values(per(ctx.estado)).map((x) => x.nombre), ...Object.values(ctx.propio.candidatos).flat().map((c) => c.nombre)]);
  for (let i = 0; ; i++) {
    const n = `${ctx.rngPropio.pick(nombres)} ${ctx.rngPropio.pick(apellidos)}`;
    if (!usados.has(n) || i > 50) return n;
  }
}

/** Somebody who was not a character until today: they won a province, or were the deputy governor. */
function nuevoDirigente(ctx: Ctx, p: string, partido: string | null, nombre: string): Personaje {
  const { arquetipos } = ctx.contenido<DatosArquetipos>('actores.arquetipos');
  const datos = partido ? part(ctx.estado).partidos[partido] : undefined;
  const faccion = datos && Object.values(datos.facciones).sort((a, b) => b.peso - a.peso || a.id.localeCompare(b.id))[0];
  const clase = ctx.rngPropio.pick(['caudillo_provincial', 'estadista_moderado', 'operador_politico', 'tecnocrata']);
  const arq = arquetipos.find((a) => a.id === clase)!;
  const x = armarPersonaje(
    { id: ctx.nuevoId('dirigente'), nombre, nacimiento: toYMD(ctx.hoy).y - ctx.rngPropio.int(38, 62), provincia: p, partido, arquetipo: arq.id, cargos: [], rasgos: {}, objetivos: {}, ideologia: {}, notoriedad: 25 },
    arq, datos && { ...(datos as unknown as Parameters<typeof armarPersonaje>[2] & object), ideologia: faccion?.ideologia ?? datos.ideologia }, undefined, ctx.rngPropio,
  );
  x.faccion = faccion?.id ?? null;
  return x;
}

// ---------------------------------------------------------------- results and taking office

function informar(ctx: Ctx, p: string, anio: number, vuelta: 1 | 2, votos: Record<string, number>, ganador: string | null): void {
  const s = ctx.propio;
  s.historial.push({ provincia: p, anio, vuelta, votos, ganador });
  const antes = gobiernos(ctx.estado)[p]!.partido;
  const lista = s.candidatos[p]!;
  const campo = campoDelPresidente(ctx.estado);
  const datos = { provincia: p, anio, vuelta, votos, ganador, nombre: lista.find((c) => c.partido === ganador)?.nombre ?? null, cambia: ganador !== null && ganador !== antes, delPresidente: ganador !== null && campo.includes(ganador), eraDelPresidente: !!antes && campo.includes(antes) };
  ctx.aplicar([{ op: 'hecho', tipo: 'eleccion_provincial', etiquetas: [p, String(anio), `vuelta:${vuelta}`], actores: lista.flatMap((c) => c.personaje ?? []), datos, importancia: 4 }], CAUSA);
  ctx.emitir('provinciales.resultado', datos, CAUSA);
  if (ganador === null) return;
  s.electos[p] = lista.find((c) => c.partido === ganador)!;
  // A province that changes hands is read as a verdict on the President too, as much as the province weighs.
  if (datos.delPresidente === datos.eraDelPresidente) return;
  const srv = ctx.servicio<ServicioProvincias>('provincias');
  const peso = srv.get(p).poblacion / srv.todas().reduce((t, j) => t + j.poblacion, 0);
  ctx.aplicar([{ op: 'impacto_opinion', evento: datos.delPresidente ? 'triunfo_provincial' : 'derrota_provincial', factor: clamp(8 * peso, 0.2, 2) }], CAUSA);
}

function eleccion(ctx: Ctx, p: string, anio: number): void {
  const s = ctx.propio;
  const votos = votar(ctx, p, s.candidatos[p]!, ctx.hoy);
  const total = Object.values(votos).reduce((a, b) => a + b, 0);
  const m = calDe(ctx).voto.memoria;
  for (const c of s.candidatos[p]!) {
    // What the coalition got is shared as its parties stood before.
    const antes = juntos(ctx.estado, p, c.partido);
    for (const k of socios(ctx.estado, p, c.partido)) s.base[p]![k] = m * s.base[p]![k]! + (1 - m) * ((votos[c.partido] ?? 0) / total) * (s.base[p]![k]! / antes);
  }
  const r = escrutar(reglaDe(ctx, p).gana, votos);
  if ('ganador' in r) {
    informar(ctx, p, anio, 1, votos, r.ganador);
    return;
  }
  s.balotajes[p] = { fecha: ctx.hoy + calDe(ctx).calendario.balotaje, finalistas: r.balotaje, votos };
  informar(ctx, p, anio, 1, votos, null);
}

/** Run-off: those who lost their candidate go to the closest party, with some chance. */
function balotaje(ctx: Ctx, p: string, anio: number): void {
  const s = ctx.propio;
  const b = s.balotajes[p]!;
  delete s.balotajes[p];
  const { partidos } = part(ctx.estado);
  const lejos = (x: string, y: string) => Object.entries(partidos[x]!.ideologia).reduce((t, [e, v]) => t + Math.abs(v - partidos[y]!.ideologia[e as 'economia']), 0);
  const [a, c] = b.finalistas;
  const votos: Record<string, number> = { [a]: b.votos[a]!, [c]: b.votos[c]! };
  for (const [k, v] of Object.entries(b.votos)) {
    if (k === a || k === c) continue;
    const parte = clamp(0.5 + (lejos(k, c) - lejos(k, a)) / 400 + ctx.rngPropio.normal(0, 0.06), 0.1, 0.9);
    votos[a]! += Math.round(0.88 * v * parte);
    votos[c]! += Math.round(0.88 * v * (1 - parte));
  }
  informar(ctx, p, anio, 2, votos, votos[a]! >= votos[c]! ? a : c);
}

function asumir(ctx: Ctx, p: string, c: CandidatoProvincial, motivo: 'eleccion' | 'sucesion'): void {
  const s = ctx.propio;
  const anio = toYMD(ctx.hoy).y;
  // Elected, and since then President, Vice, convicted or gone: the running mate takes the province.
  const puede = c.personaje !== null && per(ctx.estado)[c.personaje]?.activo && !condenadoFirme(ctx.estado, c.personaje) && !roles(ctx.estado, c.personaje).some((r) => r === 'presidente' || r === 'vicepresidente');
  let id = puede ? c.personaje! : null;
  if (!id) {
    const nuevo = nuevoDirigente(ctx, p, c.partido || null, c.personaje === null ? c.nombre : inventarNombre(ctx));
    ctx.aplicar([{ op: 'incorporar_personaje', personaje: nuevo }], CAUSA);
    id = nuevo.id;
  }
  const previo = s.mandatos[p];
  const sigue = gobiernos(ctx.estado)[p]!.gobernador === id;
  ctx.aplicar([{ op: 'asumir_gobernacion', provincia: p, personaje: id, partido: c.partido || null }], CAUSA);
  // Completing somebody else's term does not count as one's own (⚠ it does in some provinces).
  s.mandatos[p] = motivo === 'sucesion' ? { personaje: id, inicio: previo?.inicio ?? anio, seguidos: 0 } : { personaje: id, inicio: anio, seguidos: sigue && previo?.personaje === id ? previo.seguidos + 1 : 1 };
  if (motivo === 'eleccion') s.referencia[p] = servicios(ctx.estado, p);
  ctx.emitir('provinciales.asume', { provincia: p, personaje: id, partido: c.partido, motivo, sigue }, CAUSA);
}

// ---------------------------------------------------------------- actions

const pFecha = z.object({ fecha: z.string() }).strict();
const pRespaldo = z.object({ provincia: z.string(), partido: z.string() }).strict();

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'provinciales.convocar',
    sistema: 'provinciales',
    nombre: 'Convocar las elecciones de la provincia',
    descripcion:
      'Cada provincia elige a sus autoridades sin intervención de la Nación (CN art. 122). El gobernador fija la fecha: el mismo día que las nacionales, o antes, para que no pese lo que pasa en el país. Si no la fija, se vota en la fecha habitual.',
    roles: ['gobernador:*'],
    etiquetas: ['electoral'],
    parametros: pFecha,
    disponible(ctx, actor, p: z.infer<typeof pFecha>) {
      const provincia = provinciaDeGobernador(actor)!;
      const r = reglaDe(ctx, provincia);
      const anio = proximaEleccion(r, toYMD(ctx.hoy).y);
      let dia: Day;
      try {
        dia = parseISO(p.fecha);
      } catch {
        return [`Fecha inválida: "${p.fecha}"`];
      }
      const motivos: string[] = [];
      if (prov(ctx.estado).fechas[provincia] !== undefined) motivos.push('La elección ya está convocada');
      if (prov(ctx.estado).electos[provincia]) motivos.push('La provincia ya votó');
      if (toYMD(dia).y !== anio) motivos.push(`La provincia vota en ${anio}`);
      if (weekday(dia) !== 0) motivos.push('Se vota un domingo');
      if (dia > diaDeElecciones(anio)) motivos.push('No puede ser después de la elección nacional');
      if (dia - ctx.hoy < calDe(ctx).calendario.convocatoria_min) motivos.push(`Hay que convocar con ${calDe(ctx).calendario.convocatoria_min} días de anticipación`);
      return motivos;
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['electoral'] }),
    ejecutar: (_ctx, actor, p: z.infer<typeof pFecha>) => [{ op: 'convocar_provincial', provincia: provinciaDeGobernador(actor)!, fecha: parseISO(p.fecha) }],
    ia: {
      candidatos(ctx, actor) {
        const provincia = provinciaDeGobernador(actor);
        const { y, m } = toYMD(ctx.hoy);
        if (!provincia || prov(ctx.estado).fechas[provincia] !== undefined || prov(ctx.estado).electos[provincia]) return [];
        const r = reglaDe(ctx, provincia);
        const anio = proximaEleccion(r, y);
        // They decide in the second half of the year before.
        if (anio !== y + 1 || m < 8) return [];
        const marcha = desempenoActual(ctx, provincia) * (campoDelPresidente(ctx.estado).includes(gobiernos(ctx.estado)[provincia]!.partido ?? '') ? 1 : -1);
        const aparte = r.fecha === 'nacional' ? domingoDelMes(anio, 6, 2) : fechaHabitual(r, anio);
        return [
          { params: { fecha: formatISO(diaDeElecciones(anio)) }, aportes: { reeleccion: 0.3 + 0.8 * marcha } },
          { params: { fecha: formatISO(aparte) }, aportes: { reeleccion: 0.4 - 0.4 * marcha } },
        ];
      },
    },
  },
  {
    id: 'provinciales.postularse',
    sistema: 'provinciales',
    nombre: 'Postularse a gobernador',
    descripcion: 'En tu provincia y por tu partido. Cada provincia limita cuántas veces seguidas se puede gobernar.',
    roles: ROLES_DIRIGENTE,
    etiquetas: ['electoral'],
    parametros: z.object({}).strict(),
    disponible(ctx, actor) {
      const x = per(ctx.estado)[actor.id];
      if (!x?.partido) return ['Necesita un partido'];
      const r = reglaDe(ctx, x.provincia);
      const { y } = toYMD(ctx.hoy);
      const s = prov(ctx.estado);
      if (!eligeGobernador(r, y) || s.electos[x.provincia]) return ['Su provincia no elige gobernador en lo que queda del año'];
      if (s.candidatos[x.provincia]) return ['Ya cerró el plazo para registrar candidaturas'];
      if (s.postulados.includes(actor.id)) return ['Ya se postuló'];
      if (s.mandatos[x.provincia]?.personaje === actor.id && !puedeSeguir(r, s.mandatos[x.provincia]!.seguidos)) return ['La Constitución de su provincia no le permite otro mandato seguido'];
      return elegibles(ctx, x.provincia, x.partido, y).some((e) => e.id === actor.id) ? [] : ['Su cargo actual, una candidatura nacional o una condena se lo impiden'];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['electoral'] }),
    ejecutar: (_ctx, actor) => [{ op: 'postular_gobernador', personaje: actor.id }, { op: 'hecho', tipo: 'postulacion', etiquetas: ['gobernador'], actores: [actor.id], importancia: 2 }],
  },
  {
    id: 'provinciales.respaldar',
    sistema: 'provinciales',
    nombre: 'Respaldar a un candidato a gobernador',
    descripcion: 'El presidente se juega en una provincia. Si ahí lo quieren, suma; si no, hunde a su candidato. El gobernador rival no lo olvida.',
    roles: ['presidente'],
    etiquetas: ['electoral', 'federal'],
    parametros: pRespaldo,
    disponible(ctx, _a, p: z.infer<typeof pRespaldo>) {
      const s = prov(ctx.estado);
      const lista = s.candidatos[p.provincia];
      if (!s.base[p.provincia]) return [`Jurisdicción inexistente: "${p.provincia}"`];
      if (!lista || s.electos[p.provincia]) return ['Esa provincia no tiene una elección en marcha'];
      if (s.respaldos[p.provincia]) return ['Ya respaldaste a un candidato en esa provincia'];
      return lista.some((c) => c.partido === p.partido) ? [] : [`"${p.partido}" no tiene candidato en esa provincia`];
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['electoral'] }),
    ejecutar(ctx, actor, p: z.infer<typeof pRespaldo>) {
      const c = prov(ctx.estado).candidatos[p.provincia]!.find((x) => x.partido === p.partido)!;
      const gob = gobiernos(ctx.estado)[p.provincia]!;
      return [
        { op: 'respaldar_candidato', provincia: p.provincia, partido: p.partido },
        ...(c.personaje && c.personaje !== actor.id ? [{ op: 'relacion' as const, de: c.personaje, hacia: actor.id, valor: 15, texto: 'Hizo campaña con él', dias: 730 }] : []),
        ...(gob.gobernador && gob.partido !== p.partido && gob.gobernador !== actor.id ? [{ op: 'relacion' as const, de: gob.gobernador, hacia: actor.id, valor: -20, texto: 'Hizo campaña en su contra', dias: 730 }] : []),
        { op: 'hecho', tipo: 'respaldo_presidencial', etiquetas: [p.provincia, p.partido], actores: [actor.id], importancia: 2 },
      ];
    },
    ia: {
      candidatos(ctx, actor) {
        if (!actor.roles.includes('presidente')) return [];
        const s = prov(ctx.estado);
        const campo = campoDelPresidente(ctx.estado);
        return Object.entries(s.candidatos).flatMap(([p, lista]) => {
          const marcha = desempenoActual(ctx, p);
          const suyo = lista.find((c) => campo.includes(c.partido));
          if (!suyo || s.electos[p] || s.respaldos[p] || marcha <= 0.1) return [];
          const rival = gobiernos(ctx.estado)[p]!;
          const precio = rival.gobernador && rival.partido !== suyo.partido ? 0.2 + 0.2 * Math.max(0, opinionEntre(ctx.estado, rival.gobernador, actor.id, ctx.hoy) / 100) : 0;
          return [{ params: { provincia: p, partido: suyo.partido }, aportes: { liderazgo_partido: 0.5 * marcha + 0.2, imagen: 0.2, estabilidad: -precio } }];
        });
      },
    },
  },
];

// ---------------------------------------------------------------- system

interface DatosGobiernos { gobiernos: Record<string, { mandato?: number }> }

/** First day: where each party stands in its own province, and how many terms each governor has in a row. */
function iniciar(ctx: Ctx): void {
  const s = ctx.propio;
  const nacional = (ctx.estado.elecciones as EstadoElecciones).base;
  const { id } = ctx.estado.meta.escenario;
  const datos = ctx.contenido<Scenario[]>('nucleo.escenarios').find((e) => e.id === id)?.datos.provincias as DatosGobiernos | undefined;
  for (const [p, r] of Object.entries(calDe(ctx).jurisdicciones)) {
    const g = gobiernos(ctx.estado)[p]!;
    s.base[p] = conVentaja(nacional[p] ?? {}, g.partido, calDe(ctx).voto.ventaja_inicial);
    s.referencia[p] = servicios(ctx.estado, p);
    const { y, m, d } = toYMD(ctx.hoy);
    const ultimo = [0, 1, 2, 3].map((k) => (m === 12 && d >= 10 ? y : y - 1) - k).find((a) => eligeGobernador(r, a))!;
    if (g.gobernador) s.mandatos[p] = { personaje: g.gobernador, inicio: ultimo, seguidos: datos?.gobiernos[p]?.mandato ?? 1 };
  }
}

export const sistemaProvinciales: SystemDef<EstadoProvinciales> = {
  id: 'provinciales',
  version: 1,
  dependeDe: ['elecciones', 'provincias', 'sociedad', 'fiscal', 'partidos', 'actores', 'justicia'],
  contenido: [{ tipo: 'provinciales.reglas', archivo: 'elecciones/provinciales.yaml', esquema: () => esquemaProvinciales() }],
  acciones: ACCIONES,
  tiposEfecto: [
    {
      op: 'convocar_provincial',
      esquema: () => z.object({ op: z.literal('convocar_provincial'), provincia: z.string(), fecha: z.number().int() }).strict(),
      verificar(e, rt) {
        if (!gobiernos(rt.state)[e.provincia as string]) throw new EffectError(`convocar_provincial: jurisdicción inexistente "${String(e.provincia)}"`);
      },
      aplicar(e, causa, rt) {
        prov(rt.state).fechas[e.provincia as string] = e.fecha as Day;
        rt.history.add({ id: rt.nextId('hecho'), dia: rt.today, tipo: 'convocatoria_provincial', etiquetas: [e.provincia as string], actores: [], datos: { fecha: e.fecha }, importancia: 2, causa });
        rt.bus.emit({ nombre: 'provinciales.convocatoria', datos: { provincia: e.provincia, fecha: e.fecha }, dia: rt.today, causa });
      },
    },
    {
      op: 'postular_gobernador',
      esquema: () => z.object({ op: z.literal('postular_gobernador'), personaje: z.string() }).strict(),
      verificar(e, rt) {
        if (!per(rt.state)[e.personaje as string]) throw new EffectError('postular_gobernador: personaje inexistente');
      },
      aplicar(e, _causa, rt) {
        prov(rt.state).postulados.push(e.personaje as string);
      },
    },
    {
      op: 'respaldar_candidato',
      esquema: () => z.object({ op: z.literal('respaldar_candidato'), provincia: z.string(), partido: z.string() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        prov(rt.state).respaldos[e.provincia as string] = e.partido as string;
      },
    },
  ],
  estadoInicial: () => ({ base: {}, mandatos: {}, referencia: {}, fechas: {}, candidatos: {}, postulados: [], respaldos: {}, balotajes: {}, electos: {}, historial: [] }),
  procesos: [
    {
      id: 'provinciales.dia',
      // After the national election of the day, and after its 10 December handover.
      fase: 'elecciones',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const s = ctx.propio;
        if (!eleccionesProvincialesHistoricasDisponibles(ctx.estado,ctx.hoy)) return;
        if (Object.keys((ctx.estado.elecciones as EstadoElecciones).base).length === 0) return;
        if (Object.keys(s.base).length === 0) iniciar(ctx);
        const cal = calDe(ctx);
        const { y, m, d } = toYMD(ctx.hoy);
        for (const [p, r] of Object.entries(cal.jurisdicciones)) {
          if(!provinciaHistoricaDisponible(ctx.estado,ctx.hoy,p))continue;
          const g = gobiernos(ctx.estado)[p]!;
          // CN art. 122: the province's own line of succession. An intervened province waits for its election.
          if (!g.gobernador && !g.intervencion && s.mandatos[p]) asumir(ctx, p, { partido: g.partido ?? '', personaje: null, nombre: inventarNombre(ctx) }, 'sucesion');
          if (s.balotajes[p] && ctx.hoy >= s.balotajes[p]!.fecha) balotaje(ctx, p, y);
          if (m === 12 && d === 10 && s.electos[p]) {
            const c = s.electos[p]!;
            for (const x of ['electos', 'fechas', 'candidatos', 'respaldos'] as const) delete s[x][p];
            asumir(ctx, p, c, 'eleccion');
            continue;
          }
          // Already held this year (whoever won took office on 10 December), or not its turn.
          if (s.electos[p] || s.balotajes[p] || !eligeGobernador(r, y) || s.mandatos[p]?.inicio === y) continue;
          if (s.fechas[p] === undefined && ctx.hoy >= fechaHabitual(r, y) - cal.calendario.convocatoria_min) ctx.aplicar([{ op: 'convocar_provincial', provincia: p, fecha: Math.max(fechaHabitual(r, y), domingoDesde(ctx.hoy + cal.calendario.candidaturas)) }], CAUSA);
          const fecha = s.fechas[p];
          if (fecha === undefined) continue;
          if (ctx.hoy > fecha) {
            delete s.fechas[p]; // a date that was never held (a game loaded too late in the year)
            continue;
          }
          if (!s.candidatos[p] && ctx.hoy >= fecha - cal.calendario.candidaturas) oficializar(ctx, p, y);
          if (ctx.hoy === fecha) eleccion(ctx, p, y);
        }
      },
    },
  ],
};

/** The first Sunday from a day on (a game loaded after the usual date still votes this year). */
const domingoDesde = (dia: Day): Day => dia + ((7 - weekday(dia)) % 7);

export type { Effect };
export * from './modelo';
