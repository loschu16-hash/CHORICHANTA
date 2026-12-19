/** The receipt of a measure, the list of everything confirmed and the words explained (D-118). */
import { useEffect, useRef } from 'react';
import type { OrdenVista, ReciboVista } from '@chorichanta/vista';
import './registro.css';

const SELLO: Record<OrdenVista['estado'], string> = { aplicada: 'En vigor', tramite: 'En trámite', espera: 'En espera', sin_efecto: 'Sin efecto', rechazada: 'Rechazada', terminada: 'Terminada' };

export function Recibo({ r, nombre, ver, registro, cerrar }: { r: ReciboVista; nombre: string | undefined; ver: () => void; registro: () => void; cerrar: () => void }) {
  const caja = useRef<HTMLElement>(null);
  // Whoever uses the keyboard, or a reader, gets to it at once.
  useEffect(() => { caja.current?.focus({ preventScroll: true }); caja.current?.scrollIntoView({ block: 'nearest' }); }, [r.id]);
  return (
    <section ref={caja} tabIndex={-1} className={`recibo ${r.estado}`} role="status" aria-label="Medida confirmada">
      <div className="recibo-titulo"><h2>{r.titulo}</h2><span className="recibo-sello">{SELLO[r.estado]}</span></div>
      <p>{r.situacion}.{r.estado === 'aplicada' && r.despues.length > 0 ? ' Los demás efectos se ven al avanzar los días.' : ''}</p>
      {r.cambios.length > 0 && <ul>{r.cambios.map((c) => <li key={c.que}>{c.que}: <s>{c.antes}</s> <strong>{c.despues}</strong></li>)}</ul>}
      {r.despues.length > 0 && <p className="tenue">Puede pasar: {r.despues[0]!.que} Plazo: {r.despues[0]!.plazo}.</p>}
      <div className="botones">
        {nombre && <button type="button" className="principal" onClick={ver}>Ver en {nombre}</button>}
        <button type="button" onClick={registro}>Ver todo lo confirmado</button>
        <button type="button" onClick={cerrar}>Cerrar</button>
      </div>
    </section>
  );
}

export function Registro({ ordenes, abierto }: { ordenes: OrdenVista[]; abierto?: boolean | undefined }) {
  if (ordenes.length === 0) return null;
  return (
    <details className="registro-medidas" open={abierto}>
      <summary>Lo que confirmaste ({ordenes.length})</summary>
      <ol>
        {ordenes.map((o) => (
          <li key={o.id} className={o.estado}>
            <span className="recibo-sello">{SELLO[o.estado]}</span>
            <div><strong>{o.nombre}</strong>{o.detalle && <span>{o.detalle}</span>}<small>{o.fecha} · {o.id} · {o.situacion}</small></div>
          </li>
        ))}
      </ol>
    </details>
  );
}

export function Glosario({ g, cuales }: { g: Record<string, { nombre: string; explica: string }>; cuales: string[] }) {
  const hay = cuales.filter((x) => g[x]);
  return hay.length > 0 && (
    <details className="glosario">
      <summary>¿Qué significa cada cosa?</summary>
      <dl>{hay.map((x) => <div key={x}><dt>{g[x]!.nombre}</dt><dd>{g[x]!.explica}</dd></div>)}</dl>
    </details>
  );
}
