import { createHash } from 'node:crypto';
import { COR_DE_FUNDO_PADRAO, NOME_DO_SITE, type DadosPreviaPost } from '@cbb/shared';
import { desenharPrevia } from '../previa/desenho';
import type { Sprites } from './sprites';

/** Changes whenever the drawing itself changes, so apps fetch the image again. */
const VERSAO_DO_DESENHO = 2;
const GUARDADAS = 24;

/** The image of the pages that are not a post. */
const GERAL = {
  titulo: 'CAPI',
  resumo: `O bot da ${NOME_DO_SITE}`,
  spriteId: null,
  corFundo: COR_DE_FUNDO_PADRAO,
};

/** Share images of the site. The last ones drawn are kept in memory. */
export function criarPrevias(sprites: Pick<Sprites, 'dados' | 'padrao'>) {
  const guardadas = new Map<string, Buffer>();

  /** The default one when the post has no sprite of its own. Null: an image with only the texts. */
  const spriteDe = (dados: DadosPreviaPost) => dados.spriteId ?? sprites.padrao()?.id ?? null;

  /** Short and stable: the same texts, sprite and color always give the same value. */
  const versao = (dados: DadosPreviaPost) => {
    const { titulo, resumo, corFundo } = dados;
    return createHash('sha256')
      .update(
        JSON.stringify([
          VERSAO_DO_DESENHO,
          titulo,
          resumo,
          spriteDe(dados),
          corFundo,
          // The general image has another layout.
          ...(dados === GERAL ? ['geral'] : []),
        ]),
      )
      .digest('hex')
      .slice(0, 16);
  };

  function gerar(dados: DadosPreviaPost): Buffer {
    const chave = versao(dados);
    const pronta = guardadas.get(chave);
    if (pronta) return pronta;
    const id = spriteDe(dados);
    const sprite = id ? sprites.dados(id) : null;
    const imagem = desenharPrevia({ ...dados, sprite, ehArtigo: dados !== GERAL });
    guardadas.set(chave, imagem);
    // A Map keeps the order of insertion: the first key is the oldest image.
    if (guardadas.size > GUARDADAS) guardadas.delete(guardadas.keys().next().value!);
    return imagem;
  }

  return {
    versao,
    gerar,
    geral: () => gerar(GERAL),
    versaoGeral: () => versao(GERAL),
  };
}

export type Previas = ReturnType<typeof criarPrevias>;
