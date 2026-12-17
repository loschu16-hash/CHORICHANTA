/** Round numbers for an axis: from 3 to 6 marks that cover the data. */
export function marcas(min: number, max: number, cantidad = 4): number[] {
  if (min === max) {
    const aire = Math.abs(min) * 0.1 || 1;
    return marcas(min - aire, max + aire, cantidad);
  }
  const bruto = (max - min) / cantidad;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const paso = potencia * ([1, 2, 2.5, 5, 10].find((x) => bruto / potencia <= x + 1e-9) ?? 10);
  const desde = Math.floor(min / paso + 1e-9);
  const hasta = Math.ceil(max / paso - 1e-9);
  return Array.from({ length: hasta - desde + 1 }, (_, i) => Number(((desde + i) * paso).toPrecision(12)));
}

const DIA = 86_400_000;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Beginnings of month that fit between two days, at most `cantidad`; January says the year. */
export function meses(desde: number, hasta: number, cantidad: number): { dia: number; texto: string }[] {
  const a = new Date(desde * DIA);
  const todos: { dia: number; m: number; y: number }[] = [];
  for (let y = a.getUTCFullYear(), m = a.getUTCMonth(); ; m === 11 ? (y++, (m = 0)) : m++) {
    const dia = Date.UTC(y, m, 1) / DIA;
    if (dia > hasta) break;
    if (dia >= desde) todos.push({ dia, m, y });
  }
  const cada = [1, 2, 3, 6, 12, 24].find((c) => todos.filter((x) => x.m % Math.min(c, 12) === 0 && (c < 24 || x.y % 2 === 0)).length <= cantidad) ?? 24;
  return todos.filter((x) => x.m % Math.min(cada, 12) === 0 && (cada < 24 || x.y % 2 === 0)).map(({ dia, m, y }) => ({ dia, texto: m === 0 ? String(y) : MESES[m]! }));
}

/** Position of the value nearest to `x` in an ordered list. */
export function masCercano(valores: number[], x: number): number {
  let mejor = 0;
  for (const [i, v] of valores.entries()) if (Math.abs(v - x) < Math.abs(valores[mejor]! - x)) mejor = i;
  return mejor;
}
