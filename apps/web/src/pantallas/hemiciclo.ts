/** Where each seat goes in the half circle. */
export interface Sala {
  ancho: number;
  alto: number;
  radio: number;
  /** From left to right: filling them in order gives each bloc its wedge. */
  lugares: { x: number; y: number }[];
}

const ANCHO = 600;
const EXTERIOR = 285;
const INTERIOR = 0.38;

export function repartirBancas(n: number): Sala {
  // As many rows as needed for the seats to be about as far from their neighbours as from the next row.
  const filas = Math.max(1, Math.round(Math.sqrt((n * (1 - INTERIOR)) / (Math.PI * ((1 + INTERIOR) / 2)))));
  const radios = Array.from({ length: filas }, (_, i) => EXTERIOR * (filas === 1 ? 1 : INTERIOR + ((1 - INTERIOR) * i) / (filas - 1)));
  const suma = radios.reduce((s, r) => s + r, 0);
  // Each row gets seats in proportion to its length; what rounding leaves over goes to the outer rows.
  const porFila = radios.map((r) => Math.floor((n * r) / suma));
  for (let falta = n - porFila.reduce((s, x) => s + x, 0), i = filas - 1; falta > 0; falta--, i = i === 0 ? filas - 1 : i - 1) porFila[i]!++;
  const lugares = radios.flatMap((r, i) =>
    Array.from({ length: porFila[i]! }, (_, k) => {
      const parte = porFila[i] === 1 ? 0.5 : k / (porFila[i]! - 1);
      const angulo = Math.PI * (1 - parte);
      return { x: ANCHO / 2 + r * Math.cos(angulo), y: EXTERIOR + 12 - r * Math.sin(angulo), parte, r };
    }),
  );
  lugares.sort((a, b) => a.parte - b.parte || b.r - a.r);
  const entreFilas = filas === 1 ? 24 : (EXTERIOR * (1 - INTERIOR)) / (filas - 1);
  const enFila = Math.min(...radios.map((r, i) => (porFila[i]! > 1 ? (Math.PI * r) / (porFila[i]! - 1) : 24)));
  return { ancho: ANCHO, alto: EXTERIOR + 28, radio: Math.min(entreFilas, enFila, 24) * 0.46, lugares: lugares.map(({ x, y }) => ({ x, y })) };
}
