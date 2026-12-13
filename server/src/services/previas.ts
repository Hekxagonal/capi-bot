import { createHash } from 'node:crypto';
import type { DadosPreviaPost } from '@cbb/shared';
import { desenharPrevia } from '../previa/desenho';
import type { Sprites } from './sprites';

/** Changes whenever the drawing itself changes, so apps fetch the image again. */
const VERSAO_DO_DESENHO = 1;
const GUARDADAS = 24;

interface Dependencias {
  sprites: Pick<Sprites, 'dados'>;
  /** PNG used when the post has no sprite, or its sprite was deleted. */
  spritePadrao: Buffer | null;
}

/** Share images of the blog posts. The last ones drawn are kept in memory. */
export function criarPrevias({ sprites, spritePadrao }: Dependencias) {
  const guardadas = new Map<string, Buffer>();

  /** Short and stable: the same post data always gives the same value. */
  const versao = ({ titulo, resumo, spriteId, corFundo }: DadosPreviaPost) =>
    createHash('sha256')
      .update(JSON.stringify([VERSAO_DO_DESENHO, titulo, resumo, spriteId, corFundo]))
      .digest('hex')
      .slice(0, 16);

  return {
    versao,

    gerar(dados: DadosPreviaPost): Buffer {
      const chave = versao(dados);
      const pronta = guardadas.get(chave);
      if (pronta) return pronta;
      const sprite = (dados.spriteId && sprites.dados(dados.spriteId)) || spritePadrao;
      const imagem = desenharPrevia({ ...dados, sprite });
      guardadas.set(chave, imagem);
      // A Map keeps the order of insertion: the first key is the oldest image.
      if (guardadas.size > GUARDADAS) guardadas.delete(guardadas.keys().next().value!);
      return imagem;
    },
  };
}

export type Previas = ReturnType<typeof criarPrevias>;
