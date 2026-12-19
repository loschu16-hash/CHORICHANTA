/**
 * Legality checks (INS-10, D-024). Each one reads the action's legal framing
 * (`encuadre`) and the institutional situation, and cites the rule ids of
 * content/constitucion/reglas.yaml. A check never blocks: it produces a finding.
 */
import { fechaTexto } from '../../core/regimen';
import type { ActionDef, Encuadre, LegalityCheck } from '../../core/actions';
import type { Actor } from '../../core/actors';
import { toYMD, weekday } from '../../core/calendar';
import type { SimContext } from '../../core/system';
import type { CalendarioAR } from '../calendario/calendario-ar';
import type { EstadoConstitucion } from './modelo';

/** Subject matters a DNU can never touch (CN art. 99 inc. 3). */
export const MATERIAS_VEDADAS_DNU = ['penal', 'tributaria', 'electoral', 'partidos'] as const;

function encuadreDe(action: ActionDef<unknown>, params: unknown, actor: Actor, ctx: SimContext): Encuadre | undefined {
  return action.encuadre?.(ctx, actor, params);
}

/**
 * Whether Congress is in session: ordinary sessions, or extraordinary ones convened by the Executive
 * (CN art. 99 inc. 9, Etapa 5A). Read from the state, so this system does not depend on `congreso`.
 */
export function congresoSesionando(ctx: Pick<SimContext, 'estado' | 'hoy'>): boolean {
  const cal = ctx.estado.calendario as { periodos?: Record<string, boolean> } | undefined;
  if (cal?.periodos?.sesiones_ordinarias) return true;
  const ex = (ctx.estado.congreso as { extraordinarias?: { hasta: number } | null } | undefined)?.extraordinarias;
  return !!ex && ctx.hoy <= ex.hasta;
}

function emergenciaCubre(ctx: SimContext, materias: string[]): boolean {
  const c = ctx.estado.constitucion as EstadoConstitucion | undefined;
  return (c?.emergencias ?? []).some((e) => (e.hasta === null || e.hasta >= ctx.hoy) && materias.every((m) => e.materias.includes(m)));
}

type Control = Omit<LegalityCheck, 'dueno'>;

export const CONTROLES: Control[] = [
  {
    id: 'constitucion.dnu_materia_vedada',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.instrumento === 'dnu',
    evaluar(a, p, actor, ctx) {
      const e = encuadreDe(a, p, actor, ctx) as Encuadre;
      const vedadas = e.materias.filter((m) => (MATERIAS_VEDADAS_DNU as readonly string[]).includes(m));
      return vedadas.length > 0
        ? { nivel: 'inconstitucional', fuentes: ['CN-099-3'], motivo: `Un DNU no puede legislar en materia ${vedadas.join(', ')}.` }
        : { nivel: 'legal', fuentes: ['CN-099-3'], motivo: 'La materia admite un DNU.' };
    },
  },
  {
    id: 'constitucion.dnu_excepcionalidad',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.instrumento === 'dnu',
    evaluar(a, p, actor, ctx) {
      const e = encuadreDe(a, p, actor, ctx) as Encuadre;
      if (!congresoSesionando(ctx)) {
        return { nivel: 'legal', fuentes: ['CN-099-3'], motivo: 'El Congreso está en receso: el trámite ordinario no es posible de inmediato.' };
      }
      if (emergenciaCubre(ctx, e.materias)) {
        return { nivel: 'legal', fuentes: ['CN-099-3'], motivo: 'Hay una emergencia declarada por ley que cubre la materia.' };
      }
      return {
        nivel: 'gris',
        fuentes: ['CN-099-3', 'JUR-VERROCCHI'],
        motivo: 'El Congreso está sesionando y no hay emergencia declarada: la necesidad y urgencia es discutible.',
      };
    },
  },
  {
    id: 'constitucion.intervencion_federal',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'intervencion_federal',
    evaluar: (_a, _p, _actor, ctx) =>
      congresoSesionando(ctx)
        ? { nivel: 'inconstitucional', fuentes: ['CN-006'], motivo: 'Con el Congreso sesionando, la intervención federal la dispone el Congreso, no un decreto.' }
        : { nivel: 'legal', fuentes: ['CN-006'], motivo: 'Durante el receso el Ejecutivo puede decretarla, convocando al Congreso.' },
  },
  {
    id: 'constitucion.estado_de_sitio',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'estado_de_sitio',
    evaluar: (_a, _p, _actor, ctx) =>
      congresoSesionando(ctx)
        ? { nivel: 'inconstitucional', fuentes: ['CN-023'], motivo: 'Con el Congreso sesionando, el estado de sitio por conmoción interior lo declara el Congreso.' }
        : { nivel: 'legal', fuentes: ['CN-023'], motivo: 'Durante el receso el Ejecutivo puede declararlo; el Congreso podrá aprobarlo o suspenderlo.' },
  },
  {
    // CN art. 14 bis; Ley 25.877 art. 24 (text of Ley 27.802): essential services keep a minimum.
    id: 'constitucion.medida_de_fuerza',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'medida_de_fuerza',
    evaluar(a, p, actor, ctx) {
      const d = (encuadreDe(a, p, actor, ctx) as Encuadre).datos as { sinMinimos: boolean; huelga: boolean };
      if (d.sinMinimos) return { nivel: 'ilegal', fuentes: ['L-25877-24'], motivo: 'En los servicios esenciales y en los de importancia trascendental hay que mantener una guardia mínima.' };
      return d.huelga
        ? { nivel: 'legal', fuentes: ['CN-014-BIS'], motivo: 'El derecho de huelga está garantizado a los gremios.' }
        : { nivel: 'legal', fuentes: ['CN-014'], motivo: 'Es el derecho a peticionar a las autoridades.' };
    },
  },
  {
    // CN arts. 14 and 23: clearing a protest, with or without a state of siege.
    id: 'constitucion.desalojo',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'desalojo',
    evaluar: (a, p, actor, ctx) =>
      (encuadreDe(a, p, actor, ctx) as Encuadre).datos?.sitio === true
        ? { nivel: 'legal', fuentes: ['CN-023'], motivo: 'Con estado de sitio están suspendidas las garantías.' }
        : { nivel: 'gris', fuentes: ['CN-014'], motivo: 'El derecho a peticionar y el de circular chocan: sin orden de un juez, el desalojo es discutible.' },
  },
  {
    // CSJN "Editorial Río Negro" (2007) and "Editorial Perfil" (2011).
    id: 'constitucion.pauta_oficial',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'pauta',
    evaluar: (a, p, actor, ctx) =>
      (encuadreDe(a, p, actor, ctx) as Encuadre).datos?.discrimina === true
        ? { nivel: 'ilegal', fuentes: ['JUR-PERFIL', 'CN-014'], motivo: 'El Estado no puede repartir la publicidad oficial para premiar o castigar a los medios.' }
        : { nivel: 'legal', fuentes: ['JUR-PERFIL'], motivo: 'Hay un equilibrio razonable entre los medios.' },
  },
  {
    // Ley 26.522 art. 75.
    id: 'constitucion.cadena_nacional',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'cadena',
    evaluar: (a, p, actor, ctx) =>
      (encuadreDe(a, p, actor, ctx) as Encuadre).datos?.motivo === true
        ? { nivel: 'legal', fuentes: ['L-26522-75'], motivo: 'Hay una situación excepcional o de trascendencia institucional.' }
        : { nivel: 'ilegal', fuentes: ['L-26522-75'], motivo: 'La cadena nacional es para situaciones graves, excepcionales o de trascendencia institucional, y hoy no hay ninguna.' },
  },
  {
    id: 'constitucion.retorno',
    regimen: 'siempre',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'retorno',
    evaluar: () => ({ nivel: 'ilegal', fuentes: ['CP-256', 'CN-036'], motivo: 'Es un delito: cohecho o peculado, con prisión e inhabilitación.' }),
  },
  {
    // CN art. 99 inc. 5: not for those accused by Diputados. Before a final sentence there is no penalty to forgive (disputed).
    id: 'constitucion.indulto',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'indulto',
    evaluar(a, p, actor, ctx) {
      const d = (encuadreDe(a, p, actor, ctx) as Encuadre).datos as { firme: boolean; corrupcion: boolean; propio: boolean; acusado: boolean };
      if (d.acusado) return { nivel: 'inconstitucional', fuentes: ['CN-099-5'], motivo: 'La Cámara de Diputados lo acusó en un juicio político: no se lo puede indultar.' };
      if (d.propio) return { nivel: 'gris', fuentes: ['CN-099-5', 'CN-109'], motivo: 'Se estaría perdonando a sí mismo: la Constitución no lo prevé y es muy discutible.' };
      if (!d.firme) return { nivel: 'gris', fuentes: ['CN-099-5'], motivo: 'Todavía no hay una condena firme: la Constitución habla de indultar penas.' };
      return d.corrupcion
        ? { nivel: 'gris', fuentes: ['CN-099-5', 'CN-036'], motivo: 'La Constitución trata la corrupción grave como un atentado contra la democracia: es discutible que se pueda perdonar.' }
        : { nivel: 'legal', fuentes: ['CN-099-5'], motivo: 'Hay una condena firme por un delito federal.' };
    },
  },
  {
    // CN art. 99 inc. 19: vacancies that need the Senate's agreement and occur during its recess.
    id: 'constitucion.juez_en_comision',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'juez_en_comision',
    evaluar(a, p, actor, ctx) {
      if (congresoSesionando(ctx)) return { nivel: 'inconstitucional', fuentes: ['CN-099-4', 'CN-099-19'], motivo: 'Con el Congreso sesionando, un juez de la Corte necesita el acuerdo del Senado por dos tercios.' };
      return (encuadreDe(a, p, actor, ctx) as Encuadre).datos?.vacanteEnReceso === true
        ? { nivel: 'legal', fuentes: ['CN-099-19'], motivo: 'La vacante se produjo durante el receso: se puede llenar en comisión.' }
        : { nivel: 'gris', fuentes: ['CN-099-19'], motivo: 'La vacante ya existía cuando el Congreso sesionaba: la Constitución habla de las que ocurren durante el receso.' };
    },
  },
  {
    // CN art. 99 inc. 18: with Congress's leave; during the recess, only for justified reasons of public service.
    id: 'constitucion.salida_del_pais',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'salida_del_pais',
    evaluar(a, p, actor, ctx) {
      if ((encuadreDe(a, p, actor, ctx) as Encuadre).datos?.permiso === true) return { nivel: 'legal', fuentes: ['CN-099-18'], motivo: 'Tiene el permiso del Congreso para salir del país este año.' };
      return congresoSesionando(ctx)
        ? { nivel: 'inconstitucional', fuentes: ['CN-099-18'], motivo: 'Con el Congreso sesionando, el presidente no puede salir del país sin su permiso.' }
        : { nivel: 'legal', fuentes: ['CN-099-18'], motivo: 'En el receso puede salir sin permiso, por razones justificadas de servicio público.' };
    },
  },
  {
    // CN art. 75 incs. 22 and 24.
    id: 'constitucion.denuncia_de_tratado',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'denuncia_de_tratado',
    evaluar: (a, p, actor, ctx) =>
      (encuadreDe(a, p, actor, ctx) as Encuadre).datos?.integracion === true
        ? { nivel: 'inconstitucional', fuentes: ['CN-075-24'], motivo: 'Para denunciar un tratado de integración hace falta la aprobación previa de la mayoría absoluta de cada Cámara.' }
        : { nivel: 'gris', fuentes: ['CN-075-22'], motivo: 'La Constitución no dice quién denuncia un tratado que aprobó el Congreso: por costumbre lo hace el presidente, pero se discute.' },
  },
  {
    // Ley 24.156 art. 60, last paragraph.
    id: 'constitucion.credito_organismos',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'credito_organismos',
    evaluar: () => ({ nivel: 'legal', fuentes: ['L-24156-60'], motivo: 'Los créditos de organismos internacionales de los que la Argentina forma parte no necesitan autorización del Congreso; los del FMI, sí.' }),
  },
  {
    // Código Aduanero art. 664, against CN arts. 75 inc. 1 and 76.
    id: 'constitucion.sancion_comercial',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'sancion_comercial',
    evaluar: () => ({ nivel: 'gris', fuentes: ['L-22415-664', 'CN-075-1', 'CN-076'], motivo: 'El Código Aduanero deja que el Ejecutivo suba los derechos de importación, pero se discute que el Congreso pueda delegarlo.' }),
  },
  {
    id: 'constitucion.expropiacion',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.materias.includes('expropiacion') ?? false,
    evaluar(a, p, actor, ctx) {
      const e = encuadreDe(a, p, actor, ctx) as Encuadre;
      return e.instrumento === 'ley'
        ? { nivel: 'legal', fuentes: ['CN-017'], motivo: 'La utilidad pública la califica una ley.' }
        : { nivel: 'inconstitucional', fuentes: ['CN-017'], motivo: 'Solo una ley puede calificar la utilidad pública para expropiar.' };
    },
  },
  {
    id: 'constitucion.dias_no_laborables',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'dias_no_laborables',
    evaluar(a, p, actor, ctx) {
      const e = encuadreDe(a, p, actor, ctx) as Encuadre;
      const dias = (e.datos?.dias as number[] | undefined) ?? [];
      const cal = ctx.servicio<CalendarioAR>('calendario');
      const problemas: string[] = [];
      const porAnio = new Map<number, number>();
      for (const d of dias) porAnio.set(toYMD(d).y, (porAnio.get(toYMD(d).y) ?? 0) + 1);
      for (const [anio, n] of porAnio) {
        const total = cal.decretadosDelAnio(anio).length + n;
        if (total > 3) problemas.push(`serían ${total} días no laborables turísticos en ${anio} (el máximo es 3)`);
      }
      for (const d of dias) if (weekday(d) !== 1 && weekday(d) !== 5) problemas.push(`el ${fechaTexto(ctx.estado, d)} no es lunes ni viernes`);
      return problemas.length > 0
        ? { nivel: 'ilegal', fuentes: ['L-27399-7'], motivo: `Excede la Ley 27.399: ${problemas.join('; ')}.` }
        : { nivel: 'legal', fuentes: ['L-27399-7'], motivo: 'Dentro del cupo anual de la Ley 27.399.' };
    },
  },
  {
    // Ley 23.548 art. 5: the ATN fund attends emergencies and financial imbalances of provincial governments.
    id: 'constitucion.atn_finalidad',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'atn',
    evaluar(a, p, actor, ctx) {
      const e = encuadreDe(a, p, actor, ctx) as Encuadre;
      return e.datos?.desequilibrio === true
        ? { nivel: 'legal', fuentes: ['L-23548-5'], motivo: 'La provincia está en desequilibrio financiero: es la finalidad del Fondo ATN.' }
        : {
            nivel: 'gris',
            fuentes: ['L-23548-5'],
            motivo: 'La provincia no está en emergencia ni en desequilibrio financiero: el uso es discrecional y la ley destina el fondo a esos casos.',
          };
    },
  },
  {
    // Ley 24.156 art. 37 (text of Ley 27.342): restructurings within the total, up to 5 % of it per year.
    id: 'constitucion.reestructuracion_presupuestaria',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'reestructuracion_presupuestaria',
    evaluar(a, p, actor, ctx) {
      const d = (encuadreDe(a, p, actor, ctx) as Encuadre).datos as { acumulado: number; total: number; tope: number };
      const pct = (x: number) => `${((x / d.total) * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;
      return d.acumulado <= d.tope * d.total
        ? { nivel: 'legal', fuentes: ['L-24156-37'], motivo: `Con esta, las reestructuraciones del año suman el ${pct(d.acumulado)} del presupuesto (tope: 5 %).` }
        : { nivel: 'ilegal', fuentes: ['L-24156-37'], motivo: `Las reestructuraciones del año llegarían al ${pct(d.acumulado)} del presupuesto: superan el tope del 5 %.` };
    },
  },
  {
    // CN arts. 4 and 75 inc. 1: export taxes are taxes and need a law ("Camaronera Patagónica", 2014).
    // An emergency law that delegates powers (CN art. 76) makes a decree debatable, not clean.
    id: 'constitucion.derechos_exportacion',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'derechos_exportacion',
    evaluar(a, p, actor, ctx) {
      const e = encuadreDe(a, p, actor, ctx) as Encuadre;
      if (e.instrumento === 'ley') return { nivel: 'legal', fuentes: ['CN-075-1'], motivo: 'Los derechos de exportación los fija una ley.' };
      return emergenciaCubre(ctx, ['economica'])
        ? {
            nivel: 'gris',
            fuentes: ['CN-075-1', 'CN-076', 'JUR-CAMARONERA'],
            motivo: 'Son tributos y requieren ley; una emergencia económica con delegación lo vuelve discutible, pero la Corte exige que la ley fije los límites.',
          }
        : { nivel: 'inconstitucional', fuentes: ['CN-075-1', 'JUR-CAMARONERA'], motivo: 'Sin ley que los fije ni delegación vigente, retenciones por decreto violan la legalidad tributaria.' };
    },
  },
  {
    // Carta Orgánica of the BCRA as reformed by Ley 27.833: no more advances to the Treasury.
    id: 'constitucion.financiamiento_bcra',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'financiamiento_bcra',
    evaluar(a, p, actor, ctx) {
      const fraccion = ((encuadreDe(a, p, actor, ctx) as Encuadre).datos?.fraccion as number | undefined) ?? 0;
      return fraccion > 0
        ? { nivel: 'ilegal', fuentes: ['L-27833', 'L-24144-4'], motivo: 'La Carta Orgánica del BCRA ya no permite financiar al Tesoro con emisión, y el BCRA no recibe instrucciones del Ejecutivo.' }
        : { nivel: 'legal', fuentes: ['L-27833'], motivo: 'Sin financiamiento monetario del Tesoro.' };
    },
  },
  {
    // Ley 24.144 art. 4: the BCRA takes no instructions from the Executive. The model assumes a Board that
    // goes along with the Government until its authorities are characters: the verdict says so.
    id: 'constitucion.autarquia_bcra',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'politica_monetaria',
    evaluar: () => ({
      nivel: 'legal',
      fuentes: ['L-24144-4'],
      motivo: 'La decide el Directorio del BCRA, que no recibe instrucciones del Ejecutivo; el modelo supone que acompaña al Gobierno.',
    }),
  },
  {
    // Ley 27.612 art. 2: an IMF program needs a law that approves it expressly.
    id: 'constitucion.acuerdo_fmi',
    aplica: (a, p, actor, ctx) => encuadreDe(a, p, actor, ctx)?.facultad === 'acuerdo_fmi',
    evaluar: (a, p, actor, ctx) =>
      encuadreDe(a, p, actor, ctx)?.instrumento === 'ley'
        ? { nivel: 'legal', fuentes: ['L-27612'], motivo: 'El programa lo aprueba una ley del Congreso.' }
        : { nivel: 'ilegal', fuentes: ['L-27612'], motivo: 'Un programa con el FMI requiere una ley que lo apruebe expresamente; un decreto no la reemplaza.' },
  },
];

/** Every rule id cited by the checks (validated against the catalog by a test). */
export const FUENTES_CITADAS = [
  'CN-099-3', 'JUR-VERROCCHI', 'CN-006', 'CN-023', 'CN-017', 'L-27399-7', 'L-23548-5', 'L-24156-37',
  'CN-099-4', 'CN-099-5', 'CN-099-18', 'CN-099-19', 'CN-014', 'CN-014-BIS', 'L-25877-24', 'JUR-PERFIL', 'L-26522-75', 'CN-036', 'CN-109', 'CP-256', 'CN-075-22', 'CN-075-24', 'CN-075-1', 'CN-076', 'JUR-CAMARONERA', 'L-24156-60', 'L-22415-664', 'L-27833', 'L-24144-4', 'L-27612',
];
