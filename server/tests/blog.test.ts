import {
  imagensDoTexto,
  type DadosPost,
  type ImagemGuardada,
  type PaginaPosts,
  type Post,
} from '@cbb/shared';
import { existsSync } from 'node:fs';
import { pino } from 'pino';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarServidorWeb } from '../src/api/servidor';
import { montarAplicacao } from '../src/app';
import { lerAmbiente } from '../src/config';
import { abrirBanco } from '../src/db';
import { caminhoServidor } from '../src/paths';
import { consultaDeBusca, tempoDeLeitura, tipoPelosBytes } from '../src/services/blog';
import { envValido, IDS } from './ambiente';

const ORG = '200000000000000001';
const MOD = '200000000000000002';
const SITE = 'https://blog.exemplo.com';
const logger = pino({ enabled: false });
const autor = { id: ORG, nome: 'Ana', origem: 'painel' as const };

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const post = (dados: Partial<DadosPost> = {}): DadosPost => ({
  titulo: 'Primeiros passos com MCP',
  slug: '',
  resumo: 'Como ligar ferramentas ao Claude',
  conteudo: 'Um texto sobre servidores MCP e funções.',
  tags: ['MCP'],
  capaId: null,
  ...dados,
});

let cargos: Record<string, string[]>;

async function preparar(extra: object = {}) {
  const env = lerAmbiente({ ...envValido, BLOG_ORIGENS: SITE, ...extra });
  const app = montarAplicacao(env, abrirBanco(':memory:'), logger, {
    buscarCargos: async (id) => cargos[id] ?? null,
    avisar: () => {},
    agenda: {} as never,
    moderacao: {} as never,
    membros: {} as never,
    publicarAtualizacao: async () => {},
  });
  const servidor = await criarServidorWeb(app, env, logger);
  const cookies = (id: string) => ({
    sessao: servidor.encodeSecureSession(
      servidor.createSecureSession({ usuario: { id, nome: 'Ana', avatar: null } }),
    ),
  });
  const pedir = (
    method: 'GET' | 'PUT' | 'POST' | 'DELETE',
    url: string,
    quem?: string,
    payload?: object,
  ) =>
    servidor.inject({
      method,
      url,
      payload,
      cookies: quem ? cookies(quem) : {},
      headers: { origin: envValido.PUBLIC_URL },
    });
  const publicado = (dados: Partial<DadosPost> = {}) => {
    const criado = app.blog.criar(post(dados), autor);
    return app.blog.publicar(criado.id, autor);
  };
  return { app, servidor, pedir, cookies, publicado };
}

beforeEach(() => {
  cargos = { [ORG]: [IDS.organizacao], [MOD]: [IDS.moderacao] };
});

describe('regras do blog', () => {
  it('reconhece a imagem pelos bytes', () => {
    expect(tipoPelosBytes(PNG)).toBe('image/png');
    expect(tipoPelosBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(tipoPelosBytes(Buffer.from('GIF89a...'))).toBe('image/gif');
    expect(tipoPelosBytes(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(tipoPelosBytes(Buffer.from('<svg onload="alert(1)">'))).toBeNull();
  });

  it('não deixa a busca mexer na sintaxe do FTS5', () => {
    expect(consultaDeBusca('função "OR" NEAR(a*')).toBe('"função"* "OR"* "NEAR"* "a"*');
    expect(consultaDeBusca('  !!  ')).toBeNull();
  });

  it('acha as imagens do texto, em Markdown e em HTML, fora do código', () => {
    const guardada = `/api/publico/imagens/${'a'.repeat(64)}.png`;
    const texto = [
      '![um](https://a.com/1.png "título") e ![](<https://a.com/2.png>)',
      "<p align=\"center\"><img width='10' src='https://a.com/3.png'></p>",
      `[ver grande](https://painel.com${guardada})`,
      `![de novo](${guardada})`,
      '![repetida](https://a.com/1.png) `![exemplo](https://a.com/nao.png)`',
      '```md\n![exemplo](https://a.com/nao.png)\n```',
      '[um link](https://a.com/pagina)',
    ].join('\n\n');
    expect(imagensDoTexto(texto)).toEqual([
      'https://a.com/1.png',
      'https://a.com/2.png',
      'https://a.com/3.png',
      `https://painel.com${guardada}`,
    ]);
    expect(imagensDoTexto('')).toEqual([]);
  });

  it('calcula o tempo de leitura', () => {
    expect(tempoDeLeitura('')).toBe(1);
    expect(tempoDeLeitura('palavra '.repeat(401))).toBe(3);
  });
});

describe('API pública do blog', () => {
  it('lista só os publicados, com paginação', async () => {
    const { app, pedir, publicado } = await preparar();
    app.blog.criar(post({ titulo: 'Rascunho secreto' }), autor);
    for (const n of [1, 2, 3]) publicado({ titulo: `Artigo ${n}` });
    const r = await pedir('GET', '/api/publico/posts?porPagina=2&pagina=2');
    expect(r.statusCode).toBe(200);
    const pagina = r.json<PaginaPosts>();
    expect(pagina).toMatchObject({ total: 3, pagina: 2, porPagina: 2 });
    expect(pagina.itens.map((p) => p.titulo)).toEqual(['Artigo 1']);
    expect(pagina.itens[0]).not.toHaveProperty('conteudo');
  });

  it('busca sem diferenciar acentos e põe o título na frente', async () => {
    const { pedir, publicado } = await preparar();
    publicado({ titulo: 'Sobre agentes', conteudo: 'Tem uma função no meio do texto.' });
    publicado({ titulo: 'Função de ferramentas', conteudo: 'Texto qualquer.' });
    publicado({ titulo: 'Outro assunto', conteudo: 'Nada a ver.' });
    const r = await pedir('GET', '/api/publico/posts?busca=funcao');
    expect(r.json<PaginaPosts>().itens.map((p) => p.titulo)).toEqual([
      'Função de ferramentas',
      'Sobre agentes',
    ]);
    const prefixo = await pedir('GET', '/api/publico/posts?busca=agen');
    expect(prefixo.json<PaginaPosts>().total).toBe(1);
  });

  it('filtra por qualquer tag ou por todas', async () => {
    const { pedir, publicado } = await preparar();
    publicado({ titulo: 'Só MCP', tags: ['MCP'] });
    publicado({ titulo: 'MCP e agentes', tags: ['MCP', 'Agentes'] });
    publicado({ titulo: 'Só agentes', tags: ['Agentes'] });
    const titulos = async (url: string) =>
      (await pedir('GET', url))
        .json<PaginaPosts>()
        .itens.map((p) => p.titulo)
        .sort();
    expect(await titulos('/api/publico/posts?tags=mcp,agentes')).toHaveLength(3);
    expect(await titulos('/api/publico/posts?tags=mcp,agentes&modoTags=todas')).toEqual([
      'MCP e agentes',
    ]);
    const tags = await pedir('GET', '/api/publico/tags');
    expect(tags.json()).toEqual([
      { nome: 'Agentes', slug: 'agentes', posts: 2 },
      { nome: 'MCP', slug: 'mcp', posts: 2 },
    ]);
  });

  it('detalha pelo slug, com tudo, e esconde rascunhos', async () => {
    const { app, pedir, publicado } = await preparar();
    const capa = app.blog.salvarImagem(PNG, autor);
    publicado({ titulo: 'Olá, Claude!', capaId: capa.id });
    app.blog.criar(post({ titulo: 'Ainda não' }), autor);
    const r = await pedir('GET', '/api/publico/posts/ola-claude');
    expect(r.statusCode).toBe(200);
    expect(r.json<Post>()).toMatchObject({
      slug: 'ola-claude',
      conteudo: post().conteudo,
      tags: [{ nome: 'MCP', slug: 'mcp' }],
      autor: { nome: 'Ana' },
      status: 'publicado',
      capaUrl: capa.url,
    });
    expect(capa.url).toMatch(/^http:\/\/localhost:3000\/api\/publico\/imagens\/[a-f0-9]{64}\.png$/);
    for (const slug of ['ainda-nao', 'nao-existe', '..%2F..%2Fetc']) {
      expect((await pedir('GET', `/api/publico/posts/${slug}`)).statusCode).toBe(404);
    }
  });

  it('libera o CORS só para os sites configurados', async () => {
    const { servidor } = await preparar();
    const ler = (origin: string) =>
      servidor.inject({ url: '/api/publico/posts', headers: { origin } });
    const permitido = await ler(SITE);
    expect(permitido.headers['access-control-allow-origin']).toBe(SITE);
    expect(permitido.headers['cross-origin-resource-policy']).toBe('cross-origin');
    const outro = await ler('https://malicioso.example');
    expect(outro.headers['access-control-allow-origin']).toBeUndefined();
    const painel = await servidor.inject({ url: '/api/blog/posts', headers: { origin: SITE } });
    expect(painel.statusCode).toBe(401);
  });

  it('serve a imagem com o tipo certo e cache longo', async () => {
    const { app, servidor } = await preparar();
    const { url } = app.blog.salvarImagem(PNG, autor);
    const r = await servidor.inject(new URL(url).pathname);
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('image/png');
    expect(r.headers['cache-control']).toContain('immutable');
    expect(r.rawPayload.equals(PNG)).toBe(true);
    const errada = new URL(url).pathname.replace('.png', '.gif');
    expect((await servidor.inject(errada)).statusCode).toBe(404);
  });

  it('a guarda recusa rota pública que altera dados', async () => {
    const { servidor } = await preparar();
    const tratar = async () => 'ok';
    expect(() =>
      servidor.post('/api/publico/nova', { config: { nivel: 'publico' } }, tratar),
    ).toThrow(/só pode ler/);
  });
});

describe('atalho /blog', () => {
  it('leva para o site do blog, mantendo o resto do endereço', async () => {
    const { servidor } = await preparar({ BLOG_URL: 'https://blog.exemplo.com/' });
    for (const [de, para] of [
      ['/blog', 'https://blog.exemplo.com'],
      ['/blog/', 'https://blog.exemplo.com/'],
      ['/blog/meu-artigo', 'https://blog.exemplo.com/meu-artigo'],
      ['/blog?tags=mcp', 'https://blog.exemplo.com/?tags=mcp'],
    ]) {
      const r = await servidor.inject(de!);
      expect([r.statusCode, r.headers.location]).toEqual([302, para]);
    }
  });

  it('sem BLOG_URL, o blog é o do próprio site e nada é redirecionado', async () => {
    const { servidor } = await preparar();
    expect((await servidor.inject('/blog/x')).headers.location).toBeUndefined();
  });
});

// The page only exists after "npm run build" in web.
describe.skipIf(!existsSync(caminhoServidor('../web/dist')))('prévia do artigo', () => {
  it('o HTML do artigo já vem com o título, o resumo e o endereço dele', async () => {
    const { app, servidor, publicado } = await preparar({ SITE_URL: 'https://site.exemplo.com' });
    const post = publicado({ titulo: 'Olá <MCP>', resumo: 'Um resumo' });
    const html = (await servidor.inject(`/blog/${post.slug}?x=1`)).body;
    expect(html).toContain('<title>Olá &lt;MCP&gt; · Claude Builders Brasil</title>');
    expect(html).toContain('<meta property="og:description" content="Um resumo" />');
    expect(html).toContain(`content="https://site.exemplo.com/blog/${post.slug}"`);
    // The image is the one drawn for the post, and its address follows the post's data.
    const imagem = /og:image" content="([^"]+)"/.exec(html)?.[1];
    expect(imagem).toBe(
      `https://site.exemplo.com/api/publico/posts/${post.slug}/previa.png?v=${app.previas.versao(post)}`,
    );
    const resposta = await servidor.inject(new URL(imagem!).pathname);
    expect(resposta.headers['content-type']).toBe('image/png');
  });

  it('rascunho e endereço que não existe recebem a prévia do blog', async () => {
    const { app, servidor } = await preparar();
    const rascunho = app.blog.criar(post({ titulo: 'Rascunho secreto' }), autor);
    for (const slug of [rascunho.slug, 'nao-existe']) {
      const html = (await servidor.inject(`/blog/${slug}`)).body;
      expect(html).toContain('<title>Blog · Claude Builders Brasil</title>');
      expect(html).not.toContain('secreto');
    }
  });

  it('o painel não recebe prévia', async () => {
    const { servidor } = await preparar();
    expect((await servidor.inject('/painel/blog')).body).not.toContain('og:title');
  });
});

describe('blog no painel', () => {
  it('cria, edita, publica e exclui, tudo na auditoria', async () => {
    const { app, pedir } = await preparar();
    const criado = await pedir('POST', '/api/blog/posts', ORG, post());
    expect(criado.statusCode).toBe(200);
    const { id, slug, status } = criado.json<Post>();
    expect({ slug, status }).toEqual({ slug: 'primeiros-passos-com-mcp', status: 'rascunho' });

    const editado = await pedir('PUT', `/api/blog/posts/${id}`, ORG, {
      ...post(),
      slug: 'mcp-do-zero',
      tags: ['MCP', 'mcp', 'Iniciantes'],
    });
    expect(editado.json<Post>().tags.map((t) => t.slug)).toEqual(['iniciantes', 'mcp']);

    const publicado = await pedir('POST', `/api/blog/posts/${id}/publicar`, ORG);
    const data = publicado.json<Post>().publicadoEm;
    expect(data).not.toBeNull();
    await pedir('POST', `/api/blog/posts/${id}/despublicar`, ORG);
    const denovo = await pedir('POST', `/api/blog/posts/${id}/publicar`, ORG);
    expect(denovo.json<Post>().publicadoEm).toBe(data);

    const lista = await pedir('GET', '/api/blog/posts?status=publicado', ORG);
    expect(lista.json<PaginaPosts>().total).toBe(1);
    expect((await pedir('DELETE', `/api/blog/posts/${id}`, ORG)).statusCode).toBe(204);
    expect(app.blog.tags({ publico: false })).toEqual([]);
    expect(app.auditoria.listar(1).itens.map((i) => i.acao)).toEqual([
      'Excluiu artigo do blog',
      'Publicou artigo do blog',
      'Despublicou artigo do blog',
      'Publicou artigo do blog',
      'Editou artigo do blog',
      'Criou artigo do blog',
    ]);
  });

  it('recusa slug repetido, capa inexistente e publicar sem conteúdo', async () => {
    const { pedir } = await preparar();
    await pedir('POST', '/api/blog/posts', ORG, post());
    const repetido = await pedir('POST', '/api/blog/posts', ORG, post());
    expect(repetido.statusCode).toBe(400);
    expect(repetido.json().erro).toMatch(/primeiros-passos-com-mcp/);
    const capa = await pedir('POST', '/api/blog/posts', ORG, post({ slug: 'b', capaId: 99 }));
    expect(capa.json().erro).toMatch(/capa/);
    const vazio = (
      await pedir('POST', '/api/blog/posts', ORG, post({ slug: 'c', conteudo: '' }))
    ).json<Post>();
    const r = await pedir('POST', `/api/blog/posts/${vazio.id}/publicar`, ORG);
    expect(r.json().erro).toMatch(/conteúdo/);
    const invalido = await pedir('POST', '/api/blog/posts', ORG, post({ slug: 'Com Espaço' }));
    expect(invalido.statusCode).toBe(400);
  });

  it('recebe imagens só da Organização, conferindo tipo e tamanho', async () => {
    const { servidor, cookies } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    const enviar = (quem: string, payload: Buffer, tipo = 'image/png') =>
      servidor.inject({
        method: 'POST',
        url: '/api/blog/imagens',
        payload,
        cookies: cookies(quem),
        headers: { origin: envValido.PUBLIC_URL, 'content-type': tipo },
      });
    const ok = await enviar(ORG, PNG);
    expect(ok.statusCode).toBe(200);
    expect((await enviar(ORG, PNG)).json().id).toBe(ok.json().id);
    expect((await enviar(MOD, PNG)).statusCode).toBe(403);
    const disfarcada = await enviar(ORG, Buffer.from('<svg onload="alert(1)">'));
    expect(disfarcada.statusCode).toBe(400);
    expect((await enviar(ORG, PNG, 'image/svg+xml')).statusCode).toBe(415);
    const grande = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    expect((await enviar(ORG, grande)).statusCode).toBe(413);
  });

  it('lista as imagens e os artigos que usam cada uma', async () => {
    const { app, pedir, publicado } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    const salvar = (n: number) => app.blog.salvarImagem(Buffer.concat([PNG, Buffer.of(n)]), autor);
    const [solta, capa, nosDois] = [salvar(1), salvar(2), salvar(3)] as const;
    const caminho = new URL(nosDois.url).pathname;
    const a = publicado({
      titulo: 'Artigo A',
      capaId: capa.id,
      // The same image twice, with the address of another site: it is still one use.
      conteudo: `![x](${nosDois.url})\n\n<img width="20" src="${caminho}">\n\n\`${solta.url}\``,
    });
    const b = app.blog.criar(
      post({ titulo: 'Artigo B', capaId: nosDois.id, conteudo: `![](${nosDois.url})` }),
      autor,
    );
    const r = await pedir('GET', '/api/blog/imagens', MOD);
    const lista = r.json<ImagemGuardada[]>();
    expect(lista.map((i) => i.id)).toEqual([nosDois.id, capa.id, solta.id]);
    expect(lista[0]).toMatchObject({ url: nosDois.url, tipo: 'image/png', tamanho: 12 });
    expect(lista[0]).not.toHaveProperty('dados');
    expect(lista[0]!.posts).toHaveLength(2);
    expect(lista[0]!.posts).toEqual(
      expect.arrayContaining([
        { id: a.id, titulo: 'Artigo A', status: 'publicado', naCapa: false, noTexto: true },
        { id: b.id, titulo: 'Artigo B', status: 'rascunho', naCapa: true, noTexto: true },
      ]),
    );
    expect(lista[1]!.posts).toMatchObject([{ id: a.id, naCapa: true, noTexto: false }]);
    expect(lista[2]!.posts).toEqual([]);
    expect((await pedir('GET', '/api/blog/imagens')).statusCode).toBe(401);
  });
});
