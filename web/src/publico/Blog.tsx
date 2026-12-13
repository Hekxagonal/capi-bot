import './blog.css';
import type { PaginaPosts, Post, ResumoPost, TagComContagem } from '@cbb/shared';
import { useEffect, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Fundo } from './Fundo';

const TITULO = 'Blog · Claude Builders Brasil';
const POR_PAGINA = 10;

/** Null when the server says the thing does not exist. */
async function ler<T>(url: string): Promise<T | null> {
  const resposta = await fetch(url);
  if (resposta.status === 404) return null;
  if (!resposta.ok) throw new Error(`O servidor respondeu ${resposta.status}`);
  return (await resposta.json()) as T;
}

function useDados<T>(url: string) {
  const [estado, setEstado] = useState<{ dados?: T | null; erro?: boolean }>({});
  useEffect(() => {
    let vivo = true;
    ler<T>(url).then(
      (dados) => vivo && setEstado({ dados }),
      () => vivo && setEstado({ erro: true }),
    );
    return () => {
      vivo = false;
    };
  }, [url]);
  return estado;
}

// Images are saved with the dashboard's address. Here they come from this same site.
const local = (url: string) => url.replace(/^https?:\/\/[^/]+(?=\/api\/publico\/imagens\/)/, '');

const dia = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });

function Dados({ post }: { post: ResumoPost }) {
  return (
    <p className="blog-dados">
      {post.publicadoEm && (
        <time dateTime={post.publicadoEm}>{dia.format(new Date(post.publicadoEm))}</time>
      )}
      <span>{post.tempoLeitura} min de leitura</span>
    </p>
  );
}

function Tags({ tags, atual }: { tags: { nome: string; slug: string }[]; atual?: string }) {
  if (!tags.length) return null;
  return (
    <ul className="blog-tags">
      {tags.map((t) => (
        <li key={t.slug}>
          <a href={`/blog?tags=${t.slug}`} aria-current={t.slug === atual || undefined}>
            {t.nome}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <p className="blog-aviso pixel-caixa" data-calma>
      {children}
    </p>
  );
}

const falha = (
  <Aviso>
    Não foi possível carregar o blog. <a href="">Tentar de novo</a>
  </Aviso>
);

function Lista() {
  const parametros = new URLSearchParams(window.location.search);
  const tag = parametros.get('tags') ?? '';
  const busca = (parametros.get('busca') ?? '').trim();
  const [pagina, setPagina] = useState(1);
  const [carregadas, setCarregadas] = useState<Record<number, PaginaPosts>>({});
  const [erro, setErro] = useState(false);
  const tags = useDados<TagComContagem[]>('/api/publico/tags').dados ?? [];

  useEffect(() => {
    let vivo = true;
    const filtro =
      (tag ? `&tags=${encodeURIComponent(tag)}` : '') +
      (busca ? `&busca=${encodeURIComponent(busca)}` : '');
    ler<PaginaPosts>(`/api/publico/posts?pagina=${pagina}&porPagina=${POR_PAGINA}${filtro}`).then(
      (lida) => vivo && lida && setCarregadas((antes) => ({ ...antes, [pagina]: lida })),
      () => vivo && setErro(true),
    );
    return () => {
      vivo = false;
    };
  }, [pagina, tag, busca]);

  const posts = Object.values(carregadas).flatMap((p) => p.itens);
  const total = carregadas[1]?.total ?? 0;
  const carregando = !carregadas[pagina] && !erro;

  return (
    <>
      <h1 className="blog-titulo" data-calma>
        Blog
      </h1>
      <form className="blog-busca" action="/blog" role="search" data-calma>
        {tag && <input type="hidden" name="tags" value={tag} />}
        <input
          className="pixel-caixa"
          type="search"
          name="busca"
          defaultValue={busca}
          maxLength={100}
          placeholder="Buscar no blog"
          aria-label="Buscar no blog"
        />
        <button className="pixel-caixa">Buscar</button>
      </form>
      {tags.length > 0 && (
        <nav className="blog-filtro" aria-label="Assuntos" data-calma>
          <ul className="blog-tags">
            <li>
              <a href="/blog" aria-current={!tag || undefined}>
                Todos
              </a>
            </li>
          </ul>
          <Tags tags={tags} atual={tag} />
        </nav>
      )}
      {posts.map((post) => (
        <article key={post.id} className="blog-cartao pixel-caixa" data-calma>
          {post.capaUrl && <img src={local(post.capaUrl)} alt="" loading="lazy" />}
          <div>
            <h2>
              <a href={`/blog/${post.slug}`}>{post.titulo}</a>
            </h2>
            <Dados post={post} />
            {post.resumo && <p className="blog-resumo">{post.resumo}</p>}
            <Tags tags={post.tags} atual={tag} />
          </div>
        </article>
      ))}
      {erro && falha}
      {carregando && <Aviso>Carregando…</Aviso>}
      {!carregando && !erro && posts.length === 0 && (
        <Aviso>
          {busca || tag ? (
            <>
              Nenhum artigo encontrado. <a href="/blog">Ver todos os artigos</a>
            </>
          ) : (
            'Ainda não há artigos por aqui.'
          )}
        </Aviso>
      )}
      {!carregando && posts.length < total && (
        <button className="blog-mais pixel-caixa" onClick={() => setPagina(pagina + 1)}>
          Mais artigos
        </button>
      )}
    </>
  );
}

function Artigo({ slug }: { slug: string }) {
  const { dados: post, erro } = useDados<Post>(`/api/publico/posts/${encodeURIComponent(slug)}`);

  useEffect(() => {
    if (post) document.title = `${post.titulo} · Claude Builders Brasil`;
  }, [post]);

  if (erro) return falha;
  if (post === undefined) return <Aviso>Carregando…</Aviso>;
  if (post === null) {
    return (
      <Aviso>
        Artigo não encontrado. <a href="/blog">Ver todos os artigos</a>
      </Aviso>
    );
  }
  return (
    <article className="blog-artigo pixel-caixa" data-calma>
      {post.capaUrl && <img className="blog-capa" src={local(post.capaUrl)} alt="" />}
      <div className="blog-corpo">
        <h1>{post.titulo}</h1>
        <Dados post={post} />
        <p className="blog-autor">Por {post.autor.nome}</p>
        <Tags tags={post.tags} />
        <div className="blog-texto">
          <Markdown
            remarkPlugins={[remarkGfm]}
            skipHtml
            components={{
              a: ({ node: _, href, ...resto }) => (
                <a
                  href={href}
                  // Only links to other sites open in a new tab.
                  {...(/^https?:/.test(href ?? '') ? { target: '_blank', rel: 'noreferrer' } : {})}
                  {...resto}
                />
              ),
              img: ({ node: _, src, alt, ...resto }) => (
                <img src={src && local(src)} alt={alt ?? ''} loading="lazy" {...resto} />
              ),
            }}
          >
            {post.conteudo}
          </Markdown>
        </div>
      </div>
    </article>
  );
}

export default function Blog() {
  // /blog is the list; /blog/meu-artigo is one post.
  const slug = window.location.pathname.replace(/^\/blog\/?/, '').replace(/\/+$/, '');

  useEffect(() => {
    document.title = TITULO;
  }, []);

  return (
    <Fundo className="blog">
      <header className="blog-topo" data-calma>
        <a href="/" className="blog-marca">
          Capi
        </a>
        {slug && <a href="/blog">Blog</a>}
      </header>
      <main className="blog-conteudo">{slug ? <Artigo slug={slug} /> : <Lista />}</main>
    </Fundo>
  );
}
