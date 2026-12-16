import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Autorizador, Nivel } from '../auth/autorizar';
import type { Autor } from '../services/auditoria';

export interface UsuarioSessao {
  id: string;
  nome: string;
  avatar: string | null;
}

declare module '@fastify/secure-session' {
  interface SessionData {
    usuario: UsuarioSessao;
    /** Where the login goes back to, when an agent's authorization page asked for it. */
    voltarPara: string;
  }
}

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * Required on every route. "publico" is only for login, logout, static files and the
     * routes under /api/publico/, which only read published content. "agente" is for the
     * routes that agents call: they carry an OAuth token or none, and never use the cookie.
     */
    nivel?: Nivel | 'publico' | 'agente';
  }
}

export const usuarioDaSessao = (req: FastifyRequest): UsuarioSessao | undefined =>
  req.session.get('usuario');

/** Author for the audit log. Only called after the guard has let the request in. */
export function autorDaSessao(req: FastifyRequest): Autor {
  const usuario = usuarioDaSessao(req);
  if (!usuario) throw new Error('Rota sem sessão');
  return { id: usuario.id, nome: usuario.nome, origem: 'painel' };
}

const SO_LEITURA = ['GET', 'HEAD', 'OPTIONS'];

/** The only routes that take requests from outside the browser, without the Origin check. */
const DE_AGENTES = /^\/(mcp|api\/envios|oauth\/(registrar|token|revogar))$/;

/** What comes in "Authorization: Bearer …", or nothing. */
export const tokenDoPedido = (req: FastifyRequest) =>
  /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? '';

export const PREFIXO_API_PUBLICA = '/api/publico/';
export const ehApiPublica = (url: string) => url.startsWith(PREFIXO_API_PUBLICA);

/** Runs before every route. The server does not even start if a route declares no level. */
export function protegerRotas(
  servidor: FastifyInstance,
  autorizar: Autorizador['autorizar'],
  origem: string,
) {
  servidor.addHook('onRoute', ({ url, config, method }) => {
    const nivel = config?.nivel;
    if (!nivel || (nivel === 'publico' && url.startsWith('/api') && !ehApiPublica(url))) {
      throw new Error(`A rota ${url} precisa declarar um nível de acesso`);
    }
    if (ehApiPublica(url) && [method].flat().some((m) => !SO_LEITURA.includes(m))) {
      throw new Error(`A rota ${url} é pública e só pode ler`);
    }
    if (nivel === 'agente' && !DE_AGENTES.test(url)) {
      throw new Error(`A rota ${url} não é das que os agentes chamam`);
    }
  });

  servidor.addHook('onRequest', async (req, reply) => {
    if (req.is404) return;
    const { config, url } = req.routeOptions;
    // The Origin check protects the cookie from other sites. Agent routes never read the cookie.
    if (config.nivel === 'agente') return;
    if (!SO_LEITURA.includes(req.method) && req.headers.origin !== origem) {
      return reply.code(403).send({ erro: 'Origem não permitida.' });
    }
    if (config.nivel === 'publico') return;

    const usuario = usuarioDaSessao(req);
    if (!usuario) return reply.code(401).send({ erro: 'Entre com o Discord para continuar.' });
    if (!(await autorizar(usuario.id, config.nivel, `${req.method} ${url}`))) {
      return reply.code(403).send({ erro: 'Acesso restrito à Organização.' });
    }
  });
}
