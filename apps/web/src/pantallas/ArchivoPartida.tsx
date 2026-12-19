import { useEffect, useState } from 'react';
import type { EstadoJuego, Pedir } from '../juego';
import './informes.css';

export function ArchivoPartida({ estado, pedir }: { estado: EstadoJuego; pedir: Pedir }) {
  const [vista, setVista] = useState<'registros' | 'libro'>('registros');
  return <>
    <div className="archivo-vistas" role="group" aria-label="Qué mirar">
      <button type="button" aria-pressed={vista === 'registros'} onClick={() => setVista('registros')}>Registros</button>
      <button type="button" aria-pressed={vista === 'libro'} onClick={() => setVista('libro')}>Libro de la partida</button>
    </div>
    {vista === 'registros' ? <Registros estado={estado} pedir={pedir} /> : <Libro estado={estado} pedir={pedir} />}
  </>;
}

function Registros({ estado, pedir }: { estado: EstadoJuego; pedir: Pedir }) {
  const [busqueda,setBusqueda]=useState('');
  const [pagina,setPagina]=useState(0);
  useEffect(()=>{pedir({tipo:'archivo_partida',busqueda,pagina});},[busqueda,pagina,estado.cuadros]);
  const a=estado.archivo;
  return <section className="archivo-registros">
    <label>Buscar en la historia de esta partida<input type="search" value={busqueda} onChange={e=>{setBusqueda(e.target.value);setPagina(0)}} placeholder="Ley, persona, veto, fecha…" /></label>
    {!a ? <p>Cargando registros…</p> : <><p>{a.total} registros públicos encontrados.</p>{a.registros.map(r=><article key={r.id}><small>{r.fecha} · {r.clase}</small><h3>{r.titulo}</h3>{r.actores.length>0&&<p>{r.actores.join(' · ')}</p>}{r.detalle&&<p>{r.detalle}</p>}</article>)}
    {a.total>30&&<div className="archivo-pagina"><button disabled={a.pagina===0} onClick={()=>setPagina(a.pagina-1)}>Anterior</button><span>Página {a.pagina+1} de {Math.ceil(a.total/30)}</span><button disabled={(a.pagina+1)*30>=a.total} onClick={()=>setPagina(a.pagina+1)}>Siguiente</button></div>}</>}
  </section>;
}

/** The game told as a history book: one chapter per government, and what went differently (D-123). */
function Libro({ estado, pedir }: { estado: EstadoJuego; pedir: Pedir }) {
  const dia = estado.resumen?.dia;
  useEffect(() => { pedir({ tipo: 'libro' }); }, [dia]);
  const l = estado.libro;
  if (!l) return <p>Escribiendo el libro…</p>;
  return (
    <section className="libro-partida">
      <h2>{l.titulo}</h2>
      <p>Cuenta lo que pasó en esta partida. No es la historia real.</p>
      {l.capitulos.length === 0 && <p>Todavía no hay nada que contar. Volvé cuando hayas gobernado unos días.</p>}
      {l.capitulos.map((c) => (
        <article key={`${c.titulo}${c.bajada}`}>
          <h3>{c.titulo}</h3>
          <p className="tenue">{c.bajada}</p>
          {c.hechos.length > 0 && <><h4>Lo que pasó</h4><ol>{c.hechos.map((h, i) => <li key={i}><time>{h.fecha}</time><span>{h.texto}</span></li>)}</ol></>}
          {c.balance.length > 0 && <><h4>{c.enCurso ? 'Cómo va' : 'Cómo dejó el país'}</h4><ul>{c.balance.map((b) => <li key={b}>{b}</li>)}</ul></>}
        </article>
      ))}
      {l.alternativo.length > 0 && <article><h3>Lo que fue distinto de la historia real</h3><ul>{l.alternativo.map((x) => <li key={x}>{x}</li>)}</ul></article>}
    </section>
  );
}
