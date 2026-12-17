import type { Dato, Resumen } from '@chorichanta/vista';
import { hayIcono, Icono } from './Icono';

const PRESIDENTE = ['aprobacion', 'gobernabilidad', 'ipc', 'oficial', 'reservas', 'riesgo'];
const OTROS = ['gestion', 'caja', 'conocido', 'trato', 'aprobacion', 'ipc', 'oficial'];
const CORTO: Record<string, string> = {
  aprobacion: 'Aprobación', gobernabilidad: 'Gobernabilidad', ipc: 'Inflación del mes', oficial: 'Dólar', reservas: 'Reservas', riesgo: 'Riesgo país', gestion: 'Tu gestión', caja: 'Tu caja', conocido: 'Te conocen', trato: 'El presidente te ve',
};

/** Whether the last figure went up or down from the one before. */
export function tendencia(serie: Dato['serie']): -1 | 0 | 1 {
  const [a, b] = serie?.slice(-2) ?? [];
  return a && b && Math.abs(b.valor - a.valor) > 0.05 ? (b.valor > a.valor ? 1 : -1) : 0;
}

/** The handful of figures that are always looked at. Touching one opens them all. */
export function Tira({ resumen, abrir }: { resumen: Resumen; abrir: () => void }) {
  const datos = new Map(resumen.grupos.flatMap((g) => g.datos).map((d) => [d.id, d]));
  const orden = (resumen.jugador.gobierna ? PRESIDENTE : OTROS).flatMap((id) => datos.get(id) ?? []).slice(0, 6);
  return (
    <div className="tira">
      {orden.map((d) => {
        const t = tendencia(d.serie);
        return (
          <button key={d.id} type="button" data-dato={d.id} className={d.alarma ? 'alarma' : undefined} title={d.nota} onClick={abrir}>
            {hayIcono(d.id) && <Icono id={d.id} />}
            <span>{CORTO[d.id] ?? d.nombre}</span>
            <strong>{d.valor.replace(' mil millones', ' mil M')}{t !== 0 && <i className={t > 0 ? 'sube' : 'baja'}><span className="oculto">{t > 0 ? ', sube' : ', baja'}</span></i>}</strong>
          </button>
        );
      })}
    </div>
  );
}
