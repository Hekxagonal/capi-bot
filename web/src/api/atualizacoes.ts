import type { StatusAtualizacoes, VerificacaoAtualizacoes } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { AO_VIVO, pedir, useAcao } from './cliente';

export const useAtualizacoes = () =>
  useQuery({
    queryKey: ['atualizacoes'],
    queryFn: () => pedir<StatusAtualizacoes>('/api/atualizacoes'),
    ...AO_VIVO,
  });

export const useVerificarAtualizacoes = () =>
  useAcao(
    () => pedir<VerificacaoAtualizacoes>('/api/atualizacoes/verificar', 'POST'),
    ({ destaques }) =>
      destaques
        ? `Resumo publicado em #atualizações, com ${destaques} ${destaques === 1 ? 'destaque' : 'destaques'}.`
        : 'Nenhuma novidade para publicar.',
  );
