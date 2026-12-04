import type Anthropic from '@anthropic-ai/sdk';
import { PRECOS } from '../config';

export interface Consumo {
  entrada: number;
  saida: number;
  cacheLido: number;
  cacheEscrito: number;
  custoUsd: number;
}

type Usage = Pick<
  Anthropic.Usage,
  'input_tokens' | 'output_tokens' | 'cache_read_input_tokens' | 'cache_creation_input_tokens'
>;

/** Uses only the numbers returned by the API, never estimates. */
export function calcularConsumo(modelo: string, usage: Usage): Consumo {
  const preco = PRECOS[modelo];
  if (!preco) throw new Error(`Modelo sem preço cadastrado: ${modelo}`);
  const entrada = usage.input_tokens;
  const saida = usage.output_tokens;
  const cacheLido = usage.cache_read_input_tokens ?? 0;
  const cacheEscrito = usage.cache_creation_input_tokens ?? 0;
  const custoUsd =
    (entrada * preco.entrada +
      saida * preco.saida +
      cacheLido * preco.leituraCache +
      cacheEscrito * preco.escritaCache) /
    1_000_000;
  return { entrada, saida, cacheLido, cacheEscrito, custoUsd };
}
