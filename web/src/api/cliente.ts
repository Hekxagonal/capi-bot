import { useMutation, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export async function pedir<T>(url: string, method = 'GET', corpo?: unknown): Promise<T> {
  const resposta = await fetch(url, {
    method,
    ...(corpo === undefined
      ? {}
      : { body: JSON.stringify(corpo), headers: { 'Content-Type': 'application/json' } }),
  });
  if (resposta.status === 204) return undefined as T;
  const dados: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const { erro } = (dados ?? {}) as { erro?: string };
    throw new ErroApi(resposta.status, erro ?? 'Não foi possível falar com o servidor.');
  }
  return dados as T;
}

const comoEndereco = (imagem: Blob) =>
  new Promise<string>((resolver, recusar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(leitor.result as string);
    leitor.onerror = () => recusar(new Error('Não foi possível ler a imagem.'));
    leitor.readAsDataURL(imagem);
  });

/** A picture that the server draws from the data, without saving anything. */
export async function pedirImagem(url: string, corpo: unknown): Promise<string> {
  const resposta = await fetch(url, {
    method: 'POST',
    body: JSON.stringify(corpo),
    headers: { 'Content-Type': 'application/json' },
  });
  if (!resposta.ok) {
    const dados = (await resposta.json().catch(() => null)) as { erro?: string } | null;
    throw new ErroApi(resposta.status, dados?.erro ?? 'Não foi possível desenhar a imagem.');
  }
  // As a data: address, which the page is allowed to show as an image.
  return comoEndereco(await resposta.blob());
}

/** Numbers and charts refresh by themselves. Screens with forms do not use this. */
export const AO_VIVO = { refetchInterval: 30_000 };

/** A change: shows the result and refreshes every screen that may depend on it. */
export function useAcao<T, R = unknown>(
  executar: (dados: T) => Promise<R>,
  sucesso: string | ((resultado: R) => string),
) {
  const { message } = App.useApp();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: executar,
    onSuccess: async (resultado) => {
      void message.success(typeof sucesso === 'string' ? sucesso : sucesso(resultado));
      await consultas.invalidateQueries();
    },
    onError: (erro) => void message.error(erro.message),
  });
}
