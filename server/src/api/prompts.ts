import { promptSchema, slugSchema } from '@cbb/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Prompts } from '../services/prompts';
import { autorDaSessao } from './guarda';

const idSchema = z.object({ id: z.coerce.number().int().positive() });
const slugParamSchema = z.object({ slug: slugSchema });

type Nivel = { config: { nivel: 'moderacao' | 'organizacao' } };

export function registrarRotasPrompts(
  servidor: FastifyInstance,
  prompts: Prompts,
  { ver, editar }: { ver: Nivel; editar: Nivel },
) {
  const publico = {
    config: { nivel: 'publico' as const, rateLimit: { max: 120, timeWindow: '1 minute' } },
  };
  servidor.get('/api/publico/prompts', publico, async () => prompts.listar({ publico: true }));
  servidor.get('/api/publico/prompts/:slug', publico, async (req, reply) => {
    const parametros = slugParamSchema.safeParse(req.params);
    const prompt = parametros.success && prompts.detalhar(parametros.data.slug);
    return prompt || reply.code(404).send({ erro: 'Prompt não encontrado.' });
  });

  servidor.get('/api/prompts', ver, async () => prompts.listar({ publico: false }));
  servidor.get('/api/prompts/:id', ver, async (req) =>
    prompts.obter(idSchema.parse(req.params).id),
  );
  servidor.post('/api/prompts', editar, async (req) =>
    prompts.criar(promptSchema.parse(req.body), autorDaSessao(req)),
  );
  servidor.put('/api/prompts/:id', editar, async (req) =>
    prompts.editar(idSchema.parse(req.params).id, promptSchema.parse(req.body), autorDaSessao(req)),
  );
  servidor.post('/api/prompts/:id/publicar', editar, async (req) =>
    prompts.publicar(idSchema.parse(req.params).id, autorDaSessao(req)),
  );
  servidor.post('/api/prompts/:id/despublicar', editar, async (req) =>
    prompts.despublicar(idSchema.parse(req.params).id, autorDaSessao(req)),
  );
  servidor.delete('/api/prompts/:id', editar, async (req, reply) => {
    prompts.excluir(idSchema.parse(req.params).id, autorDaSessao(req));
    return reply.code(204).send();
  });
}
