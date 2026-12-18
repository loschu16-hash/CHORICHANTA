import { useEffect, useState } from 'react';
import type { EstadoJuego, Pedir } from '../juego';
export function ArchivoPartida({estado,pedir}:{estado:EstadoJuego;pedir:Pedir}) {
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
