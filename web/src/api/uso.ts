import type { PaginaAuditoria, PaginaUso, ResumoUso } from '@cbb/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AO_VIVO, pedir } from './cliente';

export interface FiltroUso {
  pagina: number;
  de?: string;
  ate?: string;
  usuarioId?: string;
}

export const useResumo = () =>
  useQuery({ queryKey: ['resumo'], queryFn: () => pedir<ResumoUso>('/api/resumo'), ...AO_VIVO });

export const useUso = (filtro: FiltroUso) =>
  useQuery({
    queryKey: ['uso', filtro],
    queryFn: () => {
      const preenchidos = Object.entries(filtro).filter(([, v]) => v !== undefined);
      return pedir<PaginaUso>(`/api/uso?${new URLSearchParams(preenchidos)}`);
    },
    placeholderData: keepPreviousData,
    ...AO_VIVO,
  });

export const useAuditoria = (pagina: number) =>
  useQuery({
    queryKey: ['auditoria', pagina],
    queryFn: () => pedir<PaginaAuditoria>(`/api/auditoria?pagina=${pagina}`),
    placeholderData: keepPreviousData,
    ...AO_VIVO,
  });
