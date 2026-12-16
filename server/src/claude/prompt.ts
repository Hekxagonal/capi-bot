import type Anthropic from '@anthropic-ai/sdk';

export interface Mensagem {
  papel: 'user' | 'assistant';
  texto: string;
}

interface Entrada {
  sistema: string;
  conhecimento: string;
  /** Fixed in the code, unlike the two texts above. */
  instrucoes?: string;
  historico: Mensagem[];
  pergunta: string;
  tamanhoHistorico: number;
  tetoTokens: number;
}

/** Deliberately high guess (Portuguese averages more characters per token). Only used to cut text, never for cost. */
export const estimarTokens = (texto: string) => Math.ceil(texto.length / 2.5);

/** Fixed blocks come first and are cached; history and question come after the cached prefix. */
export function montarPrompt(
  e: Entrada,
): Pick<Anthropic.MessageCreateParamsNonStreaming, 'system' | 'messages'> {
  const historico = e.tamanhoHistorico ? e.historico.slice(-e.tamanhoHistorico) : [];
  const fixo = [e.sistema, `# Base de conhecimento\n\n${e.conhecimento}`, e.instrucoes]
    .filter(Boolean)
    .join('\n\n');
  let total = [fixo, e.pergunta, ...historico.map((m) => m.texto)]
    .map(estimarTokens)
    .reduce((a, b) => a + b, 0);
  while (historico.length && total > e.tetoTokens) {
    total -= estimarTokens(historico.shift()?.texto ?? '');
  }
  // The API requires the first message to come from the user.
  while (historico[0]?.papel === 'assistant') historico.shift();

  return {
    system: [
      {
        type: 'text',
        text: fixo,
        cache_control: { type: 'ephemeral' },
      },
    ],
    messages: [
      ...historico.map((m) => ({ role: m.papel, content: m.texto })),
      { role: 'user', content: e.pergunta },
    ],
  };
}
