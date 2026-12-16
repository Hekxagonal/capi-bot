import { MAXIMO_IMAGEM_MB } from '@cbb/shared';
import { createHash } from 'node:crypto';
import { pino } from 'pino';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarServidorWeb } from '../src/api/servidor';
import { montarAplicacao } from '../src/app';
import { lerAmbiente } from '../src/config';
import { abrirBanco } from '../src/db';
import { agentesCredenciais } from '../src/db/schema';
import { envValido, IDS } from './ambiente';

const ORG = '200000000000000001';
const MOD = '200000000000000002';
const MEMBRO = '200000000000000003';
const BASE = envValido.PUBLIC_URL;
const VOLTA = 'https://agente.example/callback';
const VERIFICADOR = 'v'.repeat(64);
const DESAFIO = createHash('sha256').update(VERIFICADOR).digest('base64url');
const logger = pino({ enabled: false });
let cargos: Record<string, string[]>;
const publicarAtualizacao = vi.fn(async () => {});

async function preparar(extra: object = {}) {
  const env = lerAmbiente({ ...envValido, ...extra });
  const db = abrirBanco(':memory:');
  const app = montarAplicacao(env, db, logger, {
    buscarCargos: async (id) => cargos[id] ?? null,
    avisar: () => {},
    agenda: {} as never,
    moderacao: {} as never,
    membros: {} as never,
    publicarAtualizacao,
  });
  const servidor = await criarServidorWeb(app, env, logger);
  const cookies = (id?: string): Record<string, string> =>
    id
      ? {
          sessao: servidor.encodeSecureSession(
            servidor.createSecureSession({ usuario: { id, nome: 'Ana', avatar: null } }),
          ),
        }
      : {};

  async function registrar(redirect = VOLTA) {
    const r = await servidor.inject({
      method: 'POST',
      url: '/oauth/registrar',
      payload: { client_name: 'Agente <b>teste</b>', redirect_uris: [redirect] },
    });
    return r.json<{ client_id: string }>().client_id;
  }

  const pedido = (clientId: string, extras: object = {}) => ({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: VOLTA,
    code_challenge: DESAFIO,
    code_challenge_method: 'S256',
    state: 'abc',
    ...extras,
  });

  /** The consent form, sent by the logged-in person. Returns where the browser is sent. */
  async function decidir(clientId: string, quem: string | undefined, campos: object = {}) {
    const r = await servidor.inject({
      method: 'POST',
      url: '/oauth/autorizar',
      cookies: cookies(quem),
      headers: { origin: BASE, 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({
        ...pedido(clientId),
        decisao: 'permitir',
        ...campos,
      }).toString(),
    });
    const destino = /href="([^"]+)"/.exec(r.body)?.[1]?.replaceAll('&amp;', '&');
    return { resposta: r, destino: destino ? new URL(destino) : null };
  }

  const token = (campos: Record<string, string>) =>
    servidor.inject({
      method: 'POST',
      url: '/oauth/token',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams(campos).toString(),
    });

  async function conectar(quem = ORG, permissao = 'editar') {
    const clientId = await registrar();
    const { destino } = await decidir(clientId, quem, { permissao });
    const r = await token({
      grant_type: 'authorization_code',
      code: destino?.searchParams.get('code') ?? '',
      client_id: clientId,
      redirect_uri: VOLTA,
      code_verifier: VERIFICADOR,
    });
    return {
      clientId,
      ...r.json<{ access_token: string; refresh_token: string; scope: string }>(),
    };
  }

  let proximo = 1;
  const mcp = (acesso: string | undefined, method: string, params: object = {}) =>
    servidor.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        accept: 'application/json, text/event-stream',
        ...(acesso ? { authorization: `Bearer ${acesso}` } : {}),
      },
      payload: { jsonrpc: '2.0', id: proximo++, method, params },
    });

  async function chamar(acesso: string, name: string, args: object = {}) {
    const r = await mcp(acesso, 'tools/call', { name, arguments: args });
    const { result } = r.json<{
      result: { isError?: boolean; content: { text: string }[] };
    }>();
    return { erro: result.isError === true, texto: result.content[0]?.text ?? '' };
  }

  async function ferramentas(acesso: string) {
    const r = await mcp(acesso, 'tools/list');
    return r.json<{ result: { tools: { name: string }[] } }>().result.tools.map((t) => t.name);
  }

  return {
    app,
    db,
    servidor,
    cookies,
    registrar,
    pedido,
    decidir,
    token,
    conectar,
    mcp,
    chamar,
    ferramentas,
  };
}

beforeEach(() => {
  cargos = { [ORG]: [IDS.organizacao], [MOD]: [IDS.moderacao], [MEMBRO]: [] };
});

describe('descoberta', () => {
  it('sem token, o /mcp diz onde fazer o login', async () => {
    const { servidor, mcp } = await preparar();
    const r = await mcp(undefined, 'tools/list');
    expect(r.statusCode).toBe(401);
    const endereco = /resource_metadata="([^"]+)"/.exec(String(r.headers['www-authenticate']))?.[1];
    expect(endereco).toBe(`${BASE}/.well-known/oauth-protected-resource/mcp`);
    const recurso = (await servidor.inject(new URL(endereco!).pathname)).json();
    expect(recurso).toMatchObject({ resource: `${BASE}/mcp`, authorization_servers: [BASE] });
    const login = (await servidor.inject('/.well-known/oauth-authorization-server')).json();
    expect(login).toMatchObject({
      issuer: BASE,
      authorization_endpoint: `${BASE}/oauth/autorizar`,
      code_challenge_methods_supported: ['S256'],
    });
  });

  it('token inventado não entra', async () => {
    const { mcp } = await preparar();
    const r = await mcp('inventado', 'tools/list');
    expect(r.statusCode).toBe(401);
    expect(r.headers['www-authenticate']).toContain('invalid_token');
  });

  it('só registra endereços de volta seguros', async () => {
    const { servidor } = await preparar();
    const registrar = (uri: string) =>
      servidor.inject({
        method: 'POST',
        url: '/oauth/registrar',
        payload: { redirect_uris: [uri] },
      });
    for (const uri of ['http://malicioso.example/x', 'javascript:alert(1)', 'nada']) {
      expect((await registrar(uri)).statusCode).toBe(400);
    }
    for (const uri of [
      'https://claude.ai/api/mcp/auth_callback',
      'http://localhost:4567/callback',
    ]) {
      expect((await registrar(uri)).statusCode).toBe(201);
    }
  });
});

describe('login do agente', () => {
  it('sem sessão, manda para o Discord e volta para o consentimento', async () => {
    const { servidor, registrar, pedido } = await preparar();
    const url = `/oauth/autorizar?${new URLSearchParams(pedido(await registrar()))}`;
    const r = await servidor.inject(url);
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe('/auth/discord');
    const sessao = r.cookies.find((c) => c.name === 'sessao')!;
    expect(servidor.decodeSecureSession(sessao.value)?.get('voltarPara')).toBe(url);
  });

  it('mostra o consentimento sem deixar o nome do aplicativo virar HTML', async () => {
    const { servidor, registrar, pedido, cookies } = await preparar();
    const url = `/oauth/autorizar?${new URLSearchParams(pedido(await registrar()))}`;
    const r = await servidor.inject({ method: 'GET', url, cookies: cookies(ORG) });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('Agente &lt;b&gt;teste&lt;/b&gt;');
    expect(r.body).not.toContain('<b>teste</b>');
    expect(r.body).toContain('agente.example');
    expect(r.body).toContain('value="editar"');
    expect(r.headers['content-security-policy']).toContain("form-action 'self'");
    // Without this, the browser would send the form with "Origin: null" and be refused.
    expect(r.headers['referrer-policy']).toBe('same-origin');
  });

  it.each([
    ['sem cargo', MEMBRO],
    ['Moderação, por padrão', MOD],
  ])('%s não liga agente', async (_, quem) => {
    const { servidor, registrar, pedido, cookies, decidir } = await preparar();
    const clientId = await registrar();
    const url = `/oauth/autorizar?${new URLSearchParams(pedido(clientId))}`;
    expect((await servidor.inject({ method: 'GET', url, cookies: cookies(quem) })).statusCode).toBe(
      403,
    );
    const { resposta, destino } = await decidir(clientId, quem);
    expect(resposta.statusCode).toBe(403);
    expect(destino).toBeNull();
  });

  it('não devolve nada a um endereço de volta que o aplicativo não registrou', async () => {
    const { servidor, registrar, pedido, cookies } = await preparar();
    const dados = pedido(await registrar(), { redirect_uri: 'https://malicioso.example/x' });
    const r = await servidor.inject({
      method: 'GET',
      url: `/oauth/autorizar?${new URLSearchParams(dados)}`,
      cookies: cookies(ORG),
    });
    expect(r.statusCode).toBe(400);
    expect(r.body).not.toContain('malicioso.example');
  });

  it('recusa o consentimento vindo de outro site ou sem sessão', async () => {
    const { servidor, registrar, pedido, cookies, decidir, app } = await preparar();
    const clientId = await registrar();
    const r = await servidor.inject({
      method: 'POST',
      url: '/oauth/autorizar',
      cookies: cookies(ORG),
      headers: {
        origin: 'https://malicioso.example',
        'content-type': 'application/x-www-form-urlencoded',
      },
      payload: new URLSearchParams({ ...pedido(clientId), decisao: 'permitir' }).toString(),
    });
    expect(r.statusCode).toBe(403);
    const { destino } = await decidir(clientId, undefined);
    expect(destino?.searchParams.get('error')).toBe('access_denied');
    expect(app.agentes.listar()).toEqual([]);
  });

  it('recusar volta para o agente sem código', async () => {
    const { registrar, decidir } = await preparar();
    const { destino } = await decidir(await registrar(), ORG, { decisao: 'recusar' });
    expect(destino?.origin + destino!.pathname).toBe(VOLTA);
    expect(destino?.searchParams.get('error')).toBe('access_denied');
    expect(destino?.searchParams.get('state')).toBe('abc');
    expect(destino?.searchParams.has('code')).toBe(false);
  });

  it('o código vale uma vez, só com a prova do PKCE e para o mesmo aplicativo', async () => {
    const { registrar, decidir, token } = await preparar();
    const clientId = await registrar();
    const codigo = async () =>
      (await decidir(clientId, ORG)).destino?.searchParams.get('code') ?? '';
    const base = { grant_type: 'authorization_code', client_id: clientId, redirect_uri: VOLTA };

    const errado = await token({ ...base, code: await codigo(), code_verifier: 'x'.repeat(64) });
    expect(errado.json()).toEqual({ error: 'invalid_grant' });
    const outro = await token({
      ...base,
      code: await codigo(),
      client_id: await registrar(),
      code_verifier: VERIFICADOR,
    });
    expect(outro.statusCode).toBe(400);

    const bom = await codigo();
    const certo = await token({ ...base, code: bom, code_verifier: VERIFICADOR });
    expect(certo.statusCode).toBe(200);
    expect(certo.headers['cache-control']).toBe('no-store');
    expect(certo.json()).toMatchObject({ token_type: 'Bearer', scope: 'painel:ler' });
    const repetido = await token({ ...base, code: bom, code_verifier: VERIFICADOR });
    expect(repetido.statusCode).toBe(400);
  });

  it('o token de renovação é trocado a cada uso', async () => {
    const { conectar, token, ferramentas, mcp } = await preparar();
    const { clientId, access_token, refresh_token } = await conectar();
    const renovar = () =>
      token({ grant_type: 'refresh_token', refresh_token, client_id: clientId });
    const novo = (await renovar()).json<{ access_token: string }>();
    expect(await ferramentas(novo.access_token)).toContain('visao_geral');
    expect((await mcp(access_token, 'tools/list')).statusCode).toBe(401);
    expect((await renovar()).statusCode).toBe(400);
  });

  it('guarda só o hash dos tokens', async () => {
    const { conectar, db } = await preparar();
    const { access_token, refresh_token } = await conectar();
    const banco = JSON.stringify(db.select().from(agentesCredenciais).all());
    expect(banco).toContain('renovacao');
    expect(banco).not.toContain(access_token);
    expect(banco).not.toContain(refresh_token);
  });
});

describe('ferramentas', () => {
  it('responde ao initialize e lista as ferramentas', async () => {
    const { conectar, mcp, ferramentas } = await preparar();
    const { access_token } = await conectar();
    const inicio = await mcp(access_token, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'teste', version: '1' },
    });
    expect(inicio.json()).toMatchObject({ result: { serverInfo: { name: 'capi-painel' } } });
    const nomes = await ferramentas(access_token);
    expect(nomes).toEqual(expect.arrayContaining(['visao_geral', 'salvar_configuracoes']));
  });

  it('lê e altera em nome de quem autorizou, com a origem na auditoria', async () => {
    const { conectar, chamar, app } = await preparar();
    const { access_token } = await conectar();
    expect(JSON.parse((await chamar(access_token, 'quem_sou_eu')).texto)).toMatchObject({
      pessoa: 'Ana',
      permissao: 'ler e alterar',
    });
    const atual = app.configuracoes.obter();
    const invalida = await chamar(access_token, 'salvar_configuracoes', { ...atual, maxTokens: 1 });
    expect(invalida.erro).toBe(true);
    const salva = await chamar(access_token, 'salvar_configuracoes', {
      ...atual,
      perguntasPorDia: 7,
    });
    expect(salva.erro).toBe(false);
    expect(app.configuracoes.obter().perguntasPorDia).toBe(7);
    expect(app.auditoria.listar(1).itens[0]).toMatchObject({
      autorId: ORG,
      autorNome: 'Ana',
      origem: 'mcp',
    });
  });

  it('erros de uso voltam como texto, em português', async () => {
    const { conectar, chamar } = await preparar();
    const { access_token } = await conectar();
    const r = await chamar(access_token, 'agir_em_ocorrencia', { id: 99, acao: 'suspender' });
    expect(r.erro).toBe(true);
    expect(r.texto).toMatch(/motivo|duracaoMinutos/);
    expect(await chamar(access_token, 'excluir_filtro', { id: 99 })).toMatchObject({ erro: true });
  });

  it('cria, publica e exclui um prompt da biblioteca', async () => {
    const { conectar, chamar, app } = await preparar();
    const { access_token } = await conectar();
    const criado = await chamar(access_token, 'criar_prompt', {
      titulo: 'Prompt pelo agente',
      slug: '',
      descricao: '',
      texto: 'Faça isto.',
      tags: ['MCP'],
    });
    const { id } = JSON.parse(criado.texto) as { id: number };
    expect(app.prompts.detalhar('prompt-pelo-agente')).toBeNull();
    await chamar(access_token, 'publicar_prompt', { id });
    expect(app.prompts.detalhar('prompt-pelo-agente')).toMatchObject({ texto: 'Faça isto.' });
    await chamar(access_token, 'excluir_prompt', { id });
    expect(JSON.parse((await chamar(access_token, 'listar_prompts')).texto)).toEqual([]);
  });

  it('envia, lista, mostra e reutiliza as imagens do blog', async () => {
    const { conectar, chamar, mcp } = await preparar();
    const { access_token } = await conectar();
    const enviar = async (bytes: Buffer) =>
      chamar(access_token, 'enviar_imagem', { base64: bytes.toString('base64') });
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);
    const usada = JSON.parse((await enviar(jpeg)).texto) as { id: number; url: string };
    const solta = JSON.parse((await enviar(Buffer.from('GIF89a...'))).texto) as { id: number };
    expect(JSON.parse((await enviar(jpeg)).texto)).toEqual(usada);
    expect(await enviar(Buffer.from('<svg onload="alert(1)">'))).toMatchObject({ erro: true });

    const criado = await chamar(access_token, 'criar_post', {
      titulo: 'Artigo com imagem',
      slug: '',
      resumo: '',
      conteudo: `![Um gráfico](${usada.url})`,
      tags: [],
      capaId: usada.id,
    });
    const post = JSON.parse(criado.texto) as { id: number };
    const listar = async (filtro: object = {}) =>
      JSON.parse((await chamar(access_token, 'listar_imagens', filtro)).texto) as { id: number }[];
    expect((await listar()).map((i) => i.id)).toEqual([solta.id, usada.id]);
    expect((await listar({ postId: post.id })).map((i) => i.id)).toEqual([usada.id]);
    expect((await listar({ semUso: true })).map((i) => i.id)).toEqual([solta.id]);

    const r = await mcp(access_token, 'tools/call', {
      name: 'ver_imagem',
      arguments: { id: usada.id },
    });
    const [imagem, sobre] = r.json<{
      result: { content: { type: string; mimeType?: string; data?: string; text?: string }[] };
    }>().result.content;
    expect(imagem).toEqual({
      type: 'image',
      mimeType: 'image/jpeg',
      data: jpeg.toString('base64'),
    });
    expect(JSON.parse(sobre!.text!)).toMatchObject({
      url: usada.url,
      posts: [{ id: post.id, status: 'rascunho', naCapa: true, noTexto: true }],
    });
    expect(await chamar(access_token, 'ver_imagem', { id: 999 })).toMatchObject({ erro: true });
  });

  it('aceita uma imagem no tamanho máximo, e quem só lê não envia', async () => {
    const { conectar, chamar, mcp } = await preparar();
    const leitor = await conectar(ORG, 'ler');
    const editor = await conectar();
    const maxima = Buffer.alloc(MAXIMO_IMAGEM_MB * 1024 * 1024);
    maxima.set([0xff, 0xd8, 0xff]);
    const base64 = maxima.toString('base64');
    expect((await chamar(editor.access_token, 'enviar_imagem', { base64 })).erro).toBeFalsy();
    // Without access, the answer comes before the body is read.
    expect((await mcp('invalido', 'tools/call', { base64: base64.repeat(2) })).statusCode).toBe(
      401,
    );
    expect((await chamar(leitor.access_token, 'enviar_imagem', { base64: 'AAAA' })).erro).toBe(
      true,
    );
    expect(JSON.parse((await chamar(leitor.access_token, 'listar_imagens')).texto)).toHaveLength(1);
  });

  describe('envio de arquivos por HTTP', () => {
    afterEach(() => vi.useRealTimers());

    const gif = Buffer.from('GIF89a...');
    interface Preparo {
      url: string;
      envios: { token: string; expiraEm: string; nome?: string }[];
    }

    async function prepararEnvio() {
      const base = await preparar();
      const { access_token } = await base.conectar();
      const pedir = async (args: object = {}) =>
        JSON.parse((await base.chamar(access_token, 'preparar_envio', args)).texto) as Preparo;
      const enviar = (token: string | undefined, payload: Buffer, tipo?: string) =>
        base.servidor.inject({
          method: 'POST',
          url: '/api/envios',
          headers: {
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(tipo ? { 'content-type': tipo } : {}),
          },
          payload,
        });
      return { ...base, access_token, pedir, enviar };
    }

    it('guarda a imagem no nome de quem autorizou, com um token por arquivo', async () => {
      const { pedir, enviar, chamar, access_token, app } = await prepararEnvio();
      const { url, envios } = await pedir({ quantidade: 2 });
      expect(url).toBe(`${BASE}/api/envios`);
      expect(new Set(envios.map((e) => e.token)).size).toBe(2);

      const webp = Buffer.alloc(1.3 * 1024 * 1024);
      webp.write('RIFF', 0, 'latin1');
      webp.write('WEBP', 8, 'latin1');
      // What curl --data-binary says when nobody sets the type.
      const r = await enviar(envios[0]!.token, webp, 'application/x-www-form-urlencoded');
      expect(r.statusCode).toBe(200);
      const salva = r.json<{ id: number; url: string }>();
      const lista = await chamar(access_token, 'listar_imagens');
      expect(JSON.parse(lista.texto)).toMatchObject([{ ...salva, tipo: 'image/webp' }]);
      expect(app.auditoria.listar(1).itens[0]).toMatchObject({
        acao: 'Enviou imagem',
        alvo: salva.url,
        autorId: ORG,
        origem: 'mcp',
      });

      // The same file again is not a second image, and the other token still works.
      expect((await enviar(envios[1]!.token, webp)).json()).toEqual(salva);
    });

    it('recusa token usado, vencido, ausente ou de agente desconectado', async () => {
      const { pedir, enviar, app } = await prepararEnvio();
      const [um, dois] = (await pedir({ quantidade: 2 })).envios;
      const juntos = await Promise.all([enviar(um!.token, gif), enviar(um!.token, gif)]);
      expect(juntos.map((r) => r.statusCode).sort()).toEqual([200, 401]);
      expect((await enviar(um!.token, gif)).statusCode).toBe(401);
      expect((await enviar(undefined, gif)).statusCode).toBe(401);
      expect((await enviar('inventado', gif)).statusCode).toBe(401);

      const depois = Date.now() + 11 * 60_000;
      const relogio = vi.spyOn(Date, 'now').mockReturnValue(depois);
      expect((await enviar(dois!.token, gif)).statusCode).toBe(401);
      relogio.mockRestore();

      const [tres] = (await pedir()).envios;
      app.agentes.revogar(app.agentes.listar()[0]!.id, { id: ORG, nome: 'Ana', origem: 'painel' });
      expect((await enviar(tres!.token, gif)).statusCode).toBe(401);
    });

    it('recusa arquivo grande ou de outro tipo sem gastar o token', async () => {
      const { pedir, enviar } = await prepararEnvio();
      const token = (await pedir()).envios[0]!.token;
      const grande = Buffer.alloc(MAXIMO_IMAGEM_MB * 1024 * 1024 + 1);
      expect((await enviar(token, grande)).statusCode).toBe(413);
      expect((await enviar(undefined, grande)).statusCode).toBe(401);
      expect((await enviar(token, Buffer.from('<svg>'), 'image/png')).statusCode).toBe(400);
      expect((await enviar(token, Buffer.alloc(0))).statusCode).toBe(400);
      expect((await enviar(token, gif)).statusCode).toBe(200);
    });

    it('guarda sprites com nome, e exige o nome', async () => {
      const { pedir, enviar, chamar, access_token, app } = await prepararEnvio();
      const { envios } = await pedir({ tipo: 'sprite', nomes: ['Feliz', 'Triste'] });
      const desenho = new PNG({ width: 8, height: 8 });
      desenho.data.fill(255);
      expect((await enviar(envios[1]!.token, PNG.sync.write(desenho))).json()).toMatchObject({
        nome: 'Triste',
      });
      expect(app.sprites.listar()).toHaveLength(1);
      expect((await enviar(envios[0]!.token, gif)).statusCode).toBe(400);
      for (const args of [{ tipo: 'sprite' }, { nomes: ['x'] }, { quantidade: 21 }]) {
        expect((await chamar(access_token, 'preparar_envio', args)).erro).toBe(true);
      }
    });

    it('só quem altera prepara, e quem perdeu o cargo não envia', async () => {
      // Before the app starts, because the roles are cached for a minute by this same clock.
      vi.useFakeTimers({ toFake: ['Date'] });
      const { conectar, chamar, pedir, enviar } = await prepararEnvio();
      const leitor = await conectar(ORG, 'ler');
      expect((await chamar(leitor.access_token, 'preparar_envio')).erro).toBe(true);

      const token = (await pedir()).envios[0]!.token;
      cargos[ORG] = [];
      vi.setSystemTime(Date.now() + 61_000);
      expect((await enviar(token, gif)).statusCode).toBe(403);
    });
  });

  it('cuida dos sprites e da imagem de compartilhamento do artigo', async () => {
    const { conectar, chamar, mcp, app } = await preparar();
    const { access_token } = await conectar();
    const desenho = new PNG({ width: 8, height: 8 });
    desenho.data.fill(255);
    const pngBase64 = PNG.sync.write(desenho).toString('base64');

    const enviado = await chamar(access_token, 'enviar_sprite', { nome: 'Feliz', pngBase64 });
    const sprite = JSON.parse(enviado.texto) as { id: number; nome: string };
    expect(sprite.nome).toBe('Feliz');
    expect(JSON.parse((await chamar(access_token, 'listar_sprites')).texto)).toHaveLength(1);
    expect(
      await chamar(access_token, 'enviar_sprite', { nome: 'x', pngBase64: 'AAAA' }),
    ).toMatchObject({ erro: true });

    const criado = await chamar(access_token, 'criar_post', {
      titulo: 'Artigo pelo agente',
      slug: '',
      resumo: '',
      conteudo: 'Texto',
      tags: [],
      capaId: null,
      spriteId: sprite.id,
      corFundo: '#a94f37',
    });
    const post = JSON.parse(criado.texto) as { id: number };
    expect(app.blog.obter(post.id)).toMatchObject({ spriteId: sprite.id, corFundo: '#a94f37' });

    const previa = await mcp(access_token, 'tools/call', {
      name: 'ver_previa_post',
      arguments: { id: post.id },
    });
    const [imagem] = previa.json<{
      result: { content: { type: string; mimeType: string; data: string }[] };
    }>().result.content;
    expect(imagem).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect(PNG.sync.read(Buffer.from(imagem!.data, 'base64')).width).toBe(1200);

    await chamar(access_token, 'excluir_sprite', { id: sprite.id });
    expect(app.blog.obter(post.id).spriteId).toBeNull();
    expect(app.auditoria.listar(1).itens[0]).toMatchObject({
      acao: 'Excluiu sprite',
      origem: 'mcp',
    });
  });

  it('escolhe a capivara dos selos e o recorte, com os números', async () => {
    const { conectar, chamar, mcp, app } = await preparar();
    const { access_token } = await conectar();
    const png = new PNG({ width: 600, height: 900 });
    png.data.fill(255);
    const autor = { id: ORG, nome: 'Ana', origem: 'painel' as const };
    const spriteId = app.sprites.salvar(PNG.sync.write(png), 'Feliz', autor).id;

    const ver = async (mostrar?: string) => {
      const r = await mcp(access_token, 'tools/call', {
        name: 'ver_previa_capivara_selo',
        arguments: { tipo: 'expert', spriteId, recorteX: 3, recorteLado: 60, mostrar },
      });
      const [imagem] = r.json<{ result: { content: { data: string }[] } }>().result.content;
      return PNG.sync.read(Buffer.from(imagem!.data, 'base64'));
    };
    expect(await ver('desenho')).toMatchObject({ width: 64, height: 96 });
    expect((await ver()).height).toBe(112);
    expect(app.selos.artes().expert).toBeNull();

    const escolha = { tipo: 'expert', spriteId, recorteX: 3, recorteLado: 60 };
    expect((await chamar(access_token, 'definir_capivara_selo', escolha)).erro).toBe(false);
    const artes = JSON.parse((await chamar(access_token, 'ver_capivaras_selos')).texto);
    expect(artes).toMatchObject({
      projeto: null,
      expert: { spriteId, ajustes: { recorteX: 3, recorteY: -4, recorteLado: 60, grandeX: 0 } },
    });
    expect(app.auditoria.listar(1).itens[0]).toMatchObject({
      acao: 'Mudou a capivara do selo',
      origem: 'mcp',
    });
  });

  it('publica a novidade da Capi na hora, com o nome de quem autorizou', async () => {
    const { conectar, chamar, app } = await preparar({
      CANAL_ATUALIZACOES_ID: '100000000000000016',
    });
    const { access_token } = await conectar();
    publicarAtualizacao.mockClear();
    const novidade = { titulo: 'Selos', texto: 'Agora eu consulto selos.' };
    expect((await chamar(access_token, 'publicar_novidade_capi', novidade)).erro).toBe(false);
    expect(publicarAtualizacao).toHaveBeenCalledOnce();
    expect(app.auditoria.listar(1).itens[0]).toMatchObject({
      acao: 'Publicou novidade da Capi',
      origem: 'mcp',
    });
  });

  it('verificar as atualizações é só do painel, nem com permissão de alterar', async () => {
    const { conectar, chamar, ferramentas } = await preparar();
    const { access_token } = await conectar();
    expect((await ferramentas(access_token)).filter((n) => /verificar|atualizac/.test(n))).toEqual(
      [],
    );
    expect((await chamar(access_token, 'verificar_atualizacoes')).erro).toBe(true);
  });

  it('acesso só de leitura não vê nem chama as ferramentas que alteram', async () => {
    const { conectar, chamar, ferramentas, app } = await preparar();
    const { access_token, scope } = await conectar(ORG, 'ler');
    expect(scope).toBe('painel:ler');
    const nomes = await ferramentas(access_token);
    expect(nomes).toContain('listar_membros');
    expect(nomes).toContain('listar_niveis');
    expect(
      nomes.filter((n) => /^(salvar|criar|editar|excluir|agir|bloquear|publicar|definir)/.test(n)),
    ).toEqual([]);
    const r = await chamar(access_token, 'salvar_configuracoes', app.configuracoes.obter());
    expect(r.erro).toBe(true);
    expect(app.auditoria.listar(1).itens.every((i) => i.origem !== 'mcp')).toBe(true);
  });

  it('Moderação liberada para leitura liga agente, mas só para ler', async () => {
    const { conectar, ferramentas } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    const { access_token, scope } = await conectar(MOD, 'editar');
    expect(scope).toBe('painel:ler');
    expect(await ferramentas(access_token)).not.toContain('salvar_configuracoes');
  });

  it('corta o agente quando o cargo de quem autorizou é removido', async () => {
    const agora = vi.spyOn(Date, 'now');
    const { conectar, mcp } = await preparar();
    const { access_token } = await conectar();
    expect((await mcp(access_token, 'tools/list')).statusCode).toBe(200);
    cargos[ORG] = [];
    agora.mockReturnValue(Date.now() + 60_001);
    expect((await mcp(access_token, 'tools/list')).statusCode).toBe(403);
    agora.mockRestore();
  });

  it('o cookie do painel não vale no /mcp', async () => {
    const { servidor, cookies } = await preparar();
    const r = await servidor.inject({
      method: 'POST',
      url: '/mcp',
      cookies: cookies(ORG),
      headers: { origin: BASE, accept: 'application/json, text/event-stream' },
      payload: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    });
    expect(r.statusCode).toBe(401);
  });
});

describe('agentes no painel', () => {
  it('lista quem está conectado e desconecta na hora', async () => {
    const { servidor, conectar, cookies, mcp, token } = await preparar();
    const { access_token, refresh_token, clientId } = await conectar();
    const lista = await servidor.inject({
      method: 'GET',
      url: '/api/agentes',
      cookies: cookies(ORG),
    });
    expect(lista.json()).toMatchObject({
      endereco: `${BASE}/mcp`,
      agentes: [{ aplicativo: 'Agente <b>teste</b>', usuarioNome: 'Ana', podeEditar: true }],
    });
    const { id } = lista.json<{ agentes: { id: number }[] }>().agentes[0]!;
    const apagar = await servidor.inject({
      method: 'DELETE',
      url: `/api/agentes/${id}`,
      cookies: cookies(ORG),
      headers: { origin: BASE },
    });
    expect(apagar.statusCode).toBe(204);
    expect((await mcp(access_token, 'tools/list')).statusCode).toBe(401);
    const renovar = await token({
      grant_type: 'refresh_token',
      refresh_token,
      client_id: clientId,
    });
    expect(renovar.statusCode).toBe(400);
  });

  it('o próprio agente pode desistir do acesso', async () => {
    const { servidor, conectar, mcp, app } = await preparar();
    const { access_token } = await conectar();
    await servidor.inject({
      method: 'POST',
      url: '/oauth/revogar',
      payload: { token: access_token },
    });
    expect((await mcp(access_token, 'tools/list')).statusCode).toBe(401);
    expect(app.agentes.listar()).toEqual([]);
  });
});

describe('domínios separados', () => {
  it('o site público não mostra o MCP nem o login dos agentes', async () => {
    const { servidor } = await preparar({ SITE_URL: 'https://site.example' });
    for (const url of ['/mcp', '/oauth/autorizar', '/.well-known/oauth-authorization-server']) {
      const r = await servidor.inject({ method: 'GET', url, headers: { host: 'site.example' } });
      expect(r.statusCode).toBe(404);
    }
    const r = await servidor.inject({
      method: 'GET',
      url: '/.well-known/oauth-authorization-server',
      headers: { host: 'localhost:3000' },
    });
    expect(r.statusCode).toBe(200);
  });
});
