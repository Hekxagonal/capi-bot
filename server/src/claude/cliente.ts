import Anthropic from '@anthropic-ai/sdk';
import type { Configuracoes } from '@cbb/shared';
import type { ConteudoPrompt } from '../services/conteudo';
import { calcularConsumo, CONSUMO_ZERO, somarConsumo, type Consumo } from './custo';
import {
  DEFINICOES,
  INSTRUCOES_DAS_CONSULTAS,
  type ContextoDaPergunta,
  type Ferramentas,
} from './ferramentas';
import { montarPrompt, type Mensagem } from './prompt';

/** Lookups in one question. After them, the model has to answer with what it has. */
export const MAXIMO_CONSULTAS = 4;

export interface Consulta {
  ferramenta: string;
  /** How many things were found, never what was searched. Null when the request was wrong. */
  achados: number | null;
}

export interface Resposta {
  texto: string;
  recusada: boolean;
  /** Of all the requests that the question needed. */
  consumo: Consumo;
  consultas: Consulta[];
}

/** The API failed after some requests that were already paid for. */
export class FalhaDoClaude extends Error {
  constructor(
    causa: unknown,
    readonly consumo: Consumo,
  ) {
    super(causa instanceof Error ? causa.message : String(causa), { cause: causa });
  }
}

interface Dependencias {
  anthropic: { messages: Pick<Anthropic['messages'], 'create'> };
  modelo: string;
  configuracoes: () => Configuracoes;
  conteudo: () => ConteudoPrompt;
  ferramentas: Ferramentas;
}

export const criarAnthropic = (apiKey: string) => new Anthropic({ apiKey, timeout: 60_000 });

/** The model writes text and reads public data with the tools. Nothing it writes is executed. */
export function criarClaude({
  anthropic,
  modelo,
  configuracoes,
  conteudo,
  ferramentas,
}: Dependencias) {
  return async (
    pergunta: string,
    historico: Mensagem[],
    contexto: ContextoDaPergunta,
  ): Promise<Resposta> => {
    const { maxTokens, tamanhoHistorico, tetoTokensPrompt } = configuracoes();
    const { system, messages } = montarPrompt({
      ...conteudo(),
      instrucoes: INSTRUCOES_DAS_CONSULTAS,
      historico,
      pergunta,
      tamanhoHistorico,
      tetoTokens: tetoTokensPrompt,
    });
    let consumo = CONSUMO_ZERO;
    const consultas: Consulta[] = [];

    const pedir = async () => {
      try {
        const resposta = await anthropic.messages.create({
          model: modelo,
          max_tokens: maxTokens,
          // Thinking is on by default and would spend the same small budget as the answer.
          thinking: { type: 'disabled' },
          output_config: { effort: 'low' },
          tools: DEFINICOES,
          tool_choice:
            consultas.length < MAXIMO_CONSULTAS
              ? { type: 'auto', disable_parallel_tool_use: true }
              : { type: 'none' },
          system,
          messages,
        });
        consumo = somarConsumo(consumo, calcularConsumo(modelo, resposta.usage));
        return resposta;
      } catch (err) {
        throw new FalhaDoClaude(err, consumo);
      }
    };

    let resposta = await pedir();
    while (resposta.stop_reason === 'tool_use' && consultas.length < MAXIMO_CONSULTAS) {
      const resultados: Anthropic.ToolResultBlockParam[] = [];
      for (const bloco of resposta.content) {
        if (bloco.type !== 'tool_use') continue;
        const { texto, achados } = await ferramentas(bloco.name, bloco.input, contexto);
        consultas.push({ ferramenta: bloco.name, achados });
        resultados.push({
          type: 'tool_result',
          tool_use_id: bloco.id,
          content: texto,
          is_error: achados === null,
        });
      }
      messages.push(
        { role: 'assistant', content: resposta.content },
        { role: 'user', content: resultados },
      );
      resposta = await pedir();
    }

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
      consumo,
      consultas,
    };
  };
}

export type Claude = ReturnType<typeof criarClaude>;
