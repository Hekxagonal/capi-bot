import type { Sprite } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { ErroApi, pedir, useAcao } from './cliente';

export const useSprites = () =>
  useQuery({ queryKey: ['sprites'], queryFn: () => pedir<Sprite[]>('/api/sprites') });

/** The PNG goes as the body, and the file name in the address. */
export async function enviarSprite(arquivo: File): Promise<Sprite> {
  const resposta = await fetch(`/api/sprites?${new URLSearchParams({ nome: arquivo.name })}`, {
    method: 'POST',
    body: arquivo,
    headers: { 'Content-Type': 'image/png' },
  });
  const dados = (await resposta.json().catch(() => null)) as { erro?: string } | null;
  if (!resposta.ok) {
    const erro =
      resposta.status === 413
        ? 'O arquivo é grande demais.'
        : (dados?.erro ?? 'Não foi possível enviar o sprite.');
    throw new ErroApi(resposta.status, erro);
  }
  return dados as Sprite;
}

export const useRenomearSprite = () =>
  useAcao(
    ({ id, nome }: { id: number; nome: string }) =>
      pedir<Sprite>(`/api/sprites/${id}`, 'PUT', { nome }),
    'Sprite renomeado.',
  );

export const useDefinirSpritePadrao = () =>
  useAcao(
    (id: number) => pedir<Sprite>(`/api/sprites/${id}/padrao`, 'PUT'),
    'Sprite padrão definido.',
  );

export const useExcluirSprite = () =>
  useAcao((id: number) => pedir(`/api/sprites/${id}`, 'DELETE'), 'Sprite excluído.');
