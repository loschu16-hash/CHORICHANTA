import type { Dato, Resumen } from '@chorichanta/vista';

const ANCHO = 120;
const ALTO = 28;

function Evolucion({ serie, nombre }: { serie: NonNullable<Dato['serie']>; nombre: string }) {
  const valores = serie.map((p) => p.valor);
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const x = (i: number) => 3 + (i * (ANCHO - 6)) / (serie.length - 1);
  const y = (v: number) => (max === min ? ALTO / 2 : ALTO - 4 - ((v - min) * (ALTO - 8)) / (max - min));
  const f = (v: number) => v.toLocaleString('es-AR', { maximumFractionDigits: 1 });
  const primero = serie[0]!;
  const ultimo = serie.at(-1)!;
  return (
    <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} role="img" aria-label={`${nombre}: de ${f(primero.valor)} (${primero.etiqueta}) a ${f(ultimo.valor)} (${ultimo.etiqueta}). Mínimo ${f(min)}, máximo ${f(max)}.`}>
      {min < 0 && max > 0 && <line x1="0" x2={ANCHO} y1={y(0)} y2={y(0)} className="cero" />}
      <polyline points={serie.map((p, i) => `${x(i)},${y(p.valor)}`).join(' ')} />
      <circle cx={x(serie.length - 1)} cy={y(ultimo.valor)} r="2.5" />
      {serie.map((p, i) => (
        <rect key={i} x={x(i) - (ANCHO - 6) / (serie.length - 1) / 2} y="0" width={(ANCHO - 6) / (serie.length - 1)} height={ALTO}>
          <title>{`${p.etiqueta}: ${f(p.valor)} %`}</title>
        </rect>
      ))}
    </svg>
  );
}

export function Indicadores({ grupos }: { grupos: Resumen['grupos'] }) {
  return (
    <section className="indicadores">
      {grupos.map((g) => (
        <section key={g.nombre}>
          <h2>{g.nombre}</h2>
          <dl>
            {g.datos.map((d) => (
              <div key={d.id} data-numero={d.id} className={d.alarma ? 'alarma' : undefined}>
                <dt>{d.nombre}</dt>
                <dd>
                  <strong>{d.valor}</strong>
                  {d.serie && d.serie.length > 2 && <Evolucion serie={d.serie} nombre={d.nombre} />}
                  {d.nota && <span>{d.nota}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </section>
  );
}
