import {
  promptsCitados,
  slugificar,
  type DadosPrompt,
  type Prompt,
  type PromptPublico,
  type ResumoPrompt,
  type StatusPost,
} from '@cbb/shared';
import { and, desc, eq, like } from 'drizzle-orm';
import type { Banco } from '../db';
import { posts, prompts } from '../db/schema';
import type { Auditoria, Autor } from './auditoria';
import { ErroDeUso } from './erro';

interface Dependencias {
  db: Banco;
  auditoria: Auditoria;
  agora?: () => Date;
}

type Linha = typeof prompts.$inferSelect;

const paraResumo = (linha: Omit<Linha, 'texto' | 'criadoEm' | 'autorId'>): ResumoPrompt => ({
  id: linha.id,
  slug: linha.slug,
  titulo: linha.titulo,
  descricao: linha.descricao,
  tags: linha.tags.map((nome) => ({ nome, slug: slugificar(nome) })),
  autor: { nome: linha.autorNome },
  status: linha.status,
  publicadoEm: linha.publicadoEm?.toISOString() ?? null,
  atualizadoEm: linha.atualizadoEm.toISOString(),
});

const paraPrompt = (linha: Linha): Prompt => ({
  ...paraResumo(linha),
  texto: linha.texto,
  criadoEm: linha.criadoEm.toISOString(),
});

const resumoDaAuditoria = ({ titulo, slug, status, tags }: Prompt) => ({
  titulo,
  slug,
  status,
  tags: tags.map((t) => t.nome),
});

export function criarPrompts({ db, auditoria, agora = () => new Date() }: Dependencias) {
  function obter(id: number): Prompt {
    const linha = db.select().from(prompts).where(eq(prompts.id, id)).get();
    if (!linha) throw new ErroDeUso('Esse prompt não existe.');
    return paraPrompt(linha);
  }

  function gravar(id: number | null, dados: DadosPrompt, autor: Autor): Prompt {
    const antes = id === null ? null : obter(id);
    if (antes?.status === 'publicado' && !dados.texto.trim()) {
      throw new ErroDeUso('Um prompt publicado não pode ficar sem texto.');
    }
    const slug = dados.slug || slugificar(dados.titulo);
    if (!slug) throw new ErroDeUso('O título precisa ter letras ou números.');
    const outro = db.select({ id: prompts.id }).from(prompts).where(eq(prompts.slug, slug)).get();
    if (outro && outro.id !== id) {
      throw new ErroDeUso(`Já existe um prompt com o endereço "${slug}". Escolha outro slug.`);
    }
    // "MCP" and "mcp" are the same tag: the first one typed stays.
    const tags = new Map<string, string>();
    for (const nome of dados.tags) {
      if (!tags.has(slugificar(nome))) tags.set(slugificar(nome), nome);
    }
    const valores = {
      slug,
      titulo: dados.titulo,
      descricao: dados.descricao,
      texto: dados.texto,
      tags: [...tags.values()],
      atualizadoEm: agora(),
    };
    const depois = paraPrompt(
      antes
        ? db.update(prompts).set(valores).where(eq(prompts.id, antes.id)).returning().get()
        : db
            .insert(prompts)
            .values({
              ...valores,
              criadoEm: valores.atualizadoEm,
              status: 'rascunho',
              autorId: autor.id,
              autorNome: autor.nome,
            })
            .returning()
            .get(),
    );
    auditoria.registrar(autor, {
      acao: antes ? 'Editou prompt' : 'Criou prompt',
      alvo: depois.titulo,
      antes: antes && resumoDaAuditoria(antes),
      depois: resumoDaAuditoria(depois),
    });
    return depois;
  }

  function mudarStatus(id: number, status: StatusPost, autor: Autor): Prompt {
    const prompt = obter(id);
    if (status === 'publicado' && !prompt.texto.trim()) {
      throw new ErroDeUso('Escreva o texto do prompt antes de publicar.');
    }
    if (prompt.status === status) return prompt;
    db.update(prompts)
      .set({
        status,
        // Publishing again keeps the first date, so the order does not change.
        ...(status === 'publicado' && !prompt.publicadoEm && { publicadoEm: agora() }),
      })
      .where(eq(prompts.id, id))
      .run();
    auditoria.registrar(autor, {
      acao: status === 'publicado' ? 'Publicou prompt' : 'Despublicou prompt',
      alvo: prompt.titulo,
    });
    return obter(id);
  }

  function artigosQueCitam(slug: string): PromptPublico['artigos'] {
    return db
      .select({ titulo: posts.titulo, slug: posts.slug, conteudo: posts.conteudo })
      .from(posts)
      .where(and(eq(posts.status, 'publicado'), like(posts.conteudo, `%prompt:${slug}%`)))
      .orderBy(desc(posts.publicadoEm), desc(posts.id))
      .all()
      .filter((post) => promptsCitados(post.conteudo).includes(slug))
      .map((post) => ({ titulo: post.titulo, slug: post.slug }));
  }

  return {
    /** Without the texts. The public page gets only the published ones, newest first. */
    listar({ publico }: { publico: boolean }): ResumoPrompt[] {
      return db
        .select({
          id: prompts.id,
          slug: prompts.slug,
          titulo: prompts.titulo,
          descricao: prompts.descricao,
          tags: prompts.tags,
          autorNome: prompts.autorNome,
          status: prompts.status,
          publicadoEm: prompts.publicadoEm,
          atualizadoEm: prompts.atualizadoEm,
        })
        .from(prompts)
        .where(publico ? eq(prompts.status, 'publicado') : undefined)
        .orderBy(desc(publico ? prompts.publicadoEm : prompts.atualizadoEm), desc(prompts.id))
        .all()
        .map(paraResumo);
    },

    /** A draft does not exist for the public page. */
    detalhar(slug: string): PromptPublico | null {
      const linha = db
        .select()
        .from(prompts)
        .where(and(eq(prompts.slug, slug), eq(prompts.status, 'publicado')))
        .get();
      return linha ? { ...paraPrompt(linha), artigos: artigosQueCitam(linha.slug) } : null;
    },

    obter,
    criar: (dados: DadosPrompt, autor: Autor) => gravar(null, dados, autor),
    editar: (id: number, dados: DadosPrompt, autor: Autor) => gravar(id, dados, autor),
    publicar: (id: number, autor: Autor) => mudarStatus(id, 'publicado', autor),
    despublicar: (id: number, autor: Autor) => mudarStatus(id, 'rascunho', autor),

    /** The full prompt goes to the audit log, so a deleted one can still be recovered. */
    excluir(id: number, autor: Autor) {
      const prompt = obter(id);
      db.delete(prompts).where(eq(prompts.id, id)).run();
      auditoria.registrar(autor, { acao: 'Excluiu prompt', alvo: prompt.titulo, antes: prompt });
    },
  };
}

export type Prompts = ReturnType<typeof criarPrompts>;
