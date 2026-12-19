import { useState } from 'react';

const memoria = new Map<string, unknown>();

/** Like useState, but what was being looked at is still there when coming back to the section. */
export function useRecordado<T>(clave: string, inicial: T): [T, (v: T) => void] {
  const [valor, setValor] = useState<T>(memoria.has(clave) ? (memoria.get(clave) as T) : inicial);
  return [
    valor,
    (v) => {
      memoria.set(clave, v);
      setValor(v);
    },
  ];
}
/** Another game: what was being looked at may not exist in it. */
export const olvidar = () => memoria.clear();

const ESCENAS = 'chorichanta:escenas';
/** Whether the player wants to stop and watch the votes (D-120). */
export function quiereEscenas(): boolean {
  try { return localStorage.getItem(ESCENAS) !== 'no'; } catch { return true; }
}
export function elegirEscenas(quiere: boolean): void {
  try { localStorage.setItem(ESCENAS, quiere ? 'si' : 'no'); } catch { /* only for this time */ }
}
