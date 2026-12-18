/**
 * What a politician who is not the President does (Etapa 12B, D-088): a
 * governor's works, taxes and wages, asking the Nation for money, and what
 * anybody in office does to be known. The player who sits in Congress is asked
 * before each vote.
 *
 * Other characters could take these actions too; the AI does not yet.
 */
import { fechaTexto } from '../../core/regimen';
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import type { Actor } from '../../core/actors';
import type { Cause } from '../../core/cause';
import { clamp } from '../../core/dmath';
import type { Effect, EffectTypeDef } from '../../core/effects';
import { EffectError } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { SimContext, SystemDef } from '../../core/system';
import type { EstadoActores } from '../actores';
import { camaraDeLegislador, enTramite, habilitado, ROLES_LEGISLADOR, type EstadoCongreso, type Proyecto } from '../congreso';
import { efectosAtn } from '../ejecutivo/atn';
import type { EstadoFiscal } from '../fiscal/modelo';
import { opinionEntre, presidenteActual } from '../provincias/dinamica';
import { SERVICIOS, type EstadoSociedad, type Servicio } from '../sociedad';

export interface EstadoCarrera {
  /** −1..1: what people think of their governor, beyond services and accounts. It fades. */
  imagen: Record<string, number>;
}

const numero = z.number();
export const esquemaCarrera = () => z
  .object({
    estado: z.enum(['a_calibrar', 'calibrado']),
    imagen_se_olvida: numero.min(0).max(1),
    obra: z.object({ espera: z.number().int(), chica: z.object({ costo: numero, puntos: numero, imagen: numero }).strict(), grande: z.object({ costo: numero, puntos: numero, imagen: numero }).strict() }).strict(),
    impuestos: z.object({ espera: z.number().int(), cambio: numero, imagen: numero }).strict(),
    sueldos: z.object({ espera: z.number().int(), cambio: numero, imagen: numero, servicios: numero }).strict(),
    fondos: z.object({ espera: z.number().int(), chico: numero, mediano: numero, grande: numero }).strict(),
    recorrer: z.object({ espera: z.number().int(), imagen: numero, notoriedad: numero }).strict(),
    hablar: z.object({ espera: z.number().int(), notoriedad: numero, relacion: numero }).strict(),
  })
  .strict();
export type DatosCarrera = z.infer<ReturnType<typeof esquemaCarrera>>;

const calDe = (ctx: { contenido<T>(t: string): T }) => ctx.contenido<DatosCarrera>('carrera.calibracion');
const fiscal = (estado: GameState) => estado.fiscal as EstadoFiscal;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;
const cong = (estado: GameState) => estado.congreso as EstadoCongreso;
const provinciaDe = (a: Pick<Actor, 'roles'>) => a.roles.find((r) => r.startsWith('gobernador:'))!.slice('gobernador:'.length);
const acto = (materias: string[]) => ({ instrumento: 'acto_politico' as const, materias });

/** Days until something can be done again; empty if it can be done now. */
function descanso(ctx: SimContext, actor: Actor, tipo: string, dias: number, etiqueta?: string): string[] {
  const u = ctx.historial.last({ tipo, actor: actor.id, ...(etiqueta ? { etiqueta } : {}) });
  return u && ctx.hoy - u.dia < dias ? [`Es muy pronto: se puede de nuevo el ${fechaTexto(ctx.estado, u.dia + dias)}`] : [];
}
const anotar = (actor: Actor, tipo: string, etiquetas: string[], importancia = 2): Effect => ({ op: 'hecho', tipo, etiquetas, actores: [actor.id], importancia });
const carisma = (ctx: SimContext, id: string) => (per(ctx.estado)[id]?.rasgos.carisma ?? 50) / 50;

const ROLES_EN_CARGO = ['gobernador:*', ...ROLES_LEGISLADOR, 'vicepresidente'];

interface PObra { servicio: Servicio; tamano: 'chica' | 'grande' }
interface PFondos { monto: 'chico' | 'mediano' | 'grande'; proyecto?: string | undefined }

const ACCIONES: ActionDef<any>[] = [
  {
    id: 'carrera.obra',
    sistema: 'carrera',
    nombre: 'Hacer una obra en la provincia',
    descripcion: 'Escuelas, hospitales, viviendas o patrulleros. La paga la caja de la provincia hoy, y mejora el servicio de a poco. Se inaugura con cinta.',
    roles: ['gobernador:*'],
    etiquetas: ['provincia'],
    parametros: z.object({ servicio: z.enum(SERVICIOS), tamano: z.enum(['chica', 'grande']) }).strict(),
    disponible: (ctx, actor, p: PObra) => descanso(ctx, actor, 'obra_provincial', calDe(ctx).obra.espera, p.servicio),
    encuadre: () => acto(['provincial']),
    ejecutar(ctx, actor, p: PObra) {
      const provincia = provinciaDe(actor);
      const k = calDe(ctx).obra[p.tamano];
      return [
        { op: 'caja_provincial', provincia, monto: -k.costo * fiscal(ctx.estado).provincias[provincia]!.gasto },
        { op: 'mejorar_servicio', provincia, servicio: p.servicio, puntos: k.puntos }, { op: 'imagen_gobernador', provincia, puntos: k.imagen },
        anotar(actor, 'obra_provincial', [p.servicio, provincia]),
      ];
    },
  },
  {
    id: 'carrera.impuestos',
    sistema: 'carrera',
    nombre: 'Cambiar los impuestos de la provincia',
    descripcion: 'Ingresos Brutos, Inmobiliario y Patentes. Subirlos ordena la caja y enoja a todos; bajarlos, al revés.',
    roles: ['gobernador:*'],
    etiquetas: ['provincia'],
    parametros: z.object({ cambio: z.enum(['subir', 'bajar']) }).strict(),
    disponible: (ctx, actor) => descanso(ctx, actor, 'impuestos_provinciales', calDe(ctx).impuestos.espera),
    encuadre: () => acto(['provincial']),
    ejecutar(ctx, actor, p: { cambio: 'subir' | 'bajar' }) {
      const provincia = provinciaDe(actor);
      const k = calDe(ctx).impuestos;
      const s = p.cambio === 'subir' ? 1 : -1;
      return [{ op: 'cuentas_provinciales', provincia, propios: s * k.cambio, gasto: 0 }, { op: 'imagen_gobernador', provincia, puntos: -s * k.imagen }, anotar(actor, 'impuestos_provinciales', [p.cambio, provincia])];
    },
  },
  {
    id: 'carrera.sueldos',
    sistema: 'carrera',
    nombre: 'Cambiar los sueldos de los empleados provinciales',
    descripcion: 'Docentes, médicos y policías. Un aumento se festeja y se paga todos los meses; un recorte salva la caja y resiente los servicios.',
    roles: ['gobernador:*'],
    etiquetas: ['provincia'],
    parametros: z.object({ cambio: z.enum(['aumentar', 'recortar']) }).strict(),
    disponible: (ctx, actor) => descanso(ctx, actor, 'sueldos_provinciales', calDe(ctx).sueldos.espera),
    encuadre: () => acto(['provincial', 'laboral']),
    ejecutar(ctx, actor, p: { cambio: 'aumentar' | 'recortar' }) {
      const provincia = provinciaDe(actor);
      const k = calDe(ctx).sueldos;
      const s = p.cambio === 'aumentar' ? 1 : -1;
      return [
        { op: 'cuentas_provinciales', provincia, propios: 0, gasto: s * k.cambio }, { op: 'imagen_gobernador', provincia, puntos: s * k.imagen },
        ...SERVICIOS.map((servicio) => ({ op: 'mejorar_servicio' as const, provincia, servicio, puntos: s * k.servicios })), anotar(actor, 'sueldos_provinciales', [p.cambio, provincia]),
      ];
    },
  },
  {
    id: 'carrera.pedir_fondos',
    sistema: 'carrera',
    nombre: 'Pedirle plata a la Nación',
    descripcion: 'Viajás a la Casa Rosada con la carpeta bajo el brazo. El presidente decide según cómo se llevan y qué le das: el voto de tus legisladores para un proyecto suyo ayuda mucho.',
    roles: ['gobernador:*'],
    etiquetas: ['provincia', 'negociacion'],
    parametros: z.object({ monto: z.enum(['chico', 'mediano', 'grande']), proyecto: z.string().optional() }).strict(),
    disponible(ctx, actor, p: PFondos) {
      const pres = presidenteActual(ctx.estado);
      const monto = calDe(ctx).fondos[p.monto] * fiscal(ctx.estado).provincias[provinciaDe(actor)]!.gasto;
      const proy = p.proyecto === undefined ? undefined : cong(ctx.estado).proyectos[p.proyecto];
      return [
        ...(pres && pres !== actor.id ? [] : ['No hay a quién pedirle']), ...descanso(ctx, actor, 'pedido_de_fondos', calDe(ctx).fondos.espera),
        ...(monto > fiscal(ctx.estado).fondoAtn ? ['El Fondo de ATN de la Nación no tiene tanto'] : []),
        ...(p.proyecto !== undefined && !(proy && proy.tipo === 'ley' && proy.autor === pres && enTramite(proy) && proy.compromisos[actor.id] === undefined) ? ['Ese proyecto no es del presidente, o ya no se trata'] : []),
      ];
    },
    encuadre: () => acto(['federal']),
    ejecutar(ctx, actor, p: PFondos) {
      const provincia = provinciaDe(actor);
      const pres = presidenteActual(ctx.estado)!;
      const monto = Math.round(calDe(ctx).fondos[p.monto] * fiscal(ctx.estado).provincias[provincia]!.gasto);
      const tamano = { chico: 0.15, mediano: 0.35, grande: 0.6 }[p.monto];
      const opinion = opinionEntre(ctx.estado, pres, actor.id, ctx.hoy) / 100;
      return [
        anotar(actor, 'pedido_de_fondos', [p.monto, provincia]),
        {
          op: 'decision', actor: pres, tipo: 'pedido_de_fondos', titulo: `${per(ctx.estado)[actor.id]!.nombre} te pide ATN para su provincia`,
          descripcion: `Son ${monto.toLocaleString('es-AR')} millones de pesos.${p.proyecto ? ` A cambio, sus legisladores apoyan el ${p.proyecto}.` : ' No ofrece nada a cambio.'}`,
          opciones: [
            {
              id: 'dar', texto: 'Mandarle la plata', aportes: { estabilidad: clamp(0.25 + 0.5 * opinion + (p.proyecto ? 0.6 : 0) - tamano, -1, 1), imagen: -0.05 },
              efectos: [...efectosAtn(ctx, pres, actor.id, provincia, monto, ['pedido']), ...(p.proyecto ? [{ op: 'comprometer_apoyo' as const, proyecto: p.proyecto, personaje: actor.id, provincia }] : []), { op: 'imagen_gobernador', provincia, puntos: 0.06 }],
            },
            { id: 'negar', texto: 'Decirle que no hay plata', aportes: {}, efectos: [{ op: 'relacion', de: actor.id, hacia: pres, valor: -8, texto: 'Le negó fondos para la provincia', dias: 300 }] },
          ],
          vence_en_dias: 10, por_defecto: 'negar',
        },
      ];
    },
  },
  {
    id: 'carrera.recorrer',
    sistema: 'carrera',
    nombre: 'Recorrer la provincia',
    descripcion: 'Mates, selfies y problemas anotados en una libreta. Rinde más si tenés carisma.',
    roles: ['gobernador:*'],
    etiquetas: ['provincia'],
    parametros: z.object({}).strict(),
    disponible: (ctx, actor) => descanso(ctx, actor, 'recorrida', calDe(ctx).recorrer.espera),
    encuadre: () => acto(['provincial']),
    ejecutar(ctx, actor) {
      const k = calDe(ctx).recorrer;
      return [{ op: 'imagen_gobernador', provincia: provinciaDe(actor), puntos: k.imagen * carisma(ctx, actor.id) }, { op: 'sumar', ruta: `actores.personajes.${actor.id}.notoriedad`, valor: k.notoriedad }, anotar(actor, 'recorrida', [], 1)];
    },
  },
  {
    id: 'carrera.hablar',
    sistema: 'carrera',
    nombre: 'Hablar del Gobierno en los medios',
    descripcion: 'Te hace más conocido, que es lo que hace falta para ganar una elección grande. El presidente toma nota de lo que digas, y los demás también.',
    roles: ROLES_EN_CARGO,
    etiquetas: ['medios'],
    parametros: z.object({ postura: z.enum(['defender', 'criticar', 'denunciar']) }).strict(),
    disponible: (ctx, actor) => [...(presidenteActual(ctx.estado) ? [] : ['No hay presidente de quien hablar']), ...descanso(ctx, actor, 'declaracion', calDe(ctx).hablar.espera)],
    encuadre: () => acto(['politica']),
    ejecutar(ctx, actor, p: { postura: 'defender' | 'criticar' | 'denunciar' }) {
      const k = calDe(ctx).hablar;
      const pres = presidenteActual(ctx.estado)!;
      const fuerza = { defender: 1, criticar: -1, denunciar: -2 }[p.postura];
      return [
        { op: 'sumar', ruta: `actores.personajes.${actor.id}.notoriedad`, valor: k.notoriedad * carisma(ctx, actor.id) * (p.postura === 'denunciar' ? 1.6 : 1) },
        { op: 'relacion', de: pres, hacia: actor.id, valor: k.relacion * fuerza, texto: { defender: 'Lo defendió en público', criticar: 'Lo criticó en público', denunciar: 'Lo denunció por televisión' }[p.postura], dias: 240 },
        ...(p.postura === 'denunciar' ? [{ op: 'impacto_opinion' as const, evento: 'papelon', factor: 0.4 }] : []), anotar(actor, 'declaracion', [p.postura]),
      ];
    },
  },
  {
    id: 'carrera.buscar_voto',
    sistema: 'carrera',
    nombre: 'Buscar el voto de otro legislador',
    descripcion: 'Un café en el bar del anexo. Si lo convencés, anuncia su voto. Pesa lo que piensa del proyecto y cómo se llevan.',
    roles: ROLES_LEGISLADOR,
    etiquetas: ['congreso', 'negociacion'],
    parametros: z.object({ proyecto: z.string(), a: z.string(), voto: z.enum(['si', 'no']) }).strict(),
    disponible(ctx, actor, p: { proyecto: string; a: string }) {
      const proy = cong(ctx.estado).proyectos[p.proyecto];
      const otro = ctx.estado.nucleo.actores[p.a];
      return [
        ...(proy && enTramite(proy) ? [] : ['Ese proyecto no está en tratamiento']), ...(otro && otro.id !== actor.id && camaraDeLegislador(otro) ? [] : ['Tiene que ser otro legislador']),
        ...(proy?.votosAnunciados[p.a] ? ['Ya anunció su voto'] : []), ...descanso(ctx, actor, 'cafe_de_pasillo', 7), ...(ctx.historial.last({ tipo: 'cafe_de_pasillo', actor: actor.id, etiqueta: `${p.proyecto}:${p.a}` }) ? ['Ya se lo pediste'] : []),
      ];
    },
    encuadre: () => acto(['congreso']),
    ejecutar(ctx, actor, p: { proyecto: string; a: string; voto: 'si' | 'no' }) {
      const proy = cong(ctx.estado).proyectos[p.proyecto]!;
      const opinion = opinionEntre(ctx.estado, p.a, actor.id, ctx.hoy) / 100;
      const delAutor = opinionEntre(ctx.estado, p.a, proy.autor, ctx.hoy) / 100;
      const hacia = p.voto === 'si' ? 1 : -1;
      return [
        anotar(actor, 'cafe_de_pasillo', [`${p.proyecto}:${p.a}`], 1),
        {
          op: 'decision', actor: p.a, tipo: 'cafe_de_pasillo', titulo: `${per(ctx.estado)[actor.id]!.nombre} te pide que votes ${p.voto === 'si' ? 'a favor' : 'en contra'} del ${proy.titulo}`,
          opciones: [
            { id: 'aceptar', texto: 'Dar la palabra', aportes: { liderazgo_partido: clamp(0.8 * opinion + 0.4 * hacia * delAutor, -1, 1), ascenso: 0.1 }, efectos: [{ op: 'anunciar_voto', proyecto: p.proyecto, personaje: p.a, voto: p.voto }] },
            { id: 'esquivar', texto: 'Cambiar de tema', aportes: {}, efectos: [] },
          ],
          vence_en_dias: 10, por_defecto: 'esquivar',
        },
      ];
    },
  },
];

// ---------------------------------------------------------------- effects

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };
const conProvincia = (op: string, extra: z.ZodRawShape) => () => z.object({ op: z.literal(op), provincia: z.string(), ...extra }).strict();
const existe = (x: unknown, rt: { state: GameState }) => {
  const e = x as { op: string; provincia: string };
  if (!fiscal(rt.state).provincias[e.provincia]) throw new EffectError(`${e.op}: jurisdicción inexistente "${e.provincia}"`);
};
const TIPOS_EFECTO: TipoEfecto[] = [
  { op: 'caja_provincial', esquema: conProvincia('caja_provincial', { monto: z.number() }), verificar: existe, aplicar: (e, _c, rt) => void (fiscal(rt.state).provincias[e.provincia as string]!.saldo += e.monto as number) },
  {
    // Lasting changes to what the province collects and spends (fractions).
    op: 'cuentas_provinciales', esquema: conProvincia('cuentas_provinciales', { propios: z.number().gt(-1), gasto: z.number().gt(-1) }), verificar: existe,
    aplicar(e, _c, rt) {
      const b = fiscal(rt.state).base.provincias[e.provincia as string]!;
      b.propios *= 1 + (e.propios as number);
      b.gasto *= 1 + (e.gasto as number);
    },
  },
  {
    op: 'mejorar_servicio', esquema: conProvincia('mejorar_servicio', { servicio: z.enum(SERVICIOS), puntos: z.number() }), verificar: existe,
    aplicar(e, _c, rt) {
      const b = (rt.state.sociedad as EstadoSociedad).base[e.provincia as string];
      if (b) b[e.servicio as Servicio] = clamp(b[e.servicio as Servicio] + (e.puntos as number), 0, 100);
    },
  },
  {
    op: 'imagen_gobernador', esquema: conProvincia('imagen_gobernador', { puntos: z.number() }), verificar: existe,
    aplicar(e, _c, rt) {
      const { imagen } = rt.state.carrera as EstadoCarrera;
      imagen[e.provincia as string] = clamp((imagen[e.provincia as string] ?? 0) + (e.puntos as number), -1, 1);
    },
  },
];

// ---------------------------------------------------------------- system

const CAUSA: Cause = { tipo: 'proceso', id: 'carrera.dia' };
const VOTO = 'voto:';

/** Bills that can reach the floor of a chamber within a week. */
const porVotarse = (estado: GameState, hoy: number, camara: string): Proyecto[] =>
  Object.values(cong(estado).proyectos).filter((p) => p.etapa === 'orden_del_dia' && (p.tipo === 'control' ? !p.control!.pronunciamientos[camara as 'senado'] : p.camara === camara) && p.revisar <= hoy + 7 && habilitado(estado, hoy, p.id));

export const sistemaCarrera: SystemDef<EstadoCarrera> = {
  id: 'carrera',
  version: 1,
  dependeDe: ['actores', 'congreso', 'ejecutivo', 'fiscal', 'sociedad', 'provincias'],
  contenido: [{ tipo: 'carrera.calibracion', archivo: 'carrera/calibracion.yaml', esquema: () => esquemaCarrera() }],
  acciones: ACCIONES,
  tiposEfecto: TIPOS_EFECTO,
  estadoInicial: () => ({ imagen: {} }),
  procesos: [
    {
      id: 'carrera.dia',
      fase: 'instituciones',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const { imagen } = ctx.propio;
        for (const p of Object.keys(imagen)) imagen[p]! *= 1 - calDe(ctx).imagen_se_olvida / 30;
        // Nobody votes for the player: before each vote, they are asked (an absent player is an absent legislator).
        for (const a of Object.values(ctx.estado.nucleo.actores)) {
          const camara = a.controlador === 'jugador' ? camaraDeLegislador(a) : null;
          if (!camara) continue;
          for (const p of porVotarse(ctx.estado, ctx.hoy, camara)) {
            const tipo = `${VOTO}${p.id}:${camara}:${p.votaciones.length}`;
            if (p.votosAnunciados[a.id] || ctx.decisionesDe(a.id).some((d) => d.tipo.startsWith(`${VOTO}${p.id}:`)) || ctx.historial.last({ etiqueta: tipo })) continue;
            const voltea = p.tipo === 'control';
            const opcion = (id: 'si' | 'no' | 'abstencion', texto: string) => ({ id, texto, aportes: {}, efectos: [{ op: 'anunciar_voto' as const, proyecto: p.id, personaje: a.id, voto: id }] });
            ctx.aplicar(
              [
                { op: 'hecho', tipo: 'aviso_de_votacion', etiquetas: [tipo], actores: [a.id], importancia: 1 },
                {
                  op: 'decision', actor: a.id, tipo, titulo: `Se vota: ${p.titulo}`, descripcion: `Lo impulsa ${per(ctx.estado)[p.mocion?.impulsor ?? p.autor]?.nombre ?? 'el Ejecutivo'}. Si no contestás, figurás ausente.`,
                  opciones: [opcion('si', voltea ? 'Voltear el decreto' : 'Votar a favor'), opcion('no', voltea ? 'Dejarlo en pie' : 'Votar en contra'), opcion('abstencion', 'Abstenerme'), { id: 'ausente', texto: 'Irme al baño justo en ese momento', aportes: {}, efectos: [] }],
                  vence_en_dias: 5, por_defecto: 'ausente',
                },
              ],
              CAUSA,
            );
          }
        }
      },
    },
  ],
};
