/**
 * Deterministic math (D-019).
 *
 * ECMAScript lets engines approximate Math.exp, Math.log, Math.pow, the trig
 * functions and even Math.sqrt (and the `**` operator) in their own way, so the
 * same seed could produce different games in Chromium (Windows/web) and
 * WebKit (macOS). The engine therefore uses only these functions, built from
 * the IEEE-754 basic operations (+ − × ÷), which every engine computes
 * identically, plus exact bit manipulation through DataView.
 *
 * Accuracy is within a couple of ulps of the true result: more than enough
 * for a simulation. What matters is that it is IDENTICAL everywhere.
 * A guard test forbids Math.exp/log/pow/sqrt/trig, `**`, Math.random and Date
 * anywhere else in the engine.
 */

const view = new DataView(new ArrayBuffer(8));

/** Exponent field (biased) and the double with the exponent replaced. */
function highWord(x: number): number {
  view.setFloat64(0, x, false);
  return view.getUint32(0, false);
}

function withHighWord(x: number, high: number): number {
  view.setFloat64(0, x, false);
  view.setUint32(0, high >>> 0, false);
  return view.getFloat64(0, false);
}

/** 2^k exactly, for -1022 <= k <= 1023, built from its bits. */
function pow2(k: number): number {
  view.setUint32(0, ((k + 1023) << 20) >>> 0, false);
  view.setUint32(4, 0, false);
  return view.getFloat64(0, false);
}

/** x · 2^k exactly (when the result is representable). */
export function scale2(x: number, k: number): number {
  let y = x;
  let n = k;
  while (n > 1023) {
    y *= pow2(1023);
    n -= 1023;
  }
  while (n < -1022) {
    y *= pow2(-1022);
    n += 1022;
  }
  return y * pow2(n);
}

const LN2_HI = 6.93147180369123816490e-1;
const LN2_LO = 1.90821492927058770002e-10;
const INV_LN2 = 1.44269504088896338700e0;

// Remez coefficients (fdlibm e_exp.c).
const P1 = 1.66666666666666019037e-1;
const P2 = -2.77777777770155933842e-3;
const P3 = 6.61375632143793436117e-5;
const P4 = -1.65339022054652515390e-6;
const P5 = 4.13813679705723846039e-8;

/** Deterministic e^x. */
export function dexp(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x === Infinity) return Infinity;
  if (x === -Infinity) return 0;
  if (x > 709.782712893384) return Infinity;
  if (x < -745.1332191019411) return 0;
  if (x === 0) return 1;
  const k = Math.floor(x * INV_LN2 + 0.5);
  const hi = x - k * LN2_HI;
  const lo = k * LN2_LO;
  const r = hi - lo;
  const t = r * r;
  const c = r - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
  const y = 1 - (lo - (r * c) / (2 - c) - hi);
  return scale2(y, k);
}

// Coefficients (fdlibm e_log.c).
const LG1 = 6.666666666666735130e-1;
const LG2 = 3.999999999940941908e-1;
const LG3 = 2.857142874366239149e-1;
const LG4 = 2.222219843214978396e-1;
const LG5 = 1.818357216161805012e-1;
const LG6 = 1.531383769920937332e-1;
const LG7 = 1.479819860511658591e-1;
const TWO54 = 1.80143985094819840000e16;

/** Deterministic natural logarithm. */
export function dlog(x: number): number {
  if (Number.isNaN(x) || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return Infinity;
  let v = x;
  let k = 0;
  if (v < 2.2250738585072014e-308) {
    // subnormal: scale up exactly
    v *= TWO54;
    k -= 54;
  }
  let hx = highWord(v);
  k += (hx >>> 20) - 1023;
  hx &= 0x000fffff;
  // Normalize the mantissa into [sqrt(2)/2, sqrt(2)).
  const i = (hx + 0x95f64) & 0x100000;
  const m = withHighWord(v, hx | (i ^ 0x3ff00000));
  k += i >>> 20;
  const f = m - 1;
  const s = f / (2 + f);
  const z = s * s;
  const w = z * z;
  const t1 = w * (LG2 + w * (LG4 + w * LG6));
  const t2 = z * (LG1 + w * (LG3 + w * (LG5 + w * LG7)));
  const R = t2 + t1;
  const hfsq = 0.5 * f * f;
  return k * LN2_HI - (hfsq - (s * (hfsq + R) + k * LN2_LO) - f);
}

/** Deterministic square root (Newton's method from an exact bit-level guess). */
export function dsqrt(x: number): number {
  if (Number.isNaN(x) || x < 0) return NaN;
  if (x === 0 || x === Infinity) return x;
  let v = x;
  let k = 0;
  if (v < 2.2250738585072014e-308) {
    v *= TWO54;
    k = -54;
  }
  const e = (highWord(v) >>> 20) - 1023;
  // v = m · 2^e with m in [1, 2); make the exponent even.
  const half = Math.floor(e / 2);
  let y = scale2(1, half) * (e % 2 === 0 ? 1.2 : 1.7);
  for (let n = 0; n < 6; n++) y = 0.5 * (y + v / y);
  // One correction step toward the nearest representable root.
  const r = v - y * y;
  y += r / (2 * y);
  return k === 0 ? y : scale2(y, k / 2);
}

/** Deterministic x^n for integer n (binary exponentiation). */
export function dpowi(x: number, n: number): number {
  if (!Number.isInteger(n)) throw new Error(`dpowi: exponente no entero ${n}`);
  let base = n < 0 ? 1 / x : x;
  let e = Math.abs(n);
  let result = 1;
  while (e > 0) {
    if (e % 2 === 1) result *= base;
    base *= base;
    e = Math.floor(e / 2);
  }
  return result;
}

/** Deterministic x^y. Integer exponents are exact-path; otherwise exp(y·ln x) for x > 0. */
export function dpow(x: number, y: number): number {
  if (y === 0) return 1;
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (Number.isInteger(y) && Math.abs(y) <= 1024) return dpowi(x, y);
  if (x < 0) return NaN;
  if (x === 0) return y > 0 ? 0 : Infinity;
  return dexp(y * dlog(x));
}

/** Clamp helper used by models. */
export function clamp(x: number, min: number, max: number): number {
  return x < min ? min : x > max ? max : x;
}

/** Logistic function 1 / (1 + e^-x), deterministic. */
export function logistic(x: number): number {
  return 1 / (1 + dexp(-x));
}
