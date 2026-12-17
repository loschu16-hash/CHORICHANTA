import { useEffect, useState } from 'react';
import type { Pedir } from '../juego';
import type { FichaPartida } from '../motor/protocolo';
import { olvidar } from '../recordado';

export function Inicio({ partidas, fallo, pedir }: { partidas: FichaPartida[] | null; fallo: boolean; pedir: Pedir }) {
  const [semilla, setSemilla] = useState('');
  const [abriendo, setAbriendo] = useState(false);
  const esperando = abriendo && !fallo;
  const [borrando, setBorrando] = useState<string | null>(null);
  useEffect(olvidar, []);
  const empezar = () => {
    setAbriendo(true);
    pedir({ tipo: 'nueva', semilla: semilla.trim() || Math.random().toString(36).slice(2, 10) });
  };
  return (
    <main className="inicio">
      <div className="frente">
        <h1>CHORICHANTA</h1>
        <p>El 10 de diciembre de 2027 asumís la Presidencia. Tenés minoría en las dos Cámaras, la mitad de los gobernadores en contra y una vicepresidenta que ya amenazó con denunciarte.</p>
        <button type="button" className="principal" onClick={empezar} disabled={esperando}>
          {esperando ? 'Preparando el despacho…' : 'Asumir la Presidencia'}
        </button>
        <label className="semilla">
          Semilla
          <input value={semilla} onChange={(e) => setSemilla(e.target.value)} placeholder="Al azar" maxLength={40} />
          <span>Con la misma semilla y las mismas decisiones, la historia se repite.</span>
        </label>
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
