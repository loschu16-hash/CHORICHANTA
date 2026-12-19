/** The reserved reports on the desk: what somebody says, how sure they are, and the way to check it (D-122). */
import { useEffect } from 'react';
import type { EstadoJuego, Pedir } from '../juego';
import type { Destino } from './Gobernar';
import './informes.css';

const SELLO = { confirmado: 'Confirmado', indicio: 'Indicio', rumor: 'Rumor', especulacion: 'Especulación' } as const;
const DONDE: Record<string, string> = { gabinete: 'el Gabinete', provincias: 'Provincias', sociedad: 'Sociedad', economia: 'Economía', congreso: 'el Congreso' };

export function Informes({ estado, pedir, abrir, ir }: { estado: EstadoJuego; pedir: Pedir; abrir: (d: Destino) => void; ir: (seccion: string) => void }) {
  const dia = estado.resumen?.dia;
  useEffect(() => { pedir({ tipo: 'informes' }); }, [dia, estado.hechas]);
  const lista = estado.informes;
  if (lista.length === 0) return null;
  const ficha = (i: (typeof lista)[number]) => (
    <li key={i.id} className={i.confianza}>
      <span className="informe-sello" title={i.nivel}>{SELLO[i.confianza]}</span>
      <div>
        <strong>{i.titulo}</strong>
        <p>{i.texto}</p>
        <small>{i.fecha} · {i.fuente} · {i.situacion}</small>
        <div className="botones">
          {i.verificar && <button type="button" onClick={() => abrir({ accion: i.verificar!.accion, params: i.verificar!.params ?? {} })}>{i.verificar.nombre}</button>}
          {DONDE[i.ver] && <button type="button" onClick={() => ir(i.ver)}>Mirar {DONDE[i.ver]}</button>}
        </div>
      </div>
    </li>
  );
  return (
    <section className="informes-reservados">
      <h2>Informes reservados</h2>
      <p className="tenue">Pueden estar equivocados. Verificalos antes de echar a alguien por lo que dicen.</p>
      <ul>{lista.slice(0, 3).map(ficha)}</ul>
      {lista.length > 3 && <details><summary>Informes anteriores ({lista.length - 3})</summary><ul>{lista.slice(3).map(ficha)}</ul></details>}
    </section>
  );
}
