import { NOME_DO_SITE, type IdiomaSelo } from '@cbb/shared';

/** What a chat app or a social network shows when someone shares an address of the site. */
export interface Previa {
  titulo: string;
  descricao: string;
  url: string;
  imagem: string;
  /** "article" for a blog post; "website" for the other pages. */
  tipo: 'article' | 'website';
  /** Portuguese when absent. Only the pages of the seals are also in English. */
  idioma?: IdiomaSelo;
}

const escapar = (texto: string) =>
  texto.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * These apps do not run the page's scripts, so the title, the summary and the image have to be
 * in the HTML that the server sends.
 */
export function comPrevia(html: string, previa: Previa) {
  const emIngles = previa.idioma === 'en';
  const meta = (atributo: 'name' | 'property', nome: string, valor: string) =>
    `<meta ${atributo}="${nome}" content="${escapar(valor)}" />`;
  const cabecalho = [
    `<title>${escapar(previa.titulo)}</title>`,
    meta('name', 'description', previa.descricao),
    meta('property', 'og:type', previa.tipo),
    meta('property', 'og:site_name', NOME_DO_SITE),
    meta('property', 'og:locale', emIngles ? 'en_US' : 'pt_BR'),
    meta('property', 'og:title', previa.titulo),
    meta('property', 'og:description', previa.descricao),
    meta('property', 'og:url', previa.url),
    meta('property', 'og:image', previa.imagem),
    meta('name', 'twitter:card', 'summary_large_image'),
  ].join('\n    ');
  return html
    .replace('<html lang="pt-BR">', `<html lang="${emIngles ? 'en' : 'pt-BR'}">`)
    .replace(/\s*<meta name="description"[^>]*>/, '')
    .replace(/<title>[^<]*<\/title>/, () => cabecalho);
}
