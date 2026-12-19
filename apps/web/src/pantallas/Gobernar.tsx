import { useEffect, useRef, useState } from 'react';
import type { EnsayoVista, Examen, Params, Resumen } from '@chorichanta/vista';
import type { EstadoJuego, Pedir } from '../juego';
import { Campos, conDefectos } from './Campos';
import { Registro } from './Registro';

/** An action to open, with part of its form already filled in. */
export interface Destino {
  accion: string;
  params: Params;
}
interface Props {
  estado: EstadoJuego;
  agenda: Resumen['agenda'];
  destino: Destino | null;
  pedir: Pedir;
  abrir: (d: Destino) => void;
  cerrar: () => void;
  /** Whether the list of confirmed measures opens unfolded. */
  verRegistro?: boolean;
}

const sinTildes = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function Gobernar({ estado, agenda, destino, pedir, abrir, cerrar, verRegistro }: Props) {
  const { catalogo, cuadros, hechas, velocidad } = estado;
  const [busqueda, setBusqueda] = useState('');
  const hechasAlAbrir = useRef(hechas);

  // At full speed the list would be asked for many times a second, to be read by nobody.
  useEffect(() => {
    if (!destino && velocidad < 2) pedir({ tipo: 'catalogo' });
  }, [cuadros, destino, velocidad]);
  useEffect(() => {
    if (destino) hechasAlAbrir.current = hechas;
  }, [destino]);
  useEffect(() => {
    if (destino && hechas > hechasAlAbrir.current) cerrar();
  }, [hechas]);

  if (destino) return <Acto key={`${destino.accion}${JSON.stringify(destino.params)}`} destino={destino} examen={estado.examen?.id === destino.accion ? estado.examen : null} fallo={!!estado.mensaje?.error} ensayo={estado.ensayo?.accion === destino.accion ? estado.ensayo.datos : null} cuadros={cuadros} pedir={pedir} volver={cerrar} />;
  if (!catalogo) return <p className="vacio">Preparando las carpetas…</p>;

  const q = sinTildes(busqueda.trim());
  const areas = catalogo
    .map((a) => ({ ...a, acciones: a.acciones.filter((x) => !q || sinTildes(`${x.nombre} ${x.descripcion} ${a.area}`).includes(q)) }))
    .filter((a) => a.acciones.length > 0);
  return (
    <div className="gobernar">
      <div className="arriba">
        <label>
          Buscar una medida
          <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Dólar, embajador, paro…" />
        </label>
        {estado.resumen?.jugador.gobierna && <p>Te quedan <strong>{agenda.disponibles}</strong> de {agenda.semanal} reuniones esta semana. Solo las usan las medidas que se conversan cara a cara.</p>}
      </div>
      {!q && <Registro ordenes={estado.ordenes} abierto={verRegistro} />}
      {!q && estado.propuestas.length > 0 && (
        <section className="propuestas">
          <h2>Te proponen los tuyos</h2>
          <ul>{estado.propuestas.map((p) => <li key={p.texto}><button type="button" onClick={() => abrir({ accion: p.accion, params: p.params })}>{p.texto}<small>{p.porque}</small></button></li>)}</ul>
        </section>
      )}
      {areas.length === 0 && <p className="vacio">Nada coincide con «{busqueda}». Probá con otra palabra.</p>}
      {areas.map((a) => (
        <section key={a.area}>
          <h2>{a.area}</h2>
          <ul>
            {[...a.acciones].sort((x, y) => Number(!!x.motivo) - Number(!!y.motivo)).map((x) => (
              <li key={x.id}>
                <button type="button" disabled={!!x.motivo} onClick={() => { pedir({ tipo: 'velocidad', velocidad: 0 }); abrir({ accion: x.id, params: {} }); }}>
                  {x.nombre}
                  {x.motivo && <small>{x.motivo}</small>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const SELLOS: Record<string, { titulo: string; explica: string }> = {
  legal: { titulo: 'Es legal', explica: '' },
  gris: { titulo: 'Es discutible', explica: 'Puede terminar en la Justicia, y la oposición lo va a usar.' },
  ilegal: { titulo: 'Es ilegal', explica: 'Lo podés hacer igual, pero queda registrado y te pueden denunciar.' },
  inconstitucional: { titulo: 'Es inconstitucional', explica: 'Lo podés hacer igual. Es motivo de demanda y hasta de juicio político.' },
};

function Acto({ destino, examen: x, ensayo, fallo, cuadros, pedir, volver }: { destino: Destino; examen: Examen | null; ensayo: EnsayoVista | null; fallo: boolean; cuadros: number; pedir: Pedir; volver: () => void }) {
  /** One per form opened: however many times it is pressed, it is confirmed once (D-118). */
  const clave = useRef(crypto.randomUUID());
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { if (fallo) setEnviando(false); }, [fallo]);
  const [params, setParams] = useState<Params>(destino.params);
  const [seguro, setSeguro] = useState(false);
  /** What was rehearsed: if the form changes, the result no longer speaks of it. */
  const [ensayado, setEnsayado] = useState<string | null>(null);
  const ahora = JSON.stringify(params);
  const vistos = useRef(new Set<string>(Object.keys(destino.params)));

  useEffect(() => {
    setSeguro(false);
    setEnviando(false);
    pedir({ tipo: 'examinar', accion: destino.accion, params });
  }, [params, cuadros]);
  // A field that appears for the first time starts at its usual value; if the player empties it, it stays empty.
  useEffect(() => {
    if (!x) return;
    const nuevos = conDefectos(x.campos, params, vistos.current);
    if (nuevos) setParams(nuevos);
  }, [x]);

  if (!x) return <p className="vacio">Abriendo la carpeta…</p>;
  const nivel = x.legalidad?.nivel ?? 'sin_evaluar';
  const riesgo = nivel !== 'legal' && nivel !== 'sin_evaluar';
  const marco = x.legalidad?.facto ?? null;
  const sello = marco ? { titulo: riesgo ? 'Se puede firmar, con un límite' : 'Se puede firmar', explica: `Mientras no hay Congreso rige: ${marco}.` } : SELLOS[nivel];
  return (
    <article className="acto">
      <button type="button" className="volver" onClick={volver}>Volver</button>
      <h2>{x.nombre}</h2>
      {x.descripcion && <p>{x.descripcion}</p>}
      <form onSubmit={(e) => {
        e.preventDefault();
        if (enviando) return;
        if ((x.grave || riesgo) && !seguro) setSeguro(true);
        else { setEnviando(true); pedir({ tipo: 'actuar', accion: x.id, params, aceptarRiesgo: riesgo, clave: clave.current }); }
      }}>
        <Campos campos={x.campos} params={params} cambiar={setParams} vistos={vistos.current} />
        <div role="status">
          {x.estado !== 'disponible' && (
            <ul className={x.estado === 'incompleta' ? 'falta' : 'falta no'}>
              {x.motivos.map((m) => <li key={m}>{m}</li>)}
            </ul>
          )}
          {sello && (
            <section className={`sello ${nivel}`}>
              <h3>{sello.titulo}</h3>
              {sello.explica && <p>{sello.explica}</p>}
              {x.legalidad!.hallazgos.filter((h) => !riesgo || h.nivel !== 'legal').map((h, i) => (
                <details key={i} open={riesgo}>
                  <summary>{h.motivo}</summary>
                  {h.fuentes.map((f) => <p key={f.articulos}><strong>{f.articulos}.</strong> {f.resumen}</p>)}
                </details>
              ))}
            </section>
          )}
        </div>
        {ensayo && ensayado === ahora && (
          <section className="ensayo" role="status">
            <h3>{ensayo.cuando}</h3>
            {(ensayo.quien||ensayo.rige)&&<p>{ensayo.quien} {ensayo.rige} {ensayo.agenda}</p>}
            {ensayo.aviso && <p>{ensayo.aviso}</p>}
            {ensayo.cambios.length > 0 && <table><thead><tr><th scope="col">Qué cambia</th><th scope="col">Estado actual</th><th scope="col">Con la medida</th></tr></thead><tbody>{ensayo.cambios.map((c) => <tr key={c.que}><th scope="row">{c.que}</th><td>{c.antes}</td><td>{c.despues}</td></tr>)}</tbody></table>}
            {ensayo.despues.length > 0 && <><h4>Lo que puede pasar después</h4><ul>{ensayo.despues.map((d) => <li key={d.que}>{d.que} <small>Plazo: {d.plazo}.</small></li>)}</ul></>}
            <p className="tenue">Es un ensayo: no cambió la fecha, la agenda ni la partida.</p>
          </section>
        )}
        <div className="botones">
          <button type="button" disabled={x.estado !== 'disponible'} onClick={() => { setEnsayado(ahora); pedir({ tipo: 'ensayar', accion: x.id, params }); }}>Ver qué cambia</button>
          <button type="submit" className={riesgo || x.grave ? 'peligro' : 'principal'} disabled={x.estado !== 'disponible' || enviando}>
            {enviando ? 'Confirmando…' : seguro ? 'Sí, confirmar' : riesgo ? 'Confirmar igual' : 'Confirmar medida'}
          </button>
          {seguro && <button type="button" onClick={() => setSeguro(false)}>Pensarlo mejor</button>}
        </div>
      </form>
    </article>
  );
}
