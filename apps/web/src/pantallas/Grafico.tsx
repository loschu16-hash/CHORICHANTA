import { useEffect, useRef, useState } from 'react';
import type { GraficoVista } from '@chorichanta/vista';
import { marcas, masCercano, meses } from './escala';

const ALTO = 180;
const MARGEN = { arriba: 12, derecha: 14, abajo: 22, izquierda: 52 };

const numero = (v: number, unidad: GraficoVista['unidad']) => {
  const t = v.toLocaleString('es-AR', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 1 });
  return unidad === '%' ? `${t} %` : unidad === '$' ? `$ ${t}` : unidad === 'US$ millones' ? `US$ ${t} millones` : unidad ? `${t} ${unidad}` : t;
};

/** One or two lines over time, one axis. The value under the pointer (or the arrow keys) is told above. */
export function Grafico({ g }: { g: GraficoVista }) {
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(340);
  const [dia, setDia] = useState<number | null>(null);
  useEffect(() => {
    const o = new ResizeObserver(([x]) => setAncho(Math.max(220, Math.round(x!.contentRect.width))));
    o.observe(caja.current!);
    return () => o.disconnect();
  }, []);

  const puntos = g.series.flatMap((s) => s.puntos);
  const dias = [...new Set(puntos.map((p) => p.dia))].sort((a, b) => a - b);
  const suficiente = dias.length > 1;
  const valores = puntos.map((p) => p.valor);
  const ejeY = suficiente ? marcas(Math.min(...valores), Math.max(...valores)) : [0, 1];
  const [piso, techo] = [ejeY[0]!, ejeY.at(-1)!];
  const x = (d: number) => MARGEN.izquierda + ((d - dias[0]!) * (ancho - MARGEN.izquierda - MARGEN.derecha)) / (dias.at(-1)! - dias[0]!);
  const y = (v: number) => MARGEN.arriba + ((techo - v) * (ALTO - MARGEN.arriba - MARGEN.abajo)) / (techo - piso);
  const mirado = dia ?? dias.at(-1);
  /** Series are not always published the same day: each one tells its own nearest point. */
  const lectura = g.series.map((s) => (s.puntos.length ? s.puntos[masCercano(s.puntos.map((p) => p.dia), mirado ?? 0)]! : null));

  return (
    <figure className="grafico">
      <figcaption>
        <h3>{g.titulo}</h3>
        <p className="leyendas" aria-live={dia === null ? undefined : 'polite'}>
          {g.series.map((s, i) => <span key={s.nombre} className={`serie${i}`}>{g.series.length > 1 && `${s.nombre}: `}<strong>{lectura[i] ? numero(lectura[i]!.valor, g.unidad) : 'sin datos'}</strong></span>)}
          <small>{[...new Set(lectura.flatMap((l) => l?.etiqueta ?? []))].length > 1 && dia === null ? `Último dato de cada serie: ${g.series.flatMap((s, i) => (lectura[i] ? [`${s.nombre.toLowerCase()}, ${lectura[i]!.etiqueta}`] : [])).join('; ')}` : lectura.find(Boolean) && `${dia === null ? 'Último dato: ' : ''}${lectura.find(Boolean)!.etiqueta}`}</small>
        </p>
      </figcaption>
      <div ref={caja}>
        {!suficiente ? <p className="vacio">{dias.length === 1 ? 'Hay un solo dato: todavía no hay historial suficiente para dibujar una línea.' : 'Todavía no hay datos. Se van sumando a medida que pasa el tiempo.'}</p> : (
          <svg
            width={ancho} height={ALTO} role="img" tabIndex={0}
            aria-label={`${g.titulo}. ${g.series.map((s) => s.puntos.length ? `${s.nombre}: de ${numero(s.puntos[0]!.valor, g.unidad)} (${s.puntos[0]!.etiqueta}) a ${numero(s.puntos.at(-1)!.valor, g.unidad)} (${s.puntos.at(-1)!.etiqueta})` : '').join('. ')}. Con las flechas se recorre.`}
            onPointerMove={(e) => {
              const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
              setDia(dias[masCercano(dias.map(x), px)]!);
            }}
            onPointerLeave={() => setDia(null)}
            onBlur={() => setDia(null)}
            onKeyDown={(e) => {
              const paso = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
              if (!paso) return;
              e.preventDefault();
              setDia(dias[Math.min(dias.length - 1, Math.max(0, dias.indexOf(mirado!) + paso))]!);
            }}
          >
            {ejeY.map((v) => (
              <g key={v}>
                <line x1={MARGEN.izquierda} x2={ancho - MARGEN.derecha} y1={y(v)} y2={y(v)} className={v === 0 ? 'cero' : 'guia'} />
                <text x={MARGEN.izquierda - 7} y={y(v) + 4} className="marca derecha">{v.toLocaleString('es-AR', { maximumFractionDigits: 2 })}</text>
              </g>
            ))}
            {meses(dias[0]!, dias.at(-1)!, Math.floor(ancho / 62)).map((m) => <text key={m.dia} x={x(m.dia)} y={ALTO - 5} className="marca">{m.texto}</text>)}
            {dia !== null && <line x1={x(dia)} x2={x(dia)} y1={MARGEN.arriba} y2={ALTO - MARGEN.abajo} className="cruz" />}
            {g.series.map((s, i) => s.puntos.length > 0 && (
              <g key={s.nombre} className={`serie${i}`}>
                <polyline points={s.puntos.map((p) => `${x(p.dia).toFixed(1)},${y(p.valor).toFixed(1)}`).join(' ')} />
                <circle cx={x(lectura[i]!.dia)} cy={y(lectura[i]!.valor)} r="4" />
              </g>
            ))}
          </svg>
        )}
      </div>
      <p className="tenue">{g.nota.replace(/\.$/, '')}.</p>
      {!!g.causas?.length && <details className="causas"><summary>Por qué se movió</summary><ul>{g.causas.map((c) => <li key={c}>{c}</li>)}</ul></details>}
      {suficiente && (
        <details>
          <summary>Ver los números</summary>
          <div className="larga">
            <table className="bloques">
              <thead><tr><th scope="col">Período</th>{g.series.map((s) => <th key={s.nombre} scope="col" className="n">{s.nombre}</th>)}</tr></thead>
              <tbody>
                {[...new Set(puntos.slice().sort((a, b) => b.dia - a.dia).map((p) => p.etiqueta))].map((t) => (
                  <tr key={t}><td>{t}</td>{g.series.map((s) => { const p = s.puntos.find((q) => q.etiqueta === t); return <td key={s.nombre} className="n">{p ? numero(p.valor, g.unidad) : '—'}</td>; })}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </figure>
  );
}

/** A magnitude out of a whole, with its name and its value written: the bar only helps to compare. */
export function Barra({ nombre, valor, parte, clase, marca, children }: { nombre: React.ReactNode; valor: string; parte: number; clase?: string; marca?: number; children?: React.ReactNode }) {
  return (
    <li className={`barra ${clase ?? ''}`}>
      <div><span>{nombre}</span><strong>{valor}</strong></div>
      <div className="riel" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, parte))}%` }} />{marca !== undefined && <b style={{ left: `${Math.min(100, marca)}%` }} />}</div>
      {children}
    </li>
  );
}
