import { randomBytes } from 'node:crypto';
import { CAMINHO_MCP, ESCOPOS_AGENTE } from '@cbb/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { Aplicacao } from '../app';
import type { Nivel } from '../auth/autorizar';
import type { Ambiente } from '../config';
import { usuarioDaSessao, type UsuarioSessao } from './guarda';
import { CAMINHO_AUTORIZAR } from './login';

/** Where an agent finds out how to log in (RFC 9728). The 401 of /mcp points here. */
export const CAMINHO_METADADOS = '/.well-known/oauth-protected-resource';

const LOCAIS = ['localhost', '127.0.0.1', '[::1]'];
const ESQUEMAS_PERIGOSOS = ['javascript:', 'data:', 'vbscript:', 'file:', 'blob:', 'about:'];

/** HTTPS, a port on the person's own computer, or the private scheme of a desktop app. */
function redirectValido(uri: string) {
  if (!URL.canParse(uri)) return false;
  const { protocol, hostname, hash } = new URL(uri);
  if (hash) return false;
  if (protocol === 'https:') return true;
  if (protocol === 'http:') return LOCAIS.includes(hostname);
  return !ESQUEMAS_PERIGOSOS.includes(protocol);
}

const registroSchema = z.object({
  redirect_uris: z.array(z.string().max(500).refine(redirectValido)).min(1).max(10),
  client_name: z.string().trim().min(1).max(80).default('Agente sem nome'),
});

const texto = z.string().max(2000);
const pedidoSchema = z.object({
  client_id: texto,
  redirect_uri: texto,
  response_type: texto.optional(),
  code_challenge: texto.optional(),
  code_challenge_method: texto.optional(),
  state: texto.optional(),
  scope: texto.optional(),
  resource: texto.optional(),
});
const decisaoSchema = pedidoSchema.extend({
  decisao: z.enum(['permitir', 'recusar']),
  permissao: z.enum(['ler', 'editar']).default('ler'),
});

const tokenSchema = z.discriminatedUnion('grant_type', [
  z.object({
    grant_type: z.literal('authorization_code'),
    code: texto,
    client_id: texto,
    redirect_uri: texto,
    code_verifier: z.string().min(43).max(128),
  }),
  z.object({ grant_type: z.literal('refresh_token'), refresh_token: texto, client_id: texto }),
]);

const escapar = (valor: string) =>
  valor.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

const ESTILO = `
  :root { color-scheme: light dark; --cor: #b8542f; --fundo: #f5f5f5; --cartao: #fff; --texto: #1f1f1f; --fraco: #666; --borda: #d9d9d9; }
  @media (prefers-color-scheme: dark) { :root { --cor: #d97757; --fundo: #141414; --cartao: #1f1f1f; --texto: #e8e8e8; --fraco: #a0a0a0; --borda: #424242; } }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; box-sizing: border-box; background: var(--fundo); color: var(--texto); font: 15px/1.5 system-ui, sans-serif; }
  main { max-width: 440px; background: var(--cartao); border: 1px solid var(--borda); border-radius: 8px; padding: 24px; }
  h1 { font-size: 20px; margin: 0 0 12px; }
  p { margin: 0 0 12px; }
  .fraco { color: var(--fraco); font-size: 13px; }
  .quem { display: flex; align-items: center; gap: 8px; }
  .quem img { border-radius: 50%; }
  label { display: flex; gap: 8px; align-items: baseline; margin: 0 0 8px; }
  fieldset { border: 0; padding: 0; margin: 16px 0; }
  .botoes { display: flex; gap: 8px; justify-content: flex-end; margin-top: 20px; }
  button, .botao { font: inherit; padding: 6px 16px; border-radius: 6px; border: 1px solid var(--borda); background: transparent; color: inherit; cursor: pointer; text-decoration: none; }
  button.principal, .botao { background: var(--cor); border-color: var(--cor); color: #fff; }
  b { overflow-wrap: anywhere; }
`;

/** Small pages of this flow. They carry no script, and the form only posts back here. */
function pagina(reply: FastifyReply, status: number, titulo: string, corpo: string, cabeca = '') {
  const nonce = randomBytes(16).toString('base64');
  return (
    reply
      .code(status)
      .header(
        'Content-Security-Policy',
        `default-src 'none'; style-src 'nonce-${nonce}'; img-src https://cdn.discordapp.com; ` +
          `form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      )
      // With the site's "no-referrer", browsers send the form with "Origin: null", and the guard
      // could not tell that the consent came from this page.
      .header('Referrer-Policy', 'same-origin')
      .header('Cache-Control', 'no-store')
      .type('text/html; charset=utf-8')
      .send(
        `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">` +
          `<meta name="viewport" content="width=device-width, initial-scale=1">` +
          `<meta name="robots" content="noindex">${cabeca}<title>${escapar(titulo)}</title>` +
          `<style nonce="${nonce}">${ESTILO}</style></head>` +
          `<body><main><h1>${escapar(titulo)}</h1>${corpo}</main></body></html>`,
      )
  );
}

/**
 * Sends the browser back to the agent. A page instead of a redirect: after a form, browsers
 * apply the page's form-action rule to redirects too, and would stop the ones to other sites.
 */
function voltarAoAgente(reply: FastifyReply, redirectUri: string, parametros: object) {
  const destino = new URL(redirectUri);
  for (const [nome, valor] of Object.entries(parametros)) {
    if (typeof valor === 'string') destino.searchParams.set(nome, valor);
  }
  const url = escapar(destino.href);
  return pagina(
    reply,
    200,
    'Voltando para o agente',
    `<p>Se nada acontecer, continue por aqui:</p>` +
      `<div class="botoes"><a class="botao" href="${url}">Continuar</a></div>`,
    `<meta http-equiv="refresh" content="0;url=${url}">`,
  );
}

const hospedagem = (uri: string) => {
  const { protocol, host } = new URL(uri);
  return protocol === 'https:' || protocol === 'http:' ? host : `o aplicativo (${protocol}//)`;
};

export function registrarOAuth(servidor: FastifyInstance, app: Aplicacao, env: Ambiente) {
  const { agentes, autorizador } = app;
  const base = env.PUBLIC_URL;
  const recurso = `${base}${CAMINHO_MCP}`;
  const nivelVer: Nivel = env.PAINEL_MODERACAO_LEITURA ? 'moderacao' : 'organizacao';
  const publico = { config: { nivel: 'publico' as const } };
  const deAgente = (max: number) => ({
    config: { nivel: 'agente' as const, rateLimit: { max, timeWindow: '1 minute' } },
  });
  const escopos = Object.values(ESCOPOS_AGENTE);

  // OAuth sends the token request, and browsers send the consent form, in this format.
  servidor.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string', bodyLimit: 16 * 1024 },
    (_req, corpo, feito) => feito(null, Object.fromEntries(new URLSearchParams(String(corpo)))),
  );

  const metadadosDoRecurso = () => ({
    resource: recurso,
    authorization_servers: [base],
    scopes_supported: escopos,
    bearer_methods_supported: ['header'],
    resource_name: 'Painel da Capi',
  });
  servidor.get(CAMINHO_METADADOS, publico, metadadosDoRecurso);
  servidor.get(`${CAMINHO_METADADOS}${CAMINHO_MCP}`, publico, metadadosDoRecurso);

  servidor.get('/.well-known/oauth-authorization-server', publico, () => ({
    issuer: base,
    authorization_endpoint: `${base}${CAMINHO_AUTORIZAR}`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/registrar`,
    revocation_endpoint: `${base}/oauth/revogar`,
    scopes_supported: escopos,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    // Agents keep no secret: what proves the token request is PKCE.
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
  }));

  servidor.post('/oauth/registrar', deAgente(10), (req, reply) => {
    const dados = registroSchema.safeParse(req.body);
    if (!dados.success) {
      return reply.code(400).send({
        error: 'invalid_redirect_uri',
        error_description:
          'Send redirect_uris with https addresses, http on localhost or an app scheme.',
      });
    }
    const cliente = agentes.registrarCliente(dados.data.client_name, dados.data.redirect_uris);
    return reply.code(201).send({
      client_id: cliente.id,
      client_id_issued_at: Math.floor(cliente.criadoEm.getTime() / 1000),
      client_name: cliente.nome,
      redirect_uris: cliente.redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
  });

  /**
   * Checks shared by the consent page and by its form. Until the client and its return
   * address are known to match, nothing is sent back to the agent: the error stays here.
   */
  async function conferir(dados: unknown, usuario: UsuarioSessao | undefined, reply: FastifyReply) {
    const lido = pedidoSchema.safeParse(dados);
    const cliente = lido.success ? agentes.cliente(lido.data.client_id) : undefined;
    if (!lido.success || !cliente || !cliente.redirectUris.includes(lido.data.redirect_uri)) {
      await pagina(
        reply,
        400,
        'Pedido de acesso inválido',
        '<p>O aplicativo que pediu acesso ao painel não é conhecido, ou o endereço de volta ' +
          'não é o que ele registrou. Comece a conexão de novo pelo aplicativo.</p>',
      );
      return null;
    }
    const pedido = lido.data;
    const recusar = async (error: string) => {
      await voltarAoAgente(reply, pedido.redirect_uri, { error, state: pedido.state });
      return null;
    };
    if (
      pedido.response_type !== 'code' ||
      !pedido.code_challenge ||
      pedido.code_challenge_method !== 'S256'
    ) {
      return recusar('invalid_request');
    }
    // The token only works here, so a request for another server's token is a mistake.
    if (pedido.resource && !pedido.resource.startsWith(base)) return recusar('invalid_target');
    if (!usuario) return { pedido, cliente, usuario: null, podeEditar: false };
    if (!(await autorizador.autorizar(usuario.id, nivelVer, 'Conectar um agente ao painel'))) {
      await pagina(
        reply,
        403,
        'Acesso restrito à Organização',
        '<p>Sua conta do Discord não tem o cargo necessário para ligar um agente ao painel.</p>',
      );
      return null;
    }
    const pediuEditar = !pedido.scope || pedido.scope.split(' ').includes(ESCOPOS_AGENTE.editar);
    const podeEditar = pediuEditar && (await autorizador.temNivel(usuario.id, 'organizacao'));
    return { pedido, cliente, usuario, podeEditar };
  }

  servidor.get(CAMINHO_AUTORIZAR, publico, async (req, reply) => {
    const conferido = await conferir(req.query, usuarioDaSessao(req), reply);
    if (!conferido) return reply;
    const { pedido, cliente, usuario, podeEditar } = conferido;
    if (!usuario) {
      // Login is required: the person comes back to this same address after the Discord.
      req.session.set('voltarPara', req.url);
      return reply.redirect('/auth/discord');
    }
    const campos = Object.entries(pedido)
      .filter(([, valor]) => valor !== undefined)
      .map(([nome, valor]) => `<input type="hidden" name="${nome}" value="${escapar(valor)}">`)
      .join('');
    const avatar = usuario.avatar
      ? `<img src="${escapar(usuario.avatar)}" width="24" height="24" alt="">`
      : '';
    const permissoes = podeEditar
      ? `<fieldset><label><input type="radio" name="permissao" value="ler" checked>` +
        `<span><b>Só ler</b>: uso, custo, membros, eventos, moderação, blog e auditoria.</span></label>` +
        `<label><input type="radio" name="permissao" value="editar">` +
        `<span><b>Ler e alterar</b>: tudo o que você altera no painel, inclusive bloquear, ` +
        `suspender e banir pessoas. Cada alteração fica na auditoria no seu nome.</span></label></fieldset>`
      : `<p>O agente poderá <b>só ler</b>: uso, custo, membros, eventos, moderação, blog e auditoria.</p>` +
        `<input type="hidden" name="permissao" value="ler">`;
    return pagina(
      reply,
      200,
      'Ligar um agente ao painel',
      `<p><b>${escapar(cliente.nome)}</b> quer acessar o painel da Capi como você.</p>` +
        `<p class="quem">${avatar}<span>${escapar(usuario.nome)}</span></p>` +
        `<form method="post" action="${CAMINHO_AUTORIZAR}">${campos}${permissoes}` +
        `<p class="fraco">O nome acima foi informado pelo próprio aplicativo. Depois de permitir, ` +
        `você volta para <b>${escapar(hospedagem(pedido.redirect_uri))}</b>. Só permita se foi ` +
        `você quem começou esta conexão. Para desligar o agente depois, use a página Agentes do painel.</p>` +
        `<div class="botoes"><button name="decisao" value="recusar">Recusar</button>` +
        `<button class="principal" name="decisao" value="permitir">Permitir</button></div></form>`,
    );
  });

  // The guard already refused this request if it did not come from a page of the dashboard.
  servidor.post(CAMINHO_AUTORIZAR, publico, async (req, reply) => {
    const usuario = usuarioDaSessao(req);
    const conferido = await conferir(req.body, usuario, reply);
    if (!conferido) return reply;
    const { pedido, cliente, podeEditar } = conferido;
    const decisao = decisaoSchema.safeParse(req.body);
    if (!conferido.usuario || !decisao.success || decisao.data.decisao === 'recusar') {
      return voltarAoAgente(reply, pedido.redirect_uri, {
        error: 'access_denied',
        state: pedido.state,
      });
    }
    const code = agentes.autorizar({
      cliente,
      usuario: { id: conferido.usuario.id, nome: conferido.usuario.nome },
      podeEditar: podeEditar && decisao.data.permissao === 'editar',
      redirectUri: pedido.redirect_uri,
      desafio: pedido.code_challenge ?? '',
    });
    return voltarAoAgente(reply, pedido.redirect_uri, { code, state: pedido.state });
  });

  servidor.post('/oauth/token', deAgente(60), (req, reply) => {
    void reply.header('Cache-Control', 'no-store');
    const pedido = tokenSchema.safeParse(req.body);
    if (!pedido.success) {
      const tipo = (req.body as { grant_type?: unknown } | null)?.grant_type;
      const conhecido = tipo === 'authorization_code' || tipo === 'refresh_token';
      return reply
        .code(400)
        .send({ error: conhecido ? 'invalid_request' : 'unsupported_grant_type' });
    }
    const dados = pedido.data;
    const tokens =
      dados.grant_type === 'authorization_code'
        ? agentes.trocarCodigo({
            codigo: dados.code,
            clienteId: dados.client_id,
            redirectUri: dados.redirect_uri,
            verificador: dados.code_verifier,
          })
        : agentes.renovar(dados.refresh_token, dados.client_id);
    return tokens ?? reply.code(400).send({ error: 'invalid_grant' });
  });

  servidor.post('/oauth/revogar', deAgente(60), (req, reply) => {
    const { token } = (req.body ?? {}) as { token?: unknown };
    if (typeof token === 'string') agentes.desistir(token);
    return reply.code(200).send({});
  });
}
