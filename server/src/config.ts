import { existsSync } from 'node:fs';
import { configuracoesSchema, type Configuracoes } from '@cbb/shared';
import { z } from 'zod';
import { caminhoServidor } from './paths';

export interface Preco {
  entrada: number;
  saida: number;
  escritaCache: number;
  leituraCache: number;
}

/** US$ per million tokens. To use another model, add its prices here first. */
export const PRECOS: Record<string, Preco> = {
  // Prompts of up to 100k tokens. The bot caps prompts well below that.
  'claude-haiku-5-5': { entrada: 0.1, saida: 0.5, escritaCache: 0.125, leituraCache: 0.01 },
};

const id = z.string().regex(/^\d{17,20}$/, 'deve ser um ID do Discord (17 a 20 dígitos)');
const segredo = z.string().min(1);
const booleano = z.enum(['true', 'false']).transform((v) => v === 'true');

const basicoSchema = z.object({
  DISCORD_TOKEN: segredo,
  DISCORD_GUILD_ID: id,
  DATABASE_PATH: z.string().default(caminhoServidor('../data/bot.db')),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

/** Roles the bot gives without anyone asking. Each must grant nothing. */
export const CARGOS_AUTOMATICOS = [
  'CARGO_MEMBRO_ID',
  'CARGO_INICIANTE_ID',
  'CARGO_INTERMEDIARIO_ID',
  'CARGO_AVANCADO_ID',
  'CARGO_EXPERT_ID',
] as const;

const ambienteSchema = basicoSchema
  .extend({
    DISCORD_CLIENT_ID: id,
    DISCORD_CLIENT_SECRET: segredo,
    ANTHROPIC_API_KEY: segredo,
    SESSION_SECRET: z.string().min(32, 'use pelo menos 32 caracteres'),
    PUBLIC_URL: z.url({ protocol: /^https?$/ }).transform((v) => new URL(v).origin),
    /** Address of the public pages, when they live on another host than the dashboard. */
    SITE_URL: z
      .url({ protocol: /^https?$/ })
      .transform((v) => new URL(v).origin)
      .optional(),

    CARGO_ORGANIZACAO_ID: id,
    CARGO_MODERACAO_ID: id,
    /** Given by the bot to everyone who joins. It must grant nothing: the bot checks before each use. */
    CARGO_MEMBRO_ID: id,
    /** Programming levels, chosen by each person in a questionnaire. Same rule as Membro. */
    CARGO_INICIANTE_ID: id,
    CARGO_INTERMEDIARIO_ID: id,
    CARGO_AVANCADO_ID: id,
    /** Given to who has an expert seal. Same rule as Membro. */
    CARGO_EXPERT_ID: id,
    CANAL_PERGUNTAS_ID: id,
    CANAL_BOAS_VINDAS_ID: id,
    CANAL_AGENDA_ID: id,
    CANAL_LOGS_ID: id,
    CANAL_PALCO_ID: id,
    CANAL_SALA_DE_CODIGO_ID: id,
    /** Where the bot posts the news. Empty, it posts none. */
    CANAL_ATUALIZACOES_ID: id.optional(),

    CLAUDE_MODEL: z
      .string()
      .default('claude-haiku-5-5')
      .refine((m) => m in PRECOS, 'modelo sem preço cadastrado em server/src/config.ts'),
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().default(3000),
    TRUST_PROXY: booleano.default(false),
    PAINEL_MODERACAO_LEITURA: booleano.default(false),
    /** Address of a blog kept on another site. /blog sends people there; empty, the site's own. */
    BLOG_URL: z
      .url({ protocol: /^https?$/ })
      .transform((v) => v.replace(/\/+$/, ''))
      .optional(),
    /** Sites that may read the public blog API from the browser, separated by commas. */
    BLOG_ORIGENS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url({ protocol: /^https?$/ }).transform((o) => new URL(o).origin))),

    PERGUNTAS_POR_DIA: z.coerce.number().default(20),
    INTERVALO_SEGUNDOS: z.coerce.number().default(10),
    TETO_DIARIO_USD: z.coerce.number().default(1),
    MAX_TOKENS: z.coerce.number().default(600),
    TAMANHO_HISTORICO: z.coerce.number().default(4),
    TETO_TOKENS_PROMPT: z.coerce.number().default(20_000),
  })
  .superRefine((env, ctx) => {
    // The roles the bot gives on its own can never be the staff roles or @everyone.
    const proibidos = [env.CARGO_ORGANIZACAO_ID, env.CARGO_MODERACAO_ID, env.DISCORD_GUILD_ID];
    const vistos = new Set<string>();
    for (const variavel of CARGOS_AUTOMATICOS) {
      const valor = env[variavel];
      const problema = proibidos.includes(valor)
        ? 'não pode ser o cargo da Organização, da Moderação nem o @everyone'
        : vistos.has(valor)
          ? 'repete o ID de outro cargo automático'
          : null;
      vistos.add(valor);
      if (problema) ctx.addIssue({ code: 'custom', path: [variavel], message: problema });
    }
  });

export type Ambiente = z.infer<typeof ambienteSchema>;
export type AmbienteBasico = z.infer<typeof basicoSchema>;

function validar<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv): z.infer<T> {
  // An empty line copied from .env.example counts as "not set".
  const preenchidas = Object.fromEntries(Object.entries(env).filter(([, v]) => v?.trim()));
  const resultado = schema.safeParse(preenchidas);
  if (resultado.success) return resultado.data;
  const problemas = resultado.error.issues.map(({ path, message }) => {
    const nome = path.join('.');
    return `  - ${nome}: ${nome in preenchidas ? message : 'não preenchida'}`;
  });
  throw new Error(`Configuração inválida. Confira o arquivo .env:\n${problemas.join('\n')}`);
}

export const lerAmbiente = (env: NodeJS.ProcessEnv): Ambiente => validar(ambienteSchema, env);
/** The setup script runs before the channel and role IDs exist, so it needs less. */
export const lerAmbienteBasico = (env: NodeJS.ProcessEnv): AmbienteBasico =>
  validar(basicoSchema, env);

export function configuracoesPadrao(env: Ambiente): Configuracoes {
  const resultado = configuracoesSchema.safeParse({
    perguntasPorDia: env.PERGUNTAS_POR_DIA,
    intervaloSegundos: env.INTERVALO_SEGUNDOS,
    tetoDiarioUsd: env.TETO_DIARIO_USD,
    maxTokens: env.MAX_TOKENS,
    tamanhoHistorico: env.TAMANHO_HISTORICO,
    tetoTokensPrompt: env.TETO_TOKENS_PROMPT,
  });
  if (resultado.success) return resultado.data;
  throw new Error(`Limites inválidos no .env:\n${z.prettifyError(resultado.error)}`);
}

export function segredosDe(env: Partial<Ambiente>): string[] {
  return [
    env.DISCORD_TOKEN,
    env.DISCORD_CLIENT_SECRET,
    env.ANTHROPIC_API_KEY,
    env.SESSION_SECRET,
  ].filter((s) => s !== undefined);
}

export function carregarArquivoEnv() {
  const arquivo = caminhoServidor('../.env');
  if (existsSync(arquivo)) process.loadEnvFile(arquivo);
}
