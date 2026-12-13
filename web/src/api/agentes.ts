import type { Agentes } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { AO_VIVO, pedir, useAcao } from './cliente';

export const useAgentes = () =>
  useQuery({ queryKey: ['agentes'], queryFn: () => pedir<Agentes>('/api/agentes'), ...AO_VIVO });

export const useDesconectarAgente = () =>
  useAcao((id: number) => pedir(`/api/agentes/${id}`, 'DELETE'), 'Agente desconectado.');
