import type { AsuncionVista, DatoAsuncionVista } from '@chorichanta/vista';
import './asuncion.css';

function Datos({ filas }: { filas: DatoAsuncionVista[] }) {
  return <ul className="asuncion-datos">{filas.map((d) => <li key={d.nombre + d.periodo + d.fuente.url}>
    <strong>{d.nombre}, {d.periodo}</strong>
    <span className={d.valor ? 'asuncion-valor' : 'tenue'}>{d.valor ?? 'Todavía no se publicó'}</span>
    <small>{d.publicacion}. {d.cobertura}.{d.cuestionado ? ' El INDEC pidió tomar con reservas sus datos de 2007 a 2015.' : ''}{d.calibra ? '' : ' Referencia: no calibra la partida.'} Fuente: <a href={d.fuente.url} target="_blank" rel="noreferrer">{d.fuente.nombre}</a>.</small>
  </li>)}</ul>;
}

/** What was known on the first day, apart from what was inherited. */
export function Asuncion({ a }: { a: AsuncionVista }) {
  return <details className="asuncion"><summary>Condiciones de asunción: qué se sabía y qué heredaste</summary>
    <h3>Lo que se sabía el {a.fecha}</h3>
    {a.sabido.length ? <Datos filas={a.sabido} /> : <p className="tenue">No hay cifras documentadas y comparables anteriores a esa fecha.</p>}
    {a.despues.length > 0 && <><h3>Heredado, pero publicado después</h3><Datos filas={a.despues} /></>}
    {a.reconstruido.length > 0 && <><h3>Reconstruido después, como referencia</h3><Datos filas={a.reconstruido} /></>}
    <h3>Con qué arrancó la simulación</h3>
    <dl className="asuncion-arranque">{a.arranque.map((x) => <div key={x.nombre}><dt>{x.nombre}</dt><dd><strong>{x.valor}</strong><small>{x.origen}</small></dd></div>)}</dl>
    {a.sinDatos.length > 0 && <p className="tenue">No documentado: {a.sinDatos.join(', ').toLowerCase()}. Donde hace falta, la simulación usa una estimación de la época.</p>}
    <p className="tenue">De acá en adelante la historia es tuya: lo que pasó después de la asunción real no se repite solo.</p>
  </details>;
}
