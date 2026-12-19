import { useEffect, useRef, useState } from 'react';
import type { Hecho, Resumen } from '@chorichanta/vista';
import { AREAS } from '@chorichanta/vista/areas';
import { pasosDe, type Hecho as Paso } from '../guia';
import type { EstadoJuego, Pedir } from '../juego';
import type { Velocidad } from '../motor/protocolo';
import { Congreso } from './Congreso';
import { Consejo } from './Consejo';
import { ArchivoPartida } from './ArchivoPartida';
import { Informes } from './Informes';
import { Asuncion } from './Asuncion';
import { Normas } from './Normas';
import { Recibo } from './Registro';
import { Economia } from './Economia';
import { Elecciones } from './Elecciones';
import { Expediente } from './Expediente';
import { Gabinete } from './Gabinete';
import { Gobernar, type Destino } from './Gobernar';
import { Grafico } from './Grafico';
import { Guia } from './Guia';
import { fondo } from './escenas';
import { Icono } from './Icono';
import { Indicadores } from './Indicadores';
import { Mandato } from './Mandato';
import { Balance, Diario, Justicia, Mundo } from './Mirar';
import { Provincias } from './Provincias';
import { Perfil } from './Perfil';
import { Retrato } from './Retrato';
import { Sociedad } from './Sociedad';
import { Sonido } from './Sonido';
import { Tira } from './Tira';
import { Tutorial } from './Tutorial';
import './centro-gobierno.css';

const MARCHAS: { v: Velocidad; nombre: string; ayuda: string }[] = [
  { v: 0, nombre: 'Pausa', ayuda: 'Barra espaciadora' },
  { v: 1, nombre: 'Normal', ayuda: 'Un día por segundo. Tecla 1' },
  { v: 2, nombre: 'Rápido', ayuda: 'Cuatro días por segundo. Tecla 2' },
  { v: 3, nombre: 'Muy rápido', ayuda: 'Quince días por segundo. Tecla 3' },
];

const SECCIONES = {
  escritorio: 'Escritorio', gobernar: 'Gobierno', gabinete: 'Gabinete', congreso: 'Congreso', provincias: 'Provincias', economia: 'Economía', sociedad: 'Sociedad',
  diario: 'Medios', justicia: 'Justicia', mundo: 'Mundo', elecciones: 'Elecciones', archivo: 'Archivo',
} as const;
type Mesa = keyof typeof SECCIONES;
const NAVEGACION: Mesa[] = ['escritorio', 'congreso', 'gobernar', 'gabinete', 'provincias', 'economia', 'sociedad', 'diario', 'justicia', 'mundo', 'elecciones', 'archivo'];
const CABECERA: Partial<Record<Mesa, string>> = { gabinete: 'fondo', congreso: 'congreso', justicia: 'justicia', economia: 'dolar', sociedad: 'facultades', diario: 'escandalo', mundo: 'cumbre', elecciones: 'victoria', provincias: 'campo' };
const AYUDA: Record<Mesa, string> = {
  escritorio: 'Tu punto de partida: pendientes, situación y próximos pasos.', gobernar: 'Elegí una medida, revisá sus consecuencias y decidí si la firmás.', gabinete: 'Conocé a las personas que te ayudan a gobernar.', congreso: 'Revisá proyectos y votos antes de que se conviertan en ley.', provincias: 'Compará provincias, gobernadores y recursos.', economia: 'Seguí precios, empleo, dólar, deuda y actividad.', sociedad: 'Entendé cómo vive la población y qué reclama.', diario: 'Leé las noticias y la opinión de los medios.', justicia: 'Consultá causas, fallos y conflictos legales.', mundo: 'Mirá las relaciones con otros países.', elecciones: 'Seguí campañas, candidatos y resultados.', archivo: 'Buscá decisiones, leyes y acontecimientos registrados de tu partida.',
};
export function Despacho({ estado, resumen, pedir, cerrarExamen, cerrarRecibo }: { estado: EstadoJuego; resumen: Resumen; pedir: Pedir; cerrarExamen: () => void; cerrarRecibo: () => void }) {
  const [verRegistro, setVerRegistro] = useState(false);
  const { velocidad, pausa, hechos } = estado;
  const [guardando, setGuardando] = useState(false);
  const [mesa, setMesa] = useState<Mesa>('escritorio');
  const [panel, setPanel] = useState(true);
  const [mostrarGuia, setMostrarGuia] = useState(false);
  const guiada = resumen.idModo === 'introduccion';
  const panelRef = useRef<HTMLElement>(null);
  const pendientesRef = useRef<HTMLElement>(null);
  const abrirPanel = () => {
    setPanel(true);
    setLado('numeros');
    requestAnimationFrame(() => {
      if (window.innerWidth <= 1000) panelRef.current?.scrollIntoView({ block: 'start' });
    });
  };
  const [destino, setDestino] = useState<Destino | null>(null);
  /** Where the form was opened from: that is where it goes back to. */
  const [origen, setOrigen] = useState<Mesa>('gobernar');
  const ir = (m: Mesa) => {
    // «Gobernar» always opens on the list, not on the last form.
    if (m === 'gobernar') {
      setDestino(null);
      cerrarExamen();
    }
    setMesa(m);
    setPanel(guiada || m === 'escritorio');
  };
  const abrirDesde = (m: Mesa) => (d: Destino) => {
    cerrarExamen();
    setDestino(d);
    setOrigen(m);
    setMesa('gobernar');
    setPanel(guiada);
  };

  // Another section or another form starts from its top.
  const centro = useRef<HTMLElement>(null);
  useEffect(() => {
    const m = centro.current;
    if (!m) return;
    m.scrollTop = 0;
    if (m.getBoundingClientRect().top < 0) m.scrollIntoView();
  }, [mesa, destino]);

  // A decision that stops the clock is on the desk: that is where to look.
  useEffect(() => {
    if (pausa) { setMesa('escritorio'); setPanel(true); }
  }, [pausa]);

  // A new result opens by itself, to be watched as it is counted. (After the effect above, so that it wins.)
  const [enVivo, setEnVivo] = useState<string | null>(null);
  const vista = useRef(resumen.ultimaEleccion);
  useEffect(() => {
    if (resumen.ultimaEleccion === vista.current) return;
    vista.current = resumen.ultimaEleccion;
    setEnVivo(resumen.ultimaEleccion);
    setMesa('elecciones');
    setPanel(guiada);
  }, [resumen.ultimaEleccion]);

  const gobierna = resumen.jugador.gobierna;
  useEffect(() => {
    if (!gobierna) pedir({ tipo: 'balance' });
  }, [gobierna]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // Keys typed into a field, or that press a focused button, are not for the clock.
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog'))) return;
      if (e.key === ' ') {
        if (e.target instanceof HTMLElement && e.target.closest('button:not(.reloj button)')) return;
        e.preventDefault();
        pedir({ tipo: 'velocidad', velocidad: velocidad ? 0 : 1 });
      } else if (e.key >= '1' && e.key <= '3') pedir({ tipo: 'velocidad', velocidad: Number(e.key) as Velocidad });
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [velocidad, pedir]);

  const { jugador, decisiones } = resumen;
  const nombreSeccion = (m: Mesa) => (resumen.gobiernoHistorico?.tipo==='rosismo'||resumen.gobiernoHistorico?.tipo==='provincial')&&m==='gabinete'?'Carteras':resumen.dictadura && m === 'congreso' ? (resumen.consejo ? 'Consejo' : 'Instituciones') : SECCIONES[m];
  const ayudaSeccion = (m: Mesa) => resumen.dictadura && m === 'congreso' ? 'Resoluciones de transición y estado institucional.' : AYUDA[m];
  useEffect(() => { if (resumen.dictadura && mesa === 'elecciones') setMesa('escritorio'); }, [resumen.dictadura, mesa]);
  // What the guide ticks: kept here because it happens in every section.
  const [pasos, setPasos] = useState<ReadonlySet<Paso>>(new Set());
  const anotar = (p: Paso) => setPasos((x) => (x.has(p) ? x : new Set([...x, p])));
  useEffect(() => {
    const p = pasosDe(jugador, resumen.idModo).find((x) => x.hecho !== 'medida' && x.seccion === mesa);
    if (p) anotar(p.hecho);
  }, [mesa]);
  useEffect(() => { if (estado.hechas > 0) anotar('medida'); }, [estado.hechas]);
  useEffect(() => { if (velocidad > 0) anotar('tiempo'); }, [velocidad]);
  // Wanted, it goes first; put away, it is a link at the end.
  const [lado, setLado] = useState<'agenda' | 'novedades' | 'numeros'>(guiada ? 'novedades' : 'agenda');
  const [grafico, setGrafico] = useState('precios');
  useEffect(() => {
    if (mesa === 'escritorio' && (!estado.economia || velocidad < 2 || estado.cuadros % 8 === 0)) pedir({ tipo: 'economia' });
  }, [mesa, estado.cuadros, velocidad]);
  const graficos = estado.economia?.graficos ?? [];
  const seleccionado = graficos.find(g => g.id === grafico);
  const noticia = resumen.titulares[0];
  const hecho = hechos.find(h => h.area !== 'personajes');
  const proximo = resumen.mandato.hitos.filter(h => h.dia > resumen.dia).sort((a,b) => a.dia - b.dia)[0];
  // The guided game explains everything: the guide stays closed.
  const [decididas, setDecididas] = useState(0);
  const guia = <Guia jugador={jugador} modo={resumen.idModo} hechos={pasos} ir={(s) => ir(s as Mesa)} />;
  return (
    <div className={`despacho centro-juego${panel || guiada ? ' con-panel' : ''}`}>
      <header>
        <div className="quien">
          <div className="marca-juego" aria-label="Chorichanta">CHORICHANTA<span>☀</span></div>
          <Retrato id={resumen.historico && jugador.gobierna ? resumen.historico.id : jugador.id} nombre={jugador.nombre} />
          <div>
            <strong>{jugador.nombre}</strong>
            <span>{[jugador.cargo, jugador.partido].filter(Boolean).join(' · ')}</span>
          </div>
        </div>
        <p className="fecha"><span>{pausa ? 'En pausa: te necesitan' : velocidad === 0 ? 'En pausa' : 'Avanzando'}</span>{resumen.fecha}</p>
        <div className="controles-tiempo">
          <span className="oculto">Velocidad del juego</span>
          <div className="reloj" role="group" aria-label="Velocidad del tiempo">
            {MARCHAS.map((m) => (
              <button key={m.v} type="button" title={m.ayuda} aria-pressed={velocidad === m.v} onClick={() => pedir({ tipo: 'velocidad', velocidad: m.v })}>
                {m.nombre}
              </button>
            ))}
            <button type="button" className="aparte" onClick={() => pedir({ tipo: 'un_dia' })}>Avanzar un día</button>
          </div>
        </div>
        <div className="partida">
          <Sonido pedir={pedir} />
          <button type="button" onClick={() => { pedir({ tipo: 'velocidad', velocidad: 0 }); setGuardando(true); }}>Guardar</button>
          <button type="button" onClick={() => pedir({ tipo: 'salir' })} title="Se guarda sola antes de salir">Salir</button>
        </div>
        <div className="mandato-barra">{resumen.historico ? <div className="historico-barra"><strong>{resumen.historico.regimen}</strong><span>Mandato histórico: {resumen.historico.desde.slice(0,4)} – {resumen.historico.hasta?.slice(0,4) ?? 'en curso'} · Historia alternativa</span></div> : <Mandato mandato={resumen.mandato} dia={resumen.dia} />}</div>
      </header>

      <nav className="secciones" aria-label="Secciones del juego">
        {NAVEGACION.filter(m => (!resumen.dictadura || m !== 'elecciones')&&(resumen.corteHistorica!==false||m!=='justicia')).map((m) => (
          <button key={m} type="button" title={ayudaSeccion(m)} data-seccion={m} aria-current={mesa === m ? 'page' : undefined} onClick={() => ir(m)}>
            <Icono id={m} /><strong>{nombreSeccion(m)}</strong>
            {m === 'escritorio' && decisiones.length > 0 && <b>{decisiones.length}<span className="oculto"> pendientes</span></b>}
          </button>
        ))}
      </nav>

      <section className="franja-indicadores" aria-label="Situación del país">
        <Tira resumen={resumen} abrir={abrirPanel} />
        {!panel && !guiada && <button className="panel-arriba" type="button" onClick={() => { setPanel(true); setLado('agenda'); if (window.innerWidth <= 1000) requestAnimationFrame(() => panelRef.current?.scrollIntoView({block:'start'})); }}><Icono id="diario" /> Agenda</button>}
      </section>

      <main ref={centro}>
        {resumen.historico && <section className="regimen-aviso historico-aviso"><strong>{resumen.gobiernoHistorico?.titulo ?? resumen.historico.regimen} · {resumen.historico.nombre}</strong><p>{resumen.historico.ambito === 'buenos_aires' || resumen.historico.ambito === 'estado_buenos_aires' ? 'Jurisdicción histórica: Buenos Aires. ' : ''}{resumen.gobiernoHistorico?.descripcion ?? resumen.historico.regimen} {resumen.historico.contexto ? 'Economía calibrada por época; las cifras en unidades normalizadas y los actores secundarios ficticios no son registros históricos.' : 'Partida anterior: usa el modelo contemporáneo ficticio.'}</p></section>}
        {mesa === 'escritorio' ? (
          <section className="cabina-portada">
            <div className="cabina-imagen" style={fondo(gobierna ? 'inicio' : 'victoria')} aria-hidden="true" />
            <div className="cabina-copy">
              <h1>Tu escritorio</h1>
              <p className="cabina-cargo">{resumen.fecha}</p>
              <p>{pausa || (resumen.dictadura ? (resumen.consejo ? 'Ruptura institucional' : 'Sin Congreso nacional operativo') : '')}</p>

            </div>
          </section>
        ) : <div className={CABECERA[mesa] ? 'titulo con-lamina' : 'titulo'} style={fondo(CABECERA[mesa])}><Icono id={mesa} /><div><h1>{nombreSeccion(mesa)}</h1><p>{ayudaSeccion(mesa)}</p></div></div>}
        {estado.recibo && <Recibo r={estado.recibo} nombre={(SECCIONES as Record<string, string>)[estado.recibo.ver]} ver={() => { const m = estado.recibo!.ver as Mesa; cerrarRecibo(); ir(m in SECCIONES ? m : 'archivo'); }} registro={() => { setVerRegistro(true); cerrarRecibo(); ir('gobernar'); }} cerrar={cerrarRecibo} />}
        {mesa === 'gobernar' && <Gobernar estado={estado} agenda={resumen.agenda} destino={destino} verRegistro={verRegistro} pedir={pedir} abrir={abrirDesde('gobernar')} cerrar={() => { setDestino(null); cerrarExamen(); setMesa(origen); setPanel(guiada || origen === 'escritorio'); }} />}
        {mesa === 'gabinete' && <Gabinete estado={estado} puedeCambiar={jugador.gobierna} pedir={pedir} abrir={abrirDesde('gabinete')} />}
        {mesa === 'diario' && <Diario estado={estado} pedir={pedir} abrir={abrirDesde('diario')} />}
        {mesa === 'justicia' && <Justicia estado={estado} pedir={pedir} abrir={abrirDesde('justicia')} />}
        {mesa === 'mundo' && <Mundo estado={estado} pedir={pedir} abrir={abrirDesde('mundo')} />}
        {mesa === 'elecciones' && !resumen.dictadura && <Elecciones estado={estado} enVivo={enVivo} visto={() => setEnVivo(null)} pedir={pedir} abrir={abrirDesde('elecciones')} />}
        {mesa === 'economia' && <Economia estado={estado} pedir={pedir} abrir={abrirDesde('economia')} />}
        {mesa === 'sociedad' && <Sociedad estado={estado} pedir={pedir} abrir={abrirDesde('sociedad')} />}
        {mesa === 'provincias' && <Provincias estado={estado} pedir={pedir} abrir={abrirDesde('provincias')} />}
        {mesa === 'archivo' && <ArchivoPartida estado={estado} pedir={pedir} />}
        {mesa === 'congreso' && resumen.dictadura && resumen.facto && <Normas facto={resumen.facto} normas={resumen.normas ?? []} abrir={abrirDesde('congreso')} />}
        {mesa === 'congreso' && (resumen.dictadura ? (resumen.consejo ? <Consejo resumen={resumen} abrir={abrirDesde('congreso')} ir={ir} /> : <section className="regimen-aviso"><h2>Instituciones de la época</h2><p>No existe un Congreso nacional operativo en este punto de partida. Las acciones legislativas y elecciones nacionales del motor están deshabilitadas. Podés administrar el gobierno desde las otras pestañas.</p>{resumen.historico?.apertura && <p>Apertura histórica del Congreso: {resumen.historico.apertura}.</p>}</section>) : <Congreso estado={estado} pedir={pedir} abrir={abrirDesde('congreso')} />)}
        {mesa === 'escritorio' && <>
        {resumen.gobiernoHistorico&&<section className="gobierno-epoca"><h2>Instituciones y facultades de tu gobierno</h2><div className="gobierno-fichas"><div><small>Jurisdicción</small><strong>{resumen.gobiernoHistorico.jurisdiccion}</strong></div><div><small>Poder legislativo</small><strong>{resumen.gobiernoHistorico.legislativo}</strong></div><div><small>Justicia</small><strong>{resumen.gobiernoHistorico.justicia}</strong></div><div><small>Recursos públicos</small><strong>{resumen.gobiernoHistorico.economia}</strong></div></div>{resumen.gobiernoHistorico.tipo==='rosismo'||resumen.gobiernoHistorico.tipo==='provincial'?<button type="button" onClick={()=>abrirDesde('escritorio')({accion:'fiscal.aduana_historica',params:{}})}>Administrar la Aduana porteña</button>:null}<details><summary>Facultades y límites de la simulación</summary><ul>{resumen.gobiernoHistorico.limites.map(l=><li key={l}>{l}</li>)}</ul></details></section>}
        {resumen.historico?.contexto && <section className="contexto-epoca">
          <div className="contexto-encabezado"><div><h2>{resumen.historico.contexto.perfil}</h2><p>{resumen.historico.contexto.tema}</p></div><div><small>Moneda de la época</small><strong>{resumen.historico.contexto.moneda}</strong></div></div>
           {resumen.marcoHistorico && <div className="contexto-institucional"><strong>{resumen.marcoHistorico.version} · referencia histórica</strong><span>{resumen.marcoHistorico.institucionesSuspendidas?'Actividad legislativa suspendida':resumen.marcoHistorico.regimenElectoral}</span>{resumen.marcoHistorico.eleccion && <span>Próxima elección presidencial simulada: {resumen.marcoHistorico.eleccion} · Asunción: {resumen.marcoHistorico.asuncion}</span>}</div>}
          {resumen.asuncion && <Asuncion a={resumen.asuncion} />}
          {!!resumen.referenciasEconomicas?.length && <details><summary>Datos de la historia real (archivo estadístico)</summary><p>Resultados del año completo en la historia real, no pronósticos ni cifras de tu partida.</p><dl>{resumen.referenciasEconomicas.map(d=><div key={d.indicador}><dt>{d.nombre} · {d.anio}</dt><dd><strong>{d.valor.toLocaleString('es-AR')} %</strong><small> — {d.referencia.nombre} ({d.referencia.edicion})</small></dd></div>)}</dl></details>}
          <details><summary>Contexto histórico del mandato</summary><div className="contexto-columnas">
            <div><h3>Economía y sociedad</h3><p>{resumen.historico.contexto.economia}</p><p>{resumen.historico.contexto.social}</p><h3>Relaciones exteriores</h3><p>{resumen.historico.contexto.internacional || 'Contexto no documentado en el archivo.'}</p></div>
            <div><h3>Corriente política</h3><p>{resumen.historico.contexto.ideologia}</p><h3>Instituciones al comienzo</h3><p>{resumen.historico.contexto.instituciones.join(' · ') || 'Sin instituciones nacionales modernas'}</p><h3>Figuras y oposición (referencia histórica)</h3><p>{resumen.historico.contexto.dirigentes.join(' · ')}</p><p>{resumen.historico.contexto.oposicion.join(' · ')}</p></div>
          </div></details>
        </section>}

        {resumen.dictadura && resumen.consejo && <section className="regimen-aviso"><strong>{resumen.historico ? resumen.historico.regimen : 'Modo Dictadura — escenario ficticio'}</strong><p>Congreso y actividad electoral suspendidos. La crisis institucional tiene consecuencias sobre la legitimidad y la economía. Transición prevista: {resumen.consejo?.retorno}.</p><button type="button" className="principal" onClick={() => ir('congreso')}>Abrir Consejo de transición</button></section>}
        <section className="resumen-jornada">
          <Icono id="diario" />
          <div><h2>Resumen del día</h2><p>{noticia?.titular ?? hecho?.texto ?? 'Todavía no hay novedades.'}</p><small>{decisiones.length ? (decisiones.length === 1 ? '1 decisión requiere tu respuesta.' : decisiones.length + ' decisiones requieren tu respuesta.') : 'Sin decisiones urgentes.'}{resumen.leyesFirma.length > 0 ? (resumen.leyesFirma.length === 1 ? ' 1 ley espera firma o veto.' : ' ' + resumen.leyesFirma.length + ' leyes esperan firma o veto.') : ''}</small></div>
          <button type="button" className="medida-dorada principal" onClick={() => ir('gobernar')}>Tomar una medida <span aria-hidden="true">➜</span></button>
        </section>
        {decisiones.length > 0 ? (
          <section className="bandeja-pendientes" ref={pendientesRef}>
            <div className="seccion-cabecera"><div><h2>Decisiones pendientes</h2><p>Revisá el plazo y elegí tu respuesta.</p></div><span className="contador-pendientes">{decisiones.length}</span></div>
            {decisiones.map((d) => (
              <Expediente key={d.id} decision={d} decidir={(opcion) => { anotar('decidir'); setDecididas((x) => x + 1); pedir({ tipo: 'decidir', decision: d.id, opcion }); }} />
            ))}
          </section>
        ) : null}
        {gobierna && <Informes estado={estado} pedir={pedir} abrir={abrirDesde('escritorio')} ir={(s) => ir(s as Mesa)} />}
        {mostrarGuia && <section className="ayuda-novato" aria-label="Ayuda para jugar">{guia}</section>}
        <div className="editorial-resumen">
          <section className="economia-editorial">
            <div className="parte-encabezado"><Icono id="economia" /><h2>Evolución de la economía</h2></div>
            <div className="selector-grafico" role="group" aria-label="Elegir gráfico económico">
              {[['precios','Precios'],['dolar','Dólar'],['actividad','Actividad'],['pbi','PBI'],['reservas','Reservas']].map(([id,nombre]) => (
                <button key={id} type="button" aria-pressed={grafico === id} onClick={() => setGrafico(id!)}>{nombre}</button>
              ))}
            </div>
            {seleccionado ? <Grafico key={seleccionado.id} g={seleccionado} /> : <p className="vacio">Cargando los datos económicos…</p>}
          </section>
          <section className="perillas-escritorio" aria-label="Política económica">
            {(estado.economia?.perillas ?? []).slice(0,3).map(x => <button key={x.nombre} type="button" disabled={!x.cambiar} onClick={() => x.cambiar && abrirDesde('escritorio')({accion:x.cambiar.accion,params:x.cambiar.params})}><Icono id="economia" /><span>{x.nombre}<strong>{x.valor}</strong>{x.cambiar && <em>Cambiar</em>}</span></button>)}
            {(estado.economia?.fiscalPBI ?? []).slice(0,2).map(x => <div key={x.nombre} className={x.deficit ? 'alarma' : ''}><Icono id="reservas" /><span>{x.nombre}<strong>{x.valor} del PBI</strong></span></div>)}
            <button type="button" onClick={() => ir('economia')}><Icono id="economia" /><span>Todas las cuentas<em>Ver Economía</em></span></button>
          </section>
        </div>
        {!gobierna && estado.balance && <Balance b={estado.balance} />}
        {resumen.objetivos.length > 0 && <section className="objetivos">
          <h2>Tus objetivos</h2>

          <ul>
            {resumen.objetivos.map((o) => (
              <li key={o.texto} className={o.estado}>
                <strong>{o.texto}</strong>
                <span>{o.estado === 'cumplido' ? 'Cumplido' : o.estado === 'fallado' ? 'No cumplido' : 'Se mide el ' + o.cuando + (o.hoy === null ? '' : o.hoy ? '. Hoy lo estás cumpliendo' : '. Hoy no lo estás cumpliendo')}</span>
              </li>
            ))}
          </ul>
        </section>}
        {resumen.perfil && <Perfil p={resumen.perfil} />}
        {resumen.titulares.length > 0 && (
          <section className="titulares">
            <h2>Lo que dicen los medios</h2>
            <ul>
              {resumen.titulares.map((t, i) => (
                <li key={String(t.dia) + i + t.titular} className={t.enfoque}>
                  <q>{t.titular}</q>
                  <span>{t.medios.join(', ')}. {t.dia}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        </>}
      </main>

      {(panel || guiada) && <aside className="lado" ref={panelRef}>
        <div className="lado-titulo"><h2>Agenda y actualidad</h2>{!guiada && <button type="button" onClick={() => setPanel(false)} aria-label="Cerrar panel de agenda y actualidad">×</button>}</div>
        <div className="pestanas" role="group" aria-label="Qué se ve al costado">
          <button type="button" aria-pressed={lado === 'agenda'} onClick={() => setLado('agenda')}>Agenda</button>
          <button type="button" aria-pressed={lado === 'novedades'} onClick={() => setLado('novedades')}>Noticias</button>
          <button type="button" aria-pressed={lado === 'numeros'} onClick={() => setLado('numeros')}>Los números</button>
        </div>
        {lado === 'agenda' ? <section className="agenda-editorial">
          <h3>Decisiones pendientes <span>{decisiones.length}</span></h3>
          {decisiones.length ? <ul>{decisiones.map(d => <li key={d.id}><button type="button" onClick={() => { ir('escritorio'); requestAnimationFrame(() => pendientesRef.current?.scrollIntoView({block:'start'})); }}><strong>{d.titulo}</strong><small>{d.vence ? 'Vence: ' + d.vence : 'Sin plazo'}</small></button></li>)}</ul> : <p className="agenda-libre">No hay asuntos que requieran tu respuesta.</p>}
          {resumen.jugador.gobierna && !resumen.dictadura && <><h3>Firma y veto presidencial <span>{resumen.leyesFirma.length}</span></h3>
          {resumen.leyesFirma.length ? <ul className="leyes-firma">{resumen.leyesFirma.map(p => <li key={p.id}><strong>{p.titulo}</strong><small>{p.vence ? 'Plazo: ' + p.vence : 'Pendiente de firma'}</small><div className="botones"><button type="button" onClick={() => abrirDesde('escritorio')({accion:'congreso.promulgar',params:{proyecto:p.id}})}>Promulgar</button>{p.veto && <button type="button" onClick={() => abrirDesde('escritorio')({accion:'congreso.vetar',params:{proyecto:p.id}})}>Veto total</button>}{p.parcial && <button type="button" onClick={() => abrirDesde('escritorio')({accion:'ejecutivo.vetar_parcial',params:{proyecto:p.id}})}>Veto parcial</button>}</div></li>)}</ul> : <p className="tenue">No hay leyes para firmar o vetar.</p>}</>}
          <h3>Reuniones de la semana</h3>
          <p className="agenda-cifra">{resumen.agenda.disponibles}<small> / {resumen.agenda.semanal}</small></p>
          <p>{resumen.agenda.disponibles === 1 ? 'Te queda una reunión.' : `Te quedan ${resumen.agenda.disponibles} reuniones.`} Se renuevan los lunes.</p>
          <progress value={Math.min(resumen.agenda.disponibles, resumen.agenda.semanal)} max={Math.max(1,resumen.agenda.semanal)} aria-label="Reuniones que te quedan" />
          {proximo && <><h3>Próximo hito</h3><div className="agenda-hito"><Icono id="elecciones" /><div><strong>{proximo.nombre}</strong><p>{fechaCorta(proximo.dia + resumen.desfase)}</p><small>Faltan {proximo.dia - resumen.dia} días</small></div></div></>}
          <h3>Noticias del día</h3><p>{noticia?.titular ?? hecho?.texto ?? 'Sin novedades.'}</p>
          <button type="button" className="ayuda-editorial" onClick={() => { ir('escritorio'); setMostrarGuia(x => !x); }} aria-expanded={mostrarGuia}>{mostrarGuia ? 'Ocultar ayuda' : 'Ayuda · Aprendé a jugar'}</button>
        </section> : lado === 'novedades' ? <Novedades hechos={hechos} desfase={resumen.desfase} /> : <Indicadores grupos={resumen.grupos} />}
      </aside>}
      {guiada && (
        <Tutorial ahora={{ seccion: mesa, lado, hechas: estado.hechas, velocidad, papeles: decisiones.length, decididas }}
          abrir={(accion) => abrirDesde('gobernar')({ accion, params: {} })} salir={() => pedir({ tipo: 'salir' })} />
      )}
      {guardando && <Guardar pedir={pedir} cerrar={() => setGuardando(false)} />}
    </div>
  );
}

function Novedades({ hechos, desfase }: { hechos: Hecho[]; desfase: number }) {
  const [todas, setTodas] = useState(false);
  const visibles = (todas ? hechos : hechos.filter((h) => h.area !== 'personajes')).slice(0, 120);
  const dias: { dia: number; hechos: Hecho[] }[] = [];
  for (const h of visibles) {
    const ultimo = dias.at(-1);
    if (ultimo?.dia === h.dia) ultimo.hechos.push(h);
    else dias.push({ dia: h.dia, hechos: [h] });
  }
  return (
    <section className="novedades">
      <h2 className="oculto">Qué pasó</h2>
      <label>
        <input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} />
        Mostrar también las movidas de otros políticos
      </label>
      {dias.length === 0 && <p className="vacio">Acá aparece lo que va pasando en el país.</p>}
      {dias.map((d) => (
        <section key={d.dia}>
          <h3>{fechaCorta(d.dia + desfase)}</h3>
          <ul>
            {d.hechos.map((h, i) => (
              <li key={`${i}${h.texto}`} className={`de-${h.area}`}>
                <span className="area">{AREAS[h.area]}</span> {h.texto}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}

const fechaCorta = (dia: number) => new Date(dia * 86_400_000).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function Guardar({ pedir, cerrar }: { pedir: Pedir; cerrar: () => void }) {
  const [nombre, setNombre] = useState('');
  return (
    <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} onClose={cerrar}>
      <form method="dialog" onSubmit={() => { if (nombre.trim()) pedir({ tipo: 'guardar', nombre }); }}>
        <h2>Guardar la partida</h2>
        <label>
          Nombre
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus required maxLength={60} />
        </label>
        <p className="tenue">Si ya hay una con ese nombre, la reemplaza.</p>
        <div className="botones">
          <button type="submit" className="principal">Guardar</button>
          <button type="button" onClick={(e) => e.currentTarget.closest('dialog')?.close()}>Cancelar</button>
        </div>
      </form>
    </dialog>
  );
}
