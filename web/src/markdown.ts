import { MAXIMO_TAGS, slugSchema, type DadosPost } from '@cbb/shared';
import { parse } from 'yaml';

export type CamposMarkdown = Pick<DadosPost, 'titulo' | 'slug' | 'resumo' | 'conteudo' | 'tags'>;

const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Reads a .md file. Front matter (title, slug, description, tags) fills the other fields. */
export function lerMarkdown(arquivo: string): Partial<CamposMarkdown> {
  let conteudo = arquivo.charCodeAt(0) === 0xfeff ? arquivo.slice(1) : arquivo;
  let meta: Record<string, unknown> = {};
  const frente = /^---\r?\n([\s\S]*?)\r?\n---[^\S\r\n]*(?:\r?\n|$)/.exec(conteudo);
  if (frente) {
    try {
      const lido: unknown = parse(frente[1]!);
      if (lido && typeof lido === 'object') meta = lido as Record<string, unknown>;
    } catch {
      // Front matter that does not parse is left in the text, for the person to see.
    }
    if (Object.keys(meta).length) conteudo = conteudo.slice(frente[0].length);
  }
  let titulo = texto(meta.title ?? meta.titulo);
  if (!titulo) {
    // Without a title in the front matter, the first "# Heading" becomes the title.
    const cabecalho = /^\s*#\s+(.+?)\s*#*\s*(?:\r?\n|$)/.exec(conteudo);
    if (cabecalho) {
      titulo = cabecalho[1];
      conteudo = conteudo.slice(cabecalho[0].length);
    }
  }
  const brutas = meta.tags ?? meta.keywords;
  const tags = (
    Array.isArray(brutas) ? brutas : typeof brutas === 'string' ? brutas.split(',') : []
  )
    .map(texto)
    .filter((t): t is string => !!t)
    .slice(0, MAXIMO_TAGS);
  const slug = texto(meta.slug);
  return {
    conteudo: conteudo.replace(/^\s*\n/, ''),
    ...(titulo && { titulo }),
    ...(slug && slugSchema.safeParse(slug).success && { slug }),
    ...(texto(meta.description ?? meta.resumo ?? meta.summary) && {
      resumo: texto(meta.description ?? meta.resumo ?? meta.summary)!.slice(0, 300),
    }),
    ...(tags.length && { tags }),
  };
}
