import { useEffect, useState } from 'react';
import type { AnioVista, GobernanteVista } from '@chorichanta/vista';
import { Retrato } from './Retrato';
import type { Pedir } from '../juego';

/** Argentina from 1835, year by year (13A, D-099). To look up: it is not played yet. */
export function Historia({ historia: h, pedir, volver }: { historia: AnioVista | null; pedir: Pedir; volver: () => void }) {
  const [anio, setAnio] = useState(1835);
  const [busqueda, setBusqueda] = useState('');
  useEffect(() => { pedir({ tipo: 'historia', anio }); }, [anio]);
  const ir = (a: number) => setAnio(Math.min(h?.hasta ?? 2026, Math.max(h?.desde ?? 1835, a)));
  return (
    <section className="eleccion historia">
      <div className="arriba"><h2>La Argentina, de 1835 a hoy</h2><button type="button" onClick={volver}>Volver</button></div>
      <p className="tenue">Elegí un año y un gobernante. Cada etapa tiene su economía calibrable, moneda de referencia, corrientes políticas, instituciones y decisiones de gobierno. Los datos son una simulación alternativa, no estadísticas históricas exactas.</p>
      <div className="selector-historico">
        <label>Buscar gobernante <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Ej.: Rosas, Perón, Alfonsín, Milei" /></label>
        <label>Elegir mandato <select value="" onChange={e => { const g=h?.todos.find(g=>g.id===e.target.value); if(g) ir(Number(g.desde.slice(0,4))); }}>
          <option value="">Seleccioná un mandato</option>
          {h?.todos.filter(g=>g.nombre.toLocaleLowerCase('es-AR').normalize('NFD').replace(/\p{Diacritic}/gu,'').includes(busqueda.toLocaleLowerCase('es-AR').normalize('NFD').replace(/\p{Diacritic}/gu,''))).map(g=><option key={g.id} value={g.id}>{g.desde.slice(0,4)} · {g.nombre} · {g.tipo}</option>)}
        </select></label>
      </div>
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
            {h.gobernantes.map((g) => <Ficha key={g.id} g={g} jugar={() => pedir({ tipo: 'nueva', historico:g.id, semilla:Math.random().toString(36).slice(2,10) })} />)}
          </div>
          <aside>
            {h.escenarios.map((s) => (
              <section key={s.id} className="escenario-historico">
                <h3>Punto de partida: {s.nombre}</h3>
                <p>{s.contexto_economico} {s.contexto_social}</p>
                <dl>
                  <div><dt>Dirigentes</dt><dd>{s.dirigentes.join(', ')}</dd></div>
                  {s.gobernadores.length > 0 && <div><dt>Gobernadores</dt><dd>{s.gobernadores.join(', ')}</dd></div>}
                  <div><dt>Oposición</dt><dd>{s.oposicion.join(', ')}</dd></div>
                  <div><dt>El mundo</dt><dd>{s.internacional}</dd></div>
                  <div><dt>Conflictos</dt><dd>{s.conflictos.join('; ')}</dd></div>
                  <div><dt>Lo que viene</dt><dd>{s.acontecimientos.join('; ')}</dd></div>
                </dl>
                {s.nota && <p className="advertencia">{s.nota}</p>}
                <p className="tenue">Contexto histórico de referencia; no todos estos acontecimientos se simulan todavía.</p>
              </section>
            ))}
            {h.medios.length > 0 && <section><h3>Cómo se informaba</h3><ul>{h.medios.map((x) => <li key={x}>{x}</li>)}</ul></section>}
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

function Ficha({ g, jugar }: { g: GobernanteVista; jugar: () => void }) {
  const i = g.ideologia;
  return (
    <article className={`ficha-historia ${g.tipo.startsWith('De facto') ? 'de-facto' : ''}`}>
      <p className="jurisdiccion">{g.jurisdiccion}</p>
      <div className="historia-identidad"><Retrato id={g.id} nombre={g.nombre}/><h3>{g.nombre}</h3></div>
      <button className="principal" type="button" onClick={jugar}>Gobernar como {g.nombre}</button>
      <p><strong>{g.cargo}</strong>{g.partido && `, ${g.partido}`}</p>
      <p><strong>{g.congreso}</strong></p>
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
