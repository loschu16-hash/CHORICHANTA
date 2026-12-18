import { useId, useState } from 'react';
import type { Campo, Medida, Opcion, Params } from '@chorichanta/vista';

/** A measure of an omnibus bill, with a key of its own so that removing one does not mix up the others. */
type MedidaEnLista = Medida & { uid: number };
let uid = 0;

/** Fills in the fields seen for the first time with their usual value. Null if there is nothing to fill in. */
export function conDefectos(campos: Campo[], params: Params, vistos: Set<string>, prefijo = ''): Params | null {
  let out: Params | null = null;
  for (const c of campos) {
    const clave = prefijo + c.id;
    if (c.tipo === 'medidas') {
      const lista = ((params[c.id] as MedidaEnLista[] | undefined) ?? []).map((m, i) => {
        const suyos = c.medidas?.[i];
        const nuevos = suyos && suyos.accion === m.accion ? conDefectos(suyos.campos, m.params, vistos, `${m.uid}:`) : null;
        if (nuevos) out = {};
        return nuevos ? { ...m, params: nuevos } : m;
      });
      if (out) out = { ...params, [c.id]: lista };
      continue;
    }
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    if (c.defecto !== undefined && params[c.id] === undefined) out = { ...(out ?? params), [c.id]: c.defecto };
  }
  return out;
}

const DIA = 86_400_000;
const iso = (dia: number) => new Date(dia * DIA).toISOString().slice(0, 10);

interface PropsCampos {
  campos: Campo[];
  params: Params;
  cambiar: (p: Params) => void;
  vistos: Set<string>;
}

export function Campos({ campos, params, cambiar, vistos }: PropsCampos) {
  return campos.map((c) => <UnCampo key={c.id} campo={c} valor={params[c.id]} cambiar={(v) => cambiar({ ...params, [c.id]: v })} vistos={vistos} />);
}

function UnCampo({ campo: c, valor, cambiar, vistos }: { campo: Campo; valor: unknown; cambiar: (v: unknown) => void; vistos: Set<string> }) {
  const id = useId();
  const titulo = <>{c.nombre}{c.opcional && <span className="tenue"> (opcional)</span>}</>;
  const ayuda = c.ayuda && <small id={`${id}a`}>{c.ayuda}</small>;
  switch (c.tipo) {
    case 'numero':
      return (
        <div className="campo">
          <label htmlFor={id}>{titulo}</label>
          <div className="numero">
            <Numero id={id} valor={valor as number | undefined} cambiar={cambiar} ayuda={c.ayuda ? `${id}a` : undefined} />
            <span>{c.unidad}</span>
          </div>
          {c.unidad?.startsWith('millones') && typeof valor === 'number' && Math.abs(valor) >= 1000 && <small>{enGrande(valor, c.unidad)}</small>}
          {ayuda}
        </div>
      );
    case 'texto_largo':
      return <div className="campo"><label htmlFor={id}>{titulo}</label><textarea id={id} rows={5} value={(valor as string | undefined) ?? ''} maxLength={c.maxLength ?? 2000} onChange={(e) => cambiar(e.target.value)} />{ayuda}</div>;
    case 'texto':
      return <div className="campo"><label htmlFor={id}>{titulo}</label><input id={id} value={(valor as string | undefined) ?? ''} maxLength={c.maxLength ?? 60} onChange={(e) => cambiar(e.target.value)} />{ayuda}</div>;
    case 'fecha':
      return <div className="campo"><label htmlFor={id}>{titulo}</label><input id={id} type="date" min={iso(c.min!)} value={(valor as string | undefined) ?? ''} onChange={(e) => cambiar(e.target.value)} />{ayuda}</div>;
    case 'fechas': {
      const dias = [0, 1, 2].map((i) => (valor as string[] | undefined)?.[i] ?? '');
      return (
        <fieldset className="campo">
          <legend>{titulo}</legend>
          <div className="botones">
            {dias.map((d, i) => <input key={i} type="date" aria-label={`Día ${i + 1}`} min={iso(c.min!)} value={d} onChange={(e) => cambiar(dias.map((x, j) => (j === i ? e.target.value : x)))} />)}
          </div>
          {ayuda}
        </fieldset>
      );
    }
    case 'si_no':
      return (
        <fieldset className="campo">
          <legend>{titulo}</legend>
          <Filas nombre={id} opciones={[{ id: 'si', nombre: 'Sí' }, { id: 'no', nombre: 'No' }]} elegido={(x) => valor === (x === 'si')} elegir={(x) => cambiar(x === 'si')} />
          {ayuda}
        </fieldset>
      );
    case 'lista':
      return <Eleccion campo={c} titulo={titulo} nombre={id} elegido={(x) => valor === x} elegir={(x) => cambiar(valor === x && c.opcional ? undefined : x)} />;
    case 'varios': {
      const lista = (valor as string[] | undefined) ?? [];
      return <Eleccion campo={c} titulo={titulo} nombre={id} varios elegido={(x) => lista.includes(x)} elegir={(x) => cambiar(lista.includes(x) ? lista.filter((y) => y !== x) : [...lista, x])} />;
    }
    case 'medidas': {
      const lista = (valor as MedidaEnLista[] | undefined) ?? [];
      return (
        <fieldset className="campo medidas">
          <legend>{titulo}</legend>
          {lista.map((m, i) => (
            <section key={m.uid}>
              <div className="arriba">
                <h3>{c.opciones?.find((o) => o.id === m.accion)?.nombre}</h3>
                <button type="button" onClick={() => cambiar(lista.filter((x) => x !== m))}>Sacar</button>
              </div>
              <Campos campos={c.medidas?.[i]?.accion === m.accion ? c.medidas[i]!.campos : []} params={m.params} vistos={vistos} cambiar={(p) => cambiar(lista.map((x) => (x === m ? { ...m, params: p } : x)))} />
            </section>
          ))}
          {lista.length < 6 && (
            <label>
              Sumar una medida
              <select value="" onChange={(e) => cambiar([...lista, { accion: e.target.value, params: {}, uid: ++uid }])}>
                <option value="" disabled>Elegí cuál</option>
                {c.opciones?.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
              </select>
            </label>
          )}
        </fieldset>
      );
    }
  }
}

/** 50000 'millones de pesos' → '50 mil millones de pesos'. */
function enGrande(x: number, unidad: string): string {
  const de = unidad.replace('millones', '').trim();
  const f = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 2 });
  return Math.abs(x) >= 1e6 ? `Son ${f(x / 1e6)} billones ${de}` : `Son ${f(x / 1000)} mil millones ${de}`;
}

/** Keeps what is being typed ('-', '12,') while it is not a number yet; accepts a comma or a point. */
function Numero({ id, valor, cambiar, ayuda }: { id: string; valor: number | undefined; cambiar: (v: number | undefined) => void; ayuda: string | undefined }) {
  const [texto, setTexto] = useState<string | null>(null);
  return (
    <input
      id={id} inputMode="decimal" autoComplete="off" aria-describedby={ayuda}
      value={texto ?? (valor === undefined ? '' : String(valor).replace('.', ','))}
      onChange={(e) => {
        const t = e.target.value;
        if (!/^-?\d*[.,]?\d*$/.test(t)) return;
        setTexto(t);
        const n = Number(t.replace(',', '.'));
        cambiar(/\d/.test(t) && Number.isFinite(n) ? n : undefined);
      }}
      onBlur={() => setTexto(null)}
    />
  );
}

const CORTA = 8;

function Eleccion({ campo: c, titulo, nombre, varios, elegido, elegir }: { campo: Campo; titulo: React.ReactNode; nombre: string; varios?: boolean; elegido: (id: string) => boolean; elegir: (id: string) => void }) {
  const [filtro, setFiltro] = useState('');
  const opciones = c.opciones ?? [];
  const limpio = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const visibles = opciones.filter((o) => elegido(o.id) || limpio(o.nombre).includes(limpio(filtro)));
  const se = visibles.filter((o) => !o.motivo || elegido(o.id));
  const no = visibles.filter((o) => o.motivo && !elegido(o.id));
  // When nothing can be chosen, it is usually for one reason: say it once.
  const razon = opciones.length > 0 && opciones.every((o) => o.motivo === opciones[0]!.motivo) ? opciones[0]!.motivo : undefined;
  return (
    <fieldset className="campo">
      <legend>{titulo}</legend>
      {c.ayuda && <small>{c.ayuda}</small>}
      {opciones.length > CORTA && !razon && <input type="search" aria-label={`Buscar en ${c.nombre.toLowerCase()}`} placeholder="Buscar" value={filtro} onChange={(e) => setFiltro(e.target.value)} />}
      {razon ? <p className="tenue">{razon}.</p> : (
        <div className={opciones.length > CORTA ? 'larga' : undefined}>
          <Filas nombre={nombre} opciones={se} varios={varios} opcional={c.opcional} elegido={elegido} elegir={elegir} />
          {opciones.length === 0 && <p className="tenue">No hay ninguna.</p>}
          {no.length > 0 && (
            <details>
              <summary>{no.length === 1 ? 'Una que hoy no se puede' : `${no.length} que hoy no se pueden`}</summary>
              <ul>{no.map((o) => <li key={o.id}>{o.nombre}<small>{o.motivo}</small></li>)}</ul>
            </details>
          )}
        </div>
      )}
    </fieldset>
  );
}

function Filas({ nombre, opciones, varios, opcional, elegido, elegir }: { nombre: string; opciones: Opcion[]; varios?: boolean | undefined; opcional?: boolean; elegido: (id: string) => boolean; elegir: (id: string) => void }) {
  return opciones.map((o) => (
    <label key={o.id} className="fila">
      <input
        type={varios ? 'checkbox' : 'radio'} name={nombre} checked={elegido(o.id)} onChange={() => elegir(o.id)}
        // A radio cannot be unchecked: clicking the chosen one of an optional list leaves it empty.
        onClick={() => { if (opcional && !varios && elegido(o.id)) elegir(o.id); }}
      />
      <span>{o.nombre}{o.motivo && <small>{o.motivo}</small>}</span>
    </label>
  ));
}
