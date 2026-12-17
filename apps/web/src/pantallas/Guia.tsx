import { useEffect, useState } from 'react';
import type { Resumen } from '@chorichanta/vista';
import { elegirGuia, pasosDe, quiereGuia, SIGNIFICADOS, type Hecho } from '../guia';

/** First steps for who plays for the first time (12D). Each one is ticked when it is really done, in any order. */
export function Guia({ jugador, modo, hechos, ir }: { jugador: Resumen['jugador']; modo: string; hechos: ReadonlySet<Hecho>; ir: (seccion: string) => void }) {
  const [abierta, setAbierta] = useState(quiereGuia);
  const cerrar = (quiere: boolean) => { elegirGuia(quiere); setAbierta(quiere); };
  const pasos = pasosDe(jugador, modo);
  const faltan = pasos.filter((p) => !hechos.has(p.hecho)).length;
  const listo = faltan === 0;
  // Done once, it does not come back in the next game.
  useEffect(() => { if (listo) elegirGuia(false); }, [listo]);

  if (!abierta) return <button type="button" onClick={() => cerrar(true)}>Ver los primeros pasos</button>;
  return (
    <section className="guia">
      <div className="arriba">
        <h2>{listo ? 'Ya sabés lo necesario' : 'Primeros pasos'}</h2>
        <button type="button" onClick={() => cerrar(false)}>Cerrar la guía</button>
      </div>
      <p>{listo ? 'El resto se aprende como en la política: metiendo la pata. Podés volver a abrir la guía desde el final del Escritorio.' : 'Hacelos en el orden que quieras. El tiempo no corre hasta que vos lo pongas en marcha.'}</p>
      <ul>
        {pasos.map((p) => (
          <li key={p.hecho} className={hechos.has(p.hecho) ? 'hecho' : undefined}>
            <div><strong>{p.titulo}{hechos.has(p.hecho) && <small> Listo</small>}</strong><p>{p.texto}</p></div>
            {p.seccion && !hechos.has(p.hecho) && <button type="button" onClick={() => ir(p.seccion!)}>Ir {p.boton}</button>}
          </li>
        ))}
      </ul>
      <details>
        <summary>Palabras que vas a escuchar todo el tiempo</summary>
        <dl>{SIGNIFICADOS.map(([palabra, que]) => <div key={palabra}><dt>{palabra}</dt><dd>{que}</dd></div>)}</dl>
      </details>
    </section>
  );
}
