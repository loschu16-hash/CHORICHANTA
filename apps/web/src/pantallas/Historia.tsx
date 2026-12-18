import { useEffect, useState } from 'react';
import type { AnioVista, GobernanteVista } from '@chorichanta/vista';
import type { Pedir } from '../juego';

/** Argentina from 1835, year by year (13A, D-099). To look up: it is not played yet. */
export function Historia({ historia: h, pedir, volver }: { historia: AnioVista | null; pedir: Pedir; volver: () => void }) {
  const [anio, setAnio] = useState(1835);
  useEffect(() => { pedir({ tipo: 'historia', anio }); }, [anio]);
  const ir = (a: number) => setAnio(Math.min(h?.hasta ?? 2026, Math.max(h?.desde ?? 1835, a)));
  return (
    <section className="eleccion historia">
      <div className="arriba"><h2>La Argentina, de 1835 a hoy</h2><button type="button" onClick={volver}>Volver</button></div>
      <p className="tenue">Quién gobernaba cada año, con qué ideas y qué existía. Para consultar: todavía no se puede jugar en otras épocas.</p>
      <div className="anio">
        <button type="button" onClick={() => ir(anio - 1)} aria-label="Año anterior">‹</button>
        <label>
          <span className="oculto">Año</span>
          <input type="range" min={h?.desde ?? 1835} max={h?.hasta ?? 2026} value={anio} onChange={(e) => ir(Number(e.target.value))} />
        </label>
        <input type="number" min={h?.desde ?? 1835} max={h?.hasta ?? 2026} value={anio} onChange={(e) => ir(Number(e.target.value) || 1835)} aria-label="Año" />
        <button type="button" onClick={() => ir(anio + 1)} aria-label="Año siguiente">›</button>
      </div>
      {!h || h.anio !== anio ? <p className="vacio">Buscando en el archivo…</p> : (
        <div className="anio-vista">
          <div>
            {h.gobernantes.map((g) => <Ficha key={g.id} g={g} />)}
          </div>
          <aside>
            {h.hechos.length > 0 && <section><h3>Ese año</h3><ul>{h.hechos.map((x) => <li key={x}>{x}</li>)}</ul></section>}
            <section>
              <h3>Instituciones</h3>
              {h.instituciones.length === 0 ? <p className="tenue">No hay Constitución nacional, Congreso ni Corte: cada provincia se gobierna sola.</p>
                : <ul>{h.instituciones.map((i) => <li key={i.nombre}>{i.nombre}{i.nota && <small>{i.nota}</small>}</li>)}</ul>}
            </section>
            <section>
              <h3>Partidos y movimientos</h3>
              <ul>{h.partidos.map((p) => <li key={p.nombre}>{p.nombre}<small>{p.idea}</small></li>)}</ul>
            </section>
            {h.aVerificar && <p className="tenue">Los años de partidos, instituciones y hechos todavía no se cotejaron con fuentes una por una; los de los gobernantes, sí.</p>}
          </aside>
        </div>
      )}
    </section>
  );
}

function Ficha({ g }: { g: GobernanteVista }) {
  const i = g.ideologia;
  return (
    <article className={`ficha-historia ${g.tipo.startsWith('De facto') ? 'de-facto' : ''}`}>
      <p className="jurisdiccion">{g.jurisdiccion}</p>
      <h3>{g.nombre}</h3>
      <p><strong>{g.cargo}</strong>{g.partido && `, ${g.partido}`}</p>
      <p className="tenue">{g.periodo}. {g.tipo}. {g.regimen}. Terminó: {g.termino.charAt(0).toLowerCase() + g.termino.slice(1)}.</p>
      {g.nota && <p>{g.nota}</p>}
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
    </article>
  );
}
