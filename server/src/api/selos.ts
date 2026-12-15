import {
  arteSeloSchema,
  ESCALAS_SELO,
  filtroSelosSchema,
  previaSeloSchema,
  seloSchema,
  TAMANHOS_SELO,
  tipoSeloSchema,
  type SeloSalvo,
  type TamanhoSelo,
} from '@cbb/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { CargoDeExpert } from '../bot/expert';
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

const UMA_HORA = 3600;
/** "pequeno.png", "pequeno@2x.png" for dense screens, and "pequeno-en.png" in English. */
const arquivoSchema = z
  .string()
  .regex(/^(pequeno|grande)(-en)?(@2x)?\.png$/)
  .transform((arquivo) => ({
    tamanho: arquivo.replace(/(-en)?(@2x)?\.png$/, '') as TamanhoSelo,
    idioma: arquivo.includes('-en') ? ('en' as const) : ('pt' as const),
    escala: ESCALAS_SELO[arquivo.includes('@2x') ? 1 : 0],
  }));

type Nivel = { config: { nivel: 'moderacao' | 'organizacao' } };

/** Registered after the blog routes, which teach the server to take an image as the body. */
export function registrarRotasSelos(
  servidor: FastifyInstance,
  selos: Selos,
  cargoDeExpert: CargoDeExpert,
  { ver, editar }: { ver: Nivel; editar: Nivel },
) {
  const publico = { config: { nivel: 'publico' as const } };
  type DoSelo = { Params: { codigo: string; arquivo: string } };
  servidor.get('/api/publico/selos', publico, async (req) =>
    selos.listarPublicos(filtroSelosSchema.parse(req.query)),
  );
  servidor.get<DoSelo>('/api/publico/selos/:codigo', publico, async (req, reply) => {
    const selo = selos.publico(req.params.codigo);
    return selo ?? reply.code(404).send({ erro: 'Selo não encontrado.' });
  });
  /** The images that the READMEs show. An edited seal keeps the address, so the cache is short. */
  servidor.get<DoSelo>('/api/publico/selos/:codigo/:arquivo', publico, async (req, reply) => {
    const arquivo = arquivoSchema.safeParse(req.params.arquivo).data;
    const imagem = arquivo && selos.imagemPublica(req.params.codigo, arquivo);
    if (!imagem) return reply.code(404).send({ erro: 'Selo não encontrado.' });
    return (
      reply
        .header('Cache-Control', `public, max-age=${UMA_HORA}`)
        // helmet allows only this site, and the seal is made to be shown in others.
        .header('Cross-Origin-Resource-Policy', 'cross-origin')
        .type('image/png')
        .send(imagem)
    );
  });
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
  /** A sprite in the size it has in the seals, to pick the close-up over it. */
  servidor.get('/api/selos/desenhos/:id', editar, async (req, reply) =>
    reply
      .header('Cache-Control', 'private, max-age=3600')
      .type('image/png')
      .send(selos.desenho(idSchema.parse(req.params).id)),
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
  servidor.post('/api/selos', editar, async (req): Promise<SeloSalvo> => {
    const autor = autorDaSessao(req);
    const selo = selos.emitir(seloSchema.parse(req.body), autor);
    return { ...selo, cargo: await cargoDeExpert.aoMudar(null, selo, autor) };
  });
  servidor.put('/api/selos/:id', editar, async (req): Promise<SeloSalvo> => {
    const { id } = idSchema.parse(req.params);
    const autor = autorDaSessao(req);
    const dados = seloSchema.parse(req.body);
    const antes = selos.obter(id);
    const selo = selos.editar(id, dados, autor);
    return { ...selo, cargo: await cargoDeExpert.aoMudar(antes, selo, autor) };
  });
  servidor.delete('/api/selos/:id', editar, async (req, reply) => {
    const { id } = idSchema.parse(req.params);
    const autor = autorDaSessao(req);
    const antes = selos.obter(id);
    selos.excluir(id, autor);
    await cargoDeExpert.aoMudar(antes, null, autor);
    return reply.code(204).send();
  });
  /** The seal of what is in the form. Nothing is saved, so this image is not authentic yet. */
  servidor.post('/api/selos/previa', ver, async (req, reply) =>
    reply
      .header('Cache-Control', 'no-store')
      .type('image/png')
      .send(selos.previa(previaSeloSchema.parse(req.body), tamanhoSchema.parse(req.query).tamanho)),
  );
  /** The PNG is the body. */
  servidor.post('/api/selos/verificar', ver, async (req) => {
    if (!Buffer.isBuffer(req.body)) throw new ErroDeUso('Envie o arquivo PNG original do selo.');
    return selos.verificar(req.body);
  });
}
