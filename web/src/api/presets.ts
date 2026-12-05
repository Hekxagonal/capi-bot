import type { DadosPreset, Preset } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { pedir, useAcao } from './cliente';

export const usePresets = () =>
  useQuery({ queryKey: ['presets'], queryFn: () => pedir<Preset[]>('/api/presets') });

export const useSalvarPreset = () =>
  useAcao((dados: DadosPreset) => pedir<Preset>('/api/presets', 'PUT', dados), 'Preset salvo.');

export const useExcluirPreset = () =>
  useAcao((id: number) => pedir(`/api/presets/${id}`, 'DELETE'), 'Preset excluído.');
