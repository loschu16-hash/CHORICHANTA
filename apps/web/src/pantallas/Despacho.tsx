import { useEffect, useState } from 'react';
import type { Hecho, Resumen } from '@chorichanta/vista';
import { AREAS } from '@chorichanta/vista/areas';
import type { EstadoJuego, Pedir } from '../juego';
import type { Velocidad } from '../motor/protocolo';
import { Expediente } from './Expediente';
import { Indicadores } from './Indicadores';
import { Mandato } from './Mandato';

const MARCHAS: { v: Velocidad; nombre: string; ayuda: string }[] = [
  { v: 0, nombre: 'Pausa', ayuda: 'Barra espaciadora' },
  { v: 1, nombre: 'Normal', ayuda: 'Un día por segundo. Tecla 1' },
  { v: 2, nombre: 'Rápido', ayuda: 'Cuatro días por segundo. Tecla 2' },
  { v: 3, nombre: 'Muy rápido', ayuda: 'Quince días por segundo. Tecla 3' },
];

export function Despacho({ estado, resumen, pedir }: { estado: EstadoJuego; resumen: Resumen; pedir: Pedir }) {
  const { velocidad, pausa, hechos } = estado;
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // Keys typed into a field, or that press a focused button, are not for the clock.
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog'))) return;
      if (e.key === ' ') {
        if (e.target instanceof HTMLElement && e.target.closest('button:not(.reloj button)')) return;
        e.preventDefault();
        pedir({ tipo: 'velocidad', velocidad: velocidad ? 0 : 1 });
      } else if (e.key >= '1' && e.key <= '3') pedir({ tipo: 'velocidad', velocidad: Number(e.key) as Velocidad });
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [velocidad, pedir]);

  const { jugador, decisiones } = resumen;
  return (
    <div className="despacho">
      <header>
        <div className="quien">
          <strong>{jugador.nombre}</strong>
          <span>{jugador.cargo}</span>
        </div>
        <p className="fecha">{resumen.fecha}</p>
        <div className="reloj" role="group" aria-label="Velocidad del tiempo">
          {MARCHAS.map((m) => (
            <button key={m.v} type="button" title={m.ayuda} aria-pressed={velocidad === m.v} onClick={() => pedir({ tipo: 'velocidad', velocidad: m.v })}>
              {m.nombre}
            </button>
          ))}
          <button type="button" className="aparte" onClick={() => pedir({ tipo: 'un_dia' })}>Pasar un día</button>
        </div>
        <div className="partida">
          <button type="button" onClick={() => { pedir({ tipo: 'velocidad', velocidad: 0 }); setGuardando(true); }}>Guardar</button>
          <button type="button" onClick={() => pedir({ tipo: 'salir' })} title="Se guarda sola antes de salir">Salir</button>
        </div>
        <Mandato mandato={resumen.mandato} dia={resumen.dia} />
      </header>

      <Indicadores grupos={resumen.grupos} />

      <main>
        <h2>En tu escritorio</h2>
        <div role="status">{pausa && <p className="pausa">{pausa}. El tiempo está en pausa.</p>}</div>
        {!jugador.gobierna && <p className="pausa">Ya no ocupás la Presidencia: gobierna {resumen.presidente}.</p>}
        {decisiones.length === 0 && (
          <p className="vacio">No hay nada para firmar. {velocidad ? 'El reloj se detiene solo cuando algo te necesite.' : 'Poné a correr el tiempo: se detiene solo cuando algo te necesite.'}</p>
        )}
        {decisiones.map((d) => (
          <Expediente key={d.id} decision={d} decidir={(opcion) => pedir({ tipo: 'decidir', decision: d.id, opcion })} />
        ))}
        {resumen.titulares.length > 0 && (
          <section className="titulares">
            <h2>Lo que dicen los medios</h2>
            <ul>
              {resumen.titulares.map((t, i) => (
                <li key={`${t.dia}${i}${t.titular}`} className={t.enfoque}>
                  <q>{t.titular}</q>
                  <span>{t.medios.join(', ')}. {t.dia}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <Novedades hechos={hechos} />
      {guardando && <Guardar pedir={pedir} cerrar={() => setGuardando(false)} />}
    </div>
  );
}

function Novedades({ hechos }: { hechos: Hecho[] }) {
  const [todas, setTodas] = useState(false);
  const visibles = (todas ? hechos : hechos.filter((h) => h.area !== 'personajes')).slice(0, 120);
  const dias: { dia: number; hechos: Hecho[] }[] = [];
  for (const h of visibles) {
    const ultimo = dias.at(-1);
    if (ultimo?.dia === h.dia) ultimo.hechos.push(h);
    else dias.push({ dia: h.dia, hechos: [h] });
  }
  return (
    <aside className="novedades">
      <h2>Qué pasó</h2>
      <label>
        <input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} />
        Mostrar también las movidas de otros políticos
      </label>
      {dias.length === 0 && <p className="vacio">Acá aparece lo que va pasando en el país.</p>}
      {dias.map((d) => (
        <section key={d.dia}>
          <h3>{fechaCorta(d.dia)}</h3>
          <ul>
            {d.hechos.map((h, i) => (
              <li key={`${i}${h.texto}`} className={h.area}>
                <span className="area">{AREAS[h.area]}</span> {h.texto}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </aside>
  );
}

const fechaCorta = (dia: number) => new Date(dia * 86_400_000).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function Guardar({ pedir, cerrar }: { pedir: Pedir; cerrar: () => void }) {
  const [nombre, setNombre] = useState('');
  return (
    <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} onClose={cerrar}>
      <form method="dialog" onSubmit={() => { if (nombre.trim()) pedir({ tipo: 'guardar', nombre }); }}>
        <h2>Guardar la partida</h2>
        <label>
          Nombre
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus required maxLength={60} />
        </label>
        <p className="tenue">Si ya hay una con ese nombre, la reemplaza.</p>
        <div className="botones">
          <button type="submit" className="principal">Guardar</button>
          <button type="button" onClick={(e) => e.currentTarget.closest('dialog')?.close()}>Cancelar</button>
        </div>
      </form>
    </dialog>
  );
}
