import { useEffect, useState } from 'react';
import type { AnioVista, GobernanteVista } from '@chorichanta/vista';
import { Retrato } from './Retrato';
import type { Pedir } from '../juego';
import './historia-nueva.css';

const ERAS=[{id:'todas',nombre:'Todas las épocas',desde:1835,hasta:2100},{id:'conf',nombre:'1835–1861 · Confederación',desde:1835,hasta:1861},{id:'org',nombre:'1862–1915 · Organización nacional',desde:1862,hasta:1915},{id:'rad',nombre:'1916–1945 · Radicalismo y quiebres',desde:1916,hasta:1945},{id:'per',nombre:'1946–1982 · Peronismo y rupturas',desde:1946,hasta:1982},{id:'dem',nombre:'1983–actualidad · Democracia',desde:1983,hasta:2100}];
const normal=(x:string)=>x.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export function Historia({historia:h,pedir,volver,fallo}:{historia:AnioVista|null;pedir:Pedir;volver:()=>void;fallo:boolean}){
 const [anio,setAnio]=useState(1835),[elegido,setElegido]=useState('rosas_1835'),[busqueda,setBusqueda]=useState(''),[era,setEra]=useState('todas'),[tipo,setTipo]=useState('todos'),[dificultad,setDificultad]=useState('realista'),[abriendo,setAbriendo]=useState(false);
 useEffect(()=>{pedir({tipo:'historia',anio});},[anio]);
 const rango=ERAS.find(e=>e.id===era)??ERAS[0]!;
 const lista=(h?.todos??[]).filter(g=>Number(g.desde.slice(0,4))>=rango.desde&&Number(g.desde.slice(0,4))<=rango.hasta&&normal(g.nombre+' '+g.desde+' '+g.cargo).includes(normal(busqueda))&&(tipo==='todos'||(tipo==='provincial'?(g.ambito==='buenos_aires'||g.ambito==='estado_buenos_aires'):g.tipo.startsWith(tipo))));
 const ficha=h?.anio===anio?h.gobernantes.find(g=>g.id===elegido):undefined;
 const seleccionar=(g:AnioVista['todos'][number])=>{setElegido(g.id);setAnio(Number(g.desde.slice(0,4)));setAbriendo(false);};
 return <section className="eleccion historia historia-nueva">
 <header className="arriba"><div><h2>Argentina histórica</h2><p>Elegí un gobierno y tomá decisiones dentro de las instituciones de su época. Los gobernantes y los ministros documentados existieron; lo que dicen y hacen en la partida es inventado.</p></div><button type="button" onClick={volver}>Volver</button></header>
 <div className="historia-filtros"><label>Buscar <input value={busqueda} onChange={e=>setBusqueda(e.target.value)} placeholder="Nombre, año o cargo"/></label><label>Época <select value={era} onChange={e=>setEra(e.target.value)}>{ERAS.map(x=><option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label><label>Tipo de gobierno <select value={tipo} onChange={e=>setTipo(e.target.value)}><option value="todos">Todos</option><option value="Constitucional">Constitucional</option><option value="De facto">De facto</option><option value="Provisional">Provisional</option><option value="Interino">Interino</option><option value="provincial">Gobernación porteña</option></select></label></div>
 <div className="historia-explorador"><aside className="historia-lista"><h3>{lista.length} mandatos</h3><div className="historia-scroll">{lista.map(g=><button type="button" key={g.id} className="historia-item" aria-pressed={elegido===g.id} onClick={()=>seleccionar(g)}><Retrato id={g.id} nombre={g.nombre}/><span><strong>{g.nombre}</strong><small>{g.desde.slice(0,4)} – {g.hasta?.slice(0,4)??'actualidad'} · {g.ambito==='buenos_aires'||g.ambito==='estado_buenos_aires'?'Gobernación':g.tipo.split(':')[0]}</small></span></button>)}{lista.length===0&&<p>Sin coincidencias.</p>}</div></aside>
 <div className="historia-detalle">{ficha?<><label className="historia-dificultad">Dificultad <select value={dificultad} onChange={e=>setDificultad(e.target.value)}><option value="normal">Normal</option><option value="realista">Realista</option><option value="historico">Histórico</option></select></label><Ficha g={ficha} jugar={()=>{if(!abriendo||fallo){setAbriendo(true);pedir({tipo:'nueva',historico:ficha.id,dificultad,semilla:Math.random().toString(36).slice(2,10)});}}}/>{abriendo&&!fallo&&<p role="status">Preparando la partida…</p>}{fallo&&<p role="alert">No se pudo iniciar. Podés volver a intentarlo.</p>}{h?.hechos.length?<details><summary>Acontecimientos históricos de {anio}</summary><ul>{h.hechos.map(x=><li key={x}>{x}</li>)}</ul></details>:null}</>:<p className="vacio">Cargando la ficha del gobierno…</p>}</div></div></section>;
}

function Ficha({ g, jugar }: { g: GobernanteVista; jugar: () => void }) {
  const i = g.ideologia;
  return (
    <article className={`ficha-historia ${g.tipo.startsWith('De facto') ? 'de-facto' : ''}`}>
      <p className="jurisdiccion">{g.jurisdiccion}</p>
      <div className="historia-identidad"><Retrato id={g.id} nombre={g.nombre}/><h3>{g.nombre}</h3></div>

      <p><strong>{g.cargo}</strong>{g.partido && `, ${g.partido}`}</p>
      <div className="historia-instituciones"><div><small>Autoridad</small><strong>{g.gobierno.autoridad}</strong></div><div><small>Legislativo</small><strong>{g.gobierno.legislativo}</strong></div><div><small>Justicia</small><strong>{g.gobierno.justicia}</strong></div><div><small>Recursos</small><strong>{g.gobierno.economia}</strong></div></div><p>{g.gobierno.descripcion}</p><div className="historia-jugar"><button className="principal" type="button" onClick={jugar}>Jugar como {g.nombre}</button></div>
      <p className="tenue">{g.periodo}. {g.gobierno.tipo==='rosismo'?'Gobernación de Buenos Aires':g.tipo}. {g.regimen}. Terminó: {g.termino.charAt(0).toLowerCase() + g.termino.slice(1)}.</p>
      {g.nota && g.gobierno.tipo!=='rosismo' && <p>{g.nota}</p>}
      {g.advertencias.map((a) => <p key={a} className="advertencia">Sin confirmar: {a}</p>)}
      <details>
        <summary>Perfil ideológico: {i.principal}</summary>
        <dl>
          {i.secundarias.length > 0 && <div><dt>También</dt><dd>{i.secundarias.join(', ')}</dd></div>}
          {i.declarada && <div><dt>Lo que decía</dt><dd>{i.declarada}</dd></div>}
          <div><dt>Lo que hizo</dt><dd>{i.efectiva}</dd></div>
          {i.contexto && <div><dt>El contexto</dt><dd>{i.contexto}</dd></div>}
          {i.base.length > 0 && <div><dt>Lo sostenían</dt><dd>{i.base.join(', ')}</dd></div>}
          {i.opositores.length > 0 && <div><dt>Enfrente</dt><dd>{i.opositores.join(', ')}</dd></div>}
          {i.contradicciones && <div><dt>Contradicciones</dt><dd>{i.contradicciones}</dd></div>}
        </dl>
        <p className="tenue">Caracterización orientativa: la historiografía discute varias.</p>
      </details>
      {g.doctrina && (
        <details>
          <summary>Su corriente: {g.doctrina.nombre}</summary>
          <dl>
            <div><dt>Economía</dt><dd>{g.doctrina.modelo_economico}</dd></div>
            <div><dt>El Estado</dt><dd>{g.doctrina.estado}</dd></div>
            <div><dt>Las instituciones</dt><dd>{g.doctrina.instituciones}</dd></div>
            <div><dt>El mundo</dt><dd>{g.doctrina.internacional}</dd></div>
            <div><dt>Su base</dt><dd>{g.doctrina.base}</dd></div>
            <div><dt>Aliados</dt><dd>{g.doctrina.aliados.join(', ')}</dd></div>
            <div><dt>Opositores</dt><dd>{g.doctrina.opositores.join(', ')}</dd></div>
            <div><dt>Prioridades</dt><dd>{g.doctrina.prioridades.join(', ')}</dd></div>
            <div><dt>Contradicciones</dt><dd>{g.doctrina.contradicciones}</dd></div>
            <div><dt>Dónde la ubica el juego</dt><dd>{g.doctrina.ejes.map((e) => `${e.eje}: ${e.texto}`).join('; ')}</dd></div>
          </dl>
          <p className="tenue">La ubicación en los cinco ejes es una estimación para la simulación, no un dato histórico.</p>
        </details>
      )}
    </article>
  );
}
