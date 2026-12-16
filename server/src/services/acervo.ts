import { promptsCitados, semAcento } from '@cbb/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { Banco } from '../db';
import { posts, postsTags, prompts, tags } from '../db/schema';

export type TipoConteudo = 'artigo' | 'prompt';

export interface Achado {
  tipo: TipoConteudo;
  titulo: string;
  resumo: string;
  tags: string[];
  slug: string;
  link: string;
}

export interface ConteudoAberto extends Achado {
  texto: string;
  /** The text was longer than what fits in an answer. */
  cortado: boolean;
  /** Links of the prompts that a post cites. */
  promptsCitados: string[];
}

const MAXIMO_ACHADOS = 5;
const MAXIMO_LETRAS = 12_000;

/** Words that say nothing about the subject, such as the name of what is being searched. */
const VAZIAS = new Set(
  (
    'a ao aos as com como da das de do dos e em essa esse esta este eu isso me meu minha na nas ' +
    'no nos o os ou para pelo pela por pra qual quais que se sem sobre ter tem um uma uns umas ' +
    'artigo artigos blog post posts prompt prompts conteudo'
  ).split(' '),
);

const palavrasDe = (texto: string) => semAcento(texto).match(/[\p{L}\p{N}]+/gu) ?? [];

/** The word without its ending, so that "revisar" finds "revisor" and "agente" finds "agentes". */
const raiz = (palavra: string) =>
  palavra.length > 5 ? palavra.slice(0, Math.max(5, palavra.length - 2)) : palavra;

/** How much each part counts when one of the words is in it. */
const PESOS = { titulo: 6, tags: 5, resumo: 3, texto: 1 };

interface Item extends Achado {
  texto: string;
  publicadoEm: number;
}

const semTexto = ({ tipo, titulo, resumo, tags, slug, link }: Item): Achado => ({
  tipo,
  titulo,
  resumo,
  tags,
  slug,
  link,
});

/**
 * What the bot can search and read to answer a question: only what is published in the blog and in
 * the prompt library. There are few items, so a search goes through all of them.
 */
export function criarAcervo({ db, site }: { db: Banco; site: string }) {
  function artigos(slug?: string): Item[] {
    const linhas = db
      .select()
      .from(posts)
      .where(and(eq(posts.status, 'publicado'), slug ? eq(posts.slug, slug) : undefined))
      .all();
    const ids = linhas.map((p) => p.id);
    const tagsDosPosts = db
      .select({ postId: postsTags.postId, nome: tags.nome })
      .from(postsTags)
      .innerJoin(tags, eq(tags.id, postsTags.tagId))
      .where(inArray(postsTags.postId, ids))
      .all();
    return linhas.map((p) => ({
      tipo: 'artigo',
      titulo: p.titulo,
      resumo: p.resumo,
      tags: tagsDosPosts.filter((t) => t.postId === p.id).map((t) => t.nome),
      slug: p.slug,
      link: `${site}/blog/${p.slug}`,
      texto: p.conteudo,
      publicadoEm: p.publicadoEm?.getTime() ?? 0,
    }));
  }

  function daBiblioteca(slug?: string): Item[] {
    return db
      .select()
      .from(prompts)
      .where(and(eq(prompts.status, 'publicado'), slug ? eq(prompts.slug, slug) : undefined))
      .all()
      .map((p) => ({
        tipo: 'prompt',
        titulo: p.titulo,
        resumo: p.descricao,
        tags: p.tags,
        slug: p.slug,
        link: `${site}/prompts/${p.slug}`,
        texto: p.texto,
        publicadoEm: p.publicadoEm?.getTime() ?? 0,
      }));
  }

  const publicados = (tipo?: TipoConteudo) => [
    ...(tipo === 'prompt' ? [] : artigos()),
    ...(tipo === 'artigo' ? [] : daBiblioteca()),
  ];

  function pontuar(item: Item, raizes: string[]) {
    const partes = {
      titulo: palavrasDe(item.titulo),
      tags: palavrasDe(item.tags.join(' ')),
      resumo: palavrasDe(item.resumo),
      texto: palavrasDe(item.texto),
    };
    let pontos = 0;
    for (const procurada of raizes) {
      for (const [parte, palavras] of Object.entries(partes)) {
        if (palavras.some((palavra) => palavra.startsWith(procurada))) {
          pontos += PESOS[parte as keyof typeof PESOS];
        }
      }
    }
    return pontos;
  }

  return {
    /**
     * The best ones first. Any of the words is enough: the model picks what matters. Without words,
     * the newest ones.
     */
    buscar(termos: string, tipo?: TipoConteudo): Achado[] {
      if (!termos) {
        return publicados(tipo)
          .sort((a, b) => b.publicadoEm - a.publicadoEm)
          .slice(0, MAXIMO_ACHADOS)
          .map(semTexto);
      }
      const raizes = [
        ...new Set(
          palavrasDe(termos)
            .filter((palavra) => palavra.length > 1 && !VAZIAS.has(palavra))
            .map(raiz),
        ),
      ];
      return publicados(tipo)
        .map((item) => ({ item, pontos: pontuar(item, raizes) }))
        .filter(({ pontos }) => pontos > 0)
        .sort((a, b) => b.pontos - a.pontos)
        .slice(0, MAXIMO_ACHADOS)
        .map(({ item }) => semTexto(item));
    },

    /** Subjects that exist, for another try when a search finds nothing. */
    assuntos(tipo?: TipoConteudo): string[] {
      const nomes = publicados(tipo).flatMap((item) => item.tags);
      return [...new Map(nomes.map((nome) => [semAcento(nome), nome])).values()].slice(0, 40);
    },

    abrir(tipo: TipoConteudo, slug: string): ConteudoAberto | null {
      const [item] = tipo === 'artigo' ? artigos(slug) : daBiblioteca(slug);
      if (!item) return null;
      return {
        ...semTexto(item),
        texto: item.texto.slice(0, MAXIMO_LETRAS),
        cortado: item.texto.length > MAXIMO_LETRAS,
        promptsCitados:
          tipo === 'artigo' ? promptsCitados(item.texto).map((s) => `${site}/prompts/${s}`) : [],
      };
    },
  };
}

export type Acervo = ReturnType<typeof criarAcervo>;
