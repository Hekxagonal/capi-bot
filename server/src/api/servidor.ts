import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import secureSession from '@fastify/secure-session';
import estaticos from '@fastify/static';
import {
  DESCRICAO_DO_BLOG,
  DESCRICAO_DOS_PROMPTS,
  fraseCompletaDoSelo,
  imagemNoIdioma,
  PREVIA_DOS_SELOS,
  tituloDaPrevia,
} from '@cbb/shared';
import fastify, { LogController, type FastifyBaseLogger, type FastifyError } from 'fastify';
import { ZodError, z } from 'zod';
import type { Aplicacao } from '../app';
import type { Ambiente } from '../config';
import type { Logger } from '../logger';
import { caminhoServidor } from '../paths';
import { ErroDeUso } from '../services/erro';
import { separarDominios } from './dominios';
import { registrarEnvios } from './envios';
import { protegerRotas } from './guarda';
import { registrarLogin } from './login';
import { registrarMcp } from './mcp';
import { registrarOAuth } from './oauth';
import { comPrevia, type Previa } from './previa';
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
    if (status === 413) return reply.code(413).send({ erro: 'O arquivo é grande demais.' });
    if (status < 500) return reply.code(status).send({ erro: 'Pedido inválido ou em excesso.' });
    req.log.error({ err, rota: req.routeOptions.url }, 'Falha na API do painel');
    return reply.code(500).send({ erro: 'Algo deu errado. Tente de novo em alguns minutos.' });
  });

  await servidor.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        imgSrc: ["'self'", 'data:', 'https://cdn.discordapp.com'],
        // Cloudflare Web Analytics, which Cloudflare adds to the pages by itself.
        scriptSrc: ["'self'", 'https://static.cloudflareinsights.com'],
        connectSrc: ["'self'", 'https://cloudflareinsights.com'],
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

  separarDominios(servidor, env);
  protegerRotas(servidor, app.autorizador.autorizar, env.PUBLIC_URL);
  await registrarLogin(servidor, env);
  registrarRotas(servidor, app, env);
  registrarOAuth(servidor, app, env);
  registrarMcp(servidor, app, env, logger);
  await registrarEnvios(servidor, app);

  servidor.setNotFoundHandler((_req, reply) => reply.code(404).send({ erro: 'Não encontrado.' }));
  const painel = caminhoServidor('../web/dist');
  if (existsSync(painel)) {
    const publico = { config: { nivel: 'publico' as const } };
    await servidor.register(estaticos, { root: painel, serve: false });
    servidor.get<{ Params: { '*': string } }>('/assets/*', publico, (req, reply) =>
      reply.sendFile(`assets/${req.params['*']}`),
    );
    const pagina = readFileSync(join(painel, 'index.html'), 'utf8');
    const site = env.SITE_URL ?? env.PUBLIC_URL;
    /** What shows when someone shares the address. The images change address with the data. */
    const previaDe = (caminho: string, parametros: URLSearchParams): Previa => {
      const geral = {
        tipo: 'website' as const,
        imagem: `${site}/api/publico/previa.png?v=${app.previas.versaoGeral()}`,
      };
      const slug = /^\/blog\/([a-z0-9-]+)\/?$/.exec(caminho)?.[1];
      const post = slug && app.blog.detalhar(slug);
      if (post) {
        return {
          tipo: 'article',
          titulo: tituloDaPrevia(post.titulo),
          descricao: post.resumo || DESCRICAO_DO_BLOG,
          url: `${site}/blog/${post.slug}`,
          imagem: `${site}/api/publico/posts/${post.slug}/previa.png?v=${app.previas.versao(post)}`,
        };
      }
      const slugDoPrompt = /^\/prompts\/([a-z0-9-]+)\/?$/.exec(caminho)?.[1];
      const prompt = slugDoPrompt && app.prompts.detalhar(slugDoPrompt);
      if (prompt || /^\/prompts(\/|$)/.test(caminho)) {
        return {
          ...geral,
          titulo: tituloDaPrevia(prompt ? prompt.titulo : 'Prompts'),
          descricao: (prompt && prompt.descricao) || DESCRICAO_DOS_PROMPTS,
          url: `${site}/prompts${prompt ? `/${prompt.slug}` : ''}`,
        };
      }
      const idioma = parametros.get('lang') === 'en' ? 'en' : 'pt';
      const noIdioma = (url: string) => (idioma === 'en' ? `${url}?lang=en` : url);
      const codigo = /^\/selo\/(\w+)\/?$/.exec(caminho)?.[1];
      const selo = codigo && app.selos.publico(codigo);
      if (selo) {
        return {
          tipo: 'website',
          idioma,
          titulo: tituloDaPrevia(PREVIA_DOS_SELOS[idioma].oficial),
          descricao: `${fraseCompletaDoSelo(selo, idioma)}.`,
          url: noIdioma(selo.pagina),
          imagem: `${imagemNoIdioma(selo.imagens.grande.url, idioma)}?v=${Date.parse(selo.atualizadoEm)}`,
        };
      }
      if (/^\/selos\/?$/.test(caminho)) {
        return {
          ...geral,
          idioma,
          titulo: tituloDaPrevia(PREVIA_DOS_SELOS[idioma].lista),
          descricao: PREVIA_DOS_SELOS[idioma].descricao,
          url: noIdioma(`${site}/selos`),
        };
      }
      const noBlog = /^\/blog(\/|$)/.test(caminho);
      return {
        ...geral,
        titulo: tituloDaPrevia(noBlog ? 'Blog' : 'Capi'),
        descricao: noBlog
          ? DESCRICAO_DO_BLOG
          : 'Links da Capi, o bot da comunidade Claude Builders Brasil.',
        url: `${site}${noBlog ? '/blog' : '/'}`,
      };
    };
    // Any other address is the public page or a dashboard page, resolved in the browser.
    servidor.get('/*', publico, (req, reply) => {
      if (/^\/(api|auth|oauth|mcp|\.well-known)(\/|$)/.test(req.url)) return reply.callNotFound();
      if (/^\/painel(\/|\?|$)/.test(req.url)) return reply.sendFile('index.html');
      const [caminho = '/', parametros] = req.url.split('?');
      return reply
        .type('text/html; charset=utf-8')
        .header('Cache-Control', 'no-cache')
        .send(comPrevia(pagina, previaDe(caminho, new URLSearchParams(parametros))));
    });
  }
  return servidor;
}
