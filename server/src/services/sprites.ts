import { createHash } from 'node:crypto';
import { MAXIMO_LADO_SPRITE, MAXIMO_SPRITE_MB, nomeSpriteSchema, type Sprite } from '@cbb/shared';
import { count, desc, eq } from 'drizzle-orm';
import { PNG } from 'pngjs';
import type { Banco } from '../db';
import { posts, sprites } from '../db/schema';
import type { Auditoria, Autor } from './auditoria';
import { ErroDeUso } from './erro';

const MAXIMO_BYTES = MAXIMO_SPRITE_MB * 1024 * 1024;
const ASSINATURA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Width and height of a PNG that can really be drawn. Anything else is refused. */
export function medirSprite(dados: Buffer): { largura: number; altura: number } {
  if (dados.length > MAXIMO_BYTES) throw new ErroDeUso(`O sprite passa de ${MAXIMO_SPRITE_MB} MB.`);
  const ehPng = dados.length > 24 && dados.subarray(0, 8).equals(ASSINATURA);
  if (!ehPng) throw new ErroDeUso('Envie o sprite em PNG, com fundo transparente.');
  // The size comes from the header, before the whole image is opened in memory.
  const [largura, altura] = [dados.readUInt32BE(16), dados.readUInt32BE(20)];
  if (!largura || !altura || Math.max(largura, altura) > MAXIMO_LADO_SPRITE) {
    throw new ErroDeUso(`O sprite pode ter no máximo ${MAXIMO_LADO_SPRITE} px de lado.`);
  }
  try {
    PNG.sync.read(dados);
  } catch {
    throw new ErroDeUso('Não foi possível ler esse PNG. Exporte de novo e envie outra vez.');
  }
  return { largura, altura };
}

/** "capivara-pulando.png" becomes "capivara pulando". */
export const nomeDoArquivo = (arquivo: string) =>
  arquivo
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .slice(0, 60) || 'Sprite';

interface Dependencias {
  db: Banco;
  auditoria: Auditoria;
  agora?: () => Date;
}

export function criarSprites({ db, auditoria, agora = () => new Date() }: Dependencias) {
  const colunas = {
    id: sprites.id,
    nome: sprites.nome,
    largura: sprites.largura,
    altura: sprites.altura,
    tamanho: sprites.tamanho,
    criadoEm: sprites.criadoEm,
    posts: count(posts.id),
    padrao: sprites.padrao,
  };
  type Linha = Omit<Sprite, 'url' | 'criadoEm'> & { criadoEm: Date };
  const paraSprite = (linha: Linha): Sprite => ({
    ...linha,
    url: `/api/sprites/${linha.id}/imagem`,
    criadoEm: linha.criadoEm.toISOString(),
  });
  const consulta = () =>
    db.select(colunas).from(sprites).leftJoin(posts, eq(posts.spriteId, sprites.id));

  function obter(id: number): Sprite {
    const linha = consulta().where(eq(sprites.id, id)).groupBy(sprites.id).get();
    if (!linha) throw new ErroDeUso('Esse sprite não existe.');
    return paraSprite(linha);
  }

  const buscarPadrao = () =>
    db
      .select({ id: sprites.id, nome: sprites.nome })
      .from(sprites)
      .where(eq(sprites.padrao, true))
      .get();

  return {
    listar: (): Sprite[] =>
      consulta().groupBy(sprites.id).orderBy(desc(sprites.id)).all().map(paraSprite),

    obter,

    /** The same drawing sent twice is stored once: the first one is returned. */
    salvar(dados: Buffer, nome: string, autor: Autor): Sprite {
      const medidas = medirSprite(dados);
      const hash = createHash('sha256').update(dados).digest('hex');
      const igual = db.select({ id: sprites.id }).from(sprites).where(eq(sprites.hash, hash)).get();
      if (igual) return obter(igual.id);
      const salvo = db
        .insert(sprites)
        .values({
          criadoEm: agora(),
          nome: nomeSpriteSchema.parse(nome),
          hash,
          ...medidas,
          tamanho: dados.length,
          dados,
          enviadoPor: autor.id,
        })
        .returning({ id: sprites.id })
        .get();
      const sprite = obter(salvo.id);
      auditoria.registrar(autor, { acao: 'Enviou sprite', alvo: sprite.nome });
      return sprite;
    },

    renomear(id: number, nome: string, autor: Autor): Sprite {
      const antes = obter(id);
      if (antes.nome === nome) return antes;
      db.update(sprites).set({ nome }).where(eq(sprites.id, id)).run();
      auditoria.registrar(autor, {
        acao: 'Renomeou sprite',
        alvo: nome,
        antes: { nome: antes.nome },
        depois: { nome },
      });
      return obter(id);
    },

    definirPadrao(id: number, autor: Autor): Sprite {
      const sprite = obter(id);
      if (sprite.padrao) return sprite;
      const anterior = buscarPadrao();
      db.transaction((tx) => {
        tx.update(sprites).set({ padrao: false }).where(eq(sprites.padrao, true)).run();
        tx.update(sprites).set({ padrao: true }).where(eq(sprites.id, id)).run();
      });
      auditoria.registrar(autor, {
        acao: 'Definiu o sprite padrão',
        alvo: sprite.nome,
        antes: { nome: anterior?.nome ?? null },
        depois: { nome: sprite.nome },
      });
      return obter(id);
    },

    /** Null until someone picks one. */
    padrao: (): { id: number } | null => buscarPadrao() ?? null,

    /** Posts that used it go back to the default sprite. */
    excluir(id: number, autor: Autor) {
      const sprite = obter(id);
      db.delete(sprites).where(eq(sprites.id, id)).run();
      auditoria.registrar(autor, {
        acao: 'Excluiu sprite',
        alvo: sprite.nome,
        antes: { nome: sprite.nome, artigos: sprite.posts, padrao: sprite.padrao },
      });
    },

    /** The PNG itself, or null when the sprite is gone. */
    dados: (id: number): Buffer | null =>
      db.select({ dados: sprites.dados }).from(sprites).where(eq(sprites.id, id)).get()?.dados ??
      null,
  };
}

export type Sprites = ReturnType<typeof criarSprites>;
