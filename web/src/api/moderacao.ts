import type {
  AbaOcorrencias,
  AcaoOcorrencia,
  ContagemUsuario,
  DadosFiltro,
  Filtro,
  PaginaOcorrencias,
  ResultadoTeste,
  ResumoModeracao,
} from '@cbb/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AO_VIVO, pedir, useAcao } from './cliente';

export const useResumoModeracao = () =>
  useQuery({
    queryKey: ['moderacao', 'resumo'],
    queryFn: () => pedir<ResumoModeracao>('/api/moderacao/resumo'),
    ...AO_VIVO,
  });

export const useOcorrencias = (aba: AbaOcorrencias, pagina: number, usuarioId?: string) =>
  useQuery({
    queryKey: ['moderacao', 'ocorrencias', aba, pagina, usuarioId],
    queryFn: () =>
      pedir<PaginaOcorrencias>(
        `/api/moderacao/ocorrencias?${new URLSearchParams({
          aba,
          pagina: String(pagina),
          ...(usuarioId && { usuarioId }),
        })}`,
      ),
    ...AO_VIVO,
  });

export const useContagens = () =>
  useQuery({
    queryKey: ['moderacao', 'usuarios'],
    queryFn: () => pedir<ContagemUsuario[]>('/api/moderacao/usuarios'),
    ...AO_VIVO,
  });

const SUCESSO: Record<AcaoOcorrencia['acao'], string> = {
  ignorar: 'Ocorrência marcada como resolvida.',
  apagar: 'Mensagem apagada.',
  suspender: 'Pessoa suspensa.',
  banir: 'Pessoa banida.',
};

export const useAgir = (acao: AcaoOcorrencia['acao']) =>
  useAcao(
    ({ id, ...pedido }: AcaoOcorrencia & { id: number }) =>
      pedir(`/api/moderacao/ocorrencias/${id}/acao`, 'POST', pedido),
    SUCESSO[acao],
  );

export const useFiltros = () =>
  useQuery({
    queryKey: ['moderacao', 'filtros'],
    queryFn: () => pedir<Filtro[]>('/api/moderacao/filtros'),
  });

export const useSalvarFiltro = () =>
  useAcao(
    (dados: DadosFiltro) => pedir<Filtro>('/api/moderacao/filtros', 'PUT', dados),
    'Filtro salvo.',
  );

export const useExcluirFiltro = () =>
  useAcao((id: number) => pedir(`/api/moderacao/filtros/${id}`, 'DELETE'), 'Filtro excluído.');

export const useTestarFiltros = () =>
  useMutation({
    mutationFn: (texto: string) =>
      pedir<ResultadoTeste>('/api/moderacao/filtros/testar', 'POST', { texto }),
  });
