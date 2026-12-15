import {
  arteSeloSchema,
  ESCALAS_SELO,
  seloSchema,
  TAMANHOS_SELO,
  tipoSeloSchema,
  type TamanhoSelo,
} from '@cbb/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ErroDeUso } from '../services/erro';
import type { Selos } from '../services/selos';
import { autorDaSessao } from './guarda';

const idSchema = z.object({ id: z.coerce.number().int().positive() });
const tipoSchema = z.object({ tipo: tipoSeloSchema });
const tamanhoSchema = z.object({
  tamanho: z.enum(Object.keys(TAMANHOS_SELO) as [TamanhoSelo, ...TamanhoSelo[]]),
});
const imagemSchema = tamanhoSchema.extend({
  escala: z.coerce
    .number()
    .pipe(z.literal([...ESCALAS_SELO]))
    .default(2),
});

type Nivel = { config: { nivel: 'moderacao' | 'organizacao' } };

/** Registered after the blog routes, which teach the server to take an image as the body. */
export function registrarRotasSelos(
  servidor: FastifyInstance,
  selos: Selos,
  { ver, editar }: { ver: Nivel; editar: Nivel },
) {
  servidor.get('/api/selos', ver, async () => selos.listar());
  servidor.get('/api/selos/:id/imagem', ver, async (req, reply) => {
    const { tamanho, escala } = imagemSchema.parse(req.query);
    return reply
      .header('Cache-Control', 'private, no-cache')
      .type('image/png')
      .send(selos.imagem(idSchema.parse(req.params).id, tamanho, escala));
  });
  servidor.get('/api/selos/artes', ver, async () => selos.artes());
  servidor.put('/api/selos/artes/:tipo', editar, async (req) =>
    selos.definirArte(
      tipoSchema.parse(req.params).tipo,
      arteSeloSchema.parse(req.body),
      autorDaSessao(req),
    ),
  );
  /** An example seal with the capybara being picked. Nothing is saved. */
  servidor.post('/api/selos/artes/:tipo/previa', editar, async (req, reply) =>
    reply
      .header('Cache-Control', 'no-store')
      .type('image/png')
      .send(
        selos.previaDaArte(
          tipoSchema.parse(req.params).tipo,
          arteSeloSchema.parse(req.body),
          tamanhoSchema.parse(req.query).tamanho,
        ),
      ),
  );
  servidor.post('/api/selos', editar, async (req) =>
    selos.emitir(seloSchema.parse(req.body), autorDaSessao(req)),
  );
  servidor.put('/api/selos/:id', editar, async (req) =>
    selos.editar(idSchema.parse(req.params).id, seloSchema.parse(req.body), autorDaSessao(req)),
  );
  servidor.delete('/api/selos/:id', editar, async (req, reply) => {
    selos.excluir(idSchema.parse(req.params).id, autorDaSessao(req));
    return reply.code(204).send();
  });
  /** The seal of what is in the form. Nothing is saved, so this image is not authentic yet. */
  servidor.post('/api/selos/previa', ver, async (req, reply) =>
    reply
      .header('Cache-Control', 'no-store')
      .type('image/png')
      .send(selos.previa(seloSchema.parse(req.body), tamanhoSchema.parse(req.query).tamanho)),
  );
  /** The PNG is the body. */
  servidor.post('/api/selos/verificar', ver, async (req) => {
    if (!Buffer.isBuffer(req.body)) throw new ErroDeUso('Envie o arquivo PNG original do selo.');
    return selos.verificar(req.body);
  });
}
