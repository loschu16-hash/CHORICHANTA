import { useEffect, useState } from 'react';
import type { EleccionVista } from '@chorichanta/vista';
import type { EstadoJuego, Pedir } from '../juego';
import { Botones } from './Economia';
import type { Destino } from './Gobernar';
import { Barra } from './Grafico';
import { CABA, TRAZOS, VISTA } from './mapa';
import { parcial } from './noche';
import { fondo } from './escenas';
import { Retrato } from './Retrato';

/** `enVivo`: there is a result nobody has seen yet, and it is told as a night: district by district. */
export function Elecciones({ estado, enVivo, visto, pedir, abrir }: { estado: EstadoJuego; enVivo: string | null; visto: () => void; pedir: Pedir; abrir: (d: Destino) => void }) {
  const { elecciones: e, cuadros, velocidad } = estado;
  const [elegida, setElegida] = useState<string | null>(null);
  useEffect(() => {
    if (!e || velocidad < 2) pedir({ tipo: 'elecciones' });
  }, [cuadros, velocidad]);
  if (estado.resumen?.dictadura) return <section className="regimen-aviso"><h2>Actividad electoral suspendida</h2><p>La actividad electoral nacional se restablece con la transición democrática prevista para marzo de 2029.</p></section>;
  if (!e) return <p className="vacio">Contando los votos…</p>;
  const noche = e.resultados.find((r) => r.id === enVivo);
  if (noche) return <Noche key={noche.id} e={noche} enVivo volver={visto} />;
  const repaso = e.resultados.find((r) => r.id === elegida);
  if (repaso) return <Noche key={repaso.id} e={repaso} volver={() => setElegida(null)} />;
  return (
    <div className="datos">
      <section>
        <h2>Lo que viene</h2>
        <p>{e.proxima}.</p>
        <Botones puede={e.puede} abrir={abrir} />
      </section>
      {e.campania && (
        <section>
          <h2>{e.campania.titulo}</h2>
          <p>{e.campania.explicacion}</p>
          {e.campania.puestos.length > 0 && (
            <ul className="conteo">
              {e.campania.puestos.map((p) => (
                <Barra key={p.id} clase={`de-partido p-${p.partido}`} parte={p.parte} valor={p.valor} nombre={<span className="candidato"><Retrato id={p.id} nombre={p.nombre} /><span>{p.nombre}{p.vos && <small>Vos</small>}</span></span>} />
              ))}
            </ul>
          )}
          <p className="tenue">{e.campania.nota}.</p>
          {e.campania.caja && <p>Plata de la campaña: <strong>{e.campania.caja}</strong></p>}
          {e.campania.promesas.length > 0 && <p>Prometiste {e.campania.promesas.join(', ')}.</p>}
          <Botones puede={e.campania.puede} abrir={abrir} />
        </section>
      )}
      {e.formulas.length > 0 && (
        <section>
          <h2>Quiénes compiten</h2>
          <ul className="gente">
            {e.formulas.map((f) => <li key={f.id} className={`p-${f.partido}`}><Retrato id={f.presidente.id} nombre={f.presidente.nombre} /><div><strong>{f.presidente.nombre}</strong><span>con {f.vice}</span><span className="tenue">{f.nombre}</span></div></li>)}
          </ul>
        </section>
      )}
      <section>
        <h2>Resultados</h2>
        {e.resultados.length === 0 && <p className="vacio">Todavía no hubo elecciones nacionales en tu gobierno.</p>}
        <ul className="proyectos">
          {e.resultados.map((r) => <li key={r.id}><button type="button" onClick={() => setElegida(r.id)}>{r.titulo}<small>{r.conclusion}.</small></button></li>)}
        </ul>
      </section>
      {e.provinciales.length > 0 && (
        <section>
          <h2>Elecciones provinciales</h2>
          <table className="bloques">
            <thead><tr><th scope="col">Provincia</th><th scope="col">Cuándo</th><th scope="col">Ganó</th><th scope="col" className="n">Votos</th></tr></thead>
            <tbody>{e.provinciales.map((r, i) => <tr key={i}><th scope="row" className={`p-${r.partido}`}>{r.provincia}</th><td>{r.fecha}</td><td>{r.ganador}</td><td className="n">{r.porcentaje}</td></tr>)}</tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function Noche({ e, enVivo, volver }: { e: EleccionVista; enVivo?: boolean; volver: () => void }) {
  const todos = e.distritos.length;
  // The count is news, not decoration: with reduced motion it goes on, without transitions (they are in the CSS).
  const [n, setN] = useState(enVivo ? 0 : todos);
  useEffect(() => {
    if (n >= todos) return;
    const t = setTimeout(() => setN(n + 1), n === 0 ? 900 : 450);
    return () => clearTimeout(t);
  }, [n, todos]);

  const fin = n >= todos;
  const p = parcial(e, n);
  const opcion = (id: string) => e.opciones.find((o) => o.id === id)!;
  const bancas = e.opciones.some((o) => o.diputados !== null);
  // Without districts (results from older games) only the total is known.
  const filas = todos === 0 ? e.opciones.map((o) => ({ id: o.id, porcentaje: o.porcentaje, diputados: o.diputados ?? 0, senadores: o.senadores ?? 0 })) : p.filas;
  const clase = (id: string) => (p.ganadores[id] ? `p-${opcion(p.ganadores[id]!).partido}` : 'sin-dato');
  const ultimo = e.distritos[n - 1];
  return (
    <div className="datos">
      <div className="arriba">
        <h2>{e.titulo}</h2>
        <div className="botones">
          {!fin && <button type="button" onClick={() => setN(todos)}>Ver el final</button>}
          {fin && <button type="button" onClick={volver}>{enVivo ? 'Seguir gobernando' : 'Volver'}</button>}
        </div>
      </div>
      {fin && <div className="cuadro" style={fondo('victoria')} role="img" aria-label="Un acto de campaña lleno de gente, con globos y papelitos." />}
      <p role="status" className={fin ? 'pausa' : undefined}>{fin ? `${e.conclusion}.` : n === 0 ? 'Cerraron las mesas. En minutos, los primeros datos.' : `Escrutado el ${p.escrutado.toLocaleString('es-AR', { maximumFractionDigits: 0 })} %. Acaba de entrar ${ultimo!.nombre}.`}</p>
      <div className={todos > 0 ? 'noche' : undefined}>
        {todos > 0 && (
          <div className="mapa">
            <svg viewBox={`0 0 ${VISTA.ancho} ${VISTA.alto}`} role="img" aria-label="Quién gana en cada provincia. Los mismos datos están en la tabla.">
              {Object.entries(TRAZOS).map(([id, d]) => <path key={id} d={d} className={clase(id)}><title>{e.distritos.find((x) => x.id === id)?.nombre}</title></path>)}
              <circle cx={CABA.x} cy={CABA.y} r={CABA.radio} className={clase('caba')}><title>Ciudad de Buenos Aires</title></circle>
            </svg>
          </div>
        )}
        <ul className="conteo">
          {filas.map((f) => {
            const o = opcion(f.id);
            return (
              <Barra key={f.id} clase={`de-partido p-${o.partido}`} parte={f.porcentaje} valor={`${f.porcentaje.toLocaleString('es-AR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`}
                nombre={<span className="candidato">{o.persona && <Retrato id={o.persona.id} nombre={o.persona.nombre} />}<span>{o.persona?.nombre ?? o.nombre}{o.persona && <small>{o.nombre}</small>}</span></span>}>
                {bancas && <p className="tenue">{f.diputados} diputados{f.senadores > 0 && ` y ${f.senadores} senadores`}</p>}
              </Barra>
            );
          })}
        </ul>
      </div>
      {fin && todos > 0 && (
        <details>
          <summary>Ver provincia por provincia</summary>
          <table className="bloques">
            <thead><tr><th scope="col">Provincia</th><th scope="col">Ganó</th><th scope="col" className="n">Votos</th></tr></thead>
            <tbody>
              {[...e.distritos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map((d) => {
                const t = Object.values(d.votos).reduce((s, x) => s + x, 0);
                return <tr key={d.id}><th scope="row" className={`p-${opcion(d.ganador).partido}`}>{d.nombre}</th><td>{opcion(d.ganador).persona?.nombre ?? opcion(d.ganador).nombre}</td><td className="n">{((100 * d.votos[d.ganador]!) / t).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %</td></tr>;
              })}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
