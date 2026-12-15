import { renomearSpriteSchema } from '@cbb/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ErroDeUso } from '../services/erro';
import { nomeDoArquivo, type Sprites } from '../services/sprites';
import { autorDaSessao } from './guarda';

const idSchema = z.object({ id: z.coerce.number().int().positive() });
const envioSchema = z.object({ nome: z.string().max(200).default('') });
const UM_ANO = 365 * 24 * 3600;

type Nivel = { config: { nivel: 'moderacao' | 'organizacao' } };

/** Registered after the blog routes, which teach the server to take an image as the body. */
export function registrarRotasSprites(
  servidor: FastifyInstance,
  sprites: Sprites,
  { ver, editar }: { ver: Nivel; editar: Nivel },
) {
  /** The capybara of the links page. Not found until someone picks the default sprite. */
  servidor.get('/api/publico/capivara.png', { config: { nivel: 'publico' } }, (_req, reply) => {
    const padrao = sprites.padrao();
    const dados = padrao && sprites.dados(padrao.id);
    if (!dados) return reply.code(404).send({ erro: 'Nenhum sprite padrão.' });
    return reply.header('Cache-Control', 'public, max-age=300').type('image/png').send(dados);
  });
  servidor.get('/api/sprites', ver, async () => sprites.listar());
  servidor.get('/api/sprites/:id/imagem', ver, async (req, reply) => {
    const dados = sprites.dados(idSchema.parse(req.params).id);
    if (!dados) return reply.code(404).send({ erro: 'Sprite não encontrado.' });
    // The drawing of a sprite never changes: a new upload is a new sprite.
    return reply
      .header('Cache-Control', `private, max-age=${UM_ANO}, immutable`)
      .type('image/png')
      .send(dados);
  });
  /** The PNG is the body. The file name comes in the address, as ?nome=. */
  servidor.post('/api/sprites', editar, async (req) => {
    if (!Buffer.isBuffer(req.body)) {
      throw new ErroDeUso('Envie o sprite em PNG, com fundo transparente.');
    }
    const { nome } = envioSchema.parse(req.query);
    return sprites.salvar(req.body, nomeDoArquivo(nome), autorDaSessao(req));
  });
  servidor.put('/api/sprites/:id', editar, async (req) =>
    sprites.renomear(
      idSchema.parse(req.params).id,
      renomearSpriteSchema.parse(req.body).nome,
      autorDaSessao(req),
    ),
  );
  servidor.put('/api/sprites/:id/padrao', editar, async (req) =>
    sprites.definirPadrao(idSchema.parse(req.params).id, autorDaSessao(req)),
  );
  servidor.delete('/api/sprites/:id', editar, async (req, reply) => {
    sprites.excluir(idSchema.parse(req.params).id, autorDaSessao(req));
    return reply.code(204).send();
  });
}
