import { z } from 'zod';

export const TIPOS_SELO = { projeto: 'Projeto', expert: 'Expert' } as const;
export type TipoSelo = keyof typeof TIPOS_SELO;

/** READMEs are read anywhere, so the seals and their pages are also in English. */
export const IDIOMAS_SELO = { pt: 'Português', en: 'English' } as const;
export type IdiomaSelo = keyof typeof IDIOMAS_SELO;

/** What comes after the name, on the seal and on its page. */
export const FRASES_SELO: Record<IdiomaSelo, Record<TipoSelo, string>> = {
  pt: { projeto: 'é um Projeto da comunidade', expert: 'é um expert da comunidade' },
  en: { projeto: 'is a community project', expert: 'is a community expert' },
};

/** The same, with the name of the community, for where the drawing does not show it. */
export const fraseCompletaDoSelo = (
  { tipo, nome }: Pick<DadosSelo, 'tipo' | 'nome'>,
  idioma: IdiomaSelo,
) =>
  idioma === 'pt'
    ? `${nome} ${FRASES_SELO.pt[tipo]} Claude Builders Brasil`
    : `${nome} is a Claude Builders Brasil community ${tipo === 'expert' ? 'expert' : 'project'}`;

/** "pequeno.png" is the seal in Portuguese, and "pequeno-en.png" is the same one in English. */
export const imagemNoIdioma = (url: string, idioma: IdiomaSelo) =>
  idioma === 'pt' ? url : url.replace(/\.png$/, `-${idioma}.png`);

export const TAMANHOS_SELO = { pequeno: 'Pequeno', grande: 'Grande' } as const;
export type TamanhoSelo = keyof typeof TAMANHOS_SELO;

/** How many image pixels each pixel of the drawing takes. The larger one is for dense screens. */
export const ESCALAS_SELO = [2, 4] as const;

const semProtocolo = (texto: string) =>
  texto.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/?([?#].*)?$/, '');

/** "https://github.com/ana/app" and "@ana" become "ana/app" and "ana". */
const limparGithub = (texto: string) =>
  semProtocolo(texto)
    .replace(/^github\.com\//i, '')
    .replace(/^@/, '');

/** "@ana" becomes "ana". An invite keeps its address, always as discord.gg/codigo. */
const limparDiscord = (texto: string) =>
  semProtocolo(texto)
    .replace(/^discord\.com\/invite\//i, 'discord.gg/')
    .replace(/^@/, '');

/** "https://br.linkedin.com/in/ana/" and "@ana" become "ana". */
const limparLinkedin = (texto: string) =>
  semProtocolo(texto)
    .replace(/^([a-z]{2}\.)?linkedin\.com\/in\//i, '')
    .replace(/^@/, '');

/** Only what the pixel font can draw: Latin letters, numbers and common symbols. */
export const nomeSeloSchema = z
  .string()
  .trim()
  .normalize('NFC')
  .min(1)
  .max(40)
  .regex(
    /^[ -~¡-¬®-ÿ–—•…€]+$/,
    'Use só letras, números e símbolos comuns. A fonte do selo não tem emoji nem aspas curvas.',
  );

export const githubSeloSchema = z
  .string()
  .trim()
  .transform(limparGithub)
  .pipe(
    z
      .string()
      .max(80)
      .regex(
        /^([a-z\d][a-z\d-]{0,38}(\/[\w.-]+)?)?$/i,
        'Use o usuário, usuario/repositorio ou o endereço do GitHub.',
      ),
  );

export const discordSeloSchema = z
  .string()
  .trim()
  .transform(limparDiscord)
  .pipe(
    z
      .string()
      .max(40)
      .regex(
        /^([\w.]{2,32}|discord\.gg\/[\w-]+)?$/i,
        'Use o nome de usuário do Discord ou um convite discord.gg.',
      ),
  );

export const linkedinSeloSchema = z
  .string()
  .trim()
  .transform(limparLinkedin)
  .pipe(
    z
      .string()
      .max(40, 'O endereço do LinkedIn pode ter até 40 caracteres. Dá para encurtar no perfil.')
      .regex(
        /^([a-z\d-]{3,})?$/i,
        'Use o endereço do perfil no LinkedIn (linkedin.com/in/usuario), sem acentos.',
      ),
  );

export const tipoSeloSchema = z.enum(Object.keys(TIPOS_SELO) as [TipoSelo, ...TipoSelo[]]);

/** Side of the close-up of the small seal, always square, in pixels of the seal. */
export const LADO_RETRATO_SELO = 48;
/** Sides that the square picked over the capybara can have, in pixels of its drawing. */
export const LADO_RECORTE_SELO = { minimo: 40, padrao: 48, maximo: 136 } as const;

/** Where the capybara goes, in pixels of its drawing. The scenery of each type is fixed. */
export const ajustesArteSeloSchema = z.object({
  /** Top left corner of the close-up. Negative leaves some sky. Absent: centered at the top. */
  recorteX: z.number().int().min(-56).max(112).optional(),
  recorteY: z.number().int().min(-56).max(112).optional(),
  /** A larger square shows more of the capybara, and a smaller one gets closer to it. */
  recorteLado: z
    .number()
    .int()
    .min(LADO_RECORTE_SELO.minimo)
    .max(LADO_RECORTE_SELO.maximo)
    .default(LADO_RECORTE_SELO.padrao),
  /** How far it leaves the middle of the light, in the large seal. Negative goes to the left. */
  grandeX: z.number().int().min(-60).max(60).default(0),
});
export type AjustesArteSelo = Required<z.output<typeof ajustesArteSeloSchema>>;

export const arteSeloSchema = z.object({
  spriteId: z.number().int().positive(),
  ajustes: ajustesArteSeloSchema,
});
export type DadosArteSelo = z.output<typeof arteSeloSchema>;

/** The capybara in use in a type of seal. */
export interface ArteSelo {
  id: number;
  /** Null when the sprite was deleted. The seals keep a copy of it. */
  spriteId: number | null;
  ajustes: AjustesArteSelo;
  criadoEm: string;
  autorNome: string;
}
/** Null: nobody picked the capybara yet, and the type cannot be issued. */
export type ArtesSelo = Record<TipoSelo, ArteSelo | null>;

/**
 * The texts are all that changes from one seal to another. The art of each type is fixed. The
 * preview takes this one, while the links are still being typed.
 */
export const previaSeloSchema = z
  .object({
    tipo: tipoSeloSchema,
    nome: nomeSeloSchema,
    github: githubSeloSchema.default(''),
    discord: discordSeloSchema.default(''),
    linkedin: linkedinSeloSchema.default(''),
  })
  // A project has only GitHub. The other links are of people.
  .transform((selo) => (selo.tipo === 'expert' ? selo : { ...selo, discord: '', linkedin: '' }));

export type DadosSelo = z.output<typeof previaSeloSchema>;

export const FALTA_LINK_SELO: Record<TipoSelo, string> = {
  projeto: 'Informe o GitHub do projeto.',
  expert: 'Informe o GitHub, o Discord ou o LinkedIn da pessoa.',
};

export const GITHUB_DE_PESSOA = 'No selo de expert, use o perfil da pessoa, sem o repositório.';

/** Without a link, anyone with the same name could use the seal. */
export const seloSchema = previaSeloSchema.superRefine((selo, ctx) => {
  const { tipo, github, discord, linkedin } = selo;
  const recusar = (message: string) => ctx.addIssue({ code: 'custom', path: ['github'], message });
  if (!github && !discord && !linkedin) recusar(FALTA_LINK_SELO[tipo]);
  if (tipo === 'expert' && github.includes('/')) recusar(GITHUB_DE_PESSOA);
});

export type RedeSelo = 'github' | 'discord' | 'linkedin';
export interface LinkSelo {
  rede: RedeSelo;
  nome: string;
  /** As the seal shows it. */
  texto: string;
  /** Null for a Discord user name, which has no address. */
  url: string | null;
}

/**
 * People show up as @name, and the icon tells the site. Not in Discord: user names there can start
 * with a dot, and "@.ana" looks like a mistake.
 */
export function linksDoSelo({ tipo, github, discord, linkedin }: DadosSelo): LinkSelo[] {
  const links: LinkSelo[] = [];
  if (github) {
    const endereco = `github.com/${github}`;
    const pessoa = tipo === 'expert' && !github.includes('/');
    const texto = pessoa ? `@${github}` : endereco;
    links.push({ rede: 'github', nome: 'GitHub', texto, url: `https://${endereco}` });
  }
  if (discord) {
    const url = discord.includes('/') ? `https://${discord}` : null;
    links.push({ rede: 'discord', nome: 'Discord', texto: discord, url });
  }
  if (linkedin) {
    const url = `https://www.linkedin.com/in/${linkedin}`;
    links.push({ rede: 'linkedin', nome: 'LinkedIn', texto: `@${linkedin}`, url });
  }
  return links;
}

export interface Selo extends DadosSelo {
  id: number;
  criadoEm: string;
  atualizadoEm: string;
  /** Who issued it. */
  autorNome: string;
  /** Address of its public page. */
  pagina: string;
  /** False when the capybara of the type changed after this seal was issued. */
  arteAtual: boolean;
}

/**
 * What happened to the Discord role of the person in an expert seal. "fora": not in the server;
 * "pendente": has not accepted the rules yet; "sem_usuario": the seal has no user name.
 */
export type CargoDoSelo = 'dado' | 'fora' | 'pendente' | 'sem_usuario' | 'falha';

export interface SeloSalvo extends Selo {
  /** Null in a project seal. */
  cargo: CargoDoSelo | null;
}

/** Commits that link two seals: in the page of an expert, a project; in the one of a project, an expert. */
export interface ContribuicaoDoSelo {
  nome: string;
  github: string;
  /** Address of the page of the other seal. */
  pagina: string;
  commits: number;
}

export interface ContribuicoesDoSelo {
  /** Commits of the whole list. */
  total: number;
  /** The ones with more commits first. */
  itens: ContribuicaoDoSelo[];
}

/** What anyone can see of a seal, to use it in a README. The images are the Portuguese ones. */
export interface SeloPublico extends DadosSelo {
  atualizadoEm: string;
  pagina: string;
  /** The addresses stay the same when the seal is edited, and the images change by themselves. */
  imagens: Record<TamanhoSelo, { url: string; largura: number }>;
  /** Null without commits, or before GitHub is read for the first time. */
  contribuicoes: ContribuicoesDoSelo | null;
}

/** A seal in the public list. The rest is on its page. */
export interface SeloListado extends DadosSelo {
  atualizadoEm: string;
  pagina: string;
  /** The small image, in Portuguese. */
  imagem: string;
}

export interface PaginaSelos {
  itens: SeloListado[];
  total: number;
  porPagina: number;
}

/** What shows when someone shares the pages of the seals. */
export const PREVIA_DOS_SELOS: Record<
  IdiomaSelo,
  { oficial: string; lista: string; descricao: string }
> = {
  pt: {
    oficial: 'Este selo é oficial!',
    lista: 'Selos oficiais',
    descricao:
      'Veja os selos oficiais da Claude Builders Brasil e confira se um selo é verdadeiro.',
  },
  en: {
    oficial: 'This badge is official!',
    lista: 'Official badges',
    descricao: 'See the official badges of Claude Builders Brasil and check if a badge is real.',
  },
};

/** Query string of the public list. A page that is not a number is the first one. */
export const filtroSelosSchema = z.object({
  busca: z.string().trim().max(200).default(''),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
});
export type FiltroSelos = z.output<typeof filtroSelosSchema>;

/** Without accents and in lower case, to compare what people type. */
export const semAcento = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const escaparHtml = (texto: string) =>
  texto.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * The seal as a link to its page. GitHub keeps these tags and attributes in a README. The image is
 * the one for dense screens, in the size of the normal one. The page has no language in the address:
 * it follows the browser of who opens it.
 */
export function htmlDoSelo(selo: SeloPublico, tamanho: TamanhoSelo, idioma: IdiomaSelo) {
  const { url, largura } = selo.imagens[tamanho];
  const alt = escaparHtml(fraseCompletaDoSelo(selo, idioma));
  const imagem = imagemNoIdioma(url, idioma).replace(/\.png$/, '@2x.png');
  return `<a href="${selo.pagina}"><img src="${imagem}" alt="${alt}" width="${largura}"></a>`;
}

/** Null: the image is not one of the seals issued by the dashboard. */
export interface VerificacaoSelo {
  selo: Selo | null;
}
