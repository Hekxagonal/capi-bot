import { z } from 'zod';
import type { Pagina } from './api';

export const STATUS_POST = { rascunho: 'Rascunho', publicado: 'Publicado' } as const;
export type StatusPost = keyof typeof STATUS_POST;

/** SVG is left out on purpose: it can carry scripts. */
export const TIPOS_IMAGEM = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
} as const;
export type TipoImagem = keyof typeof TIPOS_IMAGEM;
export const MAXIMO_IMAGEM_MB = 5;

export const MAXIMO_TAGS = 10;

/** Texts of the card that chat apps show for a shared link. The dashboard previews the same. */
export const NOME_DO_SITE = 'Claude Builders Brasil';
export const DESCRICAO_DO_BLOG = 'Artigos da comunidade Claude Builders Brasil.';
export const tituloDaPrevia = (titulo: string) => `${titulo} · ${NOME_DO_SITE}`;
export const MAXIMO_POR_PAGINA = 50;

/** Background of the share image when the post has no color of its own. */
export const COR_DE_FUNDO_PADRAO = '#123b36';
/** Colors of the community, offered first when picking the background. */
export const CORES_DE_FUNDO = [
  '#123b36',
  '#1f6654',
  '#0b2826',
  '#2b1a1c',
  '#a94f37',
  '#d97757',
  '#f7c548',
  '#fbeecb',
];
export const corSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Use uma cor como #123b36')
  .transform((cor) => cor.toLowerCase());

/** "Função & MCP!" becomes "funcao-mcp". The same rule for posts and tags. */
export const slugificar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/, '');

export const slugSchema = z
  .string()
  .trim()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use só letras minúsculas, números e hífens');

export const tagsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(40)
      .refine((t) => slugificar(t) !== '', 'Tag sem letras ou números'),
  )
  .max(MAXIMO_TAGS);

export const postSchema = z.object({
  titulo: z.string().trim().min(3).max(160),
  /** Empty: made from the title. */
  slug: z.union([slugSchema, z.literal('')]),
  resumo: z.string().trim().max(300),
  conteudo: z.string().max(200_000),
  tags: tagsSchema,
  capaId: z.number().int().positive().nullable(),
  /** Sprite of the share image. Null: the default one. Absent: stays as it is. */
  spriteId: z.number().int().positive().nullable().optional(),
  /** Background of the share image, as #rrggbb. Absent: stays as it is. */
  corFundo: corSchema.optional(),
});

/** What the share image of a post is drawn from. */
export const previaPostSchema = z.object({
  titulo: z.string().trim().max(160),
  resumo: z.string().trim().max(300),
  spriteId: z.number().int().positive().nullable(),
  corFundo: corSchema,
});
export type DadosPreviaPost = z.infer<typeof previaPostSchema>;

export type DadosPost = z.infer<typeof postSchema>;

const listaDeTags = z
  .string()
  .max(500)
  .transform((v) => [...new Set(v.split(',').map(slugificar).filter(Boolean))]);

/** Query string of the post lists. Tags come as slugs separated by commas. */
export const filtroPostsSchema = z.object({
  busca: z.string().trim().max(100).optional(),
  tags: listaDeTags.optional(),
  /** "qualquer": posts with at least one of the tags. "todas": posts with every tag. */
  modoTags: z.enum(['qualquer', 'todas']).default('qualquer'),
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).max(MAXIMO_POR_PAGINA).default(10),
});

export const filtroPostsPainelSchema = filtroPostsSchema.extend({
  status: z.enum(['rascunho', 'publicado']).optional(),
});

export type FiltroPosts = z.infer<typeof filtroPostsPainelSchema>;

export interface TagPost {
  nome: string;
  slug: string;
}

export interface TagComContagem extends TagPost {
  posts: number;
}

export interface ResumoPost {
  id: number;
  slug: string;
  titulo: string;
  resumo: string;
  capaUrl: string | null;
  tags: TagPost[];
  autor: { nome: string };
  status: StatusPost;
  publicadoEm: string | null;
  atualizadoEm: string;
  /** Minutes, at 200 words per minute. */
  tempoLeitura: number;
}

export interface Post extends ResumoPost {
  conteudo: string;
  capaId: number | null;
  /** Sprite of the share image. Null: the default one. */
  spriteId: number | null;
  corFundo: string;
  criadoEm: string;
}

export type PaginaPosts = Pagina<ResumoPost> & { pagina: number };

export interface ImagemEnviada {
  id: number;
  url: string;
}

/** A post that has the image as its cover, in its text, or both. */
export interface PostDaImagem {
  id: number;
  titulo: string;
  status: StatusPost;
  naCapa: boolean;
  noTexto: boolean;
}

export interface ImagemGuardada extends ImagemEnviada {
  tipo: TipoImagem;
  /** Bytes. */
  tamanho: number;
  criadoEm: string;
  posts: PostDaImagem[];
}

const IMAGEM_GUARDADA = String.raw`(?:https?:\/\/[^\s\/"'()<>]+)?\/api\/publico\/imagens\/([a-f0-9]{64})\.(?:png|jpg|gif|webp)`;

/** Identifies an image sent to the dashboard by its address. Null for an image of another place. */
export const hashDaImagem = (url: string): string | null =>
  new RegExp(`^${IMAGEM_GUARDADA}$`).exec(url)?.[1] ?? null;

/**
 * Addresses of the images of a post, in the order they show up: in Markdown, in HTML, or a link to
 * an image sent to the dashboard. What is inside code is only an example, and stays out.
 */
export function imagensDoTexto(texto: string): string[] {
  const semCodigo = texto.replace(/^(`{3,}|~{3,})[\s\S]*?^\1|`[^`\n]+`/gm, '');
  const achadas = semCodigo.matchAll(
    new RegExp(
      String.raw`!\[[^\]]*\]\(\s*<?([^\s)>]+)|<img\b[^>]*?\ssrc\s*=\s*["']?([^"'\s>]+)|${IMAGEM_GUARDADA}`,
      'gi',
    ),
  );
  const unicas = new Map<string, string>();
  for (const [inteira, markdown, html] of achadas) {
    const url = markdown ?? html ?? inteira;
    const chave = hashDaImagem(url) ?? url;
    if (!unicas.has(chave)) unicas.set(chave, url);
  }
  return [...unicas.values()];
}
