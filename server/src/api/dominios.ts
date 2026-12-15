import type { FastifyInstance } from 'fastify';
import type { Ambiente } from '../config';
import { ehApiPublica } from './guarda';

const DO_PAINEL = /^\/(painel|auth|api|mcp|oauth|\.well-known)(\/|\?|$)/;
const DO_SITE = /^\/(blog|prompts|selos?)(\/|\?|$)/;

/**
 * With SITE_URL, the public pages and the dashboard answer on different hosts: the site never
 * shows the dashboard, and the dashboard host shows nothing but the dashboard.
 */
export function separarDominios(servidor: FastifyInstance, env: Ambiente) {
  if (!env.SITE_URL || env.SITE_URL === env.PUBLIC_URL) return;
  const site = new URL(env.SITE_URL).host;
  const painel = new URL(env.PUBLIC_URL).host;

  servidor.addHook('onRequest', async (req, reply) => {
    const caminho = req.url;
    // The www address is only another way to type the site's.
    if (req.host === `www.${site}`) return reply.redirect(`${env.SITE_URL}${caminho}`, 301);
    const restrito = DO_PAINEL.test(caminho) && !ehApiPublica(caminho);
    if (req.host === site) {
      if (!restrito) return;
      if (caminho.startsWith('/painel')) return reply.redirect('/');
      return reply.code(404).send({ erro: 'Não encontrado.' });
    }
    // Any other host, such as the health check on localhost, is left alone.
    if (req.host !== painel) return;
    if (restrito || ehApiPublica(caminho) || caminho.startsWith('/assets/')) return;
    return reply.redirect(DO_SITE.test(caminho) ? `${env.SITE_URL}${caminho}` : '/painel');
  });
}
