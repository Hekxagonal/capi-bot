import {
  filtroPostsPainelSchema,
  filtroPostsSchema,
  MAXIMO_IMAGEM_MB,
  postSchema,
  previaPostSchema,
  slugSchema,
  TIPOS_IMAGEM,
} from '@cbb/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Ambiente } from '../config';
import type { Blog } from '../services/blog';
import { ErroDeUso } from '../services/erro';
import type { Previas } from '../services/previas';
import { autorDaSessao } from './guarda';

const idSchema = z.object({ id: z.coerce.number().int().positive() });
const slugParamSchema = z.object({ slug: slugSchema });
const UM_ANO = 365 * 24 * 3600;

type Nivel = { config: { nivel: 'moderacao' | 'organizacao' } };

/** Read by the blog site, from its server or from the browser of the sites in BLOG_ORIGENS. */
function registrarApiPublica(
  servidor: FastifyInstance,
  blog: Blog,
  previas: Previas,
  origens: string[],
) {
  const publico = {
    config: { nivel: 'publico' as const, rateLimit: { max: 120, timeWindow: '1 minute' } },
  };
  const naoEncontrado = (reply: FastifyReply) =>
    reply.code(404).send({ erro: 'Artigo não encontrado.' });

  void servidor.register(async (escopo) => {
    escopo.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
      // helmet allows only this site; the images and the JSON are meant for other sites too.
      reply.header('Cross-Origin-Resource-Policy', 'cross-origin');
      reply.header('Vary', 'Origin');
      const origem = req.headers.origin;
      if (origem && origens.includes(origem)) reply.header('Access-Control-Allow-Origin', origem);
    });

    escopo.get('/api/publico/posts', publico, async (req) =>
      blog.listar(filtroPostsSchema.parse(req.query), { publico: true }),
    );
    escopo.get('/api/publico/posts/:slug', publico, async (req, reply) => {
      const parametros = slugParamSchema.safeParse(req.params);
      const post = parametros.success && blog.detalhar(parametros.data.slug);
      return post || naoEncontrado(reply);
    });
    /** The share image. The ?v= in the address changes with the post, so it can be kept. */
    escopo.get('/api/publico/posts/:slug/previa.png', publico, async (req, reply) => {
      const parametros = slugParamSchema.safeParse(req.params);
      const post = parametros.success && blog.detalhar(parametros.data.slug);
      if (!post) return naoEncontrado(reply);
      return reply
        .header('Cache-Control', 'public, max-age=86400')
        .type('image/png')
        .send(previas.gerar(post));
    });
    /** The share image of the pages that are not a post. */
    escopo.get('/api/publico/previa.png', publico, async (_req, reply) =>
      reply
        .header('Cache-Control', 'public, max-age=86400')
        .type('image/png')
        .send(previas.geral()),
    );
    escopo.get('/api/publico/tags', publico, async () => blog.tags({ publico: true }));
    escopo.get<{ Params: { arquivo: string } }>(
      '/api/publico/imagens/:arquivo',
      { config: { nivel: 'publico' } },
      async (req, reply) => {
        const imagem = blog.imagem(req.params.arquivo);
        if (!imagem) return reply.code(404).send({ erro: 'Imagem não encontrada.' });
        // The address carries the hash of the bytes, so it never changes.
        return reply
          .header('Cache-Control', `public, max-age=${UM_ANO}, immutable`)
          .type(imagem.tipo)
          .send(imagem.dados);
      },
    );
  });
}

/**
 * The blog pages come with the site, at /blog. When BLOG_URL points to a blog somewhere else,
 * /blog goes there instead, keeping the rest of the address: /blog/meu-artigo?x=1 becomes
 * BLOG_URL/meu-artigo?x=1.
 */
function registrarAtalhoDoBlog(servidor: FastifyInstance, env: Ambiente) {
  // A blog address that is this same route would send the browser around in circles.
  const proprio = [env.PUBLIC_URL, env.SITE_URL].map((origem) => `${origem}/blog`);
  const destino = env.BLOG_URL;
  if (!destino || proprio.includes(destino)) return;
  const publico = { config: { nivel: 'publico' as const } };
  const redirecionar = (req: FastifyRequest, reply: FastifyReply) => {
    const resto = req.url.replace(/^\/blog/, '');
    return reply.redirect(`${destino}${resto.startsWith('?') ? `/${resto}` : resto}`);
  };
  servidor.get('/blog', publico, redirecionar);
  servidor.get('/blog/*', publico, redirecionar);
}

export function registrarRotasBlog(
  servidor: FastifyInstance,
  blog: Blog,
  previas: Previas,
  env: Ambiente,
  { ver, editar }: { ver: Nivel; editar: Nivel },
) {
  registrarApiPublica(servidor, blog, previas, env.BLOG_ORIGENS);
  registrarAtalhoDoBlog(servidor, env);

  // The image goes as the request body, with its own type, instead of multipart.
  servidor.addContentTypeParser(
    Object.keys(TIPOS_IMAGEM),
    { parseAs: 'buffer', bodyLimit: MAXIMO_IMAGEM_MB * 1024 * 1024 },
    (_req, corpo, feito) => feito(null, corpo),
  );

  servidor.get('/api/blog/posts', ver, async (req) =>
    blog.listar(filtroPostsPainelSchema.parse(req.query), { publico: false }),
  );
  servidor.get('/api/blog/posts/:id', ver, async (req) =>
    blog.obter(idSchema.parse(req.params).id),
  );
  servidor.get('/api/blog/tags', ver, async () => blog.tags({ publico: false }));
  servidor.post('/api/blog/posts', editar, async (req) =>
    blog.criar(postSchema.parse(req.body), autorDaSessao(req)),
  );
  servidor.put('/api/blog/posts/:id', editar, async (req) =>
    blog.editar(idSchema.parse(req.params).id, postSchema.parse(req.body), autorDaSessao(req)),
  );
  servidor.post('/api/blog/posts/:id/publicar', editar, async (req) =>
    blog.publicar(idSchema.parse(req.params).id, autorDaSessao(req)),
  );
  servidor.post('/api/blog/posts/:id/despublicar', editar, async (req) =>
    blog.despublicar(idSchema.parse(req.params).id, autorDaSessao(req)),
  );
  servidor.delete('/api/blog/posts/:id', editar, async (req, reply) => {
    blog.excluir(idSchema.parse(req.params).id, autorDaSessao(req));
    return reply.code(204).send();
  });
  /** The share image of what is in the editor, saved or not. */
  servidor.post('/api/blog/previa', ver, async (req, reply) =>
    reply
      .header('Cache-Control', 'no-store')
      .type('image/png')
      .send(previas.gerar(previaPostSchema.parse(req.body))),
  );
  servidor.get('/api/blog/imagens', ver, async () => blog.listarImagens());
  servidor.post('/api/blog/imagens', editar, async (req) => {
    if (!Buffer.isBuffer(req.body)) throw new ErroDeUso('Envie uma imagem PNG, JPEG, GIF ou WebP.');
    return blog.salvarImagem(req.body, autorDaSessao(req));
  });
}
