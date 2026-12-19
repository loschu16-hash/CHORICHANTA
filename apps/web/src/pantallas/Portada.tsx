import { useRef, useState } from 'react';
import { Icono } from './Icono';
import './portada.css';
import imagen from '../arte/escenas/despacho-estilizado.jpg';
import video from '../arte/escenas/despacho-estilizado.mp4';

export interface OpcionPortada {
  id: string;
  nombre: string;
  /** What it does, shown under the menu while the option is active. */
  ayuda: string;
  icono?: string;
  /** Why it cannot be used now; it is still listed and explained. */
  motivo?: string | undefined;
  /** A short line before it: the options about the game, not about playing. */
  aparte?: boolean;
  hacer: () => void;
}

/** The home screen (D-110): the office scene, moving or still, and a vertical menu written straight on it. */
export function Portada({ opciones, movimiento, pie }: { opciones: OpcionPortada[]; movimiento: boolean; pie: string | null }) {
  const [activa, setActiva] = useState(opciones[0]!.id);
  const [sinVideo, setSinVideo] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const actual = opciones.find((o) => o.id === activa) ?? opciones[0]!;
  const mover = (e: React.KeyboardEvent) => {
    const paso = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    const botones = [...(menu.current?.querySelectorAll('button') ?? [])];
    if (botones.length === 0 || (!paso && e.key !== 'Home' && e.key !== 'End')) return;
    e.preventDefault();
    const i = botones.indexOf(document.activeElement as HTMLButtonElement);
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? botones.length - 1 : i < 0 ? 0 : (i + paso! + botones.length) % botones.length;
    botones[n]!.focus();
  };
  return (
    <div className="portada-despacho" style={{ backgroundImage: `url(${imagen})` }}>
      {movimiento && !sinVideo && <video src={video} poster={imagen} muted autoPlay loop playsInline preload="auto" aria-hidden="true" onError={() => setSinVideo(true)} />}
      <div className="portada-contenido">
        <header><h1>CHORICHANTA</h1><p>Simulador político argentino</p></header>
        <nav aria-label="Menú principal" ref={menu} onKeyDown={mover}>
          {opciones.map((o) => (
            <button
              key={o.id} type="button" className={o.aparte ? 'aparte' : undefined} data-activa={o.id === activa || undefined} aria-disabled={o.motivo ? true : undefined}
              onMouseEnter={() => setActiva(o.id)} onFocus={() => setActiva(o.id)} onClick={() => { if (!o.motivo) o.hacer(); }} aria-describedby="portada-ayuda"
            >
              {o.icono && <Icono id={o.icono} />}<span>{o.nombre}</span>
            </button>
          ))}
        </nav>
        <p id="portada-ayuda" className="portada-ayuda" aria-live="polite">{actual.motivo ?? actual.ayuda}</p>
        <footer>
          {pie && <p className="portada-guardado">{pie}</p>}
          <p>Es una sátira. Lo que pasa en el juego es inventado, también cuando aparecen nombres de personas o partidos reales.</p>
        </footer>
      </div>
    </div>
  );
}
