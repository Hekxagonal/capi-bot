import type { Configuracoes } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { pedir, useAcao } from './cliente';

export const useConfiguracoes = () =>
  useQuery({
    queryKey: ['configuracoes'],
    queryFn: () => pedir<Configuracoes>('/api/configuracoes'),
  });

export const useSalvarConfiguracoes = () =>
  useAcao(
    (dados: Configuracoes) => pedir('/api/configuracoes', 'PUT', dados),
    'Configurações salvas. Já valem na próxima pergunta.',
  );
