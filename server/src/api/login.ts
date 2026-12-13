import oauth2, { type OAuth2Namespace } from '@fastify/oauth2';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Ambiente } from '../config';
import type { UsuarioSessao } from './guarda';

/** Page where a logged-in person allows an agent. The login may be started from it. */
export const CAMINHO_AUTORIZAR = '/oauth/autorizar';

declare module 'fastify' {
  interface FastifyInstance {
    discord: OAuth2Namespace;
  }
}

const perfilSchema = z.object({
  id: z.string(),
  username: z.string(),
  global_name: z.string().nullable(),
  avatar: z.string().nullable(),
});

async function buscarPerfil(accessToken: string): Promise<UsuarioSessao> {
  const resposta = await fetch('https://discord.com/api/v10/users/@me', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!resposta.ok) throw new Error(`Discord respondeu ${resposta.status} ao buscar o perfil`);
  const perfil = perfilSchema.parse(await resposta.json());
  return {
    id: perfil.id,
    nome: perfil.global_name ?? perfil.username,
    avatar:
      perfil.avatar &&
      `https://cdn.discordapp.com/avatars/${perfil.id}/${perfil.avatar}.png?size=64`,
  };
}

export async function registrarLogin(servidor: FastifyInstance, env: Ambiente) {
  const secure = env.PUBLIC_URL.startsWith('https:');
  await servidor.register(oauth2, {
    name: 'discord',
    // The role is checked by the bot itself, so the login only needs to know who the person is.
    scope: ['identify'],
    credentials: {
      client: { id: env.DISCORD_CLIENT_ID, secret: env.DISCORD_CLIENT_SECRET },
      auth: oauth2.DISCORD_CONFIGURATION,
    },
    callbackUri: `${env.PUBLIC_URL}/auth/discord/callback`,
    pkce: 'S256',
    cookie: { httpOnly: true, sameSite: 'lax', secure, path: '/' },
  });

  const publico = { config: { nivel: 'publico' as const } };

  servidor.get('/auth/discord', publico, async (req, reply) =>
    reply.redirect(await servidor.discord.generateAuthorizationUri(req, reply)),
  );

  servidor.get('/auth/discord/callback', publico, async (req, reply) => {
    try {
      const { token } = await servidor.discord.getAccessTokenFromAuthorizationCodeFlow(req, reply);
      // Only the profile goes into the session. The access token is dropped here.
      const usuario = await buscarPerfil(token.access_token);
      const voltarPara = req.session.get('voltarPara');
      req.session.regenerate();
      req.session.set('usuario', usuario);
      // Only the agent authorization page asks to come back, and only to itself.
      return await reply.redirect(
        voltarPara?.startsWith(`${CAMINHO_AUTORIZAR}?`) ? voltarPara : '/painel',
      );
    } catch (err) {
      req.log.warn({ motivo: err instanceof Error ? err.message : 'erro' }, 'Falha no login');
      return reply.redirect('/painel?login=falhou');
    }
  });

  servidor.post('/auth/sair', publico, async (req, reply) => {
    req.session.delete();
    return reply.code(204).send();
  });
}
