import { useEffect, useState } from 'react';
import type { BancaVista, CamaraVista, Cuenta, Lado, ProyectoDetalle, VotacionVista } from '@chorichanta/vista';
import type { EstadoJuego, Pedir } from '../juego';
import { EMBLEMAS } from './escenas';
import { useRecordado } from '../recordado';
import type { Destino } from './Gobernar';
import { repartirBancas } from './hemiciclo';

type Camara = 'diputados' | 'senado';
const CAMARAS: { id: Camara; nombre: string }[] = [{ id: 'diputados', nombre: 'Diputados' }, { id: 'senado', nombre: 'Senado' }];
const GRUPOS = { firma: 'Leyes sancionadas: firma o veto', tramite: 'En trámite', terminado: 'Terminados' } as const;

export function Congreso({ estado, pedir, abrir }: { estado: EstadoJuego; pedir: Pedir; abrir: (d: Destino) => void }) {
  const { congreso: c, cuadros, velocidad } = estado;
  const [camara, setCamara] = useRecordado<Camara>('congreso.camara', 'diputados');
  const [elegido, setElegido] = useRecordado<string | null>('congreso.proyecto', null);
  const [filtro, setFiltro] = useState<'todos' | 'propios'>('todos');

  // At full speed nobody reads it: it is brought up to date when the clock slows down.
  useEffect(() => {
    if (c && velocidad > 1) return;
    pedir({ tipo: 'congreso' });
    if (elegido) pedir({ tipo: 'proyecto', id: elegido });
  }, [cuadros, elegido, velocidad]);

  if (!c) return <p className="vacio">Contando las bancas…</p>;
  const detalle = estado.proyecto?.id === elegido ? estado.proyecto : null;
  if (elegido) return detalle ? <Proyecto key={elegido} p={detalle} camaras={c.camaras} volver={() => setElegido(null)} abrir={abrir} /> : <p className="vacio">Buscando el expediente…</p>;

  const sala = c.camaras[camara];
  const visibles = c.proyectos.filter((p) => filtro === 'todos' || p.propio);
  return (
    <div className="congreso">
      <p>{c.sesiones}.</p>
      {estado.resumen?.dictadura && <p className="regimen-aviso">El Congreso está suspendido. Las bancas se muestran como registro institucional, no como una legislatura en funciones.</p>}
      {estado.resumen?.jugador.gobierna && !estado.resumen.dictadura && <section className="firma-legislativa">
        <h2>Firma y veto presidencial</h2><p>Las leyes sancionadas esperan tu decisión. Si vetás una ley, el Congreso puede insistir con dos tercios en ambas Cámaras.</p>
        {c.proyectos.filter(p => p.grupo === 'firma').length ? <ul>{c.proyectos.filter(p => p.grupo === 'firma').map(p => <li key={p.id}><button type="button" onClick={() => setElegido(p.id)}>{p.titulo}<small>{p.situacion}</small></button></li>)}</ul> : <p className="tenue">No hay leyes pendientes de firma.</p>}
      </section>}
      {!estado.resumen?.dictadura && <section className="firma-legislativa"><h2>Constitución Nacional</h2><p>Proponé un artículo. La declaración necesita dos tercios de ambas Cámaras y después decide una Convención.</p><button className="principal" onClick={()=>abrir({accion:'congreso.proponer_reforma',params:{}})}>Redactar reforma</button>{(c.reformas??[]).map(r=><details key={r.proyecto}><summary>Artículo {r.articulo} · {r.estado} · Convención {r.convencion}</summary><p>{r.texto}</p>{r.efecto&&<p><strong>Consecuencia:</strong> {r.efecto}</p>}{r.votos&&<p>{r.votos.si} a favor · {r.votos.no} en contra</p>}</details>)}</section>}
      <Pestanas camara={camara} elegir={setCamara} />
      <Hemiciclo sala={sala} />
      <p>Preside {sala.preside}. Con el quórum en {sala.quorum}, el oficialismo tiene {sala.oficialismo} {sala.oficialismo >= sala.quorum ? 'y le alcanza' : `y le faltan ${sala.quorum - sala.oficialismo}`}.</p>
      <table className="bloques">
        <thead><tr><th scope="col">Bloque</th><th scope="col">Conduce</th><th scope="col" className="n">Bancas</th></tr></thead>
        <tbody>
          {[...sala.bloques].sort((a, b) => b.bancas - a.bancas).map((b) => (
            <tr key={b.id}>
              <th scope="row" className={`p-${b.partido} p-${b.id}`}>{EMBLEMAS[b.id] && <img className="emblema" src={EMBLEMAS[b.id]} alt="" />}{b.nombre}{b.oficialista ? <strong> (oficialismo)</strong> : b.aliado && ' (con acuerdo)'}{b.enContra > 0 && <small>{b.bancas - b.enContra} con el Gobierno y {b.enContra} en contra</small>}</th>
              <td>{b.conduce}</td>
              <td className="n">{b.bancas}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="pestanas" role="group" aria-label="Qué proyectos mostrar">
        <button type="button" aria-pressed={filtro === 'todos'} onClick={() => setFiltro('todos')}>Todos los proyectos</button>
        <button type="button" aria-pressed={filtro === 'propios'} onClick={() => setFiltro('propios')}>Los tuyos</button>
      </div>
      {visibles.length === 0 && <p className="vacio">{filtro === 'propios' ? 'Todavía no mandaste ninguno. Se presentan desde «Gobernar».' : 'No hay nada en trámite.'}</p>}
      {(Object.keys(GRUPOS) as (keyof typeof GRUPOS)[]).map((g) => {
        const suyos = visibles.filter((p) => p.grupo === g && !(g === 'firma' && estado.resumen?.jugador.gobierna && !estado.resumen.dictadura));
        return suyos.length > 0 && (
          <section key={g} className="proyectos">
            <h2>{GRUPOS[g]}</h2>
            <ul className={g}>
              {suyos.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setElegido(p.id)}>
                    {p.titulo}
                    <small>{p.clase} de {p.autor}. {p.situacion}.</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Pestanas({ camara, elegir, solo }: { camara: Camara; elegir: (c: Camara) => void; solo?: Camara[] }) {
  return (
    <div className="pestanas" role="group" aria-label="Cámara">
      {CAMARAS.filter((c) => !solo || solo.includes(c.id)).map((c) => <button key={c.id} type="button" aria-pressed={camara === c.id} onClick={() => elegir(c.id)}>{c.nombre}</button>)}
    </div>
  );
}

const PALABRA: Record<Lado, string> = { si: 'a favor', no: 'en contra', duda: 'sin definir', ausente: 'ausente', preside: 'preside: solo desempata' };

function Hemiciclo({ sala, votos, resumen }: { sala: CamaraVista; votos?: Record<string, Lado>; resumen?: string }) {
  const [sobre, setSobre] = useState<BancaVista | null>(null);
  const { ancho, alto, radio, lugares } = repartirBancas(sala.bancas.length);
  const bloque = (id: string) => sala.bloques.find((b) => b.id === id);
  const decir = (b: BancaVista) => `${b.persona?.nombre ?? 'Banca'} (${bloque(b.bloque)?.nombre}, ${b.distrito})${votos ? `: ${PALABRA[votos[b.id] ?? 'ausente']}` : ''}`;
  return (
    <div className="hemiciclo">
      <svg viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label={`${sala.nombre}, ${sala.total} bancas. ${resumen ?? sala.bloques.map((b) => `${b.nombre}, ${b.bancas}`).join('; ')}.`} onPointerLeave={() => setSobre(null)}>
        {sala.bancas.map((b, i) => {
          const clase = votos ? (votos[b.id] ?? 'ausente') : `p-${bloque(b.bloque)?.partido} p-${b.bloque}${bloque(b.bloque)?.disidente ? ' disidente' : ''}`;
          return <circle key={b.id} cx={lugares[i]!.x} cy={lugares[i]!.y} r={radio} className={`${clase}${b.persona ? ' clave' : ''}`} onPointerEnter={() => setSobre(b)} onClick={() => setSobre(b)} />;
        })}
        <text x={ancho / 2} y={alto - 22}>{sala.total}</text>
        <text x={ancho / 2} y={alto - 5} className="chico">bancas</text>
      </svg>
      <p className="banca">{sobre ? decir(sobre) : 'Pasá por una banca para ver de quién es. Las de borde oscuro son de figuras conocidas.'}</p>
    </div>
  );
}

function Barra({ cuenta: c, si, no, pasado }: { cuenta: Cuenta; si: string; no: string; pasado: boolean }) {
  const partes = [['si', si], ['duda', pasado ? 'Abstenciones' : 'Sin definir'], ['no', no], ['ausente', 'Ausentes']] as const;
  return (
    <div>
      <div className="cuenta" aria-hidden="true">{partes.map(([k]) => c[k] > 0 && <i key={k} className={k} style={{ flexGrow: c[k] }} />)}</div>
      <p className="leyendas">{partes.map(([k, t]) => (c[k] > 0 || k === 'si' || k === 'no') && <span key={k} className={k}>{t}: <strong>{c[k]}</strong></span>)}</p>
    </div>
  );
}

function Proyecto({ p, camaras, volver, abrir }: { p: ProyectoDetalle; camaras: Record<Camara, CamaraVista>; volver: () => void; abrir: (d: Destino) => void }) {
  const pendientes = CAMARAS.map((c) => c.id).filter((c) => p.poroteo[c]);
  const [camara, setCamara] = useState<Camara>(p.turno ?? 'diputados');
  const [pasada, setPasada] = useState<number | null>(null);
  const hoy = p.poroteo[camara] ?? (p.turno ? p.poroteo[p.turno] : undefined);
  const mirando: VotacionVista | undefined = pasada !== null ? p.votaciones[pasada] : hoy;
  return (
    <div className="congreso">
      <article className="ficha">
        <button type="button" className="volver" onClick={volver}>Volver al Congreso</button>
        <h2>{p.titulo}</h2>
        <p>{p.clase} de {p.autor}, del {p.presentado}. {p.situacion}.</p>
        {p.objecionesVeto && <><h3>Objeciones del veto presidencial</h3><p>{p.objecionesVeto}</p><p>El Congreso podrá insistir con dos tercios de los votos en ambas Cámaras.</p></>}
        {p.fundamentacion && <><h3>Fundamentación del proyecto original</h3><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{p.fundamentacion}</p></>}
        {p.medidas.length > 0 && <ul>{p.medidas.map((m) => <li key={m}>{m}</li>)}</ul>}
        {p.grupo !== 'terminado' && <p>{p.mayoria}.</p>}
        {p.compromisos.length > 0 && <p><strong>Se comprometieron a apoyarlo:</strong> {p.compromisos.join(', ')}.</p>}
        {p.oposiciones.length > 0 && <p><strong>Trabajan en contra:</strong> {p.oposiciones.join(', ')}.</p>}
        {p.puede.length > 0 && <div className="botones">{p.puede.map((x) => <button key={x.accion} type="button" onClick={() => abrir({ accion: x.accion, params: x.params })}>{x.nombre}</button>)}</div>}
      </article>

      {mirando && (
        <section>
          {pasada === null && pendientes.length > 1 && <Pestanas camara={camara} elegir={setCamara} solo={pendientes} />}
          <h2>{mirando.titulo}</h2>
          {mirando.recinto && <Hemiciclo sala={camaras[mirando.camara]} votos={mirando.bancas} resumen={`${mirando.titulo}: ${mirando.resultado}`} />}
          <Barra cuenta={mirando.cuenta} si={p.si} no={p.no} pasado={pasada !== null} />
          {pasada === null
            ? <p className="tenue">Es un poroteo: lo que cada bloque y cada gobernador dejan ver. El día de la votación, algunos cambian y otros faltan.</p>
            : <p>{mirando.resultado}. {pendientes.length > 0 && <button type="button" className="volver" onClick={() => setPasada(null)}>Ver cómo está hoy</button>}</p>}
          <table className="bloques">
            <thead><tr><th scope="col">Bloque</th><th scope="col" className="n">{p.si}</th><th scope="col" className="n">{pasada === null ? 'Sin definir' : 'Abstenciones'}</th><th scope="col" className="n">{p.no}</th>{pasada !== null && <th scope="col" className="n">Ausentes</th>}</tr></thead>
            <tbody>
              {camaras[mirando.camara].bloques.filter((b) => mirando.porBloque[b.id]).map((b) => {
                const n = mirando.porBloque[b.id]!;
                return <tr key={b.id}><th scope="row" className={`p-${b.partido} p-${b.id}`}>{b.nombre}</th><td className="n">{n.si}</td><td className="n">{n.duda}</td><td className="n">{n.no}</td>{pasada !== null && <td className="n">{n.ausente}</td>}</tr>;
              })}
            </tbody>
          </table>
          {mirando.personas.length > 0 && (
            <details>
              <summary>Qué {pasada === null ? 'se espera de' : 'votaron'} las figuras conocidas</summary>
              <ul>{mirando.personas.map((x) => <li key={x.id}>{x.nombre}: {PALABRA[x.voto]}</li>)}</ul>
            </details>
          )}
        </section>
      )}

      {p.votaciones.length > 0 && (
        <section className="votaciones">
          <h2>Votaciones</h2>
          <ul>
            {p.votaciones.map((v, i) => (
              <li key={i}>
                <span><strong>{v.titulo}.</strong> {v.resultado}.</span>
                <button type="button" aria-pressed={pasada === i} onClick={() => setPasada(i)}>Ver</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
