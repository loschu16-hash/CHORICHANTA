import type { Resumen } from '@chorichanta/vista';
import type { Destino } from './Gobernar';
import { Icono } from './Icono';

export function Consejo({ resumen, abrir, ir }: { resumen: Resumen; abrir: (d: Destino) => void; ir: (m: 'gabinete' | 'economia' | 'provincias' | 'mundo' | 'justicia') => void }) {
  const c = resumen.consejo;
  if (!c) return null;
  const completados = c.pasos.filter(p => p.dia).length;
  return <div className="consejo-regimen">
    <section className="regimen-aviso">
      <h2>{resumen.historico?.regimen ?? 'Gobierno de facto'}</h2>
      <p>El Congreso y las elecciones nacionales están suspendidos. El gabinete administra el país, pero la ruptura institucional no constituye un mandato democrático.</p>
      <div className="consejo-estado"><span>Reapertura institucional prevista <strong>{c.retorno}</strong></span><span>Resoluciones registradas <strong>{completados} de {c.pasos.length}</strong></span></div>
      <progress value={completados} max={c.pasos.length} aria-label="Avance de la transición" />
    </section>
    <section><h2>Resoluciones y transición institucional</h2>
      <p>Las consultas requieren tiempo. Podés adelantar la reapertura democrática sin borrar las responsabilidades del régimen.</p>
      <div className="consejo-pasos">{c.pasos.map(p => <article key={p.id}>
        <div><small>{p.dia ? 'Registrada el ' + p.dia : p.disponible ? 'Disponible ahora' : p.espera ? 'Consulta en curso · ' + p.espera + ' días' : 'Pendiente de la etapa anterior'}</small><h3>{p.nombre}</h3><p>{p.descripcion}</p>{p.motivo && <p><strong>Fundamentación:</strong> {p.motivo}</p>}</div>
        <button type="button" className="principal" disabled={!p.disponible} onClick={() => abrir({ accion: 'modos.' + p.id, params: {} })}>{p.dia ? 'Registrada' : 'Examinar resolución'}</button>
      </article>)}</div>
    </section>
    <section><h2>Administración del Estado</h2><div className="consejo-areas">
      <button type="button" onClick={()=>abrir({accion:'presupuesto.desafectar',params:{}})}>Reducir créditos y preservar el Tesoro</button>
      <button type="button" onClick={()=>abrir({accion:'presupuesto.plan_de_facto',params:{}})}>Plan administrativo de presupuesto</button>
    </div><div className="consejo-areas">
      {([['gabinete','Gabinete y funcionarios'], ['economia','Economía y presupuesto'], ['provincias','Autoridades provinciales'], ['mundo','Relaciones diplomáticas'], ['justicia','Justicia y responsabilidades']] as const).map(([id,nombre]) => <button type="button" key={id} onClick={() => ir(id)}><Icono id={id}/>{nombre}</button>)}
    </div></section>
  </div>;
}
