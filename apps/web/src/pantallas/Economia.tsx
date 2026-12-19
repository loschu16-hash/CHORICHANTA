import { useEffect } from 'react';
import type { Accion } from '@chorichanta/vista';
import type { EstadoJuego, Pedir } from '../juego';
import { useRecordado } from '../recordado';
import type { Destino } from './Gobernar';
import { Barra, Grafico } from './Grafico';
import { Glosario } from './Registro';

interface Props {
  estado: EstadoJuego;
  pedir: Pedir;
  abrir: (d: Destino) => void;
}
export function Botones({ puede, abrir }: { puede: Accion[]; abrir: (d: Destino) => void }) {
  return puede.length > 0 && <div className="botones">{puede.map((x) => <button key={x.accion} type="button" onClick={() => abrir({ accion: x.accion, params: x.params })}>{x.nombre}</button>)}</div>;
}

export function Economia({ estado, pedir, abrir }: Props) {
  const { economia: e, presupuesto: p, cuadros, velocidad } = estado;
  const [parte, setParte] = useRecordado<'economia' | 'presupuesto'>('economia.parte', 'economia');
  const listo = parte === 'economia' ? e : p;
  useEffect(() => {
    if (!listo || velocidad < 2) pedir({ tipo: parte });
  }, [cuadros, velocidad, parte]);
  return (
    <div className="datos">
      <div className="pestanas" role="group" aria-label="Qué mirar">
        <button type="button" aria-pressed={parte === 'economia'} onClick={() => setParte('economia')}>Precios, dólar y trabajo</button>
        <button type="button" aria-pressed={parte === 'presupuesto'} onClick={() => setParte('presupuesto')}>Presupuesto y deuda</button>
      </div>
      {!listo && <p className="vacio">Abriendo las planillas…</p>}
      {parte === 'economia' && e && (
        <>
          <section>
            <h2>Las cuentas en % del PBI</h2>
            <p className="tenue">Resultados y flujos anualizados estimados; deuda como stock. Un resultado negativo significa déficit.</p>
            <ul className="perillas pbi-cuentas">{e.fiscalPBI.map(x => <li key={x.nombre} className={x.deficit ? 'alarma' : ''}><span>{x.nombre}</span><strong>{x.valor} del PBI</strong><small>{x.explica}</small></li>)}</ul>
          </section>
          <Glosario g={estado.glosario} cuales={['primario','financiero','emision','presion','retenciones','cepo','brecha','riesgo','reservas','tasa','fmi','ingresos_brutos']} />
          <section>
            <h2>Lo que manejás vos</h2>
            <ul className="perillas">
              {e.perillas.map((x) => (
                <li key={x.nombre}>
                  <span>{x.nombre}</span><strong>{x.valor}</strong>
                  {x.cambiar && <button type="button" onClick={() => abrir({ accion: x.cambiar!.accion, params: {} })} aria-label={`Cambiar ${x.nombre}`}>Cambiar</button>}
                </li>
              ))}
            </ul>
          </section>
          <div className="graficos">{e.graficos.map((g) => <Grafico key={g.id} g={g} />)}</div>
        </>
      )}
      {parte === 'presupuesto' && p && (
        <>
          <section><h2>Las cuentas en % del PBI</h2><p className="tenue">Resultados y flujos anualizados estimados; deuda como stock. Negativo = déficit.</p><ul className="perillas pbi-cuentas">{p.fiscalPBI.map(x => <li key={x.nombre} className={x.deficit ? 'alarma' : ''}><span>{x.nombre}</span><strong>{x.valor} del PBI</strong></li>)}</ul></section>
          <p>{p.ley}. {p.proyecto}.</p>
          <Botones puede={p.puede} abrir={abrir} />
          <section>
            <h2>En qué se va la plata</h2>
            <p className="tenue">Cuánto se gastó de lo autorizado para el año. La raya marca por dónde va el año: si la barra la pasa, la plata no llega a diciembre.</p>
            <ul>
              {p.partidas.map((x) => (
                <Barra key={x.id} nombre={x.nombre} valor={`${x.pagado} de ${x.credito}`} parte={x.usado} marca={p.transcurrido} clase={x.agotada || x.usado > p.transcurrido + 5 ? 'pasada' : ''}>
                  {x.agotada && <p className="alarma">Se agotó: lo que falta no se paga.</p>}
                  {x.nota && <p className="tenue">{x.nota}</p>}
                  <Botones puede={x.puede} abrir={abrir} />
                </Barra>
              ))}
            </ul>
          </section>
          <div className="graficos">
            {p.graficos.map((g) => <Grafico key={g.id} g={g} />)}
            <section>
              <h2>El último mes</h2>
              {p.ultimoMes.length === 0 ? <p className="vacio">Los primeros números llegan cuando cierre el mes.</p> : <dl className="pares">{p.ultimoMes.map((x) => <div key={x.nombre}><dt>{x.nombre}</dt><dd>{x.valor}</dd></div>)}</dl>}
            </section>
          </div>
          {p.impuestos.length > 0 && (
            <section>
              <h2>De dónde sale</h2>
              <ul>{p.impuestos.map((x) => <Barra key={x.nombre} nombre={x.nombre} valor={`${x.valor} (${x.parte.toLocaleString('es-AR', { maximumFractionDigits: 0 })} %)`} parte={x.parte} />)}</ul>
            </section>
          )}
          <section>
            <h2>La deuda: {p.deuda.total}</h2>
            <dl className="pares">{p.deuda.instrumentos.map((x) => <div key={x.nombre} className={x.atrasada ? 'alarma' : undefined}><dt>{x.nombre}</dt><dd>{x.capital}. {x.atrasada ? 'Con atrasos' : x.paga}</dd></div>)}</dl>
          </section>
        </>
      )}
    </div>
  );
}
