import { useEffect, useRef, useState } from 'react';
import type { Hecho, Resumen } from '@chorichanta/vista';
import { AREAS } from '@chorichanta/vista/areas';
import { elegirGuia, pasosDe, quiereGuia, type Hecho as Paso } from '../guia';
import type { EstadoJuego, Pedir } from '../juego';
import type { Velocidad } from '../motor/protocolo';
import { Congreso } from './Congreso';
import { Economia } from './Economia';
import { Elecciones } from './Elecciones';
import { Expediente } from './Expediente';
import { Gabinete } from './Gabinete';
import { Gobernar, type Destino } from './Gobernar';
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

const MARCHAS: { v: Velocidad; nombre: string; ayuda: string }[] = [
  { v: 0, nombre: 'Pausa', ayuda: 'Barra espaciadora' },
  { v: 1, nombre: 'Normal', ayuda: 'Un día por segundo. Tecla 1' },
  { v: 2, nombre: 'Rápido', ayuda: 'Cuatro días por segundo. Tecla 2' },
  { v: 3, nombre: 'Muy rápido', ayuda: 'Quince días por segundo. Tecla 3' },
];

const SECCIONES = {
  escritorio: 'Escritorio', gobernar: 'Gobernar', gabinete: 'Gabinete', congreso: 'Congreso', provincias: 'Provincias', economia: 'Economía', sociedad: 'Sociedad',
  diario: 'Medios', justicia: 'Justicia', mundo: 'Mundo', elecciones: 'Elecciones',
} as const;
type Mesa = keyof typeof SECCIONES;
/** The same eleven, as they are looked for. */
const GRUPOS: { nombre: string; secciones: Mesa[] }[] = [
  { nombre: 'Tu despacho', secciones: ['escritorio', 'gobernar', 'gabinete'] },
  { nombre: 'El poder', secciones: ['congreso', 'provincias', 'justicia', 'elecciones'] },
  { nombre: 'El país', secciones: ['economia', 'sociedad', 'diario', 'mundo'] },
];
const CABECERA: Partial<Record<Mesa, string>> = { gabinete: 'fondo', congreso: 'congreso', justicia: 'justicia', economia: 'dolar', sociedad: 'facultades', diario: 'escandalo', mundo: 'cumbre', elecciones: 'victoria', provincias: 'campo' };
const BAJADA: Record<Mesa, string> = {
  escritorio: 'Lo que espera tu firma', gobernar: 'Todo lo que podés hacer', gabinete: 'Quién te acompaña, por ahora', congreso: 'Cuántos votos tenés y cuántos te faltan', provincias: 'Los gobernadores y sus cuentas',
  economia: 'Las perillas y los gráficos', sociedad: 'Cómo vive y qué piensa la gente', diario: 'Lo que dicen de vos', justicia: 'Las causas y los jueces', mundo: 'Los de afuera', elecciones: 'Lo que viene y lo que pasó',
};

export function Despacho({ estado, resumen, pedir, cerrarExamen }: { estado: EstadoJuego; resumen: Resumen; pedir: Pedir; cerrarExamen: () => void }) {
  const { velocidad, pausa, hechos } = estado;
  const [guardando, setGuardando] = useState(false);
  const [mesa, setMesa] = useState<Mesa>('escritorio');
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
  };
  const abrirDesde = (m: Mesa) => (d: Destino) => {
    cerrarExamen();
    setDestino(d);
    setOrigen(m);
    setMesa('gobernar');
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
    if (pausa) setMesa('escritorio');
  }, [pausa]);

  // A new result opens by itself, to be watched as it is counted. (After the effect above, so that it wins.)
  const [enVivo, setEnVivo] = useState<string | null>(null);
  const vista = useRef(resumen.ultimaEleccion);
  useEffect(() => {
    if (resumen.ultimaEleccion === vista.current) return;
    vista.current = resumen.ultimaEleccion;
    setEnVivo(resumen.ultimaEleccion);
    setMesa('elecciones');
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
  const [lado, setLado] = useState<'novedades' | 'numeros'>('novedades');
  const guiada = resumen.idModo === 'introduccion';
  // The guided game explains everything: the guide stays closed.
  const [guiaArriba] = useState(() => { if (guiada) elegirGuia(false); return quiereGuia() && !guiada; });
  const [decididas, setDecididas] = useState(0);
  const guia = <Guia jugador={jugador} modo={resumen.idModo} hechos={pasos} ir={(s) => ir(s as Mesa)} />;
  return (
    <div className="despacho">
      <header>
        <div className="quien">
          <Retrato id={jugador.id} nombre={jugador.nombre} />
          <div>
            <strong>{jugador.nombre}</strong>
            <span>{jugador.cargo}</span>
          </div>
        </div>
        <p className="fecha">{resumen.fecha}</p>
        <div className="reloj" role="group" aria-label="Velocidad del tiempo">
          {MARCHAS.map((m) => (
            <button key={m.v} type="button" title={m.ayuda} aria-pressed={velocidad === m.v} onClick={() => pedir({ tipo: 'velocidad', velocidad: m.v })}>
              {m.nombre}
            </button>
          ))}
          <button type="button" className="aparte" onClick={() => pedir({ tipo: 'un_dia' })}>Pasar un día</button>
        </div>
        <div className="partida">
          <Sonido />
          <button type="button" onClick={() => { pedir({ tipo: 'velocidad', velocidad: 0 }); setGuardando(true); }}>Guardar</button>
          <button type="button" onClick={() => pedir({ tipo: 'salir' })} title="Se guarda sola antes de salir">Salir</button>
        </div>
        <Mandato mandato={resumen.mandato} dia={resumen.dia} />
      </header>

      <Tira resumen={resumen} abrir={() => setLado('numeros')} />

      <nav className="secciones" aria-label="Secciones">
        {GRUPOS.map((g) => (
          <div key={g.nombre}>
            <h2>{g.nombre}</h2>
            {g.secciones.map((m) => (
            <button key={m} type="button" data-seccion={m} aria-current={mesa === m ? 'page' : undefined} onClick={() => ir(m)}>
                <Icono id={m} />{SECCIONES[m]}{m === 'escritorio' && decisiones.length > 0 && <b>{decisiones.length}<span className="oculto"> pendientes</span></b>}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <main ref={centro}>
        {mesa === 'escritorio' ? (
          <div className="portada" style={fondo('salida')}>
            <p>{jugador.gobierna ? 'Casa Rosada' : jugador.cargo}</p>
            <h1>{decisiones.length === 0 ? 'Nada para firmar' : decisiones.length === 1 ? 'Un papel espera tu firma' : `${decisiones.length} papeles esperan tu firma`}</h1>
          </div>
        ) : <div className={CABECERA[mesa] ? 'titulo con-lamina' : 'titulo'} style={fondo(CABECERA[mesa])}><Icono id={mesa} /><div><h1>{SECCIONES[mesa]}</h1><p>{BAJADA[mesa]}</p></div></div>}
        <div role="status">{pausa && mesa === 'escritorio' && <p className="pausa">{pausa}. El tiempo está en pausa.</p>}</div>
        {mesa === 'gobernar' && <Gobernar estado={estado} agenda={resumen.agenda} destino={destino} pedir={pedir} abrir={abrirDesde('gobernar')} cerrar={() => { setDestino(null); cerrarExamen(); setMesa(origen); }} />}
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
        {guiaArriba && guia}
        {!gobierna && estado.balance && <Balance b={estado.balance} />}
        {decisiones.length === 0 && (
          <p className="vacio">{velocidad ? 'El reloj se detiene solo cuando algo te necesite.' : 'Poné a correr el tiempo: se detiene solo cuando algo te necesite.'}</p>
        )}
        {decisiones.map((d) => (
          <Expediente key={d.id} decision={d} decidir={(opcion) => { anotar('decidir'); setDecididas((x) => x + 1); pedir({ tipo: 'decidir', decision: d.id, opcion }); }} />
        ))}
        {resumen.perfil && <Perfil p={resumen.perfil} />}
        {resumen.objetivos.length > 0 && <section className="objetivos">
          <h2>Tus objetivos</h2>
          <ul>
            {resumen.objetivos.map((o) => (
              <li key={o.texto} className={o.estado}>
                <strong>{o.texto}</strong>
                <span>{o.estado === 'cumplido' ? 'Cumplido' : o.estado === 'fallado' ? 'No cumplido' : `Se mide el ${o.cuando}${o.hoy === null ? '' : o.hoy ? '. Hoy lo estás cumpliendo' : '. Hoy no lo estás cumpliendo'}`}</span>
              </li>
            ))}
          </ul>
        </section>}
        {resumen.titulares.length > 0 && (
          <section className="titulares">
            <h2>Lo que dicen los medios</h2>
            <ul>
              {resumen.titulares.map((t, i) => (
                <li key={`${t.dia}${i}${t.titular}`} className={t.enfoque}>
                  <q>{t.titular}</q>
                  <span>{t.medios.join(', ')}. {t.dia}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!guiaArriba && guia}
        </>}
      </main>

      <aside className="lado">
        <div className="pestanas" role="group" aria-label="Qué se ve al costado">
          <button type="button" aria-pressed={lado === 'novedades'} onClick={() => setLado('novedades')}>Qué pasó</button>
          <button type="button" aria-pressed={lado === 'numeros'} onClick={() => setLado('numeros')}>Los números</button>
        </div>
        {lado === 'novedades' ? <Novedades hechos={hechos} /> : <Indicadores grupos={resumen.grupos} />}
      </aside>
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
