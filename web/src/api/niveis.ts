import type { Niveis } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { AO_VIVO, pedir } from './cliente';

export const useNiveis = () =>
  useQuery({ queryKey: ['niveis'], queryFn: () => pedir<Niveis>('/api/niveis'), ...AO_VIVO });
