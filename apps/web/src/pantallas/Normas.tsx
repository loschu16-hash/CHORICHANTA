import type { FactoVista, NormaVista } from '@chorichanta/vista';
import type { Destino } from './Gobernar';
import './normas.css';

/** Governing by norm while there is no Congress (D-111): under what, what was signed, and what became of it. */
export function Normas({ facto, normas, abrir }: { facto: FactoVista; normas: NormaVista[]; abrir: (d: Destino) => void }) {
  return (
    <section className="normas">
      <h2>Gobernar por norma</h2>
      <p>Mientras no hay Congreso, tus medidas rigen desde que las firmás. Firmar no es lo mismo que hacer cumplir: pueden frenarla la falta de fondos, las provincias o la pérdida de apoyo.</p>
      <div className="normas-marco"><strong>{facto.nombre}</strong><p>{facto.autoridad} {facto.nota}</p>{facto.supremo&&<p className="normas-supremo"><strong>Tenés el poder supremo {facto.alcance}.</strong> Ninguna institución puede frenar, anular ni demorar lo que firmás. Cuentan la plata del Tesoro, la reacción de la sociedad y lo que se juzgue cuando el régimen termine.</p>}{facto.limites.map((l) => <p key={l}>Límite: {l}</p>)}</div>
      <button type="button" className="principal" onClick={() => abrir({ accion: 'ejecutivo.dictar_norma', params: {} })}>Redactar una norma</button>
      {normas.length === 0 ? <p className="vacio">Todavía no firmaste ninguna.</p> : (
        <ul>{normas.map((n) => (
          <li key={n.id} className={n.vigente ? undefined : 'cerrada'}>
            <h3>{n.titulo}: {n.resumen}</h3>
            <p><small>{n.fecha}. {n.situacion}.{n.marco ? ` Firmada bajo: ${n.marco}.` : ''}</small></p>
            {n.medidas.length > 0 && <p>Cambia: {n.medidas.join('; ')}.</p>}
            {n.aviso && <p className="tenue">{n.aviso}</p>}
            {n.texto && <details><summary>Texto</summary><p className="normas-texto">{n.texto}</p></details>}
            {n.vigente && <div className="botones">
              {n.modificar && <button type="button" onClick={() => abrir({ accion: 'ejecutivo.dictar_norma', params: n.modificar! })}>Modificar</button>}
              {n.derogable && <button type="button" onClick={() => abrir({ accion: 'ejecutivo.derogar_norma', params: { norma: n.id } })}>Derogar</button>}
            </div>}
          </li>
        ))}</ul>
      )}
    </section>
  );
}
