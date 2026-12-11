/**
 * Argentine calendar service: national holidays (Ley 27.399), business days,
 * institutional dates and seasonal periods. Read-only; other systems obtain it
 * with `ctx.servicio('calendario')`.
 */
import {
  easterSunday, fromYMD, nthWeekdayOfMonth, toYMD, weekday,
  DOMINGO, SABADO, type Day, type Weekday,
} from '../../core/calendar';
import {
  DIAS_SEMANA,
  type DatosFeriados, type DatosInstitucional, type FechaInstitucional, type Periodo,
} from './esquemas';

export interface FeriadoDelDia {
  id: string;
  nombre: string;
  tipo: 'inamovible' | 'trasladable' | 'no_laborable';
  /** Set when a trasladable holiday was moved from its nominal date. */
  fechaOriginal?: Day;
  verificar?: string;
  /** Decree that created it (tourist non-working days). */
  decreto?: string;
}

export interface DiaDecretado {
  dia: Day;
  decreto: string;
}

export class CalendarioAR {
  private readonly cacheFeriados = new Map<number, Map<Day, FeriadoDelDia[]>>();

  constructor(
    private readonly feriadosData: DatosFeriados,
    private readonly institucional: DatosInstitucional,
    private readonly parametros: Record<string, unknown>,
    /** Non-working days decreed by the Executive (Ley 27.399 art. 7), read from the live state. */
    private readonly decretados: () => readonly DiaDecretado[] = () => [],
  ) {}

  /** Tourist non-working days decreed for a year (Ley 27.399 art. 7 allows up to 3). */
  decretadosDelAnio(anio: number): DiaDecretado[] {
    return this.decretados().filter((d) => toYMD(d.dia).y === anio);
  }

  /** All holidays and non-working days of a year, by day. */
  feriadosDelAnio(anio: number): Map<Day, FeriadoDelDia[]> {
    let map = this.cacheFeriados.get(anio);
    if (map) return map;
    map = new Map();
    const pascua = easterSunday(anio);
    for (const f of this.feriadosData.feriados) {
      if (f.desde_anio !== undefined && anio < f.desde_anio) continue;
      if (f.hasta_anio !== undefined && anio > f.hasta_anio) continue;
      let dia: Day;
      let fechaOriginal: Day | undefined;
      if (f.pascua !== undefined) dia = pascua + f.pascua;
      else {
        const fecha = f.fecha as { mes: number; dia: number };
        dia = fromYMD(anio, fecha.mes, fecha.dia);
        if (f.tipo === 'trasladable') {
          const nombreDia = DIAS_SEMANA[weekday(dia)];
          const corrimiento = this.feriadosData.traslado[nombreDia] ?? 0;
          if (corrimiento !== 0) {
            fechaOriginal = dia;
            dia += corrimiento;
          }
        }
      }
      const entry: FeriadoDelDia = {
        id: f.id,
        nombre: f.nombre,
        tipo: f.tipo,
        ...(fechaOriginal !== undefined ? { fechaOriginal } : {}),
        ...(f.verificar ? { verificar: f.verificar } : {}),
      };
      const list = map.get(dia) ?? [];
      list.push(entry);
      map.set(dia, list);
    }
    this.cacheFeriados.set(anio, map);
    return map;
  }

  feriados(dia: Day): FeriadoDelDia[] {
    const fijos = this.feriadosDelAnio(toYMD(dia).y).get(dia) ?? [];
    const decretados = this.decretados().filter((d) => d.dia === dia);
    if (decretados.length === 0) return fijos;
    return [
      ...fijos,
      ...decretados.map((d): FeriadoDelDia => ({ id: 'no_laborable_turistico', nombre: 'Día no laborable con fines turísticos', tipo: 'no_laborable', decreto: d.decreto })),
    ];
  }

  /** National holiday (inamovible or trasladable). */
  esFeriado(dia: Day): boolean {
    return this.feriados(dia).some((f) => f.tipo !== 'no_laborable');
  }

  /** Monday to Friday, and neither a holiday nor a non-working day. */
  esDiaHabil(dia: Day): boolean {
    const wd = weekday(dia);
    if (wd === SABADO || wd === DOMINGO) return false;
    return this.feriados(dia).length === 0;
  }

  /** The n-th business day after `dia` (n >= 1). Used for constitutional deadlines. */
  sumarDiasHabiles(dia: Day, n: number): Day {
    if (!Number.isInteger(n) || n < 1) throw new Error(`Cantidad de días hábiles inválida: ${n}`);
    let d = dia;
    let count = 0;
    while (count < n) {
      d += 1;
      if (this.esDiaHabil(d)) count++;
    }
    return d;
  }

  private ocurre(f: FechaInstitucional, dia: Day): boolean {
    const { y, m, d } = toYMD(dia);
    if (f.anios && (y < f.anios.desde || (y - f.anios.desde) % f.anios.cada !== 0)) return false;
    if (f.requiere_parametro && this.parametros[f.requiere_parametro] !== true) return false;
    const r = f.regla;
    switch (r.tipo) {
      case 'anual':
        return m === r.mes && d === r.dia;
      case 'n_esimo': {
        const wd = DIAS_SEMANA.indexOf(r.dia_semana) as Weekday;
        return nthWeekdayOfMonth(y, r.mes, wd, r.n) === dia;
      }
      case 'mensual': {
        if (r.dia === 'ultimo') return toYMD(dia + 1).d === 1;
        return d === r.dia;
      }
    }
  }

  fechasInstitucionales(dia: Day): FechaInstitucional[] {
    return this.institucional.fechas.filter((f) => this.ocurre(f, dia));
  }

  /** Next occurrence of an institutional date strictly after `dia` (searches up to 10 years). */
  proximaFecha(id: string, dia: Day): Day | null {
    const f = this.institucional.fechas.find((x) => x.id === id);
    if (!f) throw new Error(`Fecha institucional inexistente: "${id}"`);
    for (let d = dia + 1; d <= dia + 3653; d++) if (this.ocurre(f, d)) return d;
    return null;
  }

  periodoActivo(p: Periodo, dia: Day): boolean {
    const { m, d } = toYMD(dia);
    const md = m * 100 + d;
    const desde = p.desde.mes * 100 + p.desde.dia;
    const hasta = p.hasta.mes * 100 + p.hasta.dia;
    return desde <= hasta ? md >= desde && md <= hasta : md >= desde || md <= hasta;
  }

  periodosActivos(dia: Day): Periodo[] {
    return this.institucional.periodos.filter((p) => this.periodoActivo(p, dia));
  }

  get periodos(): readonly Periodo[] {
    return this.institucional.periodos;
  }
}
