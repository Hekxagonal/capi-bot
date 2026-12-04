import { z } from 'zod';

/** Runtime settings, editable in the dashboard. Environment variables only provide the defaults. */
export const configuracoesSchema = z.object({
  perguntasPorDia: z.number().int().min(1).max(1000),
  intervaloSegundos: z.number().int().min(0).max(3600),
  tetoDiarioUsd: z.number().min(0).max(1000),
  maxTokens: z.number().int().min(100).max(4000),
  tamanhoHistorico: z.number().int().min(0).max(30),
  // Haiku costs 5x more above 100k tokens, so the ceiling stays well below it.
  tetoTokensPrompt: z.number().int().min(4000).max(60_000),
});

export type Configuracoes = z.infer<typeof configuracoesSchema>;
