import { useEffect, useRef, useState } from 'react';
import type { Hecho, Resumen } from '@chorichanta/vista';
import { AREAS } from '@chorichanta/vista/areas';
import { pasosDe, type Hecho as Paso } from '../guia';
import type { EstadoJuego, Pedir } from '../juego';
import type { Velocidad } from '../motor/protocolo';
import { Congreso } from './Congreso';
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
  escritorio: 'Escritorio', gobernar: 'Gobernar', gabinete: 'Gabinete', congreso: 'Congreso', provincias: 'Provincias', economia: 'Economía', sociedad: 'Sociedad',
  diario: 'Medios', justicia: 'Justicia', mundo: 'Relaciones', elecciones: 'Elecciones',
} as const;
type Mesa = keyof typeof SECCIONES;
const NAVEGACION: Mesa[] = ['escritorio', 'congreso', 'gobernar', 'gabinete', 'economia', 'provincias', 'sociedad', 'mundo', 'justicia', 'diario', 'elecciones'];
const CABECERA: Partial<Record<Mesa, string>> = { gabinete: 'fondo', congreso: 'congreso', justicia: 'justicia', economia: 'dolar', sociedad: 'facultades', diario: 'escandalo', mundo: 'cumbre', elecciones: 'victoria', provincias: 'campo' };
const AYUDA: Record<Mesa, string> = {
  escritorio: 'Tu punto de partida: pendientes, situación y próximos pasos.', gobernar: 'Elegí una medida, revisá sus consecuencias y decidí si la firmás.', gabinete: 'Conocé a las personas que te ayudan a gobernar.', congreso: 'Revisá proyectos y votos antes de que se conviertan en ley.', provincias: 'Compará provincias, gobernadores y recursos.', economia: 'Seguí precios, empleo, dólar, deuda y actividad.', sociedad: 'Entendé cómo vive la población y qué reclama.', diario: 'Leé las noticias y la opinión de los medios.', justicia: 'Consultá causas, fallos y conflictos legales.', mundo: 'Mirá las relaciones con otros países.', elecciones: 'Seguí campañas, candidatos y resultados.',
};
export function Despacho({ estado, resumen, pedir, cerrarExamen }: { estado: EstadoJuego; resumen: Resumen; pedir: Pedir; cerrarExamen: () => void }) {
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
          <Retrato id={jugador.id} nombre={jugador.nombre} />
          <div>
            <strong>{jugador.nombre}</strong>
            <span>{jugador.cargo} · {jugador.partido}</span>
          </div>
        </div>
        <p className="fecha"><span>{pausa ? 'Decisión pendiente' : velocidad === 0 ? 'En pausa' : 'En marcha'}</span>{resumen.fecha}</p>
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
          <Sonido />
          <button type="button" onClick={() => { pedir({ tipo: 'velocidad', velocidad: 0 }); setGuardando(true); }}>Guardar</button>
          <button type="button" onClick={() => pedir({ tipo: 'salir' })} title="Se guarda sola antes de salir">Salir</button>
        </div>
        <div className="mandato-barra"><Mandato mandato={resumen.mandato} dia={resumen.dia} /></div>
      </header>

      <nav className="secciones" aria-label="Secciones del juego">
        {NAVEGACION.map((m) => (
          <button key={m} type="button" title={AYUDA[m]} data-seccion={m} aria-current={mesa === m ? 'page' : undefined} onClick={() => ir(m)}>
            <Icono id={m} /><strong>{SECCIONES[m]}</strong>
            {m === 'escritorio' && decisiones.length > 0 && <b>{decisiones.length}<span className="oculto"> pendientes</span></b>}
          </button>
        ))}
      </nav>

      <section className="franja-indicadores" aria-label="Situación del país">
        <Tira resumen={resumen} abrir={abrirPanel} />
        {!panel && !guiada && <button className="panel-arriba" type="button" onClick={() => { setPanel(true); setLado('agenda'); if (window.innerWidth <= 1000) requestAnimationFrame(() => panelRef.current?.scrollIntoView({block:'start'})); }}><Icono id="diario" /> Agenda</button>}
      </section>

      <main ref={centro}>
        {mesa === 'escritorio' ? (
          <section className="cabina-portada">
            <div className="cabina-imagen" style={fondo(gobierna ? 'inicio' : 'victoria')} aria-hidden="true" />
            <div className="cabina-copy">
              <p className="cabina-cargo">{jugador.cargo} · {resumen.fecha}</p>
              <h1>Tu escritorio</h1>
              <p>{pausa || (decisiones.length ? 'Tenés asuntos que requieren una decisión.' : 'La jornada política, en un solo lugar.')}</p>
              <button type="button" className="ayuda-editorial" onClick={() => setMostrarGuia(x => !x)} aria-expanded={mostrarGuia}>{mostrarGuia ? 'Ocultar ayuda' : '¿Cómo se juega?'}</button>
            </div>
          </section>
        ) : <div className={CABECERA[mesa] ? 'titulo con-lamina' : 'titulo'} style={fondo(CABECERA[mesa])}><Icono id={mesa} /><div><h1>{SECCIONES[mesa]}</h1><p>{AYUDA[mesa]}</p></div></div>}
        <div role="status" />
        {mesa === 'gobernar' && <Gobernar estado={estado} agenda={resumen.agenda} destino={destino} pedir={pedir} abrir={abrirDesde('gobernar')} cerrar={() => { setDestino(null); cerrarExamen(); setMesa(origen); setPanel(guiada || origen === 'escritorio'); }} />}
        {mesa === 'gabinete' && <Gabinete estado={estado} puedeCambiar={jugador.gobierna} pedir={pedir} abrir={abrirDesde('gabinete')} />}
        {mesa === 'diario' && <Diario estado={estado} pedir={pedir} abrir={abrirDesde('diario')} />}
        {mesa === 'justicia' && <Justicia estado={estado} pedir={pedir} abrir={abrirDesde('justicia')} />}
        {mesa === 'mundo' && <Mundo estado={estado} pedir={pedir} abrir={abrirDesde('mundo')} />}
        {mesa === 'elecciones' && <Elecciones estado={estado} enVivo={enVivo} visto={() => setEnVivo(null)} pedir={pedir} abrir={abrirDesde('elecciones')} />}
        {mesa === 'economia' && <Economia estado={estado} pedir={pedir} abrir={abrirDesde('economia')} />}
        {mesa === 'sociedad' && <Sociedad estado={estado} pedir={pedir} abrir={abrirDesde('sociedad')} />}
        {mesa === 'provincias' && <Provincias estado={estado} pedir={pedir} abrir={abrirDesde('provincias')} />}
        {mesa === 'congreso' && <Congreso estado={estado} pedir={pedir} abrir={abrirDesde('congreso')} />}
        {mesa === 'escritorio' && <>
        {decisiones.length > 0 ? (
          <section className="bandeja-pendientes" ref={pendientesRef}>
            <div className="seccion-cabecera"><div><h2>Decisiones pendientes</h2><p>Revisá el plazo y elegí tu respuesta.</p></div><span className="contador-pendientes">{decisiones.length}</span></div>
            {decisiones.map((d) => (
              <Expediente key={d.id} decision={d} decidir={(opcion) => { anotar('decidir'); setDecididas((x) => x + 1); pedir({ tipo: 'decidir', decision: d.id, opcion }); }} />
            ))}
          </section>
        ) : (
          <section className="estado-cabina">
            <div className="estado-sello" aria-hidden="true">✓</div>
            <div><h2>Sin decisiones pendientes</h2><p>Podés tomar medidas o avanzar al próximo día.</p></div>
            
          </section>
        )}
        {mostrarGuia && <section className="ayuda-novato" aria-label="Ayuda para jugar">{guia}</section>}
        <div className="editorial-resumen">
          <section className="parte-diario">
            <div className="parte-encabezado"><Icono id="diario" /><h2>El pulso del país</h2></div>
            <div className="parte-contenido">
              <span className="parte-fuente">{noticia ? noticia.medios.join(', ') : hecho ? AREAS[hecho.area] : 'Actualidad'}</span>
              <h3>{noticia?.titular ?? hecho?.texto ?? 'Comienza una nueva jornada'}</h3>
              <p>{noticia?.dia ?? (hecho ? fechaCorta(hecho.dia) : 'Las novedades se actualizan a medida que avanza la partida.')}</p>
            </div>
            <button type="button" className="parte-enlace" onClick={() => { setPanel(true); setLado('novedades'); if (window.innerWidth <= 1000) requestAnimationFrame(() => panelRef.current?.scrollIntoView({block:'start'})); }}>Leer novedades <span aria-hidden="true">→</span></button>
          </section>
          <section className="economia-editorial">
            <div className="parte-encabezado"><Icono id="economia" /><h2>Panorama económico</h2></div>
            <div className="selector-grafico" role="group" aria-label="Elegir gráfico económico">
              {[['precios','Precios'],['dolar','Dólar'],['actividad','Actividad'],['reservas','Reservas']].map(([id,nombre]) => (
                <button key={id} type="button" aria-pressed={grafico === id} onClick={() => setGrafico(id!)}>{nombre}</button>
              ))}
            </div>
            {seleccionado ? <Grafico key={seleccionado.id} g={seleccionado} /> : <p className="vacio">Cargando los datos económicos…</p>}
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
          <button type="button" aria-pressed={lado === 'novedades'} onClick={() => setLado('novedades')}>Qué pasó</button>
          <button type="button" aria-pressed={lado === 'numeros'} onClick={() => setLado('numeros')}>Los números</button>
        </div>
        {lado === 'agenda' ? <section className="agenda-editorial">
          <h3>Decisiones pendientes <span>{decisiones.length}</span></h3>
          {decisiones.length ? <ul>{decisiones.map(d => <li key={d.id}><button type="button" onClick={() => { ir('escritorio'); requestAnimationFrame(() => pendientesRef.current?.scrollIntoView({block:'start'})); }}><strong>{d.titulo}</strong><small>{d.vence ? 'Vence: ' + d.vence : 'Sin plazo'}</small></button></li>)}</ul> : <p className="agenda-libre">No hay asuntos que requieran tu respuesta.</p>}
          <h3>Agenda semanal</h3>
          <p className="agenda-cifra">{resumen.agenda.disponibles}<small> / {resumen.agenda.semanal}</small></p>
          <p>Espacios disponibles en tu agenda.</p>
          <progress value={Math.min(resumen.agenda.disponibles, resumen.agenda.semanal)} max={Math.max(1,resumen.agenda.semanal)} aria-label="Espacios disponibles" />
          {proximo && <><h3>Próximo hito</h3><div className="agenda-hito"><Icono id="elecciones" /><div><strong>{proximo.nombre}</strong><p>{fechaCorta(proximo.dia)}</p><small>Faltan {proximo.dia - resumen.dia} días</small></div></div></>}
        </section> : lado === 'novedades' ? <Novedades hechos={hechos} /> : <Indicadores grupos={resumen.grupos} />}
      </aside>}
      {guiada && (
        <Tutorial ahora={{ seccion: mesa, lado, hechas: estado.hechas, velocidad, papeles: decisiones.length, decididas }}
          abrir={(accion) => abrirDesde('gobernar')({ accion, params: {} })} salir={() => pedir({ tipo: 'salir' })} />
      )}
      {guardando && <Guardar pedir={pedir} cerrar={() => setGuardando(false)} />}
    </div>
  );
}

function Novedades({ hechos }: { hechos: Hecho[] }) {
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
          <h3>{fechaCorta(d.dia)}</h3>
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
