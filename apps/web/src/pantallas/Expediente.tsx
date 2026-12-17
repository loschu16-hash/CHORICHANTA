import type { Decision } from '@chorichanta/vista';
import { ESCENAS, escenaDe, fondo } from './escenas';

const plazo = (d: Decision) =>
  d.faltan === null ? 'Sin plazo' : d.faltan <= 0 ? 'Vence hoy' : d.faltan === 1 ? 'Vence mañana' : `Vence en ${d.faltan} días, el ${d.vence}`;

/** A pending decision as what it is in a ministry: a folder with a deadline on its tab. */
export function Expediente({ decision: d, decidir }: { decision: Decision; decidir: (opcion: string) => void }) {
  return (
    <article className={d.faltan !== null && d.faltan <= 2 ? 'expediente urgente' : 'expediente'}>
      <p className="lomo">{plazo(d)}</p>
      {ESCENAS[escenaDe(d.tipo) ?? ''] && <div className="lamina" style={fondo(escenaDe(d.tipo))} aria-hidden="true" />}
      <div className="hoja">
        <h3>{d.titulo}</h3>
        {d.descripcion.split('\n').filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}
        <ul>
          {d.opciones.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => decidir(o.id)}>
                {o.texto}
                {d.porDefecto === o.id && <small>Es lo que pasa si no contestás</small>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
