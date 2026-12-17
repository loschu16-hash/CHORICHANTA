import { useEffect } from 'react';
import type { EstadoJuego, Pedir } from '../juego';
import { Botones } from './Economia';
import type { Destino } from './Gobernar';
import { Barra, Grafico } from './Grafico';
import { Retrato } from './Retrato';

const animo = (m: number) => (m > 70 ? 'Al borde del estallido' : m > 50 ? 'Muy enojados' : m > 30 ? 'Molestos' : 'Tranquilos');

export function Sociedad({ estado, pedir, abrir }: { estado: EstadoJuego; pedir: Pedir; abrir: (d: Destino) => void }) {
  const { sociedad: s, cuadros, velocidad } = estado;
  useEffect(() => {
    if (!s || velocidad < 2) pedir({ tipo: 'sociedad' });
  }, [cuadros, velocidad]);
  if (!s) return <p className="vacio">Saliendo a la calle…</p>;
  return (
    <div className="datos">
      <section>
        <h2>La calle</h2>
        <p>Paz social: <strong>{Math.round(s.pazSocial)} de 100</strong>.</p>
        <ul className="grupos">
          {s.grupos.map((g) => (
            <li key={g.id} className={g.medida ? 'en-conflicto' : undefined}>
              <Retrato id={g.dirigente?.id ?? ''} nombre={g.dirigente?.nombre ?? '?'} />
              <div>
                <h3>{g.nombre}</h3>
                <p>{g.dirigente && <strong>{g.dirigente.nombre}. </strong>}{g.descripcion}</p>
                {g.medida && <p className="pausa">{g.medida}</p>}
                <ul><Barra nombre={`Malestar: ${animo(g.malestar).toLowerCase()}`} valor={`${g.malestar} de 100`} parte={g.malestar} clase={g.malestar > 50 ? 'pasada' : ''} /></ul>
                <p className="tenue">{g.pide}.{g.tregua && ` ${g.tregua}.`}</p>
                <Botones puede={g.puede} abrir={abrir} />
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Qué piensa la gente</h2>
        <p>{s.encuesta}.</p>
        <Botones puede={s.puede} abrir={abrir} />
      </section>
      <div className="graficos">
        {s.graficos.map((g) => <Grafico key={g.id} g={g} />)}
        {s.estratos.length > 0 && (
          <section>
            <h3>Quiénes te aprueban</h3>
            <ul>{s.estratos.map((x) => <Barra key={x.nombre} nombre={x.nombre} valor={`${x.aprobacion.toLocaleString('es-AR')} %`} parte={x.aprobacion} marca={50} />)}</ul>
          </section>
        )}
        {s.intencion.length > 0 && (
          <section>
            <h3>A quién votarían</h3>
            <ul>{s.intencion.map((x) => <Barra key={x.partido} nombre={x.nombre} valor={`${x.porcentaje.toLocaleString('es-AR')} %`} parte={x.porcentaje} clase={`de-partido p-${x.partido}`} />)}</ul>
          </section>
        )}
      </div>
    </div>
  );
}
