import { useEffect, useState } from 'react';

/** Null when the server says the thing does not exist. */
export async function ler<T>(url: string): Promise<T | null> {
  const resposta = await fetch(url);
  if (resposta.status === 404) return null;
  if (!resposta.ok) throw new Error(`O servidor respondeu ${resposta.status}`);
  return (await resposta.json()) as T;
}

export function useDados<T>(url: string) {
  const [estado, setEstado] = useState<{ dados?: T | null; erro?: boolean }>({});
  useEffect(() => {
    let vivo = true;
    ler<T>(url).then(
      (dados) => vivo && setEstado({ dados }),
      () => vivo && setEstado({ erro: true }),
    );
    return () => {
      vivo = false;
    };
  }, [url]);
  return estado;
}
