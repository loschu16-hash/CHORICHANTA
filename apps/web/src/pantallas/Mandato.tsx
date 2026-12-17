import type { Resumen } from '@chorichanta/vista';

const DIA = 86_400_000;
const enero = (anio: number) => Date.UTC(anio, 0, 1) / DIA;

/** The whole term as a ruler: one mark per month, the elections ahead, and how much is gone. */
export function Mandato({ mandato: m, dia }: { mandato: Resumen['mandato']; dia: number }) {
  const lugar = (d: number) => Math.min(100, Math.max(0, (100 * (d - m.desde)) / (m.hasta - m.desde)));
  const faltan = Math.max(0, m.hasta - dia);
  const meses = Array.from({ length: 47 }, (_, i) => lugar(Date.UTC(m.anios[0]!, 12 + i, 1) / DIA));
  return (
    <div className="mandato" role="img" aria-label={`Mandato ${m.anios[0]} a ${m.anios[4]}: faltan ${faltan} días. ${m.hitos.map((h) => `${h.nombre}${h.dia > dia ? ` en ${h.dia - dia} días` : ', ya fue'}`).join('. ')}.`}>
      <div className="leyenda">
        {m.hitos.slice(0, 2).map((h) => <span key={h.dia} className={lugar(h.dia) > 90 ? 'final' : undefined} style={{ left: `${lugar(h.dia)}%` }}>{h.nombre}</span>)}
      </div>
      <div className="regla">
        <div className="gastado" style={{ width: `${lugar(dia)}%` }} />
        {meses.map((x, i) => <i key={i} className={i % 12 === 0 ? 'anio' : undefined} style={{ left: `${x}%` }} />)}
        {m.hitos.map((h) => <b key={h.dia} title={h.nombre} style={{ left: `${lugar(h.dia)}%` }} />)}
        <em style={{ left: `${lugar(dia)}%` }} />
      </div>
      <div className="leyenda">
        {m.anios.slice(1).map((a) => <span key={a} style={{ left: `${lugar(enero(a))}%` }}>{a}</span>)}
      </div>
    </div>
  );
}
