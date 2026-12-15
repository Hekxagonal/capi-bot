import './blog.css';
import './prompts.css';
import { semAcento, type PromptPublico, type ResumoPrompt, type TagPost } from '@cbb/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CopiarPrompt } from './CopiarPrompt';
import { useDados } from './dados';
import { Fundo } from './Fundo';

function Aviso({ children }: { children: ReactNode }) {
  return (
    <p className="blog-aviso pixel-caixa" role="status" data-calma>
      {children}
    </p>
  );
}

const falha = (
  <Aviso>
    Não foi possível carregar os prompts. <a href="">Tentar de novo</a>
  </Aviso>
);

function Tags({ tags, atual }: { tags: TagPost[]; atual?: string }) {
  if (!tags.length) return null;
  return (
    <ul className="blog-tags">
      {tags.map((t) => (
        <li key={t.slug}>
          <a href={`/prompts?tag=${t.slug}`} aria-current={t.slug === atual || undefined}>
            {t.nome}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Every word typed has to be somewhere in the title, the description or the tags. */
function combina({ titulo, descricao, tags }: ResumoPrompt, busca: string) {
  const onde = semAcento([titulo, descricao, ...tags.map((t) => t.nome)].join(' '));
  return semAcento(busca)
    .split(/\s+/)
    .every((palavra) => onde.includes(palavra));
}

function Lista() {
  const parametros = new URLSearchParams(window.location.search);
  const tag = parametros.get('tag') ?? '';
  const [busca, setBusca] = useState(parametros.get('busca') ?? '');
  const { dados, erro } = useDados<ResumoPrompt[]>('/api/publico/prompts');
  const prompts = dados ?? [];
  const tags = [
    ...new Map(prompts.flatMap((p) => p.tags).map((t) => [t.slug, t] as const)).values(),
  ].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const achados = prompts.filter(
    (p) => (!tag || p.tags.some((t) => t.slug === tag)) && combina(p, busca.trim()),
  );

  return (
    <>
      <h1 className="blog-titulo" data-calma>
        Prompts
      </h1>
      {/* The list filters while the person types. Enter keeps the search in the address. */}
      <form className="blog-busca" action="/prompts" role="search" data-calma>
        {tag && <input type="hidden" name="tag" value={tag} />}
        <input
          className="pixel-caixa"
          type="search"
          name="busca"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          maxLength={100}
          placeholder="Buscar prompts"
          aria-label="Buscar prompts por título, descrição ou tag"
        />
      </form>
      {tags.length > 0 && (
        <nav className="blog-filtro" aria-label="Tags" data-calma>
          <ul className="blog-tags">
            <li>
              <a href="/prompts" aria-current={!tag || undefined}>
                Todos
              </a>
            </li>
          </ul>
          <Tags tags={tags} atual={tag} />
        </nav>
      )}
      {achados.map((p) => (
        <article key={p.id} className="blog-cartao pixel-caixa" data-calma>
          <div>
            <h2>
              <a href={`/prompts/${p.slug}`}>{p.titulo}</a>
            </h2>
            {p.descricao && <p className="blog-resumo">{p.descricao}</p>}
            <Tags tags={p.tags} atual={tag} />
          </div>
        </article>
      ))}
      {erro && falha}
      {!dados && !erro && <Aviso>Carregando…</Aviso>}
      {dados && !achados.length && (
        <Aviso>
          {prompts.length ? (
            <>
              Nenhum prompt encontrado. <a href="/prompts">Ver todos os prompts</a>
            </>
          ) : (
            'Ainda não há prompts por aqui.'
          )}
        </Aviso>
      )}
    </>
  );
}

function Texto({ texto }: { texto: string }) {
  const bloco = useRef<HTMLPreElement>(null);
  return (
    <div className="prompts-texto">
      <CopiarPrompt texto={texto} bloco={bloco} />
      <pre ref={bloco}>{texto}</pre>
    </div>
  );
}

function Detalhe({ slug }: { slug: string }) {
  const { dados: prompt, erro } = useDados<PromptPublico>(
    `/api/publico/prompts/${encodeURIComponent(slug)}`,
  );

  useEffect(() => {
    if (prompt) document.title = `${prompt.titulo} · Claude Builders Brasil`;
  }, [prompt]);

  if (erro) return falha;
  if (prompt === undefined) return <Aviso>Carregando…</Aviso>;
  if (prompt === null) {
    return (
      <Aviso>
        Prompt não encontrado. <a href="/prompts">Ver todos os prompts</a>
      </Aviso>
    );
  }
  return (
    <article className="blog-artigo pixel-caixa" data-calma>
      <div className="blog-corpo">
        <h1>{prompt.titulo}</h1>
        {prompt.descricao && <p className="blog-resumo">{prompt.descricao}</p>}
        <p className="blog-autor">Por {prompt.autor.nome}</p>
        <Tags tags={prompt.tags} />
        <Texto texto={prompt.texto} />
        {prompt.artigos.length > 0 && (
          <section className="prompts-artigos">
            <h2>Citado no blog</h2>
            <ul>
              {prompt.artigos.map((a) => (
                <li key={a.slug}>
                  <a href={`/blog/${a.slug}`}>{a.titulo}</a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}

export default function Prompts() {
  // /prompts is the list; /prompts/meu-prompt is one of them.
  const slug = window.location.pathname.replace(/^\/prompts\/?/, '').replace(/\/+$/, '');

  useEffect(() => {
    document.title = 'Prompts · Claude Builders Brasil';
  }, []);

  return (
    <Fundo className="blog">
      <header className="blog-topo" data-calma>
        <a href="/" className="blog-marca">
          Capi
        </a>
        {slug && <a href="/prompts">Prompts</a>}
      </header>
      <main className="blog-conteudo">{slug ? <Detalhe slug={slug} /> : <Lista />}</main>
    </Fundo>
  );
}
