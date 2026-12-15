import { z } from 'zod';
import { slugSchema, tagsSchema, type StatusPost, type TagPost } from './blog';

export const DESCRICAO_DOS_PROMPTS =
  'Prompts prontos para copiar, escolhidos pela comunidade Claude Builders Brasil.';
export const MAXIMO_TEXTO_PROMPT = 10_000;

export const promptSchema = z.object({
  titulo: z.string().trim().min(3).max(120),
  /** Empty: made from the title. */
  slug: z.union([slugSchema, z.literal('')]),
  descricao: z.string().trim().max(300),
  texto: z.string().max(MAXIMO_TEXTO_PROMPT),
  tags: tagsSchema,
});
export type DadosPrompt = z.infer<typeof promptSchema>;

/** Prompts use the same two states as the posts of the blog. */
export interface ResumoPrompt {
  id: number;
  slug: string;
  titulo: string;
  descricao: string;
  tags: TagPost[];
  autor: { nome: string };
  status: StatusPost;
  publicadoEm: string | null;
  atualizadoEm: string;
}

export interface Prompt extends ResumoPrompt {
  texto: string;
  criadoEm: string;
}
