import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRecordado } from '../recordado';
import { CAPITULOS, cumplida, EJERCICIO, LECCIONES, type Situacion } from '../tutorial';

interface Caja { x: number; y: number; ancho: number; alto: number }
const AIRE = 8;

/** The box that holds everything the lesson points at, as far as it can be seen; null if it is not on screen. */
function cajaDe(selector: string | undefined): Caja | null {
  const cajas = selector ? [...document.querySelectorAll(selector)].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight) : [];
  if (cajas.length === 0) return null;
  const x = Math.max(2, Math.min(...cajas.map((r) => r.left)) - AIRE);
  const y = Math.max(2, Math.min(...cajas.map((r) => r.top)) - AIRE);
  const x2 = Math.min(innerWidth - 2, Math.max(...cajas.map((r) => r.right)) + AIRE);
  const y2 = Math.min(innerHeight - 2, Math.max(...cajas.map((r) => r.bottom)) + AIRE);
  return { x, y, ancho: x2 - x, alto: y2 - y };
}

type Lado = 'abajo' | 'arriba' | 'derecha' | 'izquierda' | 'suelta';
/** Next to what it talks about, on the side where it fits; if it fits nowhere, in the corner. */
export function ubicar(c: Caja | null, t: { ancho: number; alto: number }, v: { ancho: number; alto: number }): { lado: Lado; x: number; y: number; punta: number } {
  const entre = (a: number, min: number, max: number) => Math.max(min, Math.min(max, a));
  const hueco = 26;
  if (!c) return { lado: 'suelta', x: (v.ancho - t.ancho) / 2, y: entre(v.alto * 0.5 - t.alto / 2, 12, v.alto - t.alto - 12), punta: 0 };
  const cx = c.x + c.ancho / 2, cy = c.y + c.alto / 2;
  const x = entre(cx - t.ancho / 2, 12, v.ancho - t.ancho - 12), y = entre(cy - t.alto / 2, 12, v.alto - t.alto - 12);
  if (c.y + c.alto + hueco + t.alto <= v.alto - 8) return { lado: 'abajo', x, y: c.y + c.alto + hueco, punta: entre(cx - x, 24, t.ancho - 24) };
  if (c.x + c.ancho + hueco + t.ancho <= v.ancho - 8) return { lado: 'derecha', x: c.x + c.ancho + hueco, y, punta: entre(cy - y, 24, t.alto - 24) };
  if (c.x - hueco - t.ancho >= 8) return { lado: 'izquierda', x: c.x - hueco - t.ancho, y, punta: entre(cy - y, 24, t.alto - 24) };
  if (c.y - hueco - t.alto >= 8) return { lado: 'arriba', x, y: c.y - hueco - t.alto, punta: entre(cx - x, 24, t.ancho - 24) };
  return { lado: 'suelta', x: v.ancho - t.ancho - 16, y: v.alto - t.alto - 16, punta: 0 };
}

/** A country that collects 100 and spends 110: what each way out does, and who pays for it. */
function Ejercicio() {
  const [id, setId] = useState<string | null>(null);
  const s = EJERCICIO.salidas.find((x) => x.id === id);
  const [recauda, gasta] = s ? [s.recauda, s.gasta] : [EJERCICIO.recauda, EJERCICIO.gasta];
  const falta = gasta - recauda;
  return (
    <div className="ejercicio">
      <dl>
        <div><dt>Recauda</dt><dd>{recauda}</dd></div>
        <div><dt>Gasta</dt><dd>{gasta}</dd></div>
        <div className={falta > 0 ? 'falta' : undefined}><dt>{falta > 0 ? 'Déficit' : 'Resultado'}</dt><dd>{falta}</dd></div>
      </dl>
      <div className="salidas" role="group" aria-label="Qué hacer con los 10 que faltan">
        {EJERCICIO.salidas.map((x) => <button key={x.id} type="button" aria-pressed={x.id === id} onClick={() => setId(x.id === id ? null : x.id)}>{x.nombre}</button>)}
      </div>
      {s && <p><strong>{s.cubre}</strong> {s.cuesta}</p>}
    </div>
  );
}

/** The teacher of the guided game (D-094, D-096): it darkens the rest, lights what it talks about and waits for it to be done. */
export function Tutorial({ ahora, abrir, salir }: { ahora: Situacion; abrir: (accion: string) => void; salir: () => void }) {
  const [n, setN] = useRecordado('tutorial', 0);
  const leccion = LECCIONES[n];
  const antes = useRef(ahora);
  const tarjeta = useRef<HTMLElement>(null);
  const [lugar, setLugar] = useState<{ caja: Caja | null; pos: ReturnType<typeof ubicar> } | null>(null);
  useEffect(() => { antes.current = ahora; }, [n]);
  useEffect(() => {
    if (cumplida(leccion?.espera, antes.current, ahora)) setN(n + 1);
  });
  useEffect(() => {
    if (leccion?.mira) document.querySelector(leccion.mira)?.scrollIntoView({ block: 'nearest' });
    tarjeta.current?.focus({ preventScroll: true });
  }, [n]);

  // Things move (a paper arrives, a chart loads, the window changes): it is measured again all the time, and drawn only if it changed.
  useLayoutEffect(() => {
    if (!leccion) return;
    const medir = () => {
      const t = tarjeta.current;
      if (!t) return;
      const caja = cajaDe(leccion.mira);
      const nuevo = { caja, pos: ubicar(caja, { ancho: t.offsetWidth, alto: t.offsetHeight }, { ancho: innerWidth, alto: innerHeight }) };
      setLugar((x) => (JSON.stringify(x) === JSON.stringify(nuevo) ? x : nuevo));
    };
    medir();
    const reloj = setInterval(medir, 120);
    return () => clearInterval(reloj);
  }, [n]);

  if (!leccion) return null;
  const ultima = n === LECCIONES.length - 1;
  const { caja, pos } = lugar ?? { caja: null, pos: { lado: 'suelta' as const, x: 0, y: 0, punta: 0 } };
  return (
    <>
      <div className={caja ? `foco${leccion.espera ? ' se-toca' : ''}` : 'foco entero'} style={caja ? { left: caja.x, top: caja.y, width: caja.ancho, height: caja.alto } : undefined} aria-hidden="true" />
      <aside ref={tarjeta} tabIndex={-1} className={`tutorial hacia-${pos.lado}`} aria-label="Introducción" style={{ left: pos.x, top: pos.y, '--punta': `${pos.punta}px` } as React.CSSProperties}>
        <p className="capitulo">{CAPITULOS[leccion.capitulo]}</p>
        <div role="status">
          <h2>{leccion.titulo}</h2>
          {leccion.texto.map((t) => <p key={t}>{t}</p>)}
          {leccion.ejercicio && <Ejercicio />}
          {leccion.consigna && <p className="consigna">{leccion.consigna}</p>}
        </div>
        <div className="avance" role="img" aria-label={`Paso ${n + 1} de ${LECCIONES.length}`}><i style={{ width: `${(100 * (n + 1)) / LECCIONES.length}%` }} /></div>
        <div className="botones">
          {leccion.abre && <button type="button" className="principal" onClick={() => abrir(leccion.abre!.accion)}>{leccion.abre.nombre}</button>}
          {!leccion.espera && <button type="button" className="principal" onClick={() => setN(n + 1)}>{ultima ? 'Seguir esta partida' : 'Seguir'}</button>}
          {ultima && <button type="button" onClick={salir}>Volver al inicio</button>}
          {n > 0 && !ultima && <button type="button" onClick={() => setN(n - 1)}>Atrás</button>}
          {leccion.espera && <button type="button" onClick={() => setN(n + 1)}>Pasar este paso</button>}
          {!ultima && <button type="button" className="suave" onClick={() => setN(LECCIONES.length)}>Salir de la guía</button>}
        </div>
      </aside>
    </>
  );
}
