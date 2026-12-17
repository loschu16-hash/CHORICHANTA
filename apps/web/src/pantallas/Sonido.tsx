import { useState } from 'react';
import { cambiarVolumenes, verVolumenes, type Volumenes } from '../sonido';

const CUALES: { id: keyof Volumenes; nombre: string }[] = [{ id: 'musica', nombre: 'Música' }, { id: 'efectos', nombre: 'Clicks' }];

/** How loud: one slider each, and zero is off. */
export function Sonido() {
  const [v, setV] = useState(verVolumenes);
  return (
    <details className="sonido">
      <summary>Sonido</summary>
      <div>
        {CUALES.map(({ id, nombre }) => (
          <label key={id}>
            {nombre}
            <input type="range" min={0} max={100} step={5} value={v[id]} onChange={(e) => { cambiarVolumenes({ [id]: Number(e.target.value) }); setV(verVolumenes()); }} />
            <output>{v[id] === 0 ? 'Apagado' : `${v[id]} %`}</output>
          </label>
        ))}
      </div>
    </details>
  );
}
