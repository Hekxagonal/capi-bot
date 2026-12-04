import type { DadosEvento, Evento } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { AO_VIVO, pedir, useAcao } from './cliente';

export const useEventos = () =>
  useQuery({ queryKey: ['eventos'], queryFn: () => pedir<Evento[]>('/api/eventos'), ...AO_VIVO });

export const useSalvarEvento = () =>
  useAcao(
    ({ id, dados }: { id?: number; dados: DadosEvento }) =>
      id ? pedir(`/api/eventos/${id}`, 'PUT', dados) : pedir('/api/eventos', 'POST', dados),
    'Evento salvo.',
  );

export const useCancelarEvento = () =>
  useAcao((id: number) => pedir(`/api/eventos/${id}/cancelar`, 'POST'), 'Evento cancelado.');
