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
