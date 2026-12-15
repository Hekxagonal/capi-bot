import { useEffect, useState } from 'react';

/** The value, but only after it stops changing for a moment. */
export function useAtrasado<T>(valor: T, espera: number): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const relogio = setTimeout(() => setAtrasado(valor), espera);
    return () => clearTimeout(relogio);
  }, [valor, espera]);
  return atrasado;
}
