import { useEffect } from 'react';
import type { EstadoJuego, Pedir } from '../juego';
import { Botones } from './Economia';
import type { Destino } from './Gobernar';
import { Barra, Grafico } from './Grafico';
import { Retrato } from './Retrato';
import './poblacion.css';

const animo = (m: number) => (m > 70 ? 'Al borde del estallido' : m > 50 ? 'Muy enojados' : m > 30 ? 'Molestos' : 'Tranquilos');

export function Sociedad({ estado, pedir, abrir }: { estado: EstadoJuego; pedir: Pedir; abrir: (d: Destino) => void }) {
  const { sociedad: s, cuadros, velocidad } = estado;
  useEffect(() => {
    if (!s || velocidad < 2) pedir({ tipo: 'sociedad' });
  }, [cuadros, velocidad]);
  const poblacion=estado.resumen?.poblacion??s?.poblacion;
  if (!s) return <p className="vacio">Saliendo a la calle…</p>;
  return (
    <div className="datos">
      {poblacion && <section className="poblacion-panel">
        <header className="poblacion-cabecera"><div><h2>Cómo vive la población</h2><p>Estimación del modelo · {poblacion.fecha}</p></div><div className="poblacion-total"><small>Población de referencia</small><strong>{poblacion.total.toLocaleString('es-AR')}</strong><small>personas</small></div></header>
        <div className="poblacion-barra" aria-label="Distribución socioeconómica">{poblacion.grupos.map(g=><span key={g.id} className={'pob-'+g.id} style={{width:g.porcentaje+'%'}} title={g.nombre+': '+g.porcentaje.toFixed(1)+' %'}/>)}</div>
        <div className="poblacion-grupos">{poblacion.grupos.map(g=><article key={g.id} className={'pob-'+g.id}><div><span className="poblacion-punto"/><h3>{g.nombre}</h3></div><strong>{g.personas.toLocaleString('es-AR')}</strong><p>{g.porcentaje.toLocaleString('es-AR',{maximumFractionDigits:1,minimumFractionDigits:1})} %</p></article>)}</div>
        <details><summary>Ver cómo se componen los ingresos medios</summary><ul>{poblacion.detalleMedios.map(g=><li key={g.nombre}>{g.nombre}: <strong>{g.personas.toLocaleString('es-AR')}</strong> ({g.porcentaje.toLocaleString('es-AR',{maximumFractionDigits:1})} %)</li>)}</ul></details>
        <p className="poblacion-nota">Actualizado con cada avance del juego, no es una publicación del INDEC. La pobreza no indigente excluye la indigencia. Los ingresos altos son una categoría aproximada del escenario, no una definición oficial de clase social. {poblacion.referenciaHistorica?'En escenarios históricos se usa población moderna de referencia; no es un censo de esa época.':'La población total de referencia permanece fija; cambia su distribución.'}</p>
      </section>}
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
