import { useEffect } from 'react';
import type { EstadoJuego, Pedir } from '../juego';
import type { Destino } from './Gobernar';
import { Retrato } from './Retrato';

export function Gabinete({ estado, puedeCambiar, pedir, abrir }: { estado: EstadoJuego; puedeCambiar: boolean; pedir: Pedir; abrir: (d: Destino) => void }) {
  const { gabinete, cuadros } = estado;
  useEffect(() => pedir({ tipo: 'gabinete' }), [cuadros]);
  if (!gabinete) return <p className="vacio">Buscando las fichas…</p>;
  return (
    <ul className="gabinete">
      {gabinete.map(({ cargo, nombreCargo, persona: p }) => (
        <li key={cargo}>
          <Retrato id={p?.id ?? ''} nombre={p?.nombre ?? '?'} />
          <div>
            <h3>{nombreCargo}</h3>
            {p ? (
              <>
                <p><strong>{p.nombre}</strong>, {p.id.startsWith('hist_min_') ? 'recreación histórica.' : p.edad + ' años. ' + p.partido + '.'}</p>
                <p><strong>{p.perfil}.</strong> {p.descripcion}</p>
                <p className="tenue">{p.trato}.</p>
              </>
            ) : <p>Vacante: los decretos que necesitan esta firma no tienen efecto.</p>}
          </div>
          {puedeCambiar && (
            <div className="botones">
              <button type="button" onClick={() => abrir({ accion: 'ejecutivo.ofrecer_cargo', params: { cargo } })}>{p ? 'Ofrecer el cargo a otro' : 'Ofrecer el cargo'}</button>
              {p && <button type="button" onClick={() => abrir({ accion: 'ejecutivo.remover_cargo', params: { cargo } })}>Echar</button>}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
