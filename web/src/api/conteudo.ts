import type { ConteudoAtual, VersaoConteudo } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { pedir, useAcao } from './cliente';

export const useConteudo = () =>
  useQuery({ queryKey: ['conteudo'], queryFn: () => pedir<ConteudoAtual[]>('/api/conteudo') });

export const useVersoes = (chave: string) =>
  useQuery({
    queryKey: ['conteudo', 'versoes', chave],
    queryFn: () =>
      pedir<VersaoConteudo[]>(`/api/conteudo/versoes?${new URLSearchParams({ chave })}`),
  });

export const useSalvarConteudo = () =>
  useAcao(
    (dados: { chave: string; texto: string }) => pedir('/api/conteudo', 'PUT', dados),
    'Nova versão salva. Já vale na próxima pergunta.',
  );

export const useRestaurarConteudo = () =>
  useAcao(
    (dados: { chave: string; versaoId: number }) => pedir('/api/conteudo/restaurar', 'POST', dados),
    'Versão restaurada.',
  );
