import { MAXIMO_IMAGEM_MB, MAXIMO_SPRITE_MB } from '@cbb/shared';
import type { FastifyInstance } from 'fastify';
import type { Aplicacao } from '../app';
import type { Autor } from '../services/auditoria';
import { ErroDeUso } from '../services/erro';
import { tokenDoPedido } from './guarda';

export const CAMINHO_ENVIOS = '/api/envios';

const SEM_TOKEN = 'Token de envio ausente, vencido ou já usado. Peça outro com preparar_envio.';

/** Takes one file as the request body, with a token from the preparar_envio tool of the MCP. */
export async function registrarEnvios(servidor: FastifyInstance, app: Aplicacao) {
  await servidor.register(async (escopo) => {
    // The type is checked by the bytes: what the header says does not matter, and curl says
    // it is a form when nobody tells it otherwise.
    escopo.removeAllContentTypeParsers();
    escopo.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, corpo, feito) =>
      feito(null, corpo),
    );

    escopo.route({
      method: 'POST',
      url: CAMINHO_ENVIOS,
      config: { nivel: 'agente' },
      bodyLimit: Math.max(MAXIMO_IMAGEM_MB, MAXIMO_SPRITE_MB) * 1024 * 1024,
      // Before the body is read: only who has a token can make the server load a file.
      preParsing: async (req, reply) => {
        const envio = app.envios.conferir(tokenDoPedido(req));
        if (!envio) {
          return reply.code(401).header('WWW-Authenticate', 'Bearer').send({ erro: SEM_TOKEN });
        }
        const { id } = envio.acesso.usuario;
        if (!(await app.autorizador.autorizar(id, 'organizacao', `POST ${CAMINHO_ENVIOS}`))) {
          return reply.code(403).send({ erro: 'Acesso restrito à Organização.' });
        }
      },
      // Nothing here waits between checking the token again and spending it, so two requests
      // sent at the same time cannot both use it.
      handler: (req, reply) => {
        const token = tokenDoPedido(req);
        const envio = app.envios.conferir(token);
        if (!envio) return reply.code(401).send({ erro: SEM_TOKEN });
        if (!Buffer.isBuffer(req.body)) {
          throw new ErroDeUso(
            'Envie o arquivo no corpo do pedido, com curl --data-binary @arquivo.',
          );
        }
        const { acesso, destino } = envio;
        const autor: Autor = { ...acesso.usuario, origem: 'mcp' };
        const salvo =
          destino.tipo === 'sprite'
            ? app.sprites.salvar(req.body, destino.nome, autor)
            : app.blog.salvarImagem(req.body, autor);
        app.envios.gastar(token);
        return reply.send(salvo);
      },
    });
  });
}
