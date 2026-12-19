import { useEffect, useState } from 'react';
import type { AnioVista, ModoVista } from '@chorichanta/vista';
import type { Pedir } from '../juego';
import type { FichaPartida } from '../motor/protocolo';
import { olvidar } from '../recordado';
import { fondo } from './escenas';
import { Historia } from './Historia';
import { Retrato } from './Retrato';
import { Configuracion } from './Sonido';
import { Icono, iconoDeModo } from './Icono';
import { leerPreferencias, guardarPreferencias } from '../preferencias';
import './inicio-renovado.css';
import './portada-cinematica.css';
import './nueva-partida.css';
import { Portada, type OpcionPortada } from './Portada';

/** The same idea as content/dificultad/niveles.yaml, in one line. */
const DIFICULTADES: Record<string, string> = {
  normal: 'Más margen: la gente perdona antes y pide menos. Para aprender.',
  realista: 'El país como está pensado: oposición activa y memoria larga.',
  historico: 'Como Realista, con rencores más largos y las promesas rotas más caras.',
};

/** The seed tells two automatic saves apart in the list; on the home screen it is only noise. */
const sinSemilla = (nombre: string) => nombre.replace(/, semilla \S+$/, '');

type Vista = 'portada' | 'nueva' | 'guardadas' | 'historia' | 'configuracion';

export function Inicio({ partidas, modos, historia, fallo, pedir }: { partidas: FichaPartida[] | null; modos: ModoVista[] | null; historia: AnioVista | null; fallo: boolean; pedir: Pedir }) {
  const [movimiento,setMovimiento]=useState(()=>leerPreferencias().camara);
  const [vista, setVista] = useState<Vista>('portada');
  const [abriendo, setAbriendo] = useState(false);
  // A browser tab cannot close itself: then it says so.
  const [saliendo, setSaliendo] = useState(false);
  const esperando = abriendo && !fallo;
  useEffect(olvidar, []);
  const ultima = partidas?.[0];
  const cambiarCamara = (camara: boolean) => {setMovimiento(camara); guardarPreferencias({camara});};
  const empezar = (modo: string, extra: { personaje?: string; ajustes?: Record<string, string>; semilla?: string; dificultad?: string } = {}) => {
    setAbriendo(true);
    const { semilla, ...resto } = extra;
    pedir({ tipo: 'nueva', semilla: semilla?.trim() || Math.random().toString(36).slice(2, 10), modo, ...resto });
  };
  const cargando = modos ? undefined : 'Cargando el motor del juego…';
  const opciones: OpcionPortada[] = [
    { id: 'nueva', nombre: 'Nueva partida', ayuda: 'Empezá un nuevo mandato.', motivo: cargando, hacer: () => setVista('nueva') },
    { id: 'continuar', nombre: 'Continuar partida', ayuda: ultima ? `${sinSemilla(ultima.nombre)}, ${ultima.fecha}` : '', motivo: ultima ? undefined : 'Todavía no hay una partida para continuar.', hacer: () => ultima && pedir({ tipo: 'cargar', id: ultima.id }) },
    { id: 'historia', nombre: 'Argentina histórica', ayuda: 'Goberná desde Rosas hasta hoy.', icono: 'archivo', motivo: cargando, hacer: () => setVista('historia') },
    { id: 'guardadas', nombre: 'Partidas guardadas', ayuda: 'Elegí una partida o borrá las que no uses.', hacer: () => setVista('guardadas') },
    { id: 'configuracion', nombre: 'Configuración', ayuda: 'Música, sonidos y movimiento de la portada.', aparte: true, hacer: () => setVista('configuracion') },
    { id: 'aprender', nombre: esperando ? 'Preparando el país…' : 'Aprender a jugar', ayuda: 'Una partida guiada, de unos diez minutos.', motivo: cargando ?? (esperando ? 'Un momento…' : undefined), hacer: () => empezar('introduccion', { dificultad: 'normal' }) },
    { id: 'salir', nombre: 'Salir del juego', ayuda: saliendo ? 'Ya podés cerrar esta pestaña.' : 'Lo guardado queda en esta computadora.', hacer: () => { window.close(); setSaliendo(true); } },
  ];
  return (
    <main className={`inicio en-${vista}`} style={vista === 'portada' ? undefined : fondo('inicio')}>
      {vista === 'portada' && <Portada opciones={opciones} movimiento={movimiento} pie={ultima ? `${sinSemilla(ultima.nombre)}: ${ultima.fecha}. Se guardó el ${new Date(ultima.guardada).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}` : null} />}
      {vista === 'configuracion' && <section className="eleccion configuracion-menu"><div className="arriba"><h2>Configuración</h2><button type="button" onClick={()=>setVista('portada')}>Volver</button></div><Configuracion pedir={pedir} camara={movimiento} cambiarCamara={cambiarCamara}/></section>}
      {vista === 'nueva' && modos && modos.length > 0 && <Nueva modos={modos} esperando={esperando} empezar={empezar} volver={() => setVista('portada')} />}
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
  const [busqueda,setBusqueda] = useState('');
  const normal = (s:string) => s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const candidatos = modo.personajes.filter(p=>normal(p.nombre+' '+p.cargo).includes(normal(busqueda)));
  const cambiarModo = (m:ModoVista) => {setElegido(m.id);setAjustes({});setBusqueda('');};
  const alAzar = () => {
    const uno = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]!;
    setAjustes(Object.fromEntries(modo.ajustes.map((a) => [a.id, uno(a.opciones).id])));
    if(modo.personajes.length) setPersona({ ...persona, [modo.id]: uno(modo.personajes).id });
  };
  return (
    <section className="eleccion nueva-partida nueva-explorador">
      <header className="arriba"><div><h2>Nueva partida</h2><p>Elegí un escenario y el personaje que vas a interpretar.</p></div><button type="button" onClick={volver}>Volver</button></header>
      <div className="nueva-cuerpo">
        <aside className="historia-lista nueva-lista"><h3>Escenarios de juego</h3><div className="historia-scroll">
          {modos.map(m=><button type="button" key={m.id} className="historia-item" aria-pressed={m.id===modo.id} onClick={()=>cambiarModo(m)}><span className="icono-modo"><Icono id={iconoDeModo(m.id)}/></span><span><strong>{m.nombre}</strong><small>{m.dificultad.charAt(0).toUpperCase()+m.dificultad.slice(1)} · {m.personajes.length} {m.personajes.length===1?'personaje':'personajes'}</small></span></button>)}
        </div></aside>
        <div className="nueva-detalle">
          <article className="nueva-ficha">
            <div className="nueva-identidad">{quien&&<Retrato id={quien.id} nombre={quien.nombre}/>}<div>{!quien&&<p className="nueva-etiqueta">{modo.nombre}</p>}<h3>{quien?.nombre??modo.nombre}</h3>{quien&&<p>{quien.cargo}</p>}</div></div>
            <p className="nueva-descripcion">{modo.descripcion}</p>
            {quien?.descripcion&&<p className="tenue">{quien.descripcion}</p>}
            {modo.personajes.length>1&&<section className="nueva-personajes"><header><h4>Personaje jugable</h4>{modo.personajes.length>6&&<input aria-label="Buscar personaje" placeholder="Buscar nombre o cargo" value={busqueda} onChange={e=>setBusqueda(e.target.value)}/>}</header><div className="nueva-candidatos">
              {candidatos.map(p=><button key={p.id} type="button" aria-pressed={quien?.id===p.id} onClick={()=>setPersona({...persona,[modo.id]:p.id})}><Retrato id={p.id} nombre={p.nombre}/><strong>{p.nombre}</strong><small>{p.cargo}</small></button>)}{!candidatos.length&&<p>No se encontraron personajes.</p>}
            </div></section>}
            {modo.objetivos.length>0&&<section className="nueva-objetivos"><h4>Objetivos del escenario</h4><ul>{modo.objetivos.map(o=><li key={o}>{o}</li>)}</ul></section>}
            {modo.ajustes.length>0&&<details className="nueva-ajustes" open><summary>Personalización del país</summary><div className="nueva-ajustes-grid">{modo.ajustes.map(a=><label key={a.id}>{a.nombre}<select value={ajustes[a.id]??a.defecto} onChange={e=>setAjustes({...ajustes,[a.id]:e.target.value})}>{a.opciones.map(o=><option key={o.id} value={o.id}>{o.texto}</option>)}</select></label>)}</div><button type="button" onClick={alAzar}>Que decida el azar</button></details>}
          </article>
        </div>
      </div>
      <footer className="nueva-largada">
        <label>Dificultad<select value={dificultad} onChange={e=>setDificultad(e.target.value)}><option value="normal">Normal</option><option value="realista">Realista</option><option value="historico">Histórico</option></select><small className="nueva-dificultad">{DIFICULTADES[dificultad]}</small></label>
        <details><summary>Opciones avanzadas</summary><label>Semilla de partida<input value={semilla} onChange={e=>setSemilla(e.target.value)} placeholder="Al azar" maxLength={40}/></label></details>
        <button type="button" className="principal" disabled={esperando||!quien} onClick={()=>empezar(modo.id,{semilla,dificultad,...(quien?{personaje:quien.id}:{}),...(modo.ajustes.length?{ajustes:Object.fromEntries(modo.ajustes.map(a=>[a.id,ajustes[a.id]??a.defecto]))}:{})})}>{esperando?'Preparando el país…':'Comenzar partida'}</button>
      </footer>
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
