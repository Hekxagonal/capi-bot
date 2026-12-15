import type { DadosPrompt, Prompt, ResumoPrompt } from '@cbb/shared';
import { useQuery } from '@tanstack/react-query';
import { pedir, useAcao } from './cliente';

export const usePrompts = () =>
  useQuery({ queryKey: ['prompts'], queryFn: () => pedir<ResumoPrompt[]>('/api/prompts') });

export const usePrompt = (id: number | null) =>
  useQuery({
    queryKey: ['prompts', id],
    queryFn: () => pedir<Prompt>(`/api/prompts/${id}`),
    enabled: id !== null,
  });

export const useSalvarPrompt = () =>
  useAcao(
    ({ id, dados }: { id: number | null; dados: DadosPrompt }) =>
      id === null
        ? pedir<Prompt>('/api/prompts', 'POST', dados)
        : pedir<Prompt>(`/api/prompts/${id}`, 'PUT', dados),
    'Prompt salvo.',
  );

export const usePublicarPrompt = (publicar: boolean) =>
  useAcao(
    (id: number) =>
      pedir<Prompt>(`/api/prompts/${id}/${publicar ? 'publicar' : 'despublicar'}`, 'POST'),
    publicar ? 'Prompt publicado.' : 'Prompt voltou para rascunho.',
  );

export const useExcluirPrompt = () =>
  useAcao((id: number) => pedir(`/api/prompts/${id}`, 'DELETE'), 'Prompt excluído.');
