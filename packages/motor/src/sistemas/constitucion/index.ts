/**
 * Sistema `constitucion` (Etapa 3): the Constitution as verifiable rules
 * (INS-10). It registers the legality checks, records violations and missed
 * obligations, tracks exceptional states (state of siege, emergencies) and
 * derives LEGITIMACY (D-015, D-025). The Judiciary (Etapa 6) and Congress
 * (Etapa 5) will react to the facts and signals it produces.
 *
 * Signals: constitucion.violacion, constitucion.incumplimiento,
 *          constitucion.estadoDeSitio { accion: 'declarado' | 'levantado' | 'vencido' }
 */
import { z } from 'zod';
import type { Verdict } from '../../core/actions';
import { fromYMD, parseISO, toYMD } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { EffectError } from '../../core/effects';
import type { SystemDef } from '../../core/system';
import type { CalendarioAR } from '../calendario/calendario-ar';
import { CONTROLES } from './controles';
import {
  calcularLegitimidad, esquemaEscenarioConstitucion, esquemaObligaciones, esquemaReglas,
  type DatosEscenarioConstitucion, type DatosObligaciones, type EstadoConstitucion,
} from './modelo';

const CAUSA_OBLIGACIONES: Cause = { tipo: 'proceso', id: 'constitucion.obligaciones' };

export const sistemaConstitucion: SystemDef<EstadoConstitucion> = {
  id: 'constitucion',
  version: 2,
  // Etapa 5E: legitimacy belongs to each Government.
  migraciones: { 1: (viejo) => ({ ...(viejo as EstadoConstitucion), mandatoDesde: null }) },
  dependeDe: ['calendario'],
  contenido: [
    { tipo: 'constitucion.reglas', archivo: 'constitucion/reglas.yaml', esquema: esquemaReglas },
    { tipo: 'constitucion.obligaciones', archivo: 'constitucion/obligaciones.yaml', esquema: esquemaObligaciones },
  ],
  esquemaEscenario: (h) => esquemaEscenarioConstitucion(h),
  variables: [
    { ruta: 'constitucion.legitimidad', tipo: 'numero', escribible: false, min: 0, max: 100, descripcion: 'Legitimidad institucional del Gobierno (D-015)' },
    { ruta: 'constitucion.estadoDeSitioVigente', tipo: 'booleano', escribible: false },
  ],
  controlesLegalidad: CONTROLES,

  tiposEfecto: [
    {
      // A breach that is not an action of the catalogue: defying a court's ruling (6A).
      op: 'registrar_violacion',
      esquema: () =>
        z.object({ op: z.literal('registrar_violacion'), nivel: z.enum(['gris', 'ilegal', 'inconstitucional']), reglas: z.array(z.string()), accion: z.string(), actor: z.string(), motivo: z.string() }).strict(),
      verificar() {},
      aplicar(e, causa, rt) {
        const c = rt.state.constitucion as EstadoConstitucion;
        const v = { id: rt.nextId('violacion'), dia: rt.today, nivel: e.nivel as 'inconstitucional', reglas: [...(e.reglas as string[])], accion: e.accion as string, actor: e.actor as string, motivo: e.motivo as string };
        c.violaciones.push(v);
        c.legitimidad = calcularLegitimidad(c, rt.today);
        rt.bus.emit({ nombre: 'constitucion.violacion', datos: v, dia: rt.today, causa });
      },
    },
    {
      // ⚠ A calibrar: the more votes a President takes office with, the more legitimacy they start with.
      op: 'nuevo_mandato',
      esquema: () => z.object({ op: z.literal('nuevo_mandato'), porcentaje: z.number().min(0).max(100), cambia: z.boolean() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const c = rt.state.constitucion as EstadoConstitucion;
        c.legitimidadOrigen = Math.round(Math.max(60, Math.min(85, 70 + 0.5 * ((e.porcentaje as number) - 50))));
        if (e.cambia) c.mandatoDesde = rt.today;
        c.legitimidad = calcularLegitimidad(c, rt.today);
      },
    },
    {
      // A legal but exceptional act: it erodes legitimacy while it is remembered.
      op: 'acto_excepcional',
      esquema: () =>
        z.object({ op: z.literal('acto_excepcional'), tipo: z.string(), peso: z.number().min(0).max(50), norma: z.string().optional() }).strict(),
      verificar() {},
      aplicar(e, _causa, rt) {
        const c = rt.state.constitucion as EstadoConstitucion;
        c.excepcionales.push({ id: rt.nextId('excepcional'), dia: rt.today, tipo: e.tipo as string, peso: e.peso as number, norma: (e.norma as string) ?? null });
        c.legitimidad = calcularLegitimidad(c, rt.today);
      },
    },
    {
      op: 'estado_de_sitio',
      esquema: () =>
        z
          .object({
            op: z.literal('estado_de_sitio'),
            accion: z.enum(['declarar', 'levantar']),
            alcance: z.string().optional(),
            dias: z.number().int().min(1).max(365).optional(),
            norma: z.string().optional(),
          })
          .strict(),
      verificar(e, rt) {
        const c = rt.state.constitucion as EstadoConstitucion;
        if (e.accion === 'declarar' && (!e.alcance || !e.dias || !e.norma)) throw new EffectError('estado_de_sitio: faltan alcance, días o norma');
        if (e.accion === 'declarar' && c.estadoDeSitio) throw new EffectError('estado_de_sitio: ya hay un estado de sitio vigente');
        if (e.accion === 'levantar' && !c.estadoDeSitio) throw new EffectError('estado_de_sitio: no hay estado de sitio vigente');
      },
      aplicar(e, causa, rt) {
        const c = rt.state.constitucion as EstadoConstitucion;
        if (e.accion === 'declarar') {
          c.estadoDeSitio = { desde: rt.today, hasta: rt.today + (e.dias as number), alcance: e.alcance as string, norma: e.norma as string };
          c.estadoDeSitioVigente = true;
        } else {
          c.estadoDeSitio = null;
          c.estadoDeSitioVigente = false;
        }
        rt.bus.emit({ nombre: 'constitucion.estadoDeSitio', datos: { accion: e.accion === 'declarar' ? 'declarado' : 'levantado', alcance: e.alcance ?? null }, dia: rt.today, causa });
      },
    },
  ],

  estadoInicial({ escenario }) {
    const d = escenario.datos.constitucion as DatosEscenarioConstitucion | undefined;
    const origen = d?.legitimidad_origen ?? 70;
    return {
      legitimidadOrigen: origen,
      mandatoDesde: null,
      legitimidad: origen,
      violaciones: [],
      incumplimientos: [],
      excepcionales: [],
      estadoDeSitio: null,
      estadoDeSitioVigente: false,
      emergencias: (d?.emergencias ?? []).map((e) => ({ materias: [...e.materias], norma: e.norma, hasta: e.hasta ? parseISO(e.hasta) : null })),
    };
  },

  suscripciones: {
    // Every irregular action (player or AI) becomes a recorded violation.
    'nucleo.accionIrregular': (s, ctx) => {
      const d = s.datos as { accion: string; actor: string; veredicto: Verdict };
      if (d.veredicto.nivel === 'legal' || d.veredicto.nivel === 'sin_evaluar') return;
      // A crime in secret (6C): nobody knows until the Justice finds out, if it ever does.
      if (d.accion === 'justicia.cobrar_retorno') return;
      // Legitimacy is the State's: a union that strikes outside the law (7B) does not make the Government less legitimate.
      if (ctx.estado.nucleo.actores[d.actor]?.roles.every((r) => r.startsWith('dirigente:'))) {
        ctx.aplicar([{ op: 'hecho', tipo: 'ilegalidad_de_un_grupo', etiquetas: [d.accion], actores: [d.actor], importancia: 3 }], { tipo: 'senal', id: 'nucleo.accionIrregular', ...(s.causa ? { origen: s.causa } : {}) });
        return;
      }
      const malos = d.veredicto.hallazgos.filter((h) => h.nivel !== 'legal');
      const c = ctx.estado.constitucion as EstadoConstitucion;
      const v = {
        id: ctx.nuevoId('violacion'),
        dia: ctx.hoy,
        nivel: d.veredicto.nivel,
        reglas: [...new Set(malos.flatMap((h) => h.fuentes))],
        accion: d.accion,
        actor: d.actor,
        motivo: malos.map((h) => h.motivo).join(' '),
      };
      c.violaciones.push(v);
      c.legitimidad = calcularLegitimidad(c, ctx.hoy);
      ctx.emitir('constitucion.violacion', v, s.causa);
    },
  },

  procesos: [
    {
      // Checks institutional obligations on their deadline (CN arts. 99 inc. 8, 101...).
      id: 'constitucion.obligaciones',
      fase: 'instituciones',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        // Judged the day AFTER the deadline, so whatever was done during the deadline day counts.
        const vencio = ctx.hoy - 1;
        const { y, m, d } = toYMD(vencio);
        const cal = ctx.servicio<CalendarioAR>('calendario');
        for (const o of ctx.contenido<DatosObligaciones>('constitucion.obligaciones').obligaciones) {
          const vence = o.vence.tipo === 'anual' ? m === o.vence.mes && d === o.vence.dia : toYMD(ctx.hoy).d === 1;
          if (!vence) continue;
          if (o.solo_en_periodo) {
            const periodo = cal.periodos.find((p) => p.id === o.solo_en_periodo);
            if (!periodo || !cal.periodoActivo(periodo, vencio)) continue;
          }
          const desde = o.ventana_dias === 'mes' ? fromYMD(y, m, 1) : vencio - o.ventana_dias + 1;
          if (ctx.historial.count({ tipo: 'accion', etiqueta: o.accion, desde, hasta: vencio }) > 0) continue;
          const responsable = Object.values(ctx.estado.nucleo.actores).find((a) => a.roles.includes(o.responsable))?.id ?? null;
          const inc = { id: ctx.nuevoId('incumplimiento'), dia: vencio, obligacion: o.id, regla: o.regla, responsable };
          ctx.propio.incumplimientos.push(inc);
          ctx.aplicar(
            [{ op: 'hecho', tipo: 'incumplimiento', etiquetas: [o.id, o.regla], actores: responsable ? [responsable] : [], datos: { obligacion: o.nombre }, importancia: 2 }],
            CAUSA_OBLIGACIONES,
          );
          ctx.emitir('constitucion.incumplimiento', inc, CAUSA_OBLIGACIONES);
        }
      },
    },
    {
      id: 'constitucion.legitimidad',
      fase: 'instituciones',
      frecuencia: { tipo: 'diaria' },
      ejecutar(ctx) {
        const c = ctx.propio;
        if (c.estadoDeSitio && ctx.hoy >= c.estadoDeSitio.hasta) {
          const alcance = c.estadoDeSitio.alcance;
          c.estadoDeSitio = null;
          c.estadoDeSitioVigente = false;
          ctx.emitir('constitucion.estadoDeSitio', { accion: 'vencido', alcance }, { tipo: 'proceso', id: 'constitucion.legitimidad' });
        }
        c.legitimidad = calcularLegitimidad(c, ctx.hoy);
      },
    },
  ],
};

export * from './modelo';
export { CONTROLES, FUENTES_CITADAS, MATERIAS_VEDADAS_DNU, congresoSesionando } from './controles';
