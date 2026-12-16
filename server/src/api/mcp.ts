import { CAMINHO_MCP, MAXIMO_IMAGEM_MB, MAXIMO_SPRITE_MB } from '@cbb/shared';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Aplicacao } from '../app';
import type { Nivel } from '../auth/autorizar';
import type { Ambiente } from '../config';
import type { Logger } from '../logger';
import { criarServidorMcp } from '../mcp/ferramentas';
import type { AcessoDoAgente } from '../services/agentes';
import { tokenDoPedido } from './guarda';
import { CAMINHO_METADADOS } from './oauth';

/** The biggest image goes whole, in base64, inside the JSON. The rest is room for the request. */
const MAXIMO_DO_PEDIDO =
  Math.ceil((Math.max(MAXIMO_IMAGEM_MB, MAXIMO_SPRITE_MB) * 1024 * 1024 * 4) / 3) + 256 * 1024;

/**
 * The MCP server, for agents. Each request stands alone: it carries the token of an access a
 * person gave by logging in, and is answered with what that person may see or do right now.
 */
export function registrarMcp(
  servidor: FastifyInstance,
  app: Aplicacao,
  env: Ambiente,
  logger: Logger,
) {
  const nivelVer: Nivel = env.PAINEL_MODERACAO_LEITURA ? 'moderacao' : 'organizacao';
  const metadados = `${env.PUBLIC_URL}${CAMINHO_METADADOS}${CAMINHO_MCP}`;

  const acessos = new WeakMap<FastifyRequest, AcessoDoAgente>();

  servidor.route({
    method: ['GET', 'POST', 'DELETE'],
    url: CAMINHO_MCP,
    config: { nivel: 'agente', rateLimit: { max: 600, timeWindow: '1 minute' } },
    bodyLimit: MAXIMO_DO_PEDIDO,
    // Before the body is read: only who has access can make the server load a big request.
    preParsing: async (req, reply) => {
      const token = tokenDoPedido(req);
      const acesso = token ? app.agentes.validar(token) : null;
      if (!acesso) {
        // This header is how an agent learns where to send the person to log in.
        return reply
          .code(401)
          .header(
            'WWW-Authenticate',
            `Bearer ${token ? 'error="invalid_token", ' : ''}resource_metadata="${metadados}"`,
          )
          .send({ erro: 'Entre no painel pelo agente para continuar.' });
      }
      if (!(await app.autorizador.autorizar(acesso.usuario.id, nivelVer, 'MCP'))) {
        return reply.code(403).send({ erro: 'Acesso restrito à Organização.' });
      }
      if (req.method !== 'POST') {
        // No sessions and no server-initiated messages: there is nothing to open or to close.
        return reply.code(405).header('Allow', 'POST').send({ erro: 'Use POST.' });
      }
      acessos.set(req, acesso);
    },
    handler: async (req, reply) => {
      const acesso = acessos.get(req);
      if (!acesso) throw new Error('Pedido sem acesso conferido');
      const mcp = criarServidorMcp({ app, env, acesso, logger });
      const transporte = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      // From here on the SDK writes the response itself.
      reply.hijack();
      reply.raw.on('close', () => {
        void transporte.close();
        void mcp.close();
      });
      try {
        await mcp.connect(transporte);
        await transporte.handleRequest(req.raw, reply.raw, req.body);
      } catch (err) {
        logger.error({ err }, 'Falha no servidor MCP');
        if (reply.raw.headersSent) return reply.raw.end();
        reply.raw.writeHead(500, { 'Content-Type': 'application/json' }).end(
          JSON.stringify({
            jsonrpc: '2.0',
            error: { code: -32603, message: 'Erro interno.' },
            id: null,
          }),
        );
      }
    },
  });
}
