import { z } from 'zod';

export const TIPOS_SELO = { projeto: 'Projeto', expert: 'Expert' } as const;
export type TipoSelo = keyof typeof TIPOS_SELO;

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

export const tipoSeloSchema = z.enum(Object.keys(TIPOS_SELO) as [TipoSelo, ...TipoSelo[]]);

/** Largest drawing that fits in a seal, without its transparent border. */
export const MAXIMO_SPRITE_SELO = { largura: 112, altura: 122 } as const;

const ajuste = z.number().int().min(-60).max(60).default(0);

/** How many pixels the capybara leaves its usual place. The scenery of each type is fixed. */
export const ajustesArteSeloSchema = z.object({
  /** In the large seal, where it always stands on the ground. */
  grandeX: ajuste,
  /** In the close-up of the small seal. */
  rostoX: ajuste,
  rostoY: ajuste,
});
export type AjustesArteSelo = z.output<typeof ajustesArteSeloSchema>;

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

/** The texts are all that changes from one seal to another. The art of each type is fixed. */
export const seloSchema = z
  .object({
    tipo: tipoSeloSchema,
    nome: nomeSeloSchema,
    github: githubSeloSchema.default(''),
    discord: discordSeloSchema.default(''),
  })
  // Only the expert seal has room for Discord.
  .transform((selo) => (selo.tipo === 'expert' ? selo : { ...selo, discord: '' }));

export type DadosSelo = z.output<typeof seloSchema>;

export interface Selo extends DadosSelo {
  id: number;
  criadoEm: string;
  atualizadoEm: string;
  /** Who issued it. */
  autorNome: string;
  /** False when the capybara of the type changed after this seal was issued. */
  arteAtual: boolean;
}

/** Null: the image is not one of the seals issued by the dashboard. */
export interface VerificacaoSelo {
  selo: Selo | null;
}
