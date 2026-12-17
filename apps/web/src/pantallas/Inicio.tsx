import { useEffect, useState } from 'react';
import type { ModoVista } from '@chorichanta/vista';
import type { Pedir } from '../juego';
import type { FichaPartida } from '../motor/protocolo';
import { olvidar } from '../recordado';
import { Retrato } from './Retrato';
import { Sonido } from './Sonido';

export function Inicio({ partidas, modos, fallo, pedir }: { partidas: FichaPartida[] | null; modos: ModoVista[] | null; fallo: boolean; pedir: Pedir }) {
  const [tocado, setElegido] = useState<string | null>(null);
  // Who has never played finds the guided game already chosen.
  const elegido = tocado ?? (partidas?.length === 0 ? 'introduccion' : 'presidente');
  const modo = modos?.find((m) => m.id === elegido);
  const [persona, setPersona] = useState<Record<string, string>>({});
  const quien = modo?.personajes.find((p) => p.id === persona[elegido]) ?? modo?.personajes[0];
  const [ajustes, setAjustes] = useState<Record<string, string>>({});
  const alAzar = () => {
    const uno = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]!;
    setAjustes(Object.fromEntries(modo!.ajustes.map((a) => [a.id, uno(a.opciones).id])));
    setPersona({ ...persona, [elegido]: uno(modo!.personajes).id });
  };
  const [semilla, setSemilla] = useState('');
  const [abriendo, setAbriendo] = useState(false);
  const esperando = abriendo && !fallo;
  const [borrando, setBorrando] = useState<string | null>(null);
  useEffect(olvidar, []);
  const empezar = () => {
    setAbriendo(true);
    pedir({ tipo: 'nueva', semilla: semilla.trim() || Math.random().toString(36).slice(2, 10), modo: elegido, ...(quien ? { personaje: quien.id } : {}), ...(modo?.ajustes.length ? { ajustes: Object.fromEntries(modo.ajustes.map((a) => [a.id, ajustes[a.id] ?? a.defecto])) } : {}) });
  };
  return (
    <main className="inicio">
      <div className="frente">
        <h1>CHORICHANTA</h1>
        <p>El 10 de diciembre de 2027 la Argentina estrena gobierno. Elegí desde dónde vivís lo que sigue.</p>
        {modos && modo && quien && (
          <section className="modos">
            <div role="radiogroup" aria-label="Modo de juego">
              {modos.map((m) => <label key={m.id}><input type="radio" name="modo" checked={m.id === elegido} onChange={() => setElegido(m.id)} /><span>{m.nombre}<small>Dificultad: {m.dificultad}</small></span></label>)}
            </div>
            <div className="modo">
              <Retrato id={quien.id} nombre={quien.nombre} />
              <div>
                <strong>Sos {quien.nombre}</strong>
                {quien.descripcion && modo.personajes.length > 1 && <p>{quien.descripcion}</p>}
                <p>{modo.descripcion}</p>
                {modo.personajes.length > 1 && (
                  <label className="quien-sos">
                    Quién querés ser
                    <select value={quien.id} onChange={(e) => setPersona({ ...persona, [elegido]: e.target.value })}>
                      {modo.personajes.map((p) => <option key={p.id} value={p.id}>{p.nombre}, {p.cargo}</option>)}
                    </select>
                  </label>
                )}
                {modo.objetivos.length > 0 && <ul>{modo.objetivos.map((o) => <li key={o}>{o}</li>)}</ul>}
              </div>
            </div>
            {modo.ajustes.length > 0 && (
              <div className="ajustes">
                {modo.ajustes.map((a) => (
                  <fieldset key={a.id}>
                    <legend>{a.nombre}</legend>
                    {a.opciones.map((o) => <label key={o.id}><input type="radio" name={`ajuste-${a.id}`} checked={(ajustes[a.id] ?? a.defecto) === o.id} onChange={() => setAjustes({ ...ajustes, [a.id]: o.id })} />{o.texto}</label>)}
                  </fieldset>
                ))}
                <button type="button" onClick={alAzar}>Que decida el azar</button>
              </div>
            )}
          </section>
        )}
        <button type="button" className="principal" onClick={empezar} disabled={esperando}>
          {esperando ? 'Preparando el país…' : 'Empezar'}
        </button>
        <label className="semilla">
          Semilla
          <input value={semilla} onChange={(e) => setSemilla(e.target.value)} placeholder="Al azar" maxLength={40} />
          <span>Con la misma semilla y las mismas decisiones, la historia se repite.</span>
        </label>
        <Sonido />
        <p className="aviso">Es una sátira. Los personajes y lo que hacen son inventados, aunque algunos partidos lleven nombres conocidos.</p>
      </div>
      <section className="guardadas">
        <h2>Partidas guardadas</h2>
        {partidas === null && <p>Cargando el motor del juego…</p>}
        {partidas?.length === 0 && <p>Todavía no hay ninguna. El juego guarda solo el primer día de cada mes, y podés guardar cuando quieras.</p>}
        <ul>
          {partidas?.map((p) => (
            <li key={p.id}>
              <div>
                <strong>{p.nombre}</strong>
                <span>{p.fecha}</span>
                <span className="tenue">Guardada el {new Date(p.guardada).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}</span>
              </div>
              {borrando === p.id ? (
                <div className="botones">
                  <button type="button" className="peligro" onClick={() => { pedir({ tipo: 'borrar', id: p.id }); setBorrando(null); }}>Borrar para siempre</button>
                  <button type="button" onClick={() => setBorrando(null)}>Dejarla</button>
                </div>
              ) : (
                <div className="botones">
                  <button type="button" onClick={() => pedir({ tipo: 'cargar', id: p.id })}>Seguir</button>
                  <button type="button" onClick={() => setBorrando(p.id)} aria-label={`Borrar ${p.nombre}`}>Borrar</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
