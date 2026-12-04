import Anthropic from '@anthropic-ai/sdk';
import type { Configuracoes } from '@cbb/shared';
import type { ConteudoPrompt } from '../services/conteudo';
import { calcularConsumo, type Consumo } from './custo';
import { montarPrompt, type Mensagem } from './prompt';

export interface Resposta {
  texto: string;
  recusada: boolean;
  consumo: Consumo;
}

interface Dependencias {
  anthropic: { messages: Pick<Anthropic['messages'], 'create'> };
  modelo: string;
  configuracoes: () => Configuracoes;
  conteudo: () => ConteudoPrompt;
}

export const criarAnthropic = (apiKey: string) => new Anthropic({ apiKey, timeout: 60_000 });

/** The model only returns text: no tools, no MCP, nothing it writes is ever executed. */
export function criarClaude({ anthropic, modelo, configuracoes, conteudo }: Dependencias) {
  return async (pergunta: string, historico: Mensagem[]): Promise<Resposta> => {
    const { maxTokens, tamanhoHistorico, tetoTokensPrompt } = configuracoes();
    const resposta = await anthropic.messages.create({
      model: modelo,
      max_tokens: maxTokens,
      // Thinking is on by default and would spend the same small budget as the answer.
      thinking: { type: 'disabled' },
      output_config: { effort: 'low' },
      ...montarPrompt({
        ...conteudo(),
        historico,
        pergunta,
        tamanhoHistorico,
        tetoTokens: tetoTokensPrompt,
      }),
    });
    const texto = resposta.content
      .flatMap((bloco) => (bloco.type === 'text' ? bloco.text : []))
      .join('')
      .trim();
    const cortada = resposta.stop_reason === 'max_tokens';
    return {
      texto: cortada
        ? `${texto}…\n-# Resposta cortada pelo limite de tamanho. Peça para continuar.`
        : texto,
      recusada: resposta.stop_reason === 'refusal' || !texto,
      consumo: calcularConsumo(modelo, resposta.usage),
    };
  };
}

export type Claude = ReturnType<typeof criarClaude>;
