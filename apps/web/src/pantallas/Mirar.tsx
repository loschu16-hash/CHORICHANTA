/** The sections that are mostly read: the press, the courts and the world; and the balance of a presidency. */
import { useEffect } from 'react';
import type { BalanceVista, JusticiaVista } from '@chorichanta/vista';
import type { EstadoJuego, Pedir } from '../juego';
import { useRecordado } from '../recordado';
import { Botones } from './Economia';
import type { Destino } from './Gobernar';
import { Barra } from './Grafico';
import { fondo, LOGOS } from './escenas';
import { Retrato } from './Retrato';

interface Props {
  estado: EstadoJuego;
  pedir: Pedir;
  abrir: (d: Destino) => void;
}
type Tema = 'diario' | 'justicia' | 'mundo';
/** Asks for a section when it opens and while the clock runs slowly enough to read it. */
function usePedido(tema: Tema, { estado, pedir }: Props) {
  useEffect(() => {
    if (!estado[tema] || estado.velocidad < 2) pedir({ tipo: tema });
  }, [estado.cuadros, estado.velocidad]);
}

export function Diario(props: Props) {
  usePedido('diario', props);
  const d = props.estado.diario;
  const [elegido, setElegido] = useRecordado('diario.medio', 'la_tribuna');
  if (!d) return <p className="vacio">Esperando la primera edición…</p>;
  const m = d.medios.find((x) => x.id === elegido) ?? d.medios[0]!;
  const [tapa, ...resto] = m.noticias;
  return (
    <div className="datos">
      <div className="pestanas" role="group" aria-label="Medio">{d.medios.map((x) => <button key={x.id} type="button" aria-pressed={x.id === m.id} onClick={() => setElegido(x.id)}>{x.nombre}</button>)}</div>
      <article className="tapa">
        <header>
          {LOGOS[m.id] && <img className="emblema" src={LOGOS[m.id]} alt="" />}
          <h2>{m.nombre}</h2>
          <p>{m.descripcion}</p>
          <p className="tenue">{m.formato}. {m.tono}. Credibilidad: {m.credibilidad} de 100. Recibe el {m.pauta} de la pauta oficial.</p>
        </header>
        {!tapa ? <p className="vacio">Todavía no publicó nada.</p> : <p className="principal-nota"><q>{tapa.titular}</q><span>{tapa.dia}</span></p>}
        <ul className="titulares">{resto.map((n, i) => <li key={`${n.dia}${i}`} className={n.enfoque}><q>{n.titular}</q><span>{n.dia}</span></li>)}</ul>
      </article>
      <section>
        <h2>Tu voz</h2>
        <Botones puede={d.puede} abrir={props.abrir} />
        {d.promesas.length > 0 && <ul className="lista">{d.promesas.map((p, i) => <li key={i}><strong>{p.quien}</strong> prometió {p.que}. Se mide el {p.vence}.</li>)}</ul>}
      </section>
      <section>
        <h2>Lo que andan diciendo</h2>
        {d.frases.length === 0 && <p className="vacio">Nadie dijo nada memorable todavía.</p>}
        <ul className="gente">{d.frases.map((f, i) => <li key={i}><Retrato id={f.quien.id} nombre={f.quien.nombre} /><div><q>{f.texto}</q><span className="tenue">{f.quien.nombre}, {f.dia}</span></div></li>)}</ul>
      </section>
    </div>
  );
}

/** Works, complaints and who cannot hold office: what each stage means is written next to it. */
function Expedientes({ j }: { j: JusticiaVista }) {
  return (
    <>
      <section>
        <h2>Obras y denuncias</h2>
        {j.expedientes.length === 0 && <p className="vacio">No hay expedientes por obras públicas.</p>}
        <ul className="lista expedientes">
          {j.expedientes.map((e) => (
            <li key={e.id} className={e.abierta ? undefined : 'cerrada'}>
              <strong>{e.titulo}: {e.etapa.toLowerCase()}</strong><span className="tenue">{e.explica}</span>
              <details><summary>Cómo llegó hasta acá</summary><ol>{e.pasos.map((p, i) => <li key={i}>{p.dia}. {p.texto}</li>)}</ol></details>
            </li>
          ))}
        </ul>
      </section>
      {j.inhabilitados.length > 0 && <section>
        <h2>Quiénes no pueden ocupar cargos</h2>
        <ul className="gente">{j.inhabilitados.map((x) => <li key={x.id}><Retrato id={x.id} nombre={x.nombre} /><div><strong>{x.nombre}</strong><span className="tenue">{x.hasta}</span></div></li>)}</ul>
      </section>}
    </>
  );
}

export function Justicia(props: Props) {
  usePedido('justicia', props);
  const j = props.estado.justicia;
  const j = props.estado.justicia;
  if(props.estado.resumen?.corteHistorica===false)return <div className="datos">{j && <Expedientes j={j} />}<section className='regimen-aviso'><h2>Justicia de la época</h2><p>La Corte Suprema de Justicia nacional aún no funciona. Los tribunales provinciales y, durante la Confederación, los órganos provisorios no equivalen a las instituciones federales actuales.</p></section></div>;
  if (!j) return <p className="vacio">Buscando los expedientes…</p>;
  return (
    <div className="datos">
      <section>
        <h2>La Corte Suprema</h2>
        <p>Son {j.corte.miembros} lugares{j.corte.vacantes > 0 ? `, con ${j.corte.vacantes} sin cubrir` : ''}. Decide con {j.corte.mayoria} votos iguales.</p>
        <ul className="gente">{j.corte.jueces.map((x) => <li key={x.id}><Retrato id={x.id} nombre={x.nombre} /><div><strong>{x.nombre}</strong>{x.preside && <span>Preside</span>}<span className="tenue">{x.enComision ? 'En comisión, ' : ''}hasta el {x.hasta}</span></div></li>)}</ul>
        <Botones puede={j.puede} abrir={props.abrir} />
        <p className="tenue">De los demás juzgados federales, el {j.vacancia} no tiene juez.</p>
      </section>
      <section>
        <h2>Funcionarios y políticos investigados</h2>
        {j.penales.length === 0 && <p className="vacio">Nadie tiene causas abiertas. Todavía.</p>}
        <ul className="gente">{j.penales.map((c) => <li key={c.id} className={c.abierta ? undefined : 'cerrada'}><Retrato id={c.imputado.id} nombre={c.imputado.nombre} /><div><strong>{c.imputado.nombre}</strong><span>{c.delito}</span><span className="tenue">{c.situacion}</span><Botones puede={c.puede} abrir={props.abrir} /></div></li>)}</ul>
      </section>
      <Expedientes j={j} />
      <section>
        <h2>Juicios contra el Estado</h2>
        {j.causas.length === 0 && <p className="vacio">Nadie demandó al Estado.</p>}
        <ul className="lista">{j.causas.map((c) => <li key={c.id} className={c.abierta ? undefined : 'cerrada'}><strong>{c.titulo}</strong><span className="tenue">{c.situacion}.</span></li>)}</ul>
      </section>
      <section>
        <h2>Los últimos decretos</h2>
        {j.normas.length === 0 && <p className="vacio">Todavía no se firmó ninguno.</p>}
        <ul className="lista">{j.normas.map((n) => <li key={n.id} className={n.rige ? undefined : 'cerrada'}><strong>{n.titulo}</strong>, {n.dia}. {n.resumen}.<span className="tenue">{n.situacion}.</span></li>)}</ul>
      </section>
    </div>
  );
}

export function Mundo(props: Props) {
  usePedido('mundo', props);
  const m = props.estado.mundo;
  if (!m) return <p className="vacio">Llamando a la Cancillería…</p>;
  const paises = (esPais: boolean) => (
    <ul className="paises">
      {m.paises.filter((p) => p.esPais === esPais).map((p) => (
        <li key={p.id}>
          <h3>{p.nombre}</h3>
          <p>{p.gobierna}</p>
          {/* The middle of the bar is an indifferent relation: −100 to 100. */}
          <ul><Barra nombre={`Relación: ${p.trato.toLowerCase()}`} valor="" parte={(p.relacion + 100) / 2} marca={50} clase={p.relacion < -15 ? 'pasada' : ''} /></ul>
          {p.embajada && <p className="tenue">Embajada: {p.embajada}</p>}
          {p.novedades.map((n) => <p key={n} className="pausa">{n}</p>)}
          <Botones puede={p.puede} abrir={props.abrir} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="datos">
      <section>
        <h2>Los mercados del mundo</h2>
        <p>Clima financiero: <strong>{m.clima}</strong>. Tasa en dólares: <strong>{m.tasa}</strong>.</p>
        {m.crisis.map((c) => <p key={c} className="pausa">{c}</p>)}
        <dl className="pares">{m.mercados.map((x) => <div key={x.nombre}><dt>{x.nombre}</dt><dd>{x.valor === 100 ? 'Igual que cuando asumiste' : `${Math.abs(x.valor - 100)} % más ${x.valor > 100 ? 'caro' : 'barato'} que cuando asumiste`}</dd></div>)}</dl>
      </section>
      <section>
        <h2>Los países</h2>
        <p>{m.permiso}.</p>
        <Botones puede={m.puede} abrir={props.abrir} />
        {paises(true)}
      </section>
      <section><h2>Los organismos</h2>{paises(false)}</section>
      <section>
        <h2>Los tratados</h2>
        <ul className="lista">{m.tratados.map((t) => <li key={t.id}><strong>{t.nombre}</strong><span className="tenue">{t.situacion}.</span><Botones puede={t.puede} abrir={props.abrir} /></li>)}</ul>
      </section>
    </div>
  );
}

export function Balance({ b }: { b: BalanceVista }) {
  return (
    <article className="ficha final">
      <div className="cuadro" style={fondo('derrota')} role="img" aria-label="Un salón de campaña vacío, con los globos en el piso." />
      <h2>Tu gobierno terminó</h2>
      <p>Ahora gobierna {b.presidente}. Esto es lo que recibiste y lo que dejaste.</p>
      <table className="bloques">
        <thead><tr><th scope="col">El país</th><th scope="col" className="n">Cuando asumiste</th><th scope="col" className="n">Hoy</th><th scope="col">Quedó</th></tr></thead>
        <tbody>{b.cambios.map((c) => <tr key={c.nombre}><td>{c.nombre}</td><td className="n">{c.antes}</td><td className="n">{c.despues}</td><td>{c.mejor === null ? '—' : c.mejor ? 'Mejor' : 'Peor'}</td></tr>)}</tbody>
      </table>
      <ul>{b.obra.map((o) => <li key={o}>{o}.</li>)}</ul>
      <p className="tenue">Podés seguir mirando cómo sigue la historia, o salir y empezar otra.</p>
    </article>
  );
}
