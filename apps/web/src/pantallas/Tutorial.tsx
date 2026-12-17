import { useEffect, useRef } from 'react';
import { useRecordado } from '../recordado';
import { cumplida, LECCIONES, type Situacion } from '../tutorial';

/** The teacher of the guided game: a card at the bottom that tells, points and waits (D-094). */
export function Tutorial({ ahora, abrir, salir }: { ahora: Situacion; abrir: (accion: string) => void; salir: () => void }) {
  const [n, setN] = useRecordado('tutorial', 0);
  const leccion = LECCIONES[n];
  const antes = useRef(ahora);
  useEffect(() => { antes.current = ahora; }, [n]);

  useEffect(() => {
    if (cumplida(leccion?.espera, antes.current, ahora)) setN(n + 1);
  });

  // What is being talked about is outlined. It may appear later (a paper that arrives), so it is looked for every time.
  useEffect(() => {
    const marcados = leccion?.mira ? [...document.querySelectorAll(leccion.mira)] : [];
    for (const x of marcados) x.setAttribute('data-mirar', '');
    return () => { for (const x of marcados) x.removeAttribute('data-mirar'); };
  });
  useEffect(() => {
    if (leccion?.mira) document.querySelector(leccion.mira)?.scrollIntoView({ block: 'nearest' });
  }, [n]);

  if (!leccion) return null;
  const ultima = n === LECCIONES.length - 1;
  return (
    <aside className="tutorial" aria-label="Introducción">
      <div role="status">
        <h2>{leccion.titulo}</h2>
        {leccion.texto.map((t) => <p key={t}>{t}</p>)}
        {leccion.consigna && <p className="consigna">{leccion.consigna}</p>}
      </div>
      <div className="botones">
        {leccion.abre && <button type="button" className="principal" onClick={() => abrir(leccion.abre!.accion)}>{leccion.abre.nombre}</button>}
        {!leccion.espera && <button type="button" className="principal" onClick={() => setN(n + 1)}>{ultima ? 'Seguir esta partida' : 'Seguir'}</button>}
        {ultima && <button type="button" onClick={salir}>Volver al inicio</button>}
        {n > 0 && !ultima && <button type="button" onClick={() => setN(n - 1)}>Atrás</button>}
        {leccion.espera && <button type="button" onClick={() => setN(n + 1)}>Pasar este paso</button>}
        {!ultima && <button type="button" onClick={() => setN(LECCIONES.length)}>Terminar la introducción</button>}
        <span className="tenue">{n + 1} de {LECCIONES.length}</span>
      </div>
    </aside>
  );
}
