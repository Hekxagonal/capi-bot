import type { Membro } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { AO_VIVO, pedir, useAcao } from './cliente';

export const useMembros = () =>
  useQuery({ queryKey: ['membros'], queryFn: () => pedir<Membro[]>('/api/membros'), ...AO_VIVO });

export const useBloquear = () =>
  useAcao(
    ({ id, motivo }: { id: string; motivo: string }) =>
      pedir(`/api/membros/${id}/bloqueio`, 'PUT', { motivo }),
    'Acesso ao bot bloqueado.',
  );

export const useDesbloquear = () =>
  useAcao((id: string) => pedir(`/api/membros/${id}/bloqueio`, 'DELETE'), 'Acesso liberado.');
