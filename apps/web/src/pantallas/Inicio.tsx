import { useEffect, useState } from 'react';
import type { AnioVista, ModoVista } from '@chorichanta/vista';
import type { Pedir } from '../juego';
import type { FichaPartida } from '../motor/protocolo';
import { olvidar } from '../recordado';
import { fondo } from './escenas';
import { Historia } from './Historia';
import { Retrato } from './Retrato';
import { Sonido } from './Sonido';
import './inicio-renovado.css';
import './portada-cinematica.css';
import despachoImagen from '../arte/escenas/despacho-portada.jpg';
import despachoVideo from '../arte/escenas/despacho-portada.mp4';

type Vista = 'portada' | 'nueva' | 'guardadas' | 'historia';

export function Inicio({ partidas, modos, historia, fallo, pedir }: { partidas: FichaPartida[] | null; modos: ModoVista[] | null; historia: AnioVista | null; fallo: boolean; pedir: Pedir }) {
  const [movimiento,setMovimiento]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [vista, setVista] = useState<Vista>('portada');
  const [abriendo, setAbriendo] = useState(false);
  const esperando = abriendo && !fallo;
  useEffect(olvidar, []);
  const ultima = partidas?.[0];
  const empezar = (modo: string, extra: { personaje?: string; ajustes?: Record<string, string>; semilla?: string; dificultad?: string } = {}) => {
    setAbriendo(true);
    const { semilla, ...resto } = extra;
    pedir({ tipo: 'nueva', semilla: semilla?.trim() || Math.random().toString(36).slice(2, 10), modo, ...resto });
  };
  return (
    <main className={`inicio en-${vista}`} style={vista==='portada'?{backgroundImage:'url('+despachoImagen+')'}:fondo('inicio')}>
      <Sonido />
      {vista === 'portada' && (
        <><div className="portada-escena" aria-hidden="true">{movimiento&&<video src={despachoVideo} poster={despachoImagen} muted autoPlay loop playsInline preload="metadata"/>}</div><div className="portada-velo" aria-hidden="true"/><div className="portal portal-renovado portada-cine">
          <div className="portal-marca">
            <div className="portal-bandera" aria-hidden="true"><span/><span/><span/></div>
            <h1>CHORICHANTA</h1>
            <p className="portal-lema">Simulador político argentino</p>

          </div>
          <nav aria-label="Menú principal" className="portal-menu">

            {ultima && <button type="button" className="principal" onClick={() => pedir({ tipo: 'cargar', id: ultima.id })}>Continuar partida <small>{ultima.nombre} · {ultima.fecha}</small></button>}
            <button type="button" className={ultima ? '' : 'principal'} disabled={!modos} onClick={() => setVista('nueva')}>Nueva partida <small>Elegí cómo jugar</small></button>
            <button type="button" disabled={!modos} onClick={() => setVista('historia')}>Argentina histórica <small>De Rosas a la actualidad</small></button>
            <button type="button" disabled={!modos || esperando} onClick={() => empezar('introduccion', { dificultad: 'normal' })}>{esperando ? 'Preparando el país…' : 'Aprender a jugar'} <small>Tutorial interactivo</small></button>
            <button type="button" onClick={() => setVista('guardadas')}>Partidas guardadas <small>{partidas?.length ?? 0} en el archivo</small></button>
          </nav>
          <footer className="portada-pie"><button type="button" aria-pressed={movimiento} onClick={()=>setMovimiento(!movimiento)}>{movimiento?'Pausar cámara':'Activar cámara'}</button><span>Historia alternativa · Simulación y sátira</span></footer>
        </div></>
      )}
      {vista === 'nueva' && modos && <Nueva modos={modos} esperando={esperando} empezar={empezar} volver={() => setVista('portada')} />}
      {vista === 'historia' && <Historia historia={historia} fallo={fallo} pedir={pedir} volver={() => setVista('portada')} />}
      {vista === 'guardadas' && <Guardadas partidas={partidas ?? []} pedir={pedir} volver={() => setVista('portada')} />}
    </main>
  );
}

function Nueva({ modos, esperando, empezar, volver }: { modos: ModoVista[]; esperando: boolean; empezar: (modo: string, extra: { personaje?: string; ajustes?: Record<string, string>; semilla?: string; dificultad?: string }) => void; volver: () => void }) {
  const [elegido, setElegido] = useState('presidente');
  const modo = modos.find((m) => m.id === elegido) ?? modos[0]!;
  const [persona, setPersona] = useState<Record<string, string>>({});
  const quien = modo.personajes.find((p) => p.id === persona[modo.id]) ?? modo.personajes[0];
  const [ajustes, setAjustes] = useState<Record<string, string>>({});
  const [semilla, setSemilla] = useState('');
  const [dificultad, setDificultad] = useState('realista');
  const alAzar = () => {
    const uno = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]!;
    setAjustes(Object.fromEntries(modo.ajustes.map((a) => [a.id, uno(a.opciones).id])));
    setPersona({ ...persona, [modo.id]: uno(modo.personajes).id });
  };
  return (
    <section className="eleccion nueva-partida">
      <div className="arriba"><div><h2>Nueva partida</h2><p>Elegí el escenario y quién vas a ser.</p></div><button type="button" onClick={volver}>Volver</button></div>
      <div className="configuracion-partida"><aside className="listado-modos"><h3>Escenarios</h3><div className="modos" role="radiogroup" aria-label="Modo de juego">
        {modos.map((m) => (
          <label key={m.id}>
            <input type="radio" name="modo" checked={m.id === modo.id} onChange={() => {setElegido(m.id);setAjustes({});}} />
            <Retrato id={(m.personajes.find((p) => p.id === persona[m.id]) ?? m.personajes[0])?.id ?? ''} nombre={m.nombre} />
            <span>{m.nombre}<small className={`dificultad-${m.dificultad.replace(/ /g, '-')}`}>{m.dificultad.charAt(0).toUpperCase() + m.dificultad.slice(1)}</small></span>
          </label>
        ))}
      </div></aside><div className="detalle-modo">
      {quien && (
        <div className="modo" key={modo.id}>
          <Retrato id={quien.id} nombre={quien.nombre} />
          <div>
            <h3>{modo.nombre}</h3><p className="personaje-elegido"><strong>{quien.nombre}</strong> · {quien.cargo}</p>
            {quien.descripcion && <p className="tenue">{quien.descripcion}</p>}
            <p>{modo.descripcion}</p>
            {modo.personajes.length > 1 && (
              <div className="quien-sos">
                <h4>Elegí tu personaje</h4>
                {modo.personajes.length<=6 ? <div className="candidatos-presidenciales" role="group" aria-label="Personaje">
                  {modo.personajes.map(p => <button key={p.id} type="button" aria-pressed={quien.id===p.id} onClick={()=>setPersona({...persona,[modo.id]:p.id})}><Retrato id={p.id} nombre={p.nombre}/><strong>{p.nombre}</strong><small>{p.cargo}</small></button>)}
                </div> : <select aria-label="Personaje" value={quien.id} onChange={e=>setPersona({...persona,[modo.id]:e.target.value})}>{modo.personajes.map(p=><option key={p.id} value={p.id}>{p.nombre}, {p.cargo}</option>)}</select>}
              </div>
            )}
            {modo.objetivos.length > 0 && <><h4>Tus objetivos</h4><ul>{modo.objetivos.map((o) => <li key={o}>{o}</li>)}</ul></>}
          </div>
        </div>
      )}
      {modo.ajustes.length > 0 && (
        <div className="ajustes">
          {modo.ajustes.map((a) => (
            <fieldset key={a.id}>
              <legend>{a.nombre}</legend>
              {a.opciones.map((o) => <label key={o.id}><input type="radio" name={`ajuste-${a.id}`} checked={(ajustes[a.id] ?? a.defecto) === o.id} onChange={() => setAjustes({ ...ajustes, [a.id]: o.id })} />{o.texto}</label>)}
            </fieldset>
          ))}
          <button type="button" onClick={alAzar}>Que decida el azar</button>
        </div>
      )}
      </div></div><div className="largada">
        <label className="semilla" title="No cambia los números del país: cambia cuánto perdona la gente, cuánto te piden y cuánto se mueve la oposición.">
          Dificultad
          <select value={dificultad} onChange={(e) => setDificultad(e.target.value)}>
            <option value="normal">Normal: más margen para aprender</option>
            <option value="realista">Realista: el país como es</option>
            <option value="historico">Histórico: además, solo lo que existía en la época</option>
          </select>
        </label>
        <label className="semilla">
          Semilla (opcional)
          <input value={semilla} onChange={(e) => setSemilla(e.target.value)} placeholder="Al azar" maxLength={40} title="Con la misma semilla y las mismas decisiones, la historia se repite." />
        </label>
        <button type="button" className="principal" disabled={esperando}
          onClick={() => empezar(modo.id, { semilla, dificultad, ...(quien ? { personaje: quien.id } : {}), ...(modo.ajustes.length ? { ajustes: Object.fromEntries(modo.ajustes.map((a) => [a.id, ajustes[a.id] ?? a.defecto])) } : {}) })}>
          {esperando ? 'Preparando el país…' : 'Empezar'}
        </button>
      </div>
    </section>
  );
}

function Guardadas({ partidas, pedir, volver }: { partidas: FichaPartida[]; pedir: Pedir; volver: () => void }) {
  const [borrando, setBorrando] = useState<string | null>(null);
  return (
    <section className="eleccion guardadas">
      <div className="arriba"><h2>Partidas guardadas</h2><button type="button" onClick={volver}>Volver</button></div>
      {partidas.length === 0 && <p className="vacio">No queda ninguna. El juego guarda solo el primer día de cada mes.</p>}
      <ul>
        {partidas.map((p) => (
          <li key={p.id}>
            <div>
              <strong>{p.nombre}</strong>
              <span>{p.fecha}</span>
              <span className="tenue">Guardada el {new Date(p.guardada).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}</span>
            </div>
            {borrando === p.id ? (
              <div className="botones">
                <button type="button" className="peligro" onClick={() => { pedir({ tipo: 'borrar', id: p.id }); setBorrando(null); }}>Borrar para siempre</button>
                <button type="button" onClick={() => setBorrando(null)}>Dejarla</button>
              </div>
            ) : (
              <div className="botones">
                <button type="button" onClick={() => pedir({ tipo: 'cargar', id: p.id })}>Seguir</button>
                <button type="button" onClick={() => setBorrando(p.id)} aria-label={`Borrar ${p.nombre}`}>Borrar</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
