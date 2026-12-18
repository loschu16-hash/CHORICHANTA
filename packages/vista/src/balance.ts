/** What is left when the player leaves the Presidency: the country they received and the one they hand over (10F). */
import { fechaAR } from './fechas';
import { type EstadoArchivo, type EstadoCongreso, type EstadoEjecutivo, type EstadoElecciones, type EstadoEncuestas, type EstadoInformacion, type Simulation } from '@chorichanta/motor';
import { pct } from './formato';

export interface BalanceVista {
  presidente: string;
  /** `mejor`: whether the change is for the better. */
  cambios: { nombre: string; antes: string; despues: string; mejor: boolean | null }[];
  obra: string[];
}

/** Null while the player governs, or if they never did. */
export function balance(sim: Simulation): BalanceVista | null {
  const yo = sim.playerActors()[0];
  const mandatos = (sim.state.elecciones as EstadoElecciones).mandatos.filter((m) => m.presidente === yo?.id);
  if (!yo || yo.roles.includes('presidente') || mandatos.length === 0) return null;
  const { series } = sim.state.informacion as EstadoInformacion;
  const semanas = (sim.state.archivo as EstadoArchivo | undefined)?.semanas ?? [];
  const publicadas = (sim.state.encuestas as EstadoEncuestas).publicadas;
  const dato = (nombre: string, indicador: string, clave: string) => {
    const s = (series[indicador] ?? []).map((p) => p.valores[clave]).filter((x): x is number => x !== undefined);
    const [a, b] = [s[0], s.at(-1)];
    return a === undefined || b === undefined ? [] : [{ nombre, antes: pct(a), despues: pct(b), mejor: a === b ? null : b < a }];
  };
  const [w0, w1] = [semanas[0], semanas.at(-1)];
  const leyes = Object.values((sim.state.congreso as EstadoCongreso).proyectos).filter((p) => p.autor === yo.id && p.tipo === 'ley');
  const normas = (sim.state.ejecutivo as EstadoEjecutivo).normas.filter((n) => n.firmante === yo.id);
  return {
    presidente: Object.values(sim.state.nucleo.actores).find((a) => a.roles.includes('presidente'))?.nombre ?? 'Nadie',
    cambios: [
      ...dato('Inflación mensual', 'ipc', 'variacion'), ...dato('Pobreza', 'pobreza', 'pobreza'), ...dato('Desocupación', 'desocupacion', 'tasa'),
      ...(w0 && w1
        ? [
            { nombre: 'Dólar oficial', antes: `$ ${Math.round(w0.oficial).toLocaleString('es-AR')}`, despues: `$ ${Math.round(w1.oficial).toLocaleString('es-AR')}`, mejor: null },
            { nombre: 'Reservas', antes: `US$ ${Math.round(w0.reservas).toLocaleString('es-AR')} millones`, despues: `US$ ${Math.round(w1.reservas).toLocaleString('es-AR')} millones`, mejor: w1.reservas > w0.reservas },
            { nombre: 'Riesgo país', antes: Math.round(w0.riesgo).toLocaleString('es-AR'), despues: Math.round(w1.riesgo).toLocaleString('es-AR'), mejor: w1.riesgo < w0.riesgo },
          ]
        : []),
    ],
    obra: [
      mandatos.length > 1 ? `Te eligieron ${mandatos.length} veces` : `Asumiste en ${mandatos[0]!.inicio}`,
      `Mandaste ${leyes.length} proyectos de ley y salieron ${leyes.filter((p) => p.etapa === 'promulgado').length}`,
      `Firmaste ${normas.length} decretos, ${normas.filter((n) => n.tipo === 'dnu').length} de necesidad y urgencia`,
      ...(publicadas.length ? [`La última encuesta, del ${fechaAR(sim, publicadas.at(-1)!.dia)}, te daba ${pct(publicadas.at(-1)!.aprobacion)} de aprobación`] : []),
    ],
  };
}
