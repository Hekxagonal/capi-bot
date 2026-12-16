import { createHash } from 'node:crypto';
import {
  hashDaImagem,
  imagensDoTexto,
  MAXIMO_IMAGEM_MB,
  slugificar,
  TIPOS_IMAGEM,
  type DadosPost,
  type FiltroPosts,
  type ImagemEnviada,
  type ImagemGuardada,
  type PaginaPosts,
  type Post,
  type PostDaImagem,
  type ResumoPost,
  type StatusPost,
  type TagComContagem,
  type TagPost,
  type TipoImagem,
} from '@cbb/shared';
import { and, asc, count, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Banco } from '../db';
import { imagens, posts, postsTags, sprites, tags } from '../db/schema';
import type { Auditoria, Autor } from './auditoria';
import { ErroDeUso } from './erro';

const PALAVRAS_POR_MINUTO = 200;
const MAXIMO_IMAGEM = MAXIMO_IMAGEM_MB * 1024 * 1024;
const ARQUIVO_IMAGEM = /^([a-f0-9]{64})\.(png|jpg|gif|webp)$/;

/** The file type comes from the first bytes, never from the name or the header. */
export function tipoPelosBytes(dados: Buffer): TipoImagem | null {
  const inicio = (bytes: number[], desde = 0) => bytes.every((b, i) => dados[desde + i] === b);
  const texto = (de: number, ate: number) => dados.subarray(de, ate).toString('latin1');
  if (inicio([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (inicio([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (['GIF87a', 'GIF89a'].includes(texto(0, 6))) return 'image/gif';
  if (texto(0, 4) === 'RIFF' && texto(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export const tempoDeLeitura = (conteudo: string) =>
  Math.max(1, Math.ceil((conteudo.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) / PALAVRAS_POR_MINUTO));

/** Each word becomes a quoted prefix, so the person's text never reaches the FTS5 syntax. */
export function consultaDeBusca(busca?: string): string | null {
  const termos = busca?.match(/[\p{L}\p{N}]+/gu) ?? [];
  return termos.length
    ? termos
        .slice(0, 10)
        .map((t) => `"${t}"*`)
        .join(' ')
    : null;
}

const resumoDaAuditoria = (p: Post, t: string[]) => ({
  titulo: p.titulo,
  slug: p.slug,
  status: p.status,
  tags: t,
  spriteId: p.spriteId,
  corFundo: p.corFundo,
});

interface LinhaResumo {
  id: number;
  slug: string;
  titulo: string;
  resumo: string;
  status: StatusPost;
  publicadoEm: Date | null;
  atualizadoEm: Date;
  tempoLeitura: number;
  autorNome: string;
  capaHash: string | null;
  capaTipo: TipoImagem | null;
}

interface Dependencias {
  db: Banco;
  auditoria: Auditoria;
  /** Image addresses are absolute, so the blog site can use them as they come. */
  urlBase: string;
  agora?: () => Date;
}

export function criarBlog({ db, auditoria, urlBase, agora = () => new Date() }: Dependencias) {
  const urlImagem = (hash: string, tipo: TipoImagem) =>
    `${urlBase}/api/publico/imagens/${hash}.${TIPOS_IMAGEM[tipo]}`;

  const colunasResumo = {
    id: posts.id,
    slug: posts.slug,
    titulo: posts.titulo,
    resumo: posts.resumo,
    status: posts.status,
    publicadoEm: posts.publicadoEm,
    atualizadoEm: posts.atualizadoEm,
    tempoLeitura: posts.tempoLeitura,
    autorNome: posts.autorNome,
    capaHash: imagens.hash,
    capaTipo: imagens.tipo,
  };

  function tagsDos(ids: number[]): Map<number, TagPost[]> {
    const mapa = new Map<number, TagPost[]>(ids.map((id) => [id, []]));
    if (!ids.length) return mapa;
    const linhas = db
      .select({ postId: postsTags.postId, nome: tags.nome, slug: tags.slug })
      .from(postsTags)
      .innerJoin(tags, eq(tags.id, postsTags.tagId))
      .where(inArray(postsTags.postId, ids))
      .orderBy(asc(tags.nome))
      .all();
    for (const { postId, nome, slug } of linhas) mapa.get(postId)?.push({ nome, slug });
    return mapa;
  }

  const paraResumo = (r: LinhaResumo, tagsDoPost: TagPost[]): ResumoPost => ({
    id: r.id,
    slug: r.slug,
    titulo: r.titulo,
    resumo: r.resumo,
    capaUrl: r.capaHash && r.capaTipo ? urlImagem(r.capaHash, r.capaTipo) : null,
    tags: tagsDoPost,
    autor: { nome: r.autorNome },
    status: r.status,
    publicadoEm: r.publicadoEm?.toISOString() ?? null,
    atualizadoEm: r.atualizadoEm.toISOString(),
    tempoLeitura: r.tempoLeitura,
  });

  function buscarPost(onde: SQL | undefined): Post | null {
    const linha = db
      .select({
        ...colunasResumo,
        conteudo: posts.conteudo,
        capaId: posts.capaId,
        spriteId: posts.spriteId,
        corFundo: posts.corFundo,
        criadoEm: posts.criadoEm,
      })
      .from(posts)
      .leftJoin(imagens, eq(imagens.id, posts.capaId))
      .where(onde)
      .get();
    if (!linha) return null;
    return {
      ...paraResumo(linha, tagsDos([linha.id]).get(linha.id) ?? []),
      conteudo: linha.conteudo,
      capaId: linha.capaId,
      spriteId: linha.spriteId,
      corFundo: linha.corFundo,
      criadoEm: linha.criadoEm.toISOString(),
    };
  }

  function obter(id: number): Post {
    const post = buscarPost(eq(posts.id, id));
    if (!post) throw new ErroDeUso('Esse artigo não existe.');
    return post;
  }

  /** Puts the post's tags in place of the old ones and drops tags no post uses anymore. */
  function trocarTags(tx: Pick<Banco, 'insert' | 'delete'>, postId: number, nomes: string[]) {
    tx.delete(postsTags).where(eq(postsTags.postId, postId)).run();
    const unicas = new Map<string, string>();
    for (const nome of nomes) {
      const slug = slugificar(nome);
      if (slug && !unicas.has(slug)) unicas.set(slug, nome.trim());
    }
    for (const [slug, nome] of unicas) {
      const tag = tx
        .insert(tags)
        .values({ nome, slug })
        .onConflictDoUpdate({ target: tags.slug, set: { nome } })
        .returning({ id: tags.id })
        .get();
      tx.insert(postsTags).values({ postId, tagId: tag.id }).run();
    }
    tx.delete(tags)
      .where(sql`${tags.id} NOT IN (SELECT ${postsTags.tagId} FROM ${postsTags})`)
      .run();
  }

  function gravar(id: number | null, dados: DadosPost, autor: Autor): Post {
    const slug = dados.slug || slugificar(dados.titulo);
    if (!slug) throw new ErroDeUso('O título precisa ter letras ou números.');
    const outro = db.select({ id: posts.id }).from(posts).where(eq(posts.slug, slug)).get();
    if (outro && outro.id !== id) {
      throw new ErroDeUso(`Já existe um artigo com o endereço "${slug}". Escolha outro slug.`);
    }
    if (
      dados.capaId &&
      !db.select({ id: imagens.id }).from(imagens).where(eq(imagens.id, dados.capaId)).get()
    ) {
      throw new ErroDeUso('Essa imagem de capa não existe. Envie de novo.');
    }
    if (
      dados.spriteId &&
      !db.select({ id: sprites.id }).from(sprites).where(eq(sprites.id, dados.spriteId)).get()
    ) {
      throw new ErroDeUso('Esse sprite não existe. Escolha outro na página Sprites.');
    }
    const antes = id === null ? null : obter(id);
    const valores = {
      slug,
      titulo: dados.titulo,
      resumo: dados.resumo,
      conteudo: dados.conteudo,
      capaId: dados.capaId,
      // Absent: the share image stays as it is.
      ...(dados.spriteId !== undefined && { spriteId: dados.spriteId }),
      ...(dados.corFundo !== undefined && { corFundo: dados.corFundo }),
      tempoLeitura: tempoDeLeitura(dados.conteudo),
      atualizadoEm: agora(),
    };
    const postId = db.transaction((tx) => {
      const salvo = antes
        ? tx.update(posts).set(valores).where(eq(posts.id, antes.id)).returning().get()
        : tx
            .insert(posts)
            .values({
              ...valores,
              criadoEm: valores.atualizadoEm,
              status: 'rascunho',
              autorId: autor.id,
              autorNome: autor.nome,
            })
            .returning()
            .get();
      trocarTags(tx, salvo.id, dados.tags);
      return salvo.id;
    });
    const depois = obter(postId);
    auditoria.registrar(autor, {
      acao: antes ? 'Editou artigo do blog' : 'Criou artigo do blog',
      alvo: depois.titulo,
      antes:
        antes &&
        resumoDaAuditoria(
          antes,
          antes.tags.map((t) => t.nome),
        ),
      depois: resumoDaAuditoria(
        depois,
        depois.tags.map((t) => t.nome),
      ),
    });
    return depois;
  }

  function mudarStatus(id: number, status: Post['status'], autor: Autor): Post {
    const post = obter(id);
    if (status === 'publicado' && !post.conteudo.trim()) {
      throw new ErroDeUso('Escreva o conteúdo antes de publicar.');
    }
    if (post.status === status) return post;
    db.update(posts)
      .set({
        status,
        // Publishing again keeps the first date, so links and the order do not change.
        ...(status === 'publicado' && !post.publicadoEm && { publicadoEm: agora() }),
      })
      .where(eq(posts.id, id))
      .run();
    auditoria.registrar(autor, {
      acao: status === 'publicado' ? 'Publicou artigo do blog' : 'Despublicou artigo do blog',
      alvo: post.titulo,
    });
    return obter(id);
  }

  return {
    /** The public API passes publico = true: only published posts, newest first. */
    listar(filtro: FiltroPosts, { publico }: { publico: boolean }): PaginaPosts {
      const condicoes: SQL[] = [];
      if (publico) condicoes.push(eq(posts.status, 'publicado'));
      else if (filtro.status) condicoes.push(eq(posts.status, filtro.status));

      const consulta = consultaDeBusca(filtro.busca);
      if (consulta) {
        condicoes.push(
          sql`${posts.id} IN (SELECT rowid FROM posts_busca WHERE posts_busca MATCH ${consulta})`,
        );
      }
      const slugs = filtro.tags ?? [];
      if (slugs.length) {
        const lista = sql.join(
          slugs.map((s) => sql`${s}`),
          sql`, `,
        );
        const todas = filtro.modoTags === 'todas' ? sql` HAVING count(*) = ${slugs.length}` : sql``;
        condicoes.push(
          sql`${posts.id} IN (SELECT pt.post_id FROM posts_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.slug IN (${lista}) GROUP BY pt.post_id${todas})`,
        );
      }

      const onde = and(...condicoes);
      const total = db.select({ n: count() }).from(posts).where(onde).get()?.n ?? 0;
      // Title counts more than the summary, and the summary more than the text.
      const relevancia = sql`(SELECT bm25(posts_busca, 10.0, 4.0, 1.0) FROM posts_busca WHERE posts_busca MATCH ${consulta} AND rowid = ${posts.id})`;
      const data = publico ? posts.publicadoEm : posts.atualizadoEm;
      const ordem = consulta ? [relevancia, desc(data)] : [desc(data)];

      const linhas = db
        .select(colunasResumo)
        .from(posts)
        .leftJoin(imagens, eq(imagens.id, posts.capaId))
        .where(onde)
        .orderBy(...ordem, desc(posts.id))
        .limit(filtro.porPagina)
        .offset((filtro.pagina - 1) * filtro.porPagina)
        .all();
      const tagsDosPosts = tagsDos(linhas.map((l) => l.id));
      return {
        total,
        pagina: filtro.pagina,
        porPagina: filtro.porPagina,
        itens: linhas.map((l) => paraResumo(l, tagsDosPosts.get(l.id) ?? [])),
      };
    },

    /** A draft does not exist for the public API. */
    detalhar(slug: string): Post | null {
      return buscarPost(and(eq(posts.slug, slug), eq(posts.status, 'publicado')));
    },

    obter,

    tags({ publico }: { publico: boolean }): TagComContagem[] {
      const quantos = count(postsTags.postId);
      return db
        .select({ nome: tags.nome, slug: tags.slug, posts: quantos })
        .from(tags)
        .innerJoin(postsTags, eq(postsTags.tagId, tags.id))
        .innerJoin(posts, eq(posts.id, postsTags.postId))
        .where(publico ? eq(posts.status, 'publicado') : undefined)
        .groupBy(tags.id)
        .orderBy(desc(quantos), asc(tags.nome))
        .all();
    },

    criar: (dados: DadosPost, autor: Autor) => gravar(null, dados, autor),
    editar: (id: number, dados: DadosPost, autor: Autor) => gravar(id, dados, autor),
    publicar: (id: number, autor: Autor) => mudarStatus(id, 'publicado', autor),
    despublicar: (id: number, autor: Autor) => mudarStatus(id, 'rascunho', autor),

    /** The full post goes to the audit log, so a deleted post can still be recovered. */
    excluir(id: number, autor: Autor) {
      const post = obter(id);
      db.transaction((tx) => {
        tx.delete(posts).where(eq(posts.id, id)).run();
        trocarTags(tx, id, []);
      });
      auditoria.registrar(autor, {
        acao: 'Excluiu artigo do blog',
        alvo: post.titulo,
        antes: post,
      });
    },

    /** Uploads are not in the audit log: each pasted image would be a message in #logs. */
    salvarImagem(dados: Buffer, autor: Autor): ImagemEnviada {
      if (dados.length > MAXIMO_IMAGEM) {
        throw new ErroDeUso(`A imagem passa de ${MAXIMO_IMAGEM_MB} MB.`);
      }
      const tipo = tipoPelosBytes(dados);
      if (!tipo) throw new ErroDeUso('Envie uma imagem PNG, JPEG, GIF ou WebP.');
      const hash = createHash('sha256').update(dados).digest('hex');
      const igual = db.select({ id: imagens.id }).from(imagens).where(eq(imagens.hash, hash)).get();
      const url = urlImagem(hash, tipo);
      if (igual) return { id: igual.id, url };
      const salva = db
        .insert(imagens)
        .values({
          criadoEm: agora(),
          hash,
          tipo,
          tamanho: dados.length,
          dados,
          enviadoPor: autor.id,
        })
        .returning({ id: imagens.id })
        .get();
      auditoria.registrar(autor, { acao: 'Enviou imagem', alvo: url });
      return { id: salva.id, url };
    },

    /** Newest first, each one with the posts that use it. */
    listarImagens(): ImagemGuardada[] {
      const daCapa = new Map<number, PostDaImagem[]>();
      const doTexto = new Map<string, PostDaImagem[]>();
      const juntar = <C>(mapa: Map<C, PostDaImagem[]>, chave: C, post: PostDaImagem) =>
        mapa.set(chave, [...(mapa.get(chave) ?? []), post]);
      const artigos = db
        .select({
          id: posts.id,
          titulo: posts.titulo,
          status: posts.status,
          capaId: posts.capaId,
          conteudo: posts.conteudo,
        })
        .from(posts)
        .orderBy(desc(posts.atualizadoEm), desc(posts.id))
        .all();
      for (const { capaId, conteudo, ...post } of artigos) {
        if (capaId) juntar(daCapa, capaId, { ...post, naCapa: true, noTexto: false });
        for (const url of imagensDoTexto(conteudo)) {
          const hash = hashDaImagem(url);
          if (hash) juntar(doTexto, hash, { ...post, naCapa: false, noTexto: true });
        }
      }
      return db
        .select({
          id: imagens.id,
          hash: imagens.hash,
          tipo: imagens.tipo,
          tamanho: imagens.tamanho,
          criadoEm: imagens.criadoEm,
        })
        .from(imagens)
        .orderBy(desc(imagens.id))
        .all()
        .map(({ id, hash, tipo, tamanho, criadoEm }) => {
          const usos = new Map<number, PostDaImagem>();
          for (const uso of [...(daCapa.get(id) ?? []), ...(doTexto.get(hash) ?? [])]) {
            const outro = usos.get(uso.id);
            usos.set(uso.id, outro ? { ...outro, noTexto: true } : uso);
          }
          return {
            id,
            url: urlImagem(hash, tipo),
            tipo,
            tamanho,
            criadoEm: criadoEm.toISOString(),
            posts: [...usos.values()],
          };
        });
    },

    imagem(arquivo: string): { tipo: TipoImagem; dados: Buffer } | null {
      const [, hash, extensao] = ARQUIVO_IMAGEM.exec(arquivo) ?? [];
      if (!hash) return null;
      const imagem = db
        .select({ tipo: imagens.tipo, dados: imagens.dados })
        .from(imagens)
        .where(eq(imagens.hash, hash))
        .get();
      return imagem && TIPOS_IMAGEM[imagem.tipo] === extensao ? imagem : null;
    },
  };
}

export type Blog = ReturnType<typeof criarBlog>;
