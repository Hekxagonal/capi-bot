import { pino } from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarServidorWeb } from '../src/api/servidor';
import { montarAplicacao } from '../src/app';
import { lerAmbiente } from '../src/config';
import { abrirBanco } from '../src/db';
import { envValido, IDS } from './ambiente';

const ORG = '200000000000000001';
const MOD = '200000000000000002';
const MEMBRO = '200000000000000003';
const agenda = { criar: async () => '1', publicar: async () => {}, link: () => 'x' };
const logger = pino({ enabled: false });
let cargos: Record<string, string[]>;

async function preparar(extra: object = {}) {
  const env = lerAmbiente({ ...envValido, ...extra });
  const app = montarAplicacao(env, abrirBanco(':memory:'), logger, {
    buscarCargos: async (id) => cargos[id] ?? null,
    avisar: () => {},
    agenda: agenda as never,
    moderacao: {} as never,
    membros: {} as never,
    publicarAtualizacao: async () => {},
  });
  const servidor = await criarServidorWeb(app, env, logger);
  const sessao = (id: string) => {
    const dados = servidor.createSecureSession({ usuario: { id, nome: 'Ana', avatar: null } });
    return { sessao: servidor.encodeSecureSession(dados) };
  };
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
      cookies: quem ? sessao(quem) : {},
      headers: { origin: envValido.PUBLIC_URL },
    });
  return { app, servidor, pedir, sessao };
}

beforeEach(() => {
  cargos = { [ORG]: [IDS.organizacao], [MOD]: [IDS.moderacao], [MEMBRO]: [] };
});

describe('acesso ao painel', () => {
  it('não aceita rota sem nível declarado, nem rota da API pública', async () => {
    const { servidor } = await preparar();
    const tratar = async () => 'dados';
    expect(() => servidor.get('/nova', tratar)).toThrow(/nível/);
    expect(() => servidor.get('/api/nova', { config: { nivel: 'publico' } }, tratar)).toThrow(
      /nível/,
    );
  });

  it.each([
    ['sem sessão', undefined, 401],
    ['sem cargo', MEMBRO, 403],
    ['fora do servidor', '200000000000000009', 403],
    ['Moderação, por padrão', MOD, 403],
    ['Organização', ORG, 200],
  ])('%s', async (_, quem, status) => {
    const { pedir } = await preparar();
    for (const rota of ['sessao', 'resumo', 'uso', 'membros', 'eventos', 'conteudo', 'auditoria']) {
      expect((await pedir('GET', `/api/${rota}`, quem)).statusCode).toBe(status);
    }
  });

  it('corta o acesso quando o cargo é removido', async () => {
    const agora = vi.spyOn(Date, 'now');
    const { pedir } = await preparar();
    expect((await pedir('GET', '/api/resumo', ORG)).statusCode).toBe(200);
    cargos[ORG] = [];
    agora.mockReturnValue(Date.now() + 60_001);
    expect((await pedir('GET', '/api/resumo', ORG)).statusCode).toBe(403);
    agora.mockRestore();
  });

  it('só a Organização verifica as atualizações; a Moderação liberada vê o status', async () => {
    const { pedir } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    expect((await pedir('GET', '/api/atualizacoes', MOD)).json()).toMatchObject({ ativo: false });
    const verificar = (quem?: string) => pedir('POST', '/api/atualizacoes/verificar', quem);
    expect((await verificar()).statusCode).toBe(401);
    expect((await verificar(MEMBRO)).statusCode).toBe(403);
    expect((await verificar(MOD)).statusCode).toBe(403);
    expect((await verificar(ORG)).json()).toMatchObject({
      erro: 'O canal de atualizações não está configurado.',
    });
  });

  it('Moderação só lê, quando liberada', async () => {
    const { pedir, app } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    expect((await pedir('GET', '/api/sessao', MOD)).json()).toMatchObject({ podeEditar: false });
    const dados = app.configuracoes.obter();
    expect((await pedir('PUT', '/api/configuracoes', MOD, dados)).statusCode).toBe(403);
  });

  it('mostra os níveis só para quem abre o painel', async () => {
    const { pedir, app } = await preparar();
    app.niveis.salvar({ usuarioId: '7', nome: 'Bia', nivel: 'avancado', pontos: 10 });
    expect((await pedir('GET', '/api/niveis')).statusCode).toBe(401);
    expect((await pedir('GET', '/api/niveis', MEMBRO)).statusCode).toBe(403);
    expect((await pedir('GET', '/api/niveis', ORG)).json()).toMatchObject({
      total: 1,
      porNivel: { iniciante: 0, intermediario: 0, avancado: 1 },
      pessoas: [{ nome: 'Bia', nivel: 'avancado', pontos: 10 }],
    });
  });

  it('recusa alterações vindas de outra origem', async () => {
    const { servidor, sessao, app } = await preparar();
    for (const headers of [{}, { origin: 'https://malicioso.example' }]) {
      const r = await servidor.inject({
        method: 'PUT',
        url: '/api/configuracoes',
        cookies: sessao(ORG),
        headers,
        payload: { ...app.configuracoes.obter(), maxTokens: 999 },
      });
      expect(r.statusCode).toBe(403);
    }
    expect(app.configuracoes.obter().maxTokens).toBe(600);
  });
});

describe('login', () => {
  it('pede só o escopo identify e recusa state inválido', async () => {
    const { servidor } = await preparar();
    const inicio = await servidor.inject('/auth/discord');
    const destino = new URL(inicio.headers.location!);
    expect(destino.host).toBe('discord.com');
    expect(destino.searchParams.get('scope')).toBe('identify');
    const volta = await servidor.inject('/auth/discord/callback?code=x&state=falso');
    expect(volta.headers.location).toBe('/painel?login=falhou');
  });
});

describe('presets de pixel art', () => {
  const ajustes = {
    paleta: 'foto',
    cores: 16,
    pontilhado: 50,
    suavizacao: 0,
    contorno: 0,
    brilho: 0,
    contraste: 0,
    saturacao: 0,
  };

  it('salvam, atualizam pelo nome e excluem', async () => {
    const { pedir, app } = await preparar();
    const { id } = (await pedir('PUT', '/api/presets', ORG, { nome: 'Meme', ajustes })).json();
    await pedir('PUT', '/api/presets', ORG, { nome: 'Meme', ajustes: { ...ajustes, cores: 8 } });
    expect(app.presets.listar()).toEqual([{ id, nome: 'Meme', ajustes: { ...ajustes, cores: 8 } }]);
    expect((await pedir('DELETE', `/api/presets/${id}`, ORG)).statusCode).toBe(204);
    expect(app.presets.listar()).toEqual([]);
  });

  it('nunca aceitam a imagem', async () => {
    const { pedir, app } = await preparar();
    const imagem = 'data:image/png;base64,AAAA';
    for (const dados of [
      { nome: 'Meme', ajustes, imagem },
      { nome: 'Meme', ajustes: { ...ajustes, imagem } },
    ]) {
      expect((await pedir('PUT', '/api/presets', ORG, dados)).statusCode).toBe(400);
    }
    expect(app.presets.listar()).toEqual([]);
  });
});

describe('alterações', () => {
  it('validam os dados, valem na hora e ficam na auditoria', async () => {
    const { pedir, app } = await preparar();
    const atual = app.configuracoes.obter();
    const invalida = await pedir('PUT', '/api/configuracoes', ORG, { ...atual, maxTokens: -1 });
    expect(invalida.statusCode).toBe(400);
    await pedir('PUT', '/api/configuracoes', ORG, { ...atual, perguntasPorDia: 5 });
    expect(app.configuracoes.obter().perguntasPorDia).toBe(5);
    const { itens } = (await pedir('GET', '/api/auditoria', ORG)).json();
    expect(itens).toMatchObject([{ autorNome: 'Ana', origem: 'painel' }]);
  });

  it('criam eventos pelo mesmo serviço do comando', async () => {
    const { pedir, app } = await preparar();
    const r = await pedir('POST', '/api/eventos', ORG, {
      titulo: 'Build day',
      descricao: 'Vamos construir',
      inicio: new Date(Date.now() + 1e8).toISOString(),
      duracaoMinutos: 60,
      canal: 'sala',
    });
    expect(r.statusCode).toBe(200);
    expect(app.eventos.proximos()).toHaveLength(1);
  });
});

describe('moderação no painel', () => {
  it('lista os filtros padrão e só a Organização altera ou age', async () => {
    const { pedir } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    const filtros = await pedir('GET', '/api/moderacao/filtros', MOD);
    expect(filtros.statusCode).toBe(200);
    expect(filtros.json<{ nome: string }[]>().map((f) => f.nome)).toEqual([
      'Anúncio de venda',
      'Chave de API da Anthropic',
      'Cobrança',
    ]);
    const teste = await pedir('POST', '/api/moderacao/filtros/testar', MOD, {
      texto: 'Vendo curso, R$ 30',
    });
    expect(teste.json()).toMatchObject({ acao: 'revisar' });
    expect((await pedir('DELETE', '/api/moderacao/filtros/1', MOD)).statusCode).toBe(403);
    expect(
      (await pedir('POST', '/api/moderacao/ocorrencias/1/acao', MOD, { acao: 'ignorar' }))
        .statusCode,
    ).toBe(403);
    expect(
      (await pedir('POST', '/api/moderacao/ocorrencias/1/acao', ORG, { acao: 'ignorar' }))
        .statusCode,
    ).toBe(400);
    expect(
      (await pedir('GET', '/api/moderacao/ocorrencias?aba=revisao', ORG)).json(),
    ).toMatchObject({ total: 0 });
  });
});

describe('site e painel em domínios separados', () => {
  const SITE = 'https://site.exemplo.com';
  const PAINEL = 'https://painel.exemplo.com';
  const separados = { SITE_URL: SITE, PUBLIC_URL: PAINEL, BLOG_URL: `${SITE}/blog/` };
  const abrir = async (host: string, url: string) => {
    const { servidor } = await preparar(separados);
    const r = await servidor.inject({ url, headers: { host } });
    return [r.statusCode, r.headers.location];
  };

  it('o site não mostra o painel, o login nem a API restrita', async () => {
    expect(await abrir('site.exemplo.com', '/painel/uso')).toEqual([302, '/']);
    expect(await abrir('site.exemplo.com', '/auth/discord')).toEqual([404, undefined]);
    expect(await abrir('site.exemplo.com', '/api/sessao')).toEqual([404, undefined]);
    expect(await abrir('site.exemplo.com', '/api/publico/posts')).toEqual([200, undefined]);
  });

  it('o endereço do painel leva ao painel e manda o blog para o site', async () => {
    expect(await abrir('painel.exemplo.com', '/')).toEqual([302, '/painel']);
    expect(await abrir('painel.exemplo.com', '/qualquer')).toEqual([302, '/painel']);
    expect(await abrir('painel.exemplo.com', '/blog/x?a=1')).toEqual([302, `${SITE}/blog/x?a=1`]);
    expect(await abrir('painel.exemplo.com', '/prompts/x')).toEqual([302, `${SITE}/prompts/x`]);
    expect(await abrir('painel.exemplo.com', '/api/sessao')).toEqual([401, undefined]);
  });

  it('o endereço com www leva ao site, mantendo o caminho', async () => {
    expect(await abrir('www.site.exemplo.com', '/blog/x?a=1')).toEqual([301, `${SITE}/blog/x?a=1`]);
  });

  it('o blog no próprio site não redireciona para si mesmo', async () => {
    expect((await abrir('site.exemplo.com', '/blog/x'))[1]).toBeUndefined();
  });

  it('outros endereços, como o da verificação de saúde, seguem como antes', async () => {
    expect(await abrir('127.0.0.1:3000', '/api/sessao')).toEqual([401, undefined]);
  });
});

describe('prévia ao compartilhar', () => {
  const pagina =
    '<head>\n    <title>Capi</title>\n    <meta name="description" content="x" />\n  </head>';

  it('põe título, resumo e imagem no HTML, sem deixar o texto virar marcação', async () => {
    const { comPrevia } = await import('../src/api/previa');
    const html = comPrevia(pagina, {
      tipo: 'article',
      titulo: 'Olá "MCP" <b>',
      descricao: 'Um resumo & tal',
      url: 'https://site.exemplo.com/blog/ola',
      imagem: 'https://site.exemplo.com/api/publico/imagens/a.png',
    });
    expect(html).toContain('<title>Olá &quot;MCP&quot; &lt;b&gt;</title>');
    expect(html).toContain('<meta property="og:description" content="Um resumo &amp; tal" />');
    expect(html).toContain(
      '<meta property="og:image" content="https://site.exemplo.com/api/publico/imagens/a.png" />',
    );
    expect(html.match(/name="description"/g)).toHaveLength(1);
  });

  it('a política de segurança libera as métricas da Cloudflare', async () => {
    const { servidor } = await preparar();
    const politica = (await servidor.inject('/api/sessao')).headers['content-security-policy'];
    expect(politica).toContain("script-src 'self' https://static.cloudflareinsights.com");
    expect(politica).toContain("connect-src 'self' https://cloudflareinsights.com");
  });
});
