import type { PerfilVista } from '@chorichanta/vista';

const lugar = (v: number) => `${50 + v / 2}%`;

/** Five axes: where the player says they stand, where their party is, and where what they do has taken them (13B). */
export function Perfil({ p }: { p: PerfilVista }) {
  const contra = p.ejes.filter((e) => e.contradiccion);
  return (
    <section className="perfil">
      <h2>Tu rumbo</h2>
      <p className="tenue">{p.hayDatos ? 'Lo que decís, lo que piensa tu partido y hacia dónde te llevan tus medidas.' : 'Todavía no hiciste lo suficiente para que se note hacia dónde vas. Por ahora, lo que decís y lo que piensa tu partido.'}</p>
      {contra.length > 0 && <p className="alerta">Tus medidas contradicen lo que decís sobre {contra.map((e) => `«${e.declarada < 0 ? e.izquierda : e.derecha}»`).join(' y ')}. Los que comparten esas ideas, empezando por tu partido, lo están notando.</p>}
      <ul>
        {p.ejes.map((e) => (
          <li key={e.eje} className={e.contradiccion ? 'choca' : undefined}>
            <span>{e.izquierda}</span>
            <div className="eje" role="img" aria-label={`${e.izquierda} o ${e.derecha}: decís ${e.declarada}${e.partido === null ? '' : `, tu partido ${e.partido}`}${e.efectiva === null ? '' : `, hacés ${e.efectiva}`}, de −100 a 100`}>
              {e.partido !== null && <i className="partido" style={{ left: lugar(e.partido) }} title="Tu partido" />}
              <i className="dice" style={{ left: lugar(e.declarada) }} title="Lo que decís" />
              {e.efectiva !== null && <i className="hace" style={{ left: lugar(e.efectiva) }} title="Lo que hacés" />}
            </div>
            <span>{e.derecha}</span>
          </li>
        ))}
      </ul>
      <p className="leyendas"><span className="dice">Lo que decís</span><span className="hace">Lo que hacés</span><span className="partido">Tu partido</span></p>
      <h3>Tu palabra</h3>
      <p className="tenue">Credibilidad: {p.credibilidad} sobre 100. Sale de lo que cumpliste y de lo que no; cada promesa rota hace que la próxima valga menos.</p>
      {p.compromisos.length > 0
        ? <ul className="lista">{p.compromisos.map((c) => <li key={c.id}>{c.objetivo}{c.con !== 'la gente' && ` (con ${c.con})`}<span className={c.dias < 15 ? 'alerta' : 'tenue'}>vence el {c.vence}{c.renegociado ? ', ya renegociado' : ''}</span></li>)}</ul>
        : <p className="tenue">No tenés compromisos abiertos.</p>}
      {p.medidas.length > 0 && <details><summary>Lo que movió tu rumbo</summary><ul className="lista">{p.medidas.map((m, i) => <li key={i}>{m.titulo}<span className="tenue">{m.dia}</span></li>)}</ul></details>}
    </section>
  );
}
