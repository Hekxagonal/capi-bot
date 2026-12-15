import { useEffect, useRef, useState } from 'react';

/** Copies a text and says so for two seconds. Without permission, `naMao` lets the person do it. */
export function useCopiar(naMao: () => void) {
  const [copiado, setCopiado] = useState(false);
  const espera = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(espera.current), []);

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      naMao();
      return;
    }
    setCopiado(true);
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => setCopiado(false), 2000);
  }
  return { copiado, copiar };
}
