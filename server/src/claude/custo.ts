import type Anthropic from '@anthropic-ai/sdk';
import { PRECOS } from '../config';

export interface Consumo {
  entrada: number;
  saida: number;
  cacheLido: number;
  cacheEscrito: number;
  custoUsd: number;
}

export const CONSUMO_ZERO: Consumo = {
  entrada: 0,
  saida: 0,
  cacheLido: 0,
  cacheEscrito: 0,
  custoUsd: 0,
};

export const somarConsumo = (a: Consumo, b: Consumo): Consumo => ({
  entrada: a.entrada + b.entrada,
  saida: a.saida + b.saida,
  cacheLido: a.cacheLido + b.cacheLido,
  cacheEscrito: a.cacheEscrito + b.cacheEscrito,
  custoUsd: a.custoUsd + b.custoUsd,
});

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
