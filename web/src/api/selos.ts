import type {
  ArteSelo,
  ArtesSelo,
  DadosArteSelo,
  DadosSelo,
  Selo,
  SeloSalvo,
  TamanhoSelo,
  TipoSelo,
  VerificacaoSelo,
} from '@cbb/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ErroApi, pedir, pedirImagem, useAcao } from './cliente';

export const useSelos = () =>
  useQuery({ queryKey: ['selos'], queryFn: () => pedir<Selo[]>('/api/selos') });

/** The capybara in use in each type of seal. */
export const useArtesDosSelos = () =>
  useQuery({ queryKey: ['selos', 'artes'], queryFn: () => pedir<ArtesSelo>('/api/selos/artes') });

/** The sprite in the size it has in the seals. */
export const desenhoDoSelo = (spriteId: number) => `/api/selos/desenhos/${spriteId}`;

export const usePreviaDaArte = (
  tipo: TipoSelo,
  dados: DadosArteSelo | null,
  tamanho: TamanhoSelo,
) =>
  useQuery({
    queryKey: ['selos', 'artes', 'previa', tipo, dados, tamanho],
    queryFn: () => pedirImagem(`/api/selos/artes/${tipo}/previa?tamanho=${tamanho}`, dados),
    enabled: !!dados,
    retry: false,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
  });

export const useDefinirArte = (tipo: TipoSelo) =>
  useAcao(
    (dados: DadosArteSelo) => pedir<ArteSelo>(`/api/selos/artes/${tipo}`, 'PUT', dados),
    'Capivara do selo salva.',
  );

/** The server draws the image again each time. The date makes an edited seal a new address. */
export const imagemDoSelo = (selo: Selo, tamanho: TamanhoSelo, escala = 2) =>
  `/api/selos/${selo.id}/imagem?${new URLSearchParams({
    tamanho,
    escala: String(escala),
    v: selo.atualizadoEm,
  })}`;

export const usePreviaSelo = (dados: DadosSelo, tamanho: TamanhoSelo) =>
  useQuery({
    queryKey: ['selos', 'previa', dados, tamanho],
    queryFn: () => pedirImagem(`/api/selos/previa?tamanho=${tamanho}`, dados),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
  });

export const useSalvarSelo = (id: number | null) =>
  useAcao(
    (dados: DadosSelo) =>
      id === null
        ? pedir<SeloSalvo>('/api/selos', 'POST', dados)
        : pedir<SeloSalvo>(`/api/selos/${id}`, 'PUT', dados),
    id === null
      ? 'Selo registrado. Abra a página dele para copiar o código do README.'
      : 'Selo salvo.',
  );

export const useExcluirSelo = () =>
  useAcao((id: number) => pedir(`/api/selos/${id}`, 'DELETE'), 'Selo excluído.');

/** The PNG goes as the body. */
export async function verificarSelo(arquivo: File): Promise<VerificacaoSelo> {
  const resposta = await fetch('/api/selos/verificar', {
    method: 'POST',
    body: arquivo,
    headers: { 'Content-Type': 'image/png' },
  });
  const dados = (await resposta.json().catch(() => null)) as { erro?: string } | null;
  if (!resposta.ok) {
    const erro =
      resposta.status === 413
        ? 'O arquivo é grande demais para ser um selo.'
        : (dados?.erro ?? 'Não foi possível verificar a imagem.');
    throw new ErroApi(resposta.status, erro);
  }
  return dados as unknown as VerificacaoSelo;
}
