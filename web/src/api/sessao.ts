import type { Sessao } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { AO_VIVO, pedir } from './cliente';

export const useSessao = () =>
  useQuery({ queryKey: ['sessao'], queryFn: () => pedir<Sessao>('/api/sessao'), ...AO_VIVO });

export const usePodeEditar = () => useSessao().data?.podeEditar ?? false;

export async function sair() {
  await pedir('/auth/sair', 'POST');
  window.location.assign('/painel');
}
