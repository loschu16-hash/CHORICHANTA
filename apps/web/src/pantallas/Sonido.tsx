import { useEffect, useState } from 'react';
import { cambiarVolumenes, verVolumenes, type Volumenes, cambiarSeleccionMusical, verSeleccionMusical, verPistaActual, siguientePista, escucharMusica, type SeleccionMusical, DE_FABRICA } from '../sonido';
import type { Pedir } from '../juego';
import { PISTAS } from '../musica';
import { elegirEscenas, quiereEscenas } from '../recordado';
const CUALES: { id: keyof Volumenes; nombre: string }[] = [{ id: 'musica', nombre: 'Música' }, { id: 'efectos', nombre: 'Efectos' }];
export function Configuracion({camara,cambiarCamara,pedir}:{camara?:boolean;cambiarCamara?:(v:boolean)=>void;pedir?:Pedir}){
  const [escenas,setEscenas]=useState(quiereEscenas);
  const [v,setV]=useState(verVolumenes);
  const [seleccion,setSeleccion]=useState(verSeleccionMusical);
  const [pista,setPista]=useState(()=>verPistaActual().nombre);
  useEffect(()=>escucharMusica(()=>{setSeleccion(verSeleccionMusical());setPista(verPistaActual().nombre);}),[]);
  return <div className="configuracion-contenido">
    <section className="configuracion-bloque"><h3>Audio</h3>
      {CUALES.map(({id,nombre})=><label key={id}>{nombre}<input type="range" min={0} max={100} step={5} value={v[id]} onChange={e=>{cambiarVolumenes({[id]:Number(e.target.value)});setV(verVolumenes());}}/><output>{v[id]===0?'Apagado':v[id]+' %'}</output></label>)}
      <label className="opcion">Banda sonora <select value={seleccion} onChange={e=>cambiarSeleccionMusical(e.target.value as SeleccionMusical)}><option value="rotacion">Todas · rotación automática</option>{PISTAS.map(p=><option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
      <p className="pista-actual">{v.musica?'Pista: '+pista:'Música silenciada'}</p>
      <div className="controles-musica"><button type="button" onClick={siguientePista}>Siguiente pista</button><button type="button" onClick={()=>{cambiarVolumenes(DE_FABRICA);cambiarSeleccionMusical('rotacion');setV(verVolumenes());}}>Restablecer audio</button></div>
    </section>
    <section className="configuracion-bloque"><h3>Congreso</h3><label className="opcion"><input type="checkbox" checked={escenas} onChange={e=>{setEscenas(e.target.checked);elegirEscenas(e.target.checked);pedir?.({tipo:'escenas',ver:e.target.checked});}}/> Mostrar las votaciones cuando ocurren</label><p>El reloj se detiene y se ve quién votó qué. Siempre se pueden saltar.</p></section>
    {cambiarCamara&&<section className="configuracion-bloque"><h3>Portada</h3><label className="opcion"><input type="checkbox" checked={camara} onChange={e=>cambiarCamara(e.target.checked)}/> Movimiento de cámara</label><p>Desactivado mantiene una imagen fija. Se guarda automáticamente.</p></section>}
  </div>;
}
export function Sonido({pedir}:{pedir:Pedir}){
  return <details className="sonido ajustes-en-juego"><summary>Configuración</summary><Configuracion pedir={pedir}/></details>;
}
