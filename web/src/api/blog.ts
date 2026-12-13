import type {
  DadosPost,
  DadosPreviaPost,
  ImagemEnviada,
  PaginaPosts,
  Post,
  StatusPost,
  TagComContagem,
} from '@cbb/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ErroApi, pedir, useAcao } from './cliente';

export interface FiltroLista {
  busca: string;
  tags: string[];
  status?: StatusPost;
  pagina: number;
}

export const usePosts = ({ busca, tags, status, pagina }: FiltroLista) =>
  useQuery({
    queryKey: ['blog', 'posts', busca, tags, status, pagina],
    queryFn: () =>
      pedir<PaginaPosts>(
        `/api/blog/posts?${new URLSearchParams({
          pagina: String(pagina),
          porPagina: '20',
          ...(busca && { busca }),
          ...(tags.length && { tags: tags.join(',') }),
          ...(status && { status }),
        })}`,
      ),
    placeholderData: keepPreviousData,
  });

export const usePost = (id: number | null) =>
  useQuery({
    queryKey: ['blog', 'post', id],
    queryFn: () => pedir<Post>(`/api/blog/posts/${id}`),
    enabled: id !== null,
  });

export const useTagsBlog = () =>
  useQuery({
    queryKey: ['blog', 'tags'],
    queryFn: () => pedir<TagComContagem[]>('/api/blog/tags'),
  });

const comoEndereco = (imagem: Blob) =>
  new Promise<string>((resolver, recusar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(leitor.result as string);
    leitor.onerror = () => recusar(new Error('Não foi possível ler a imagem.'));
    leitor.readAsDataURL(imagem);
  });

/** The share image, drawn by the server from what is in the editor. */
export const usePreviaPost = (dados: DadosPreviaPost) =>
  useQuery({
    queryKey: ['blog', 'previa', dados],
    queryFn: async () => {
      const resposta = await fetch('/api/blog/previa', {
        method: 'POST',
        body: JSON.stringify(dados),
        headers: { 'Content-Type': 'application/json' },
      });
      if (!resposta.ok) throw new ErroApi(resposta.status, 'Não foi possível desenhar a imagem.');
      // As a data: address, which the page is allowed to show as an image.
      return comoEndereco(await resposta.blob());
    },
    placeholderData: keepPreviousData,
    staleTime: Infinity,
  });

export const useSalvarPost = () =>
  useAcao(
    ({ id, dados }: { id: number | null; dados: DadosPost }) =>
      id === null
        ? pedir<Post>('/api/blog/posts', 'POST', dados)
        : pedir<Post>(`/api/blog/posts/${id}`, 'PUT', dados),
    'Artigo salvo.',
  );

export const usePublicar = (publicar: boolean) =>
  useAcao(
    (id: number) =>
      pedir<Post>(`/api/blog/posts/${id}/${publicar ? 'publicar' : 'despublicar'}`, 'POST'),
    publicar ? 'Artigo publicado.' : 'Artigo voltou para rascunho.',
  );

export const useExcluirPost = () =>
  useAcao((id: number) => pedir(`/api/blog/posts/${id}`, 'DELETE'), 'Artigo excluído.');

/** The image goes as the body, with its own type. */
export async function enviarImagem(arquivo: File): Promise<ImagemEnviada> {
  const resposta = await fetch('/api/blog/imagens', {
    method: 'POST',
    body: arquivo,
    headers: { 'Content-Type': arquivo.type },
  });
  const dados = (await resposta.json().catch(() => null)) as { erro?: string } | null;
  if (!resposta.ok) {
    const erro =
      resposta.status === 413
        ? 'A imagem é grande demais.'
        : resposta.status === 415
          ? 'Envie uma imagem PNG, JPEG, GIF ou WebP.'
          : (dados?.erro ?? 'Não foi possível enviar a imagem.');
    throw new ErroApi(resposta.status, erro);
  }
  return dados as ImagemEnviada;
}
