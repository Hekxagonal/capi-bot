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

/** What anyone sees in the page of a prompt. */
export interface PromptPublico extends Prompt {
  /** Published posts that cite it, newest first. */
  artigos: { titulo: string; slug: string }[];
}

/**
 * A post cites a prompt with a code block in the language "prompt:<slug>". What is inside is the
 * part shown in the post; with nothing inside, the beginning of the prompt is shown.
 */
const CITACAO = 'prompt:';

/** The slug in the language of a code block, or null when the block is ordinary code. */
export const slugDaCitacao = (linguagem: string): string | null => {
  const slug = linguagem.startsWith(CITACAO) ? linguagem.slice(CITACAO.length) : '';
  return slugSchema.safeParse(slug).success ? slug : null;
};

export function citarPrompt(slug: string, trecho = ''): string {
  // A fence longer than any other in the text, so that the text cannot close it.
  const maior = Math.max(2, ...(trecho.match(/`+/g) ?? []).map((crases) => crases.length));
  const cerca = '`'.repeat(maior + 1);
  const texto = trecho.trim();
  return `${cerca}${CITACAO}${slug}\n${texto && `${texto}\n`}${cerca}`;
}

/** Slugs of the prompts that a post cites. An example inside another code block does not count. */
export function promptsCitados(markdown: string): string[] {
  const slugs = new Set<string>();
  let aberta: string | null = null;
  for (const linha of markdown.split(/\r?\n/)) {
    const [, cerca, resto = ''] = /^[\s>]*(`{3,}|~{3,})(.*)$/.exec(linha) ?? [];
    if (!cerca) continue;
    if (aberta) {
      if (cerca.startsWith(aberta) && !resto.trim()) aberta = null;
      continue;
    }
    aberta = cerca;
    const slug = slugDaCitacao(resto.trim().split(/\s/)[0]!);
    if (slug) slugs.add(slug);
  }
  return [...slugs];
}
