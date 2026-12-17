import type { IdiomaSelo } from '@cbb/shared';

const escolhido = (): IdiomaSelo | null => {
  const lang = new URLSearchParams(window.location.search).get('lang');
  return lang === 'pt' || lang === 'en' ? lang : null;
};

/** Only the pages of the seals have a version in English: READMEs bring people from anywhere. */
export const idiomaDaPagina = (): IdiomaSelo =>
  escolhido() ?? (/^pt\b/i.test(navigator.language) ? 'pt' : 'en');

/** The address in a language. Without one, it keeps the choice made in this page, if any. */
export function comIdioma(endereco: string, idioma = escolhido()) {
  if (!idioma) return endereco;
  const url = new URL(endereco, window.location.origin);
  url.searchParams.set('lang', idioma);
  return `${url.pathname}${url.search}`;
}

const pt = {
  pequeno: 'Pequeno',
  grande: 'Grande',
  copiado: 'Copiado!',
  copieAbaixo: 'Copie o texto abaixo:',
  carregando: 'Carregando…',
  outrasPaginas: 'Outras páginas',
  voltar: 'Voltar',
  paraOInicio: 'Para a página inicial',
  todos: 'Todos os selos',

  oficial: 'Este selo é oficial!',
  origem: '',
  selo: 'Selo',
  tamanho: 'Tamanho do selo',
  links: 'Links',
  copiar: 'Copiar',
  usar: 'Usar este selo',
  copiarHtml: 'Copiar HTML',
  paraReadme: 'Para o README do GitHub',
  copiarLink: 'Copiar link',
  enderecoDaImagem: 'Endereço público da imagem',
  commits: (total: number) =>
    `${total.toLocaleString('pt-BR')} ${total === 1 ? 'commit' : 'commits'}`,
  noGithub: 'no GitHub',
  naoEncontrado: 'Selo não encontrado',
  naoEOficial: 'Este endereço não é de um selo oficial da comunidade, ou o selo foi excluído.',
  erroNoSelo: 'Não foi possível carregar o selo. Atualize a página.',
  procureOutro: 'Procure ou confira outro',

  oficiais: 'Selos oficiais',
  confira: 'Confira se um selo é verdadeiro: procure pelo nome, pelo usuário ou cole o link.',
  campo: 'Nome, @ ou link',
  campoCompleto: 'Nome, usuário do GitHub, Discord ou LinkedIn, ou link',
  buscar: 'Buscar',
  limpar: 'Limpar a busca',
  erroNosSelos: 'Não foi possível carregar os selos. Atualize a página.',
  nenhum: (busca: string) => `Nenhum selo oficial corresponde a “${busca}”.`,
  podeSerFalso:
    'Se você viu esse selo em algum lugar, ele pode ser falso, ter sido alterado ou excluído. Confira também se o texto está certo.',
  vazio: 'Ainda não há selos registrados.',
  quantos: (total: number) => (total === 1 ? '1 selo oficial' : `${total} selos oficiais`),
  compare: 'Compare o nome e os links com os de onde você viu o selo.',
  paginas: 'Páginas',
  anterior: 'Anterior',
  proxima: 'Próxima',
  pagina: (n: number, total: number) => `Página ${n} de ${total}`,
};

const en: typeof pt = {
  pequeno: 'Small',
  grande: 'Large',
  copiado: 'Copied!',
  copieAbaixo: 'Copy the text below:',
  carregando: 'Loading…',
  outrasPaginas: 'Other pages',
  voltar: 'Home page',
  paraOInicio: 'In Portuguese',
  todos: 'All badges',

  oficial: 'This badge is official!',
  origem: 'Claude Builders Brasil is a Brazilian community of people who build with Claude.',
  selo: 'Badge',
  tamanho: 'Badge size',
  links: 'Links',
  copiar: 'Copy',
  usar: 'Use this badge',
  copiarHtml: 'Copy HTML',
  paraReadme: 'For a GitHub README',
  copiarLink: 'Copy link',
  enderecoDaImagem: 'Public image address',
  commits: (total) => `${total.toLocaleString('en-US')} ${total === 1 ? 'commit' : 'commits'}`,
  noGithub: 'on GitHub',
  naoEncontrado: 'Badge not found',
  naoEOficial: 'This is not the address of an official community badge, or the badge was deleted.',
  erroNoSelo: 'The badge could not be loaded. Refresh the page.',
  procureOutro: 'Find or check another one',

  oficiais: 'Official badges',
  confira: 'Check if a badge is real: search by name or username, or paste the link.',
  campo: 'Name, @ or link',
  campoCompleto: 'Name, GitHub, Discord or LinkedIn username, or link',
  buscar: 'Search',
  limpar: 'Clear the search',
  erroNosSelos: 'The badges could not be loaded. Refresh the page.',
  nenhum: (busca) => `No official badge matches “${busca}”.`,
  podeSerFalso:
    'If you saw this badge somewhere, it may be fake, or it may have been changed or deleted. Also check if the text is right.',
  vazio: 'There are no badges yet.',
  quantos: (total) => (total === 1 ? '1 official badge' : `${total} official badges`),
  compare: 'Compare the name and the links with the ones where you saw the badge.',
  paginas: 'Pages',
  anterior: 'Previous',
  proxima: 'Next',
  pagina: (n, total) => `Page ${n} of ${total}`,
};

export const TEXTOS: Record<IdiomaSelo, typeof pt> = { pt, en };
