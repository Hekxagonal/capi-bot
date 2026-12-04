import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import secureSession from '@fastify/secure-session';
import estaticos from '@fastify/static';
import fastify, { LogController, type FastifyBaseLogger, type FastifyError } from 'fastify';
import { ZodError, z } from 'zod';
import type { Aplicacao } from '../app';
import type { Ambiente } from '../config';
import type { Logger } from '../logger';
import { caminhoServidor } from '../paths';
import { ErroDeUso } from '../services/erro';
import { protegerRotas } from './guarda';
import { registrarLogin } from './login';
import { registrarRotas } from './rotas';

const SETE_DIAS = 7 * 24 * 3600;

export async function criarServidorWeb(app: Aplicacao, env: Ambiente, logger: Logger) {
  const secure = env.PUBLIC_URL.startsWith('https:');
  const servidor = fastify({
    loggerInstance: logger as FastifyBaseLogger,
    // Request logs would include the OAuth code from the callback URL.
    logController: new LogController({ disableRequestLogging: true }),
    trustProxy: env.TRUST_PROXY,
  });

  servidor.setErrorHandler<FastifyError>((err, req, reply) => {
    if (err instanceof ZodError) return reply.code(400).send({ erro: z.prettifyError(err) });
    if (err instanceof ErroDeUso) return reply.code(400).send({ erro: err.message });
    const status = err.statusCode ?? 500;
    if (status < 500) return reply.code(status).send({ erro: 'Pedido inválido ou em excesso.' });
    req.log.error({ err, rota: req.routeOptions.url }, 'Falha na API do painel');
    return reply.code(500).send({ erro: 'Algo deu errado. Tente de novo em alguns minutos.' });
  });

  await servidor.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        imgSrc: ["'self'", 'data:', 'https://cdn.discordapp.com'],
        ...(secure ? {} : { upgradeInsecureRequests: null }),
      },
    },
  });
  await servidor.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await servidor.register(secureSession, {
    key: createHash('sha256').update(env.SESSION_SECRET).digest(),
    cookieName: 'sessao',
    expiry: SETE_DIAS,
    cookie: { path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: SETE_DIAS },
  });

  protegerRotas(servidor, app.autorizador.autorizar, env.PUBLIC_URL);
  await registrarLogin(servidor, env);
  registrarRotas(servidor, app, env);

  const painel = caminhoServidor('../web/dist');
  const temPainel = existsSync(painel);
  if (temPainel) {
    await servidor.register(estaticos, { root: painel, serve: false });
    servidor.get<{ Params: { '*': string } }>(
      '/*',
      { config: { nivel: 'publico' } },
      (req, reply) => reply.sendFile(req.params['*'] || 'index.html'),
    );
  }
  servidor.setNotFoundHandler((req, reply) => {
    const pagina = req.method === 'GET' && !/^\/(api|auth)\//.test(req.url);
    // Dashboard routes such as /eventos are resolved in the browser.
    if (temPainel && pagina) return reply.code(200).sendFile('index.html');
    return reply.code(404).send({ erro: 'Não encontrado.' });
  });
  return servidor;
}
