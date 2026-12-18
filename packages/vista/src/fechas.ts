/**
 * Dates as the player reads them. In a historical game the engine keeps its own calendar and
 * the screen shows the historical one (D-103): every date shown goes through here.
 */
import { desfaseHistorico, formatAR, formatISO, parseISO, type Day, type Simulation } from '@chorichanta/motor';

/** 'dd/mm/aaaa' on the player's calendar. */
export const fechaAR = (sim: Simulation, dia: Day): string => formatAR(dia + desfaseHistorico(sim.state));
/** Engine day → day on the player's calendar (for date fields and charts). */
export const aCalendario = (sim: Simulation, dia: Day): Day => dia + desfaseHistorico(sim.state);
/** A date the player typed ('aaaa-mm-dd') → the engine's date. */
export const aMotor = (sim: Simulation, iso: string): string => (iso ? formatISO(parseISO(iso) - desfaseHistorico(sim.state)) : iso);
