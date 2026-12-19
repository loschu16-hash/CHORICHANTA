import { useEffect, useState } from 'react';
import type { ProvinciaVista } from '@chorichanta/vista';
import type { EstadoJuego, Pedir } from '../juego';
import { useRecordado } from '../recordado';
import type { Destino } from './Gobernar';
import { EMBLEMAS } from './escenas';
import { AREAS, trazoDe } from './frontera';
import { CABA, TRAZOS, VISTA } from './mapa';
import { Retrato } from './Retrato';
import './mapa-historico.css';
const ATLAS=import.meta.glob('../arte/mapas-historicos/*.png',{eager:true,query:'?url',import:'default'}) as Record<string,string>;
const fuenteAtlas='https://static.ign.gob.ar/anida/fasciculos/fasc_ayem_formacion_territorio.pdf';

type Modo = 'trato' | 'partido' | 'cuentas' | 'atn';
const MODOS: { id: Modo; nombre: string }[] = [
  { id: 'trato', nombre: 'Cómo se llevan con vos' }, { id: 'partido', nombre: 'Quién gobierna' }, { id: 'cuentas', nombre: 'Cuentas' }, { id: 'atn', nombre: 'ATN de este año' },
];
const TRATOS = { [-2]: 'Enfrentado', [-1]: 'Distante', 0: 'Neutral', 1: 'Amigo', 2: 'Aliado' } as const;

/** Steps of ATN per inhabitant, relative to the province that got the most. */
const escalon = (p: ProvinciaVista, maximo: number) => (p.atn.porHabitante === 0 ? 0 : Math.max(1, Math.ceil((4 * p.atn.porHabitante) / maximo)));

function claseDe(p: ProvinciaVista, modo: Modo, maximo: number): string {
  if (modo === 'partido') return `p-${p.partido}`;
  if (modo === 'cuentas') return !p.cuentas ? 'sin-dato' : p.cuentas.enRojo ? 'en-rojo' : 'al-dia';
  if (modo === 'atn') return `atn-${escalon(p, maximo)}`;
  return `trato${p.trato}`;
}

function leyenda(modo: Modo, ps: ProvinciaVista[]): { clase: string; texto: string }[] {
  const cuantas = (f: (p: ProvinciaVista) => boolean) => ps.filter(f).length;
  switch (modo) {
    case 'trato':
      return ([2, 1, 0, -1, -2] as const).map((t) => ({ clase: `trato${t}`, texto: `${TRATOS[t]}: ${cuantas((p) => p.trato === t)}` }));
    case 'partido':
      return [...new Map(ps.map((p) => [p.partido, p.nombrePartido]))].map(([id, nombre]) => ({ clase: `p-${id}`, texto: `${nombre}: ${cuantas((p) => p.partido === id)}` }));
    case 'cuentas':
      return [{ clase: 'al-dia', texto: `Al día: ${cuantas((p) => !!p.cuentas && !p.cuentas.enRojo)}` }, { clase: 'en-rojo', texto: `En rojo: ${cuantas((p) => !!p.cuentas?.enRojo)}` }];
    case 'atn':
      return [{ clase: 'atn-0', texto: `Nada: ${cuantas((p) => p.atn.porHabitante === 0)}` }, { clase: 'atn-1', texto: 'Menos por habitante' }, { clase: 'atn-4', texto: 'Más por habitante' }];
  }
}

export function Provincias({ estado, pedir, abrir }: { estado: EstadoJuego; pedir: Pedir; abrir: (d: Destino) => void }) {
  const { provincias: ps, cuadros, velocidad } = estado;
  const [modo, setModo] = useRecordado<Modo>('provincias.modo', 'trato');
  const [elegida, setElegida] = useRecordado('provincias.elegida', 'buenos_aires');
  const [verAtlas,setVerAtlas]=useState(true);
  const [jurisdiccion,setJurisdiccion]=useState(true);
  const [sobre, setSobre] = useState<string | null>(null);
  useEffect(() => {
    if (!ps || velocidad < 2) pedir({ tipo: 'provincias' });
  }, [cuadros, velocidad]);
  if (!ps) return <p className="vacio">Desplegando el mapa…</p>;

  const maximo = Math.max(...ps.map((p) => p.atn.porHabitante));
  const p = ps.find((x) => x.id === elegida) ?? ps[0]!;
  const nombre = (ps.find((x) => x.id === (sobre ?? elegida)) ?? p).nombre;
  const forma = (x: ProvinciaVista) => ({
    className: `${estado.resumen?.historico&&jurisdiccion?'t-'+(x.categoria??'provincia'):claseDe(x, modo, maximo)}${x.intervenida ? ' intervenida' : ''}`,
    onClick: () => setElegida(x.id), onPointerEnter: () => setSobre(x.id),
  });
  // The chosen one is drawn last, so that its outline is not covered by its neighbours. But the City goes on top of Buenos Aires, always.
  const orden = [...ps.filter((x) => x.id !== p.id), p].sort((a, b) => Number(a.id === 'caba') - Number(b.id === 'caba'));
  const anio=estado.resumen?.anioHistorico;
  const historico=estado.resumen?.historico;
  const atlas=estado.resumen?.mapaHistorico;
  const imagenAtlas=atlas?ATLAS['../arte/mapas-historicos/'+atlas.corte+'.png']:undefined;
  return (
    <div className="provincias">
      {historico&&atlas&&<section className="regimen-aviso atlas-historico">
        <h3>Territorio e instituciones · {anio}</h3><p>{historico.ambito==='buenos_aires'||historico.ambito==='estado_buenos_aires'?'Tu jurisdicción es Buenos Aires. Las demás provincias son autónomas; podés negociar con sus gobernantes, no administrarlas.':'El atlas muestra las fronteras de referencia de la época, no las actuales.'}</p>
        {atlas.corte!==0&&<button type="button" onClick={()=>setVerAtlas(!verAtlas)}>{verAtlas?'Ocultar atlas histórico':'Ver atlas histórico'}</button>}
        {verAtlas&&atlas.corte!==0&&<figure><figcaption>{atlas.nombre}</figcaption>{imagenAtlas?<img src={imagenAtlas} alt={atlas.nombre}/>:<p>Cartografía disponible en el enlace de referencia.</p>}<a href={fuenteAtlas} target="_blank" rel="noreferrer">Fuente: Instituto Geográfico Nacional · ANIDA</a></figure>}
        <div className="territorio-leyenda">{(historico.ambito==='buenos_aires'||historico.ambito==='estado_buenos_aires')&&<><span className="t-jurisdiccion_propia">Tu jurisdicción</span><span className="t-provincia_autonoma">Provincia autónoma</span></>}<span className="t-estado_separado">Estado separado</span><span className="t-territorio_nacional">Territorio nacional, no provincia</span><span className="t-frontera">Espacios fronterizos o bajo dominio indígena</span></div>
      </section>}
      <div className="pestanas" role="group" aria-label="Qué muestra el mapa">
        {historico&&<button type="button" aria-pressed={jurisdiccion} onClick={()=>setJurisdiccion(true)}>Jurisdicciones</button>}{MODOS.filter(m=>!historico||anio===undefined||anio>=1935||m.id!=='atn').map((m) => <button key={m.id} type="button" aria-pressed={(!historico||!jurisdiccion)&&modo === m.id} onClick={() => {setModo(m.id);setJurisdiccion(false);}}>{m.nombre}</button>)}
      </div>
      <div className="mapa">
        {/* The table below has the same data and the same choice, for whoever does not use the pointer. */}
        <svg viewBox={`0 0 ${VISTA.ancho} ${VISTA.alto}`} role="img" aria-label="Mapa de la Argentina. Los mismos datos están en la tabla." onPointerLeave={() => setSobre(null)}>
          {historico&&atlas?.frontera&&<defs><clipPath id="pais">{Object.entries(TRAZOS).map(([id,d])=><path key={id} d={d}/>)}</clipPath><pattern id="fuera" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#d6d6cc"/><path d="M0 0V7" stroke="#8f9286" strokeWidth="2"/></pattern></defs>}
          {historico&&<g className="mapa-referencia" aria-hidden="true">{Object.entries(TRAZOS).filter(([id])=>!ps.some(p=>p.id===id)).map(([id,d])=><path key={id} d={d} className={'t-'+(atlas?.categorias[id]??'fuera_jurisdiccion')}/>)}</g>}
          {orden.map((x) => x.id === 'caba'
            ? <circle key={x.id} cx={CABA.x} cy={CABA.y} r={CABA.radio} {...forma(x)} aria-current={x.id === p.id || undefined} />
            : <path key={x.id} d={TRAZOS[x.id]} {...forma(x)} aria-current={x.id === p.id || undefined} />)}
          {historico&&atlas?.frontera&&<path className="mapa-frontera" d={trazoDe(atlas.frontera)} clipPath="url(#pais)" style={{ fill: 'url(#fuera)' }}><title>Fuera del control efectivo del Estado</title></path>}
        </svg>
        <p className="banca">{nombre}</p>{historico&&<p className="tenue">{atlas?.frontera?`Rayado: fuera del control efectivo del Estado. ${AREAS[atlas.frontera]!.nombre}. Trazado aproximado; el atlas del IGN es la referencia.`:'Contornos esquemáticos. El atlas del IGN es la referencia de límites.'}</p>}
        <p className="leyendas">{(!historico||!jurisdiccion)&&leyenda(modo, ps).map((l) => <span key={l.clase} className={l.clase}>{l.texto}</span>)}</p>
      </div>

      <article className="ficha" aria-live="polite">
        <div className="quien">
          <Retrato id={p.gobernador?.id ?? ''} nombre={p.gobernador?.nombre ?? '?'} />
          <div>
            <h2>{p.nombre}</h2>
            <p>{p.gobernador?.nombre ?? 'Sin gobernador'}</p>
            <p className="tenue">{p.categoria==='provincia_autonoma'?'Provincia autónoma · ':p.categoria==='jurisdiccion_propia'?'Tu jurisdicción · ':''}{p.intervenida ? 'Interventor federal' : p.nombrePartido}</p>
          </div>
          {!estado.resumen?.historico && !p.intervenida && EMBLEMAS[p.partido] && <img className="emblema" src={EMBLEMAS[p.partido]} alt="" />}
        </div>
        <dl>
          {p.categoria!=='jurisdiccion_propia'&&<div><dt>Con vos</dt><dd>{p.intervenida ? 'La gobierna tu interventor' : TRATOS[p.trato]}</dd></div>}
          {p.mandato && <div><dt>Mandato</dt><dd>{p.mandato}</dd></div>}
          {p.elecciones && <div><dt>Elecciones</dt><dd>{p.elecciones}</dd></div>}
          {!estado.resumen?.dictadura&&<div><dt>En el Congreso</dt><dd>{p.congreso.diputados} diputados y {p.congreso.senadores} senadores; {p.congreso.propios} son del partido que gobierna la provincia</dd></div>}
          {(!historico||anio===undefined||anio>=1935)&&p.cuentas && <div><dt>Coparticipación del último mes</dt><dd>{p.cuentas.copa}</dd></div>}
          {p.cuentas && <div className={p.cuentas.enRojo ? 'alarma' : undefined}><dt>Cuentas</dt><dd>{p.cuentas.enRojo ? 'En rojo' : 'Al día'}: el último mes cerró en {p.cuentas.resultado}</dd></div>}
          {(!historico||anio===undefined||anio>=1935)&&<div><dt>ATN de este año</dt><dd>{p.atn.porHabitante ? `${p.atn.texto}, $ ${p.atn.porHabitante.toLocaleString('es-AR')} por habitante` : 'Nada'}</dd></div>}
          {p.aprobacion && <div><dt>Te aprueba</dt><dd>{p.aprobacion}</dd></div>}
          <div><dt>{historico?'Población de referencia moderna':'Población'}</dt><dd>{p.poblacion.toLocaleString('es-AR')} habitantes. Capital: {p.capital}</dd></div>
        </dl>
        {p.puede.length > 0 && <div className="botones">{p.puede.map((x) => <button key={x.accion} type="button" onClick={() => abrir({ accion: x.accion, params: x.params })}>{x.nombre}</button>)}</div>}
      </article>

      {!!atlas?.territorios.length&&<section className="territorios-lista"><h3>Lo que todavía no es una provincia</h3><ul>{atlas.territorios.map(t=><li key={t.id}><span className={'t-'+t.categoria} aria-hidden="true"/><strong>{t.nombre}</strong><p>{t.nota}</p></li>)}</ul></section>}

      <details>
        <summary>Ver las jurisdicciones en una tabla</summary>
        <table className="bloques">
          <thead><tr><th scope="col">Provincia</th><th scope="col">Gobierna</th><th scope="col">Con vos</th><th scope="col">Cuentas</th><th scope="col" className="n">ATN por habitante</th></tr></thead>
          <tbody>
            {ps.map((x) => (
              <tr key={x.id}>
                <th scope="row" className={`p-${x.partido}`}><button type="button" className="volver" onClick={() => setElegida(x.id)}>{x.nombre}</button></th>
                <td>{x.gobernador?.nombre ?? '—'}</td><td>{TRATOS[x.trato]}</td><td>{!x.cuentas ? '—' : x.cuentas.enRojo ? 'En rojo' : 'Al día'}</td>
                <td className="n">{x.atn.porHabitante ? `$ ${x.atn.porHabitante.toLocaleString('es-AR')}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
