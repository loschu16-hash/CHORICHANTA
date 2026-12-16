/**
 * The President's actions for a new revenue-sharing regime (Etapa 5C4, CN art.
 * 75 inc. 2, D-046): call the governors to an agreement, send the
 * law-agreement to the Senate, and ask a province to approve it. Each governor
 * decides with their own AI (D-023), or as a player, by what their province gains.
 */
import { z } from 'zod';
import type { ActionDef } from '../../core/actions';
import { toYMD } from '../../core/calendar';
import { clamp } from '../../core/dmath';
import type { Effect } from '../../core/effects';
import type { SimContext } from '../../core/system';
import type { EstadoActores } from '../actores/modelo';
import { legislar, motivosParaLegislar, type MedidaPorLey } from '../congreso/legislativo';
import { ACCION_LEY_CONVENIO, coparticipacionVigente, provinciasQueAprueban, repartoPorPoblacion, variaciones, type Convenio } from '../fiscal/convenio';
import type { EstadoFiscal } from '../fiscal/modelo';
import { aliados, type EstadoPartidos } from '../partidos';
import type { EstadoProvincias, ServicioProvincias } from '../provincias';
import { opinionEntre, presidenteActual } from '../provincias/dinamica';
import { efectosAtn, encuadreAtn, motivosAtn, relativoAtn } from './atn';
import type { EstadoEjecutivo } from './modelo';

const fiscal = (ctx: Pick<SimContext, 'estado'>) => ctx.estado.fiscal as EstadoFiscal;
const gobernador = (ctx: Pick<SimContext, 'estado'>, provincia: string) => {
  const j = (ctx.estado.provincias as EstadoProvincias).jurisdicciones[provincia];
  return j && !j.intervencion ? j.gobernador : null;
};
const DIAS_RESPUESTA = 10;
const pct = (x: number) => `${x >= 0 ? '+' : ''}${(Math.round(x * 1000) / 10).toLocaleString('es-AR')} %`;
const tipoDecision = (convenio: string, provincia: string) => `convenio:${convenio}:${provincia}`;
const sinAgenda = (ctx: SimContext) =>
  (ctx.estado.ejecutivo as EstadoEjecutivo).agenda.disponibles > 0 ? [] : ['No quedan turnos en la agenda presidencial de esta semana'];
const costoAgenda: Effect = { op: 'sumar', ruta: 'ejecutivo.agenda.disponibles', valor: -1 };

/** The question to a governor. ⚠ A calibrar: gaining or losing 10 % of what the province gets today weighs the most it can. */
function consultar(ctx: SimContext, c: Pick<Convenio, 'id' | 'nacion' | 'secundaria'>, provincia: string, que: 'acuerdo' | 'ley', atn?: number): Effect[] {
  const g = gobernador(ctx, provincia);
  const pres = presidenteActual(ctx.estado);
  if (!g || !pres) return [];
  const personajes = (ctx.estado.actores as EstadoActores).personajes;
  const [mio, suyo] = [personajes[g]?.partido, personajes[pres]?.partido];
  const aliado = !!mio && !!suyo && aliados(ctx.estado.partidos as EstadoPartidos, suyo).includes(mio);
  const cambio = variaciones(ctx, c)[provincia] ?? 0;
  const responder = (respuesta: 'si' | 'no'): Effect => ({ op: 'responder_convenio', convenio: c.id, provincia, respuesta });
  const pregunta = que === 'acuerdo' ? 'Firmar el acuerdo' : 'Hacer aprobar por tu provincia la ley';
  return [
    {
      op: 'decision',
      actor: g,
      tipo: tipoDecision(c.id, provincia),
      titulo: `${pregunta} de una nueva coparticipación: tu provincia recibiría ${pct(cambio)}${atn ? `, con ${Math.round(atn).toLocaleString('es-AR')} MARS de ATN` : ''}`,
      opciones: [
        {
          id: 'aceptar',
          texto: que === 'acuerdo' ? 'Firmar' : 'Aprobar la ley',
          efectos: [responder('si'), ...(atn ? efectosAtn(ctx, pres, g, provincia, atn) : [])],
          aportes: {
            fondos_provincia: clamp(10 * cambio + (atn ? 2 * relativoAtn(ctx, provincia, atn) : 0), -1, 1),
            estabilidad: 0.1,
            // Voters punish a governor who gives the province's money away.
            reeleccion: 0.3 * (opinionEntre(ctx.estado, g, pres, ctx.hoy) / 100) + 0.5 * clamp(10 * cambio, -1, 1),
            liderazgo_partido: aliado ? 0.2 : -0.2,
          },
        },
        { id: 'rechazar', texto: 'No', efectos: [responder('no')], aportes: {} },
      ],
      vence_en_dias: DIAS_RESPUESTA,
      por_defecto: 'rechazar',
    },
  ];
}

const leyConvenio = (ctx: SimContext, c: Convenio) => ({
  titulo: `Ley-convenio de coparticipación: ${c.nacion.toLocaleString('es-AR')} % para la Nación`,
  clave: 'coparticipacion',
  materias: ['coparticipacion'],
  orientacion: c.nacion <= coparticipacionVigente(ctx).primaria.nacion ? 'mas_federal' : 'menos_federal',
});

/** Once promulgated, the provinces that did not sign the agreement are asked to approve the law. */
export const MEDIDAS_LEY_CONVENIO: Record<string, MedidaPorLey> = {
  [ACCION_LEY_CONVENIO]: (ctx, _p, ley) => {
    const c = fiscal(ctx).convenio;
    const faltan = c ? provinciasQueAprueban(fiscal(ctx)).filter((p) => c.respuestas[p] !== 'si') : [];
    return [{ op: 'avanzar_convenio', ley: ley.ley }, ...faltan.flatMap((p) => consultar(ctx, c!, p, 'ley'))];
  },
};

interface ParamsAcuerdo {
  nacion: number;
  poblacion: number;
}
interface ParamsAdhesion {
  provincia: string;
  atn?: number;
}

export const ACCIONES_CONVENIO: ActionDef<any>[] = [
  {
    id: 'ejecutivo.convocar_acuerdo_federal',
    sistema: 'ejecutivo',
    nombre: 'Convocar a los gobernadores a un nuevo acuerdo de coparticipación',
    descripcion:
      'Usa un turno de agenda. Proponés qué porcentaje queda para la Nación (hoy, 42,34 %) y cuánto del reparto entre provincias pasa a depender de su población (0 a 100). Cada gobernador tiene diez días para firmar. Es el primer paso de una ley-convenio (CN art. 75 inc. 2).',
    roles: ['presidente'],
    etiquetas: ['federal', 'negociacion'],
    parametros: z.object({ nacion: z.number().min(10).max(80), poblacion: z.number().min(0).max(100).default(0) }).strict(),
    disponible(ctx, _a, p: ParamsAcuerdo) {
      const motivos = [...sinAgenda(ctx)];
      const c = fiscal(ctx).convenio;
      if (c?.etapa === 'congreso') motivos.push('Ya hay una ley-convenio en curso en el Congreso');
      else if (c?.etapa === 'firma' && ctx.hoy <= c.convocado + DIAS_RESPUESTA) motivos.push('Los gobernadores todavía están respondiendo la convocatoria anterior');
      if (p.nacion === coparticipacionVigente(ctx).primaria.nacion && p.poblacion === 0) motivos.push('La propuesta es igual al régimen vigente');
      return motivos;
    },
    encuadre: () => ({ instrumento: 'acto_politico', materias: ['federal'] }),
    ejecutar(ctx, actor, p: ParamsAcuerdo) {
      const prov = ctx.servicio<ServicioProvincias>('provincias');
      const actual = coparticipacionVigente(ctx).secundaria;
      const poblacion = Object.fromEntries(Object.keys(actual).map((id) => [id, prov.get(id).poblacion]));
      const c = { id: `acuerdo-${ctx.hoy}`, nacion: p.nacion, secundaria: repartoPorPoblacion(actual, poblacion, p.poblacion) };
      const provincias = provinciasQueAprueban(fiscal(ctx));
      return [
        costoAgenda,
        { op: 'abrir_convenio', ...c, ausentes: provincias.filter((id) => !gobernador(ctx, id)) },
        { op: 'hecho', tipo: 'acuerdo_federal_convocado', etiquetas: [c.id], actores: [actor.id], datos: { nacion: p.nacion, poblacion: p.poblacion }, importancia: 4 },
        ...provincias.flatMap((id) => consultar(ctx, c, id, 'acuerdo')),
      ];
    },
  },
  {
    id: ACCION_LEY_CONVENIO,
    sistema: 'ejecutivo',
    nombre: 'Enviar la ley-convenio de coparticipación al Senado',
    descripcion:
      'Necesita el acuerdo firmado por la mayoría de las provincias. Empieza en el Senado, exige la mayoría absoluta del total de miembros de cada Cámara y el Congreso no puede cambiarla. Después la aprueban las provincias (CN art. 75 inc. 2).',
    roles: ['presidente'],
    etiquetas: ['federal', 'congreso'],
    parametros: z.object({}).strict(),
    disponible(ctx) {
      const f = fiscal(ctx);
      const c = f.convenio;
      if (!c || c.etapa !== 'firma') return ['No hay un acuerdo firmado para enviar: primero hay que convocar a los gobernadores (CN-075-2)'];
      const provincias = provinciasQueAprueban(f);
      const firmas = provincias.filter((id) => c.respuestas[id] === 'si').length;
      const motivos: string[] = [];
      if (provincias.some((id) => !c.respuestas[id])) motivos.push('Faltan respuestas de gobernadores');
      // ⚠ Interpretation (D-046): "on the basis of agreements" is read as the signature of most provinces.
      if (firmas <= provincias.length / 2) motivos.push(`Firmaron ${firmas} de ${provincias.length} provincias: hace falta más de la mitad (CN-075-2)`);
      return [...motivos, ...motivosParaLegislar(ctx, leyConvenio(ctx, c), toYMD(ctx.hoy).y)];
    },
    encuadre: () => ({ instrumento: 'ley', materias: ['coparticipacion'] }),
    ejecutar: (ctx, actor) => legislar(ctx, actor, ACCION_LEY_CONVENIO, {}, leyConvenio(ctx, fiscal(ctx).convenio!)),
  },
  {
    id: 'ejecutivo.pedir_adhesion',
    sistema: 'ejecutivo',
    nombre: 'Pedir a una provincia que apruebe la ley-convenio',
    descripcion: 'Usa un turno de agenda. La nueva coparticipación rige recién cuando la aprueban las 23 provincias. Se pueden ofrecer ATN, con el mismo control de siempre.',
    roles: ['presidente'],
    etiquetas: ['federal', 'negociacion'],
    parametros: z.object({ provincia: z.string(), atn: z.number().positive().optional() }).strict(),
    disponible(ctx, _a, p: ParamsAdhesion) {
      const f = fiscal(ctx);
      const c = f.convenio;
      if (!c || c.etapa !== 'adhesion') return ['No hay una ley-convenio promulgada que esperen las provincias'];
      if (!provinciasQueAprueban(f).includes(p.provincia)) return [`"${p.provincia}" no es una provincia que deba aprobarla`];
      const motivos = [...sinAgenda(ctx), ...(p.atn ? motivosAtn(ctx, p.atn) : [])];
      if (c.respuestas[p.provincia] === 'si') motivos.push('Esa provincia ya la aprobó');
      if (!gobernador(ctx, p.provincia)) motivos.push('La provincia está intervenida: no hay autoridades que puedan aprobarla');
      if (ctx.estado.nucleo.decisiones.some((d) => d.tipo === tipoDecision(c.id, p.provincia))) motivos.push('Ya hay un pedido pendiente');
      return motivos;
    },
    encuadre: (ctx, _a, p: ParamsAdhesion) => (p.atn ? encuadreAtn(ctx, p.provincia) : { instrumento: 'acto_politico', materias: ['federal'] }),
    ejecutar: (ctx, _a, p: ParamsAdhesion) => [costoAgenda, ...consultar(ctx, fiscal(ctx).convenio!, p.provincia, 'ley', p.atn)],
  },
];
