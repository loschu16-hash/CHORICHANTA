import {periodoReformado} from '../../core/constitucion-vigente';
import { addMonths, formatISO, parseISO, toYMD, type Day } from '../../core/calendar';
import { diaHistorico, dictaduraVigente, historicoDe, type RegimenHistorico } from '../../core/regimen';
import type { GameState } from '../../core/state';

/** Historical references (not a claim that every future reform occurs in an alternative timeline). */
export function marcoHistorico(fecha:Day) {
  const f=formatISO(fecha);
  const version=f<'1853-05-01'?'Sin Constitución nacional':f<'1860-10-01'?'Constitución de 1853':f<'1866-01-01'?'Reforma de 1860':f<'1898-01-01'?'Reforma de 1866':f<'1949-03-16'?'Reforma de 1898':f<'1956-04-27'?'Constitución de 1949':f<'1957-01-01'?'Restablecimiento del texto anterior a 1949':f<'1994-08-24'?'Reforma de 1957':'Reforma de 1994';
  const y=toYMD(fecha).y;
  const regimenElectoral=f<'1912-02-10'?'Sufragio restringido (referencia)':f<'1947-09-23'?'Sufragio masculino bajo la Ley Sáenz Peña':f<'1951-11-11'?'Derechos políticos reconocidos a las mujeres; primera elección nacional pendiente':'Sufragio de mujeres y varones (sujeto a restricciones de la época)';
  return {version,regimenElectoral,nota:"Marco de referencia de la historia real; algunas reformas se representan por año. No son reformas automáticas de tu partida.",periodo: (y<1973||y>=1976&&y<1994?6:4) as 4|6,
    reeleccion:f>='1949-03-16'&&f<'1956-04-27'?'sin_limite':y<1994?'no_inmediata':'una_consecutiva'} as const;
}
export interface CalendarioPresidencialHistorico {inicio:Day; eleccion:Day; asuncion:Day; transicion:boolean}
/** Term dates are calculated by calendar month, not by a constant 365-day year. */
export function calendarioMandato(h:RegimenHistorico, inicioMotor:Day):CalendarioPresidencialHistorico {
  const inicioReal=parseISO(h.desde);
  const marco=marcoHistorico(inicioReal);
  // An interino's actual departure is a reference, not a forced death/resignation in the game.
  const finReal=addMonths(inicioReal,marco.periodo*12);
  const asuncion=inicioMotor+finReal-inicioReal;
  return {inicio:inicioMotor,eleccion:asuncion-45,asuncion,transicion:false};
}
export function calendarioSiguiente(estado:GameState,inicio:Day,transicion=false):CalendarioPresidencialHistorico {
  const real=diaHistorico(estado,inicio);
  const fin=transicion?addMonths(real,6):addMonths(real,(periodoReformado(estado)??marcoHistorico(real).periodo)*12);
  const asuncion=inicio+fin-real;
  return {inicio,eleccion:asuncion-45,asuncion,transicion};
}
export function marcoActual(estado:GameState,hoy:Day) {
  if(!historicoDe(estado))return null;
  return {...marcoHistorico(diaHistorico(estado,hoy)),institucionesSuspendidas:dictaduraVigente(estado,hoy)};
}
