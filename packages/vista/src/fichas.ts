import {fechaAR} from './fechas';
/**
 * How each parameter of each action is asked (D-076): its name in plain words
 * and where its options come from. Whether something is allowed is never said
 * here: that is the engine's answer (see `gobernar.ts`).
 */
import {
  EFECTOS_REFORMA, DELITOS, abiertos, diaHistorico, esJugador, formatISO, hayTerritorios, informesDe, politicasDe, territoriosEl,
  type CatalogoExterior, type DatosGrupos, type DatosPalabra, type DatosTratados, type EstadoActores, type EstadoConflictos, type EstadoCongreso, type EstadoDiplomacia,
  type EstadoEconomia, type EstadoEjecutivo, type EstadoFiscal, type EstadoInformacion, type EstadoJusticia, type EstadoMedios, type EstadoPartidos, type EstadoPresupuesto, type EstadoProvincias,
  type Simulation, type TipoMedida, espacioDe, enCarrera, type EstadoElecciones, type EstadoCampania,
} from '@chorichanta/motor';

export type Params = Record<string, unknown>;
export interface Opcion {
  id: string;
  nombre: string;
  /** Why it cannot be chosen with the rest of what is filled in. */
  motivo?: string;
}
export type TipoCampo = 'lista' | 'varios' | 'numero' | 'fecha' | 'fechas' | 'si_no' | 'texto' | 'texto_largo' | 'medidas';
type Lista = (sim: Simulation, p: Params) => Opcion[];

export interface Ficha {
  nombre: string;
  opciones?: Lista;
  ayuda?: string;
  unidad?: string;
  tipo?: TipoCampo;
  /** The form asks in another unit: engine value = what is typed × escala. */
  escala?: number;
  defecto?: (sim: Simulation) => unknown;
  /** First day that can be chosen. */
  desde?: (sim: Simulation) => number;
  /** Only asked when this holds. */
  si?: (p: Params) => boolean;
}

export const VALORES: Record<string, string> = {
  decreto: 'Por decreto', ley: 'Por ley: lo trata el Congreso', dnu: 'Por decreto de necesidad y urgencia (DNU)', diputados: 'Diputados', senado: 'Senado',
  garantizar_forma_republicana: 'Garantizar la forma republicana de gobierno', repeler_invasion_exterior: 'Repeler una invasión extranjera', sedicion: 'Sedición', invasion_de_otra_provincia: 'Invasión de otra provincia',
  crear: 'Crear un ministerio', suprimir: 'Suprimir un ministerio', conciliador: 'Conciliador', confrontativo: 'Confrontativo', epico: 'Épico', sincero: 'Sincero', triunfalista: 'Triunfalista', tecnico: 'Técnico',
  chico: 'Chico: se nota menos', grande: 'Grande: se nota más', alcance: 'Según cuánta gente lo ve', afines: 'Solo a los medios afines',
  ceder: 'Ceder', negociar: 'Negociar', protestar: 'Protestar', retirar: 'Retirar al embajador', ignorar: 'No hacer nada', arancel: 'Arancel extra', embargo: 'Embargo',
  salud: 'Hospitales', educacion: 'Escuelas', vivienda: 'Viviendas', seguridad: 'Policía', chica: 'Chica', subir: 'Subirlos', bajar: 'Bajarlos', aumentar: 'Aumentarlos', recortar: 'Recortarlos',
  mediano: 'Mediano', defender: 'Defenderlo', criticar: 'Criticarlo', denunciar: 'Denunciarlo',
  militancia: 'De la militancia: rifas, bonos y empanadas', empresarios: 'De empresarios: más plata, y se comenta', en_negro: 'De un sobre: mucha plata, y es delito',
  propuesta: 'Una propuesta', contra: 'Contra otro candidato',
  si: 'A favor', no: 'En contra', abstencion: 'Abstención', anular: 'Anular', confirmar: 'Confirmar',
};

const est = <T>(sim: Simulation, id: string) => sim.state[id] as T;
export const contenido = <T>(sim: Simulation, id: string) => sim.contenido[id] as T;
const alfabetico = (o: Opcion[]) => o.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
const simple = (xs: { id: string; nombre: string }[]): Opcion[] => xs.map(({ id, nombre }) => ({ id, nombre }));
const nombreDe = (sim: Simulation, id: string) => est<EstadoActores>(sim, 'actores').personajes[id]?.nombre ?? id;
const jurisdicciones = (sim: Simulation) => contenido<{ jurisdicciones: { id: string; nombre: string }[] }>(sim, 'provincias.jurisdicciones').jurisdicciones;

/** 'gobernador:salta' → 'Gobernación de Salta'. */
export function cargoEnPalabras(sim: Simulation, rol: string): string {
  const [clase, lugar = ''] = rol.split(':') as [string, string | undefined];
  const provincia = jurisdicciones(sim).find((j) => j.id === lugar)?.nombre ?? lugar;
  const e = est<EstadoEjecutivo>(sim, 'ejecutivo');
  switch (clase) {
    case 'presidente': return 'Presidencia de la Nación';
    case 'vicepresidente': return 'Vicepresidencia';
    case 'jefe_gabinete': return e.jefatura.nombre;
    case 'ministro': return e.ministerios[lugar]?.nombre ?? 'Ministerio';
    case 'gobernador': return lugar === 'caba' ? 'Jefatura de Gobierno de la Ciudad' : `Gobernación de ${provincia}`;
    case 'diputado': return `Diputados por ${provincia}`;
    case 'senador': return `Senado por ${provincia}`;
    case 'presidente_diputados': return 'Presidencia de Diputados';
    case 'presidente_provisional_senado': return 'Presidencia provisional del Senado';
    case 'juez_corte': return 'Corte Suprema';
    case 'presidente_corte': return 'Presidencia de la Corte';
    case 'jurista': return 'Jurista';
    case 'dirigente': return contenido<DatosGrupos>(sim, 'conflictos.grupos').grupos.find((g) => g.id === lugar)?.nombre ?? 'Dirigente';
    case 'periodista': return 'Periodista';
    case 'lider': return `Conducción de ${est<EstadoPartidos>(sim, 'partidos').partidos[lugar]?.nombre ?? lugar}`;
    default: return clase.replaceAll('_', ' ');
  }
}

const gente = (filtro: (roles: string[]) => boolean): Lista => (sim) =>
  alfabetico(
    Object.values(est<EstadoActores>(sim, 'actores').personajes)
      .filter((p) => p.activo && filtro(sim.state.nucleo.actores[p.id]?.roles ?? []))
      .map((p) => {
        const rol = sim.state.nucleo.actores[p.id]?.roles[0];
        const partido = est<EstadoPartidos>(sim, 'partidos').partidos[p.partido ?? '']?.sigla;
        return { id: p.id, nombre: `${p.nombre} (${[rol ? cargoEnPalabras(sim, rol) : 'sin cargo', partido].filter(Boolean).join(', ')})` };
      }),
  );
const es = (...clases: string[]) => (roles: string[]) => roles.some((r) => clases.includes(r.split(':')[0]!));
const noEs = (...clases: string[]) => (roles: string[]) => !es(...clases)(roles);

type Proyecto = EstadoCongreso['proyectos'][string];
const proyectos = (filtro: (p: Proyecto) => boolean): Lista => (sim) =>
  Object.values(est<EstadoCongreso>(sim, 'congreso').proyectos).filter(filtro).map((p) => ({ id: p.id, nombre: `${p.titulo} (${p.id})` })).reverse();
const enTramite = (p: Proyecto) => p.etapa === 'comision' || p.etapa === 'orden_del_dia';

/** People of the player's space who could back them. */
const delEspacio: Lista = (sim, p) => {
  const yo = sim.playerActors()[0]?.id;
  const espacio = yo && espacioDe(sim.state, yo);
  const { postulados } = est<EstadoElecciones>(sim, 'elecciones');
  const { avales } = est<EstadoCampania>(sim, 'campania');
  return espacio ? gente(() => true)(sim, p).filter((o) => o.id !== yo && espacioDe(sim.state, o.id) === espacio && !postulados.includes(o.id) && !avales[o.id]) : [];
};
const rivales: Lista = (sim) => enCarrera(sim.state).filter((id) => id !== sim.playerActors()[0]?.id).map((id) => ({ id, nombre: nombreDe(sim, id) }));

const provincias: Lista = (sim) => alfabetico(simple(jurisdicciones(sim)));
const gobernadas: Lista = (sim, p) =>
  provincias(sim, p).map((o) => {
    const g = Object.values(sim.state.nucleo.actores).find((a) => a.roles.includes(`gobernador:${o.id}`));
    return { ...o, nombre: g ? `${o.nombre} (${g.nombre})` : o.nombre };
  });
const cargos: Lista = (sim) => {
  const e = est<EstadoEjecutivo>(sim, 'ejecutivo');
  const con = (id: string, m: { nombre: string; titular: string | null }) => ({ id, nombre: `${m.nombre} (${m.titular ? nombreDe(sim, m.titular) : 'vacante'})` });
  return [con('jefe_gabinete', e.jefatura), ...Object.values(e.ministerios).map((m) => con(`ministro:${m.id}`, m))];
};
const partidas: Lista = (sim) => simple(contenido<{ partidas: { id: string; nombre: string }[] }>(sim, 'fiscal.calibracion').partidas);
const tributos: Lista = (sim) =>
  simple(contenido<{ tributos: { id: string; nombre: string; base: string }[] }>(sim, 'fiscal.calibracion').tributos.filter((t) => t.base !== 'exportaciones' && t.base !== 'importaciones'));
const entidades = (filtro: (id: string, sim: Simulation) => boolean): Lista => (sim) => simple(contenido<CatalogoExterior>(sim, 'exterior.catalogo').entidades.filter((e) => filtro(e.id, sim)));
const dip = (sim: Simulation) => est<EstadoDiplomacia>(sim, 'diplomacia');
const tratados = (...etapas: string[]): Lista => (sim) => simple(contenido<DatosTratados>(sim, 'diplomacia.tratados').tratados.filter((t) => etapas.includes(dip(sim).tratados[t.id]?.etapa ?? 'ninguno')));
const medidas: Lista = (sim) => {
  const datos = contenido<DatosGrupos>(sim, 'conflictos.grupos');
  return Object.values(est<EstadoConflictos>(sim, 'conflictos').medidas)
    .filter((m) => m.etapa !== 'terminada')
    .map((m) => ({ id: m.id, nombre: `${datos.medidas[m.tipo as TipoMedida]!.nombre}, ${datos.grupos.find((g) => g.id === m.grupo)?.nombre} (desde el ${fechaAR(sim, m.desde)})` }));
};
const partidos: Lista = (sim) => alfabetico(simple(Object.entries(est<EstadoPartidos>(sim, 'partidos').partidos).map(([id, p]) => ({ id, nombre: p.nombre }))));
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const porLey = (p: Params) => p.instrumento === 'ley';
export const PESOS = 'millones de pesos';
export const DOLARES = 'millones de dólares';
const uno = (x: number) => Math.round(x * 10) / 10;
const COMO: Ficha = { nombre: 'Cómo' };
const TONO: Ficha = { nombre: 'Tono' };
const CAMARA: Ficha = { nombre: 'Cámara donde empieza', ayuda: 'Si no elegís, entra por la que corresponde.' };
const PROYECTO = (nombre: string, filtro: (p: Proyecto) => boolean): Ficha => ({ nombre, opciones: proyectos(filtro) });
const PERSONA = (filtro: (r: string[]) => boolean): Ficha => ({ nombre: 'Persona', opciones: gente(filtro) });
const GOBERNADA: Ficha = { nombre: 'Provincia', opciones: gobernadas };
const IMPUESTO: Ficha = { nombre: 'Impuesto', opciones: tributos };
const VARIACION: Ficha = { nombre: 'Cuánto cambia la tasa, en proporción', unidad: '%', ayuda: 'Con signo menos, baja. Es una proporción, no puntos: −15 % sobre una tasa del 21 % la deja en 17,85 %, no en 6 %. «Ver qué cambia» muestra la tasa inicial y la final.' };
const VIAJE: Ficha = { nombre: 'Fecha', tipo: 'fecha', desde: (s) => s.today + 14, ayuda: 'Entre 14 y 180 días después de hoy.' };

/** Action → parameter → how it is asked. A test checks that none is missing. */
/** What the President signed and is in force, the latest first. */
const normasPropias = (s: Simulation, conFuerzaDeLey: boolean) => est<EstadoEjecutivo>(s, 'ejecutivo').normas.filter((n) => n.vigente && (!conFuerzaDeLey || n.tipo === 'decreto_ley')).slice(-40).reverse().map((n) => ({ id: n.id, nombre: `${n.titulo}: ${n.resumen}` }));

export const FICHAS: Record<string, Record<string, Ficha>> = {
  'presupuesto.desafectar': { partida:{nombre:'Partida discrecional'},porcentaje:{nombre:'Porcentaje de crédito sin ejecutar',unidad:'%'},motivo:{nombre:'Fundamento',tipo:'texto_largo'} },
  'fiscal.reducir_gasto_discrecional': { partida: { nombre: 'Partida', opciones: () => [{id:'subsidios',nombre:'Subsidios económicos'},{id:'transferencias_corrientes',nombre:'Transferencias corrientes'},{id:'capital',nombre:'Obras públicas'},{id:'otros',nombre:'Gastos de funcionamiento'}] }, porcentaje: { nombre: 'Reducción del gasto mensual', unidad: '%' }, motivo: { nombre: 'Fundamentación', tipo: 'texto_largo' } },
  'modos.observacion': { motivo: { nombre: 'Fundamentación pública', tipo: 'texto_largo', ayuda: 'Explicá qué se busca con esta resolución.' } },
  'modos.dialogo': { motivo: { nombre: 'Fundamentación pública', tipo: 'texto_largo', ayuda: 'Explicá qué se busca con esta resolución.' } },
  'modos.garantias': { motivo: { nombre: 'Fundamentación pública', tipo: 'texto_largo', ayuda: 'Explicá qué se busca con esta resolución.' } },
  'modos.convocatoria': { motivo: { nombre: 'Fundamentación pública', tipo: 'texto_largo', ayuda: 'Explicá qué se busca con esta resolución.' } },
  'partidos.invitar_a_coalicion': { partido: { nombre: 'Partido', opciones: partidos } },
  'congreso.promulgar': { proyecto: PROYECTO('Ley sancionada', (p) => p.etapa === 'sancionado') },
  'congreso.proponer_reforma': { articulo: {nombre:'Artículo constitucional (1–129)',ayuda:'Ej.: 14 derechos, 16 igualdad, 17 propiedad, 18 garantías, 30 reforma, 75 Congreso, 90 mandato, 99 Ejecutivo. En épocas anteriores a 1994 solo artículos comunes.'}, texto:{nombre:'Nuevo texto del artículo',tipo:'texto_largo'}, motivo:{nombre:'Fundamentos de la reforma',tipo:'texto_largo'}, efecto:{nombre:'Consecuencia en la simulación (opcional)',opciones:(_sim,p)=>Object.entries(EFECTOS_REFORMA).filter(([,e])=>e.articulo===p.articulo).map(([id,e])=>({id,nombre:e.nombre})),ayuda:'Elegí la regla que corresponde a tu texto. Sin ella la reforma queda documentada, sin cambiar automáticamente el motor.'} },
  'ejecutivo.acta_institucional': {
    articulo: { nombre: 'Artículo que cambia (1–129)', ayuda: 'Ej.: 80 y 83 veto, 89 y 90 requisitos y mandato presidencial, 97 balotaje, 99 DNU.' }, texto: { nombre: 'Texto nuevo', tipo: 'texto_largo' }, motivo: { nombre: 'Por qué', tipo: 'texto_largo' },
    efecto: { nombre: 'Qué regla del juego cambia', ayuda: 'Sin una consecuencia elegida, el texto queda en el archivo y dice «sin efecto implementado».', opciones: (_s, p) => Object.entries(EFECTOS_REFORMA).filter(([, e]) => e.articulo === Number(p.articulo)).map(([id, e]) => ({ id, nombre: e.nombre })) },
  },
  'justicia.nombrar_juez': { personaje: { nombre: 'A quién nombrás', opciones: gente(es('jurista')) } },
  'justicia.remover_juez': { personaje: { nombre: 'A quién removés', opciones: gente(es('juez_corte')) }, motivo: { nombre: 'Motivo', tipo: 'texto_largo' } },
  'inteligencia.verificar': { informe: { nombre: 'Informe', opciones: (s) => informesDe(s.state).filter((i) => !i.resultado && i.verificando === null).slice().reverse().map((i) => ({ id: i.id, nombre: i.titulo })) } },
  'congreso.vetar': { proyecto: PROYECTO('Ley sancionada', (p) => p.etapa === 'sancionado'), motivo: { nombre: 'Objeciones al proyecto', tipo: 'texto_largo' } },
  'congreso.pedir_consentimiento': { personaje: { nombre: 'Legislador', opciones: gente(es('diputado', 'senador')) } },
  'congreso.presentar_omnibus': { titulo: {nombre:'Título propio del proyecto'}, fundamentacion: {nombre:'Fundamentación y texto propuesto',tipo:'texto_largo',ayuda:'Las medidas seleccionadas abajo son las que tendrán efecto en el motor.'}, partes: { nombre: 'Medidas', tipo: 'medidas' } },
  'congreso.convocar_extraordinarias': {
    hasta: { nombre: 'Sesionan hasta el', tipo: 'fecha', ayuda: 'Como mucho, hasta el último día de febrero.' },
    proyectos: PROYECTO('Proyectos para tratar', enTramite),
  },
  'congreso.votar': { proyecto: PROYECTO('Proyecto', enTramite), voto: { nombre: 'Voto' } },
  'congreso.pedir_sobre_tablas': { proyecto: PROYECTO('Proyecto', enTramite) },
  'congreso.votar_en_asamblea': { voto: PERSONA(es('gobernador', 'diputado', 'senador')) },
  'congreso.interpelacion': { funcionario: PERSONA(es('jefe_gabinete', 'ministro')) },
  'congreso.juicio_politico': { funcionario: PERSONA(es('presidente', 'vicepresidente', 'jefe_gabinete', 'ministro', 'juez_corte')) },
  'ejecutivo.ofrecer_cargo': { cargo: { nombre: 'Cargo', opciones: cargos }, personaje: PERSONA(noEs('presidente', 'vicepresidente', 'periodista')) },
  'ejecutivo.dictar_norma': { titulo: { nombre: 'Título' }, texto: { nombre: 'Texto de la norma', tipo: 'texto_largo', ayuda: 'Se guarda tal como lo escribas. Lo que cambia el país son las medidas de abajo.' }, partes: { nombre: 'Medidas que se aplican', tipo: 'medidas', ayuda: 'Podés no elegir ninguna: la norma queda como declaración, sin efecto en el juego.' }, reemplaza: { nombre: 'Reemplaza a', opciones: (s) => normasPropias(s, true) } },
  'ejecutivo.derogar_norma': { norma: { nombre: 'Norma', opciones: (s) => normasPropias(s, false) }, motivo: { nombre: 'Motivo', tipo: 'texto_largo' } },
  'ejecutivo.remover_cargo': { cargo: { nombre: 'Cargo', opciones: cargos }, fundamento: { nombre: 'Motivo de la remoción', tipo: 'texto_largo' } },
  'ejecutivo.decretar_no_laborables': { fechas: { nombre: 'Días', tipo: 'fechas', ayuda: 'Hasta tres, en lunes o viernes.' } },
  'ejecutivo.intervencion_federal': { provincia: GOBERNADA, causal: { nombre: 'Motivo' }, interventor: { nombre: 'Interventor', opciones: gente(noEs('presidente', 'periodista', 'juez_corte', 'presidente_corte')) } },
  'ejecutivo.finalizar_intervencion': { provincia: { nombre: 'Provincia intervenida', opciones: (sim, p) => provincias(sim, p).filter((o) => est<EstadoProvincias>(sim, 'provincias').jurisdicciones[o.id]?.intervencion) } },
  'ejecutivo.estado_de_sitio': { alcance: { nombre: 'Dónde', opciones: (sim, p) => [{ id: 'nacional', nombre: 'Todo el país' }, ...provincias(sim, p)] }, dias: { nombre: 'Duración', unidad: 'días' } },
  'ejecutivo.vetar_parcial': {
    proyecto: PROYECTO('Ley ómnibus sancionada', (p) => p.etapa === 'sancionado' && p.partes.length > 1),
    motivo: { nombre: 'Fundamentación del veto parcial', tipo: 'texto_largo' },
    observadas: { nombre: 'Medidas que vetás', opciones: (sim, p) => est<EstadoCongreso>(sim, 'congreso').proyectos[String(p.proyecto)]?.partes.map((x) => ({ id: x.clave, nombre: x.titulo })) ?? [], si: (p) => !!p.proyecto },
  },
  'ejecutivo.dnu_ley_de_ministerios': {
    operacion: { nombre: 'Qué querés hacer' },
    id: { nombre: 'Ministerio', opciones: (sim) => simple(Object.values(est<EstadoEjecutivo>(sim, 'ejecutivo').ministerios)), si: (p) => p.operacion === 'suprimir' },
    nombre: { nombre: 'Nombre del ministerio nuevo', si: (p) => p.operacion === 'crear' },
  },
  'ejecutivo.reunion_gobernador': { provincia: GOBERNADA },
  'ejecutivo.discurso_apertura': { tono: TONO },
  'ejecutivo.pedir_apoyo': {
    proyecto: PROYECTO('Proyecto', (p) => p.tipo === 'ley' && enTramite(p)),
    a: { nombre: 'A quién', opciones: gente(es('gobernador', 'diputado', 'senador')) },
    atn: { nombre: 'ATN que ofrecés', unidad: PESOS, ayuda: 'Solo a un gobernador. Se paga si acepta.' },
  },
  'ejecutivo.convocar_acuerdo_federal': { nacion: { nombre: 'Parte de la Nación', unidad: '%', defecto: () => 42.34 }, poblacion: { nombre: 'Parte del reparto que depende de la población', unidad: '%' } },
  'ejecutivo.pedir_adhesion': { provincia: GOBERNADA, atn: { nombre: 'ATN que ofrecés', unidad: PESOS } },
  'economia.fijar_tasa': { tna: { nombre: 'Tasa anual (TNA)', unidad: '%', defecto: (s) => est<EstadoEconomia>(s, 'economia').politica.tasaPolitica } },
  'economia.fijar_crawl': { mensual: { nombre: 'Devaluación por mes', unidad: '%', defecto: (s) => est<EstadoEconomia>(s, 'economia').politica.crawlMensual } },
  'economia.devaluar': { porcentaje: { nombre: 'Cuánto sube el dólar oficial', unidad: '%' } },
  'economia.cepo': { activo: { nombre: 'Cepo cambiario', defecto: (s) => !est<EstadoEconomia>(s, 'economia').politica.cepo } },
  'fiscal.asignar_atn': { provincia: GOBERNADA, monto: { nombre: 'Monto', unidad: PESOS } },
  'fiscal.aduana_historica': {importacion:{nombre:'Derechos de importación',unidad:'%',defecto:s=>est<EstadoFiscal>(s,'fiscal').politica.aranceles},exportacion:{nombre:'Derechos de exportación',unidad:'%',defecto:s=>est<EstadoFiscal>(s,'fiscal').politica.retenciones},motivo:{nombre:'Fundamentación',tipo:'texto_largo'}},
  'fiscal.fijar_retenciones': { alicuota: { nombre: 'Retenciones', unidad: '%', defecto: (s) => est<EstadoFiscal>(s, 'fiscal').politica.retenciones }, instrumento: COMO, camara: { ...CAMARA, si: porLey } },
  'fiscal.modificar_tributo_dnu': { tributo: IMPUESTO, variacion: VARIACION },
  'fiscal.ley_tributaria': { tributo: IMPUESTO, variacion: VARIACION, camara: CAMARA, desde: { nombre: 'Tasa de partida', si: () => false } },
  'fiscal.ley_de_gasto': {
    partida: { nombre: 'Partida', opciones: () => [{ id: 'jubilaciones', nombre: 'Jubilaciones y pensiones' }, { id: 'programas_sociales', nombre: 'Programas sociales' }, { id: 'salarios', nombre: 'Salarios públicos' }, { id: 'capital', nombre: 'Obras públicas' }, { id: 'subsidios', nombre: 'Subsidios económicos' }, { id: 'transferencias_corrientes', nombre: 'Transferencias corrientes' }] },
    variacion: { nombre: 'Cambio del gasto mensual', unidad: '%', ayuda: 'Con signo menos, baja.' }, camara: CAMARA,
  },
  'fiscal.financiar_con_emision': { fraccion: { nombre: 'Parte del déficit que se paga con emisión', unidad: '%', escala: 0.01, defecto: (s) => Math.round(100 * est<EstadoFiscal>(s, 'fiscal').politica.financiamientoBcra) } },
  'fiscal.acuerdo_fmi': { monto: { nombre: 'Monto', unidad: DOLARES }, instrumento: COMO, camara: { ...CAMARA, si: porLey } },
  'fiscal.reestructurar_deuda': { quita: { nombre: 'Quita a los acreedores privados', unidad: '%' } },
  'presupuesto.plan_de_facto': { inflacion_proyectada:{nombre:'Inflación anual proyectada',unidad:'%'}, crecimiento_gasto_real:{nombre:'Variación real del gasto',unidad:'%'}, motivo:{nombre:'Fundamentación',tipo:'texto_largo'} },
  'presupuesto.presentar_proyecto': {
    inflacion_proyectada: {
      nombre: 'Inflación que proyectás para el año', unidad: '%',
      defecto: (s) => {
        const x = est<EstadoInformacion>(s, 'informacion').ultimo.ipc?.valores.interanual;
        return x === undefined ? undefined : uno(x);
      },
    },
    crecimiento_gasto_real: { nombre: 'Crecimiento real del gasto', unidad: '%', ayuda: 'Negativo para ajustar.' },
    autorizacion_deuda_usd: { nombre: 'Deuda nueva que autorizás', unidad: DOLARES, defecto: (s) => est<EstadoPresupuesto>(s, 'presupuesto').vigente.autorizacionDeudaUSD },
  },
  'presupuesto.reestructurar': { desde: { nombre: 'Sacar de', opciones: partidas }, hacia: { nombre: 'Pasar a', opciones: partidas }, monto: { nombre: 'Monto', unidad: PESOS } },
  'presupuesto.ampliar_por_dnu': { partida: { nombre: 'Partida', opciones: partidas }, monto: { nombre: 'Monto', unidad: PESOS } },
  'sectores.expropiar': {
    empresa: { nombre: 'Empresa', opciones: (sim) => simple(Object.values(est<{ empresas: Record<string, { id: string; nombre: string; estatizada: unknown }> }>(sim, 'sectores').empresas).filter((e) => !e.estatizada)) },
    instrumento: COMO, camara: { ...CAMARA, si: porLey },
  },
  'justicia.proponer_juez': { personaje: PERSONA(es('jurista', 'juez_corte')) },
  'justicia.designar_en_comision': { personaje: PERSONA(es('jurista', 'juez_corte')) },
  'justicia.retirar_pliego': { proyecto: PROYECTO('Pliego', (p) => p.tipo === 'acuerdo' && enTramite(p)) },
  'justicia.ley_corte': { miembros: { nombre: 'Cantidad de jueces', unidad: 'jueces', defecto: (s) => est<EstadoJusticia>(s, 'justicia').miembros }, camara: CAMARA },
  'justicia.cobrar_retorno': { tamano: { nombre: 'Tamaño' } },
  'justicia.indultar': {
    causa: {
      nombre: 'A quién',
      opciones: (sim) => Object.values(est<EstadoJusticia>(sim, 'justicia').penales).filter((c) => c.etapa !== 'cerrada').map((c) => ({ id: c.id, nombre: `${nombreDe(sim, c.imputado)} (${DELITOS[c.delito].nombre})` })),
    },
  },
  'justicia.demandar': { norma: { nombre: 'Norma', opciones: (sim) => est<EstadoEjecutivo>(sim, 'ejecutivo').normas.map((n) => ({ id: n.id, nombre: n.id })).reverse() } },
  'justicia.votar': { causa: { nombre: 'Causa', opciones: (sim) => Object.keys(est<{ causas: object }>(sim, 'justicia').causas).map((id) => ({ id, nombre: id })) }, voto: { nombre: 'Voto' } },
  'campania.pedir_aval': { a: { nombre: 'A quién', opciones: delEspacio } },
  'campania.recaudar': { origen: { nombre: 'De dónde sale' } },
  'campania.acto': { provincia: { nombre: 'Dónde', opciones: provincias, ayuda: 'Donde vive más gente hay más votos para ganar.' } },
  'campania.aviso': { tono: { nombre: 'Qué dice' }, contra: { nombre: 'Contra quién', opciones: rivales, si: (p) => p.tono === 'contra' } },
  'campania.prometer': { promesa: { nombre: 'Promesa', opciones: (sim) => contenido<DatosPalabra>(sim, 'palabra.datos').promesas.opciones.map((o) => ({ id: o.id, nombre: o.texto })), ayuda: 'Si ganás, se mide al año de asumir.' } },
  'carrera.obra': { servicio: { nombre: 'Para qué' }, tamano: { nombre: 'Tamaño' } },
  'carrera.impuestos': { cambio: { nombre: 'Qué hacer' } },
  'carrera.sueldos': { cambio: { nombre: 'Qué hacer' } },
  'carrera.pedir_fondos': { monto: { nombre: 'Cuánto' }, proyecto: { ...PROYECTO('Apoyo a cambio', (p) => p.tipo === 'ley' && enTramite(p)), ayuda: 'Un proyecto del presidente que tus legisladores votarían.' } },
  'carrera.hablar': { postura: { nombre: 'Qué vas a decir' } },
  'carrera.buscar_voto': { proyecto: PROYECTO('Proyecto', enTramite), a: { nombre: 'A quién', opciones: gente(es('diputado', 'senador')) }, voto: { nombre: 'Qué le pedís' } },
  'compromisos.renegociar': { compromiso: { nombre: 'Compromiso', opciones: (sim) => abiertos(sim.state).filter((c) => esJugador(sim.state, c.autor) && c.renegociaciones === 0).map((c) => ({ id: c.id, nombre: `${c.objetivo} (vence el ${fechaAR(sim, c.plazo)})` })), ayuda: 'Se puede pedir más tiempo una sola vez.' } },
  'gestion.reglamentar': { politica: { nombre: 'Ley', opciones: (sim) => politicasDe(sim.state).filter((x) => x.etapa === 'aprobada').map((x) => ({ id: x.id, nombre: `${x.ley}: ${x.titulo}` })) } },
  'conflictos.negociar': { grupo: { nombre: 'Grupo', opciones: (sim) => simple(contenido<DatosGrupos>(sim, 'conflictos.grupos').grupos) }, mejora: { nombre: 'Mejora que ofrecés', unidad: '%' } },
  'conflictos.dictar_conciliacion': { medida: { nombre: 'Conflicto', opciones: medidas } },
  'conflictos.desalojar': { medida: { nombre: 'Protesta', opciones: medidas } },
  'conflictos.convocar': { tipo: { nombre: 'Medida', opciones: (sim) => Object.entries(contenido<DatosGrupos>(sim, 'conflictos.grupos').medidas).map(([id, m]) => ({ id, nombre: m!.nombre })) }, minimos: { nombre: 'Servicios mínimos' } },
  'medios.distribuir_pauta': { total: { nombre: 'Plata por mes', unidad: PESOS, defecto: (s) => Math.round(est<EstadoMedios>(s, 'medios').pauta.total) }, criterio: { nombre: 'Reparto' } },
  'medios.investigar': { personaje: PERSONA(() => true) },
  'provinciales.respaldar': { provincia: { nombre: 'Provincia', opciones: provincias }, partido: { nombre: 'Partido del candidato', opciones: partidos } },
  'provinciales.convocar': { fecha: { nombre: 'Fecha de la elección', tipo: 'fecha' } },
  'historia.designar_gobernador': {
    territorio: { nombre: 'Territorio', opciones: (sim) => (hayTerritorios(sim.state, sim.today) ? territoriosEl(formatISO(diaHistorico(sim.state, sim.today))) : []) },
    personaje: PERSONA(noEs('presidente', 'vicepresidente', 'jefe_gabinete', 'ministro', 'gobernador', 'gobernador_territorial', 'interventor', 'diputado', 'senador', 'juez_corte', 'periodista')),
  },
  'diplomacia.proponer_embajador': {
    destino: { nombre: 'Embajada', opciones: entidades((id, sim) => !!dip(sim).embajadas[id]) },
    personaje: { ...PERSONA(noEs('presidente', 'periodista')), ayuda: 'Si no elegís a nadie, va un diplomático de carrera.' },
  },
  'diplomacia.permiso_de_salida': { instrumento: COMO },
  'diplomacia.visitar': { destino: { nombre: 'Destino', opciones: entidades(() => true) }, fecha: VIAJE },
  'diplomacia.invitar': { destino: { nombre: 'Mandatario de', opciones: entidades(() => true) }, fecha: VIAJE },
  'diplomacia.responder': { pais: { nombre: 'Conflicto con', opciones: entidades((id, sim) => !!dip(sim).conflictos[id]) }, postura: { nombre: 'Respuesta' } },
  'diplomacia.negociar_tratado': { tratado: { nombre: 'Tratado', opciones: tratados('ninguno') } },
  'diplomacia.abandonar_negociacion': { tratado: { nombre: 'Tratado', opciones: tratados('negociando', 'acordado', 'firmado') } },
  'diplomacia.firmar_tratado': { tratado: { nombre: 'Tratado', opciones: tratados('acordado') } },
  'diplomacia.enviar_tratado': { tratado: { nombre: 'Tratado', opciones: tratados('firmado') } },
  'diplomacia.denunciar_tratado': { tratado: { nombre: 'Tratado', opciones: tratados('vigente') }, instrumento: COMO },
  'diplomacia.sancionar': { pais: { nombre: 'País', opciones: entidades((id, sim) => !dip(sim).medidas[id]) }, medida: { nombre: 'Medida' } },
  'diplomacia.levantar_sancion': { pais: { nombre: 'País', opciones: entidades((id, sim) => !!dip(sim).medidas[id]) } },
  'diplomacia.pedir_credito': { organismo: { nombre: 'Organismo', opciones: entidades((id, sim) => contenido<{ credito: { organismos: string[] } }>(sim, 'diplomacia.multilateral').credito.organismos.includes(id)) }, monto: { nombre: 'Monto', unidad: DOLARES } },
  'palabra.discurso': {
    tono: TONO,
    promesa: { nombre: 'Promesa', ayuda: 'Hoy ayuda, y en un año se mide.', opciones: (sim) => contenido<DatosPalabra>(sim, 'palabra.datos').promesas.opciones.map((o) => ({ id: o.id, nombre: mayuscula(o.corta) })) },
  },
};
