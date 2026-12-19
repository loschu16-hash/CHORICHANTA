/** The moment a chamber votes (D-120): blue for your bloc and red for the rest, and the vote told by its shape, never only by its colour. */
import { useEffect, useRef, useState } from 'react';
import type { EscenaVotacion, Lado } from '@chorichanta/vista';
import { repartirBancas } from './hemiciclo';
import './votacion.css';

const VOTO: Record<Lado, { signo: string; nombre: string }> = {
  si: { signo: '✓', nombre: 'A favor' }, no: { signo: '×', nombre: 'En contra' }, duda: { signo: '–', nombre: 'Abstención' }, ausente: { signo: '○', nombre: 'Ausente' }, preside: { signo: '·', nombre: 'Preside' },
};
const ORDEN: Lado[] = ['si', 'no', 'duda', 'ausente'];

export function Votacion({ escena: e, quedan, seguir, silenciar }: { escena: EscenaVotacion; quedan: number; seguir: () => void; silenciar: () => void }) {
  const caja = useRef<HTMLDialogElement>(null);
  const [todo, setTodo] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { if (caja.current && !caja.current.open) caja.current.showModal(); }, []);
  // The seats light up in about a second and a half; touching anything shows the result at once.
  useEffect(() => {
    if (todo) return;
    const t = setTimeout(() => setTodo(true), 1700);
    return () => clearTimeout(t);
  }, [todo]);
  const { ancho, alto, radio, lugares } = repartirBancas(e.bancas.length);
  const paso = 1400 / Math.max(1, e.bancas.length);
  return (
    <dialog ref={caja} className="votacion" aria-labelledby="votacion-titulo" onCancel={(x) => { x.preventDefault(); seguir(); }} onClick={() => setTodo(true)}>
      <header><p>{e.camara} · {e.fecha}</p><h2 id="votacion-titulo">{e.titulo}</h2></header>
      {e.bancas.length > 0 && (
        <svg viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label={`${e.camara}. ${e.resultado}. ${ORDEN.map((l) => `${VOTO[l].nombre}: ${e.cuenta[l]}`).join('. ')}.`} className={todo ? 'todo' : undefined}>
          {e.bancas.map((b, i) => (
            <g key={b.id} className={`${b.mia ? 'mia' : 'otra'} ${b.voto}`} style={{ animationDelay: `${Math.round(i * paso)}ms` }}>
              <circle cx={lugares[i]!.x} cy={lugares[i]!.y} r={radio} />
              <text x={lugares[i]!.x} y={lugares[i]!.y} fontSize={radio * 1.7}>{VOTO[b.voto].signo}</text>
              <title>{`${b.quien}: ${VOTO[b.voto].nombre.toLowerCase()}`}</title>
            </g>
          ))}
        </svg>
      )}
      <ul className="votacion-cuenta">{ORDEN.map((l) => <li key={l} className={l}><span aria-hidden="true">{VOTO[l].signo}</span><strong>{e.cuenta[l]}</strong>{VOTO[l].nombre}</li>)}</ul>
      <p className={`votacion-resultado ${e.aprobado ? 'salio' : 'no-salio'}`}>{e.resultado}</p>
      <p className="tenue">{e.regla} {e.quorum}</p>
      {e.miBloque && <p className="votacion-clave"><i className="mia" /> Tu bloque: {e.miBloque}{e.miVoto ? `. Votaste: ${VOTO[e.miVoto].nombre.toLowerCase()}` : ''} <i className="otra" /> Los demás</p>}
      <p><strong>Qué sigue:</strong> {e.sigue}.</p>
      <details>
        <summary>Quién votó qué</summary>
        <table className="bloques">
          <thead><tr><th scope="col">Partido</th>{ORDEN.map((l) => <th key={l} scope="col" className="n">{VOTO[l].signo} {VOTO[l].nombre}</th>)}</tr></thead>
          <tbody>{e.bloques.map((b) => <tr key={b.nombre}><th scope="row">{b.nombre}{b.mio ? ' (tu bloque)' : ''}</th>{ORDEN.map((l) => <td key={l} className="n">{b.cuenta[l]}</td>)}</tr>)}</tbody>
        </table>
        {e.personas.length > 0 && <ul className="votacion-personas">{e.personas.map((x) => <li key={x.id}><span aria-hidden="true">{VOTO[x.voto].signo}</span> <strong>{x.nombre}</strong>: {VOTO[x.voto].nombre.toLowerCase()}. {x.razon}.</li>)}</ul>}
      </details>
      <div className="botones">
        <button type="button" className="principal" autoFocus onClick={seguir}>{quedan > 1 ? `Ver la siguiente (quedan ${quedan - 1})` : 'Seguir'}</button>
        <button type="button" onClick={silenciar}>No mostrar más estas escenas</button>
      </div>
    </dialog>
  );
}
