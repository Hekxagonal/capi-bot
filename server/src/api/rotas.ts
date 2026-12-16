import {
  ABAS_OCORRENCIAS,
  CAMINHO_MCP,
  acaoOcorrenciaSchema,
  bloqueioSchema,
  configuracoesSchema,
  eventoSchema,
  filtroSchema,
  presetSchema,
  restaurarConteudoSchema,
  salvarConteudoSchema,
  testarFiltrosSchema,
  type Agentes,
  type Sessao,
} from '@cbb/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Aplicacao } from '../app';
import type { Ambiente } from '../config';
import { registrarRotasBlog } from './blog';
import { registrarRotasPrompts } from './prompts';
import { registrarRotasSelos } from './selos';
import { registrarRotasSprites } from './sprites';
import { autorDaSessao, usuarioDaSessao } from './guarda';

const pagina = z.coerce.number().int().min(1).default(1);
const idSchema = z.object({ id: z.coerce.number().int().positive() });
const membroSchema = z.object({ id: z.string().regex(/^\d{17,20}$/) });
const filtroUsoSchema = z.object({
  pagina,
  de: z.coerce.date().optional(),
  ate: z.coerce.date().optional(),
  usuarioId: z.string().optional(),
});
const filtroOcorrenciasSchema = z.object({
  pagina,
  aba: z.enum(ABAS_OCORRENCIAS),
  usuarioId: z
    .string()
    .regex(/^\d{17,20}$/)
    .optional(),
});

export function registrarRotas(servidor: FastifyInstance, app: Aplicacao, env: Ambiente) {
  const {
    autorizador,
    atualizacoes,
    auditoria,
    agentes,
    configuracoes,
    conteudo,
    presets,
    uso,
    eventos,
    moderacao,
    niveis,
    blog,
    prompts,
    sprites,
    previas,
    selos,
  } = app;
  const ver = {
    config: {
      nivel: env.PAINEL_MODERACAO_LEITURA ? ('moderacao' as const) : ('organizacao' as const),
    },
  };
  const editar = { config: { nivel: 'organizacao' as const } };

  servidor.get('/api/sessao', ver, async (req): Promise<Sessao | undefined> => {
    const usuario = usuarioDaSessao(req);
    return (
      usuario && { usuario, podeEditar: await autorizador.temNivel(usuario.id, 'organizacao') }
    );
  });

  servidor.get('/api/resumo', ver, async () => uso.resumo());
  servidor.get('/api/atualizacoes', ver, async () => atualizacoes.status());
  // Only here, on purpose: agents cannot start a check, so there is no MCP tool for it.
  servidor.post('/api/atualizacoes/verificar', editar, async (req) =>
    atualizacoes.verificarAgora(autorDaSessao(req)),
  );
  servidor.get('/api/uso', ver, async (req) => uso.listar(filtroUsoSchema.parse(req.query)));
  servidor.get('/api/auditoria', ver, async (req) =>
    auditoria.listar(z.object({ pagina }).parse(req.query).pagina),
  );

  servidor.get('/api/agentes', ver, async (): Promise<Agentes> => ({
    endereco: `${env.PUBLIC_URL}${CAMINHO_MCP}`,
    agentes: agentes.listar(),
  }));
  // Anyone who can open the dashboard may disconnect an agent they connected themselves.
  servidor.delete('/api/agentes/:id', ver, async (req, reply) => {
    const { id } = idSchema.parse(req.params);
    const autor = autorDaSessao(req);
    const proprio = agentes.dono(id) === autor.id;
    if (!proprio && !(await autorizador.autorizar(autor.id, 'organizacao', 'Desconectar agente'))) {
      return reply.code(403).send({ erro: 'Acesso restrito à Organização.' });
    }
    agentes.revogar(id, autor);
    return reply.code(204).send();
  });

  servidor.get('/api/membros', ver, async () => uso.membros());
  servidor.get('/api/niveis', ver, async () => niveis.listar());
  servidor.put('/api/membros/:id/bloqueio', editar, async (req, reply) => {
    const { motivo } = bloqueioSchema.parse(req.body);
    uso.bloquear(membroSchema.parse(req.params).id, motivo, autorDaSessao(req));
    return reply.code(204).send();
  });
  servidor.delete('/api/membros/:id/bloqueio', editar, async (req, reply) => {
    uso.desbloquear(membroSchema.parse(req.params).id, autorDaSessao(req));
    return reply.code(204).send();
  });

  servidor.get('/api/eventos', ver, async () => eventos.listar());
  servidor.post('/api/eventos', editar, async (req) =>
    eventos.criar(eventoSchema.parse(req.body), autorDaSessao(req)),
  );
  servidor.put('/api/eventos/:id', editar, async (req) =>
    eventos.editar(idSchema.parse(req.params).id, eventoSchema.parse(req.body), autorDaSessao(req)),
  );
  servidor.post('/api/eventos/:id/cancelar', editar, async (req, reply) => {
    await eventos.cancelar(idSchema.parse(req.params).id, autorDaSessao(req));
    return reply.code(204).send();
  });

  servidor.get('/api/configuracoes', ver, async () => configuracoes.obter());
  servidor.put('/api/configuracoes', editar, async (req) =>
    configuracoes.salvar(configuracoesSchema.parse(req.body), autorDaSessao(req)),
  );

  servidor.get('/api/presets', ver, async () => presets.listar());
  servidor.put('/api/presets', editar, async (req) =>
    presets.salvar(presetSchema.parse(req.body), autorDaSessao(req)),
  );
  servidor.delete('/api/presets/:id', editar, async (req, reply) => {
    presets.excluir(idSchema.parse(req.params).id, autorDaSessao(req));
    return reply.code(204).send();
  });

  servidor.get('/api/conteudo', ver, async () => conteudo.listar());
  servidor.get('/api/conteudo/versoes', ver, async (req) =>
    conteudo.versoes(z.object({ chave: z.string() }).parse(req.query).chave),
  );
  servidor.put('/api/conteudo', editar, async (req, reply) => {
    const { chave, texto } = salvarConteudoSchema.parse(req.body);
    conteudo.salvar(chave, texto, autorDaSessao(req));
    return reply.code(204).send();
  });
  servidor.post('/api/conteudo/restaurar', editar, async (req, reply) => {
    const { chave, versaoId } = restaurarConteudoSchema.parse(req.body);
    conteudo.restaurar(chave, versaoId, autorDaSessao(req));
    return reply.code(204).send();
  });

  servidor.get('/api/moderacao/resumo', ver, async () => moderacao.resumo());
  servidor.get('/api/moderacao/ocorrencias', ver, async (req) =>
    moderacao.listar(filtroOcorrenciasSchema.parse(req.query)),
  );
  servidor.post('/api/moderacao/ocorrencias/:id/acao', editar, async (req, reply) => {
    await moderacao.agir(
      idSchema.parse(req.params).id,
      acaoOcorrenciaSchema.parse(req.body),
      autorDaSessao(req),
    );
    return reply.code(204).send();
  });
  servidor.get('/api/moderacao/usuarios', ver, async () => moderacao.contagens());
  servidor.get('/api/moderacao/filtros', ver, async () => moderacao.listarFiltros());
  servidor.put('/api/moderacao/filtros', editar, async (req) =>
    moderacao.salvarFiltro(filtroSchema.parse(req.body), autorDaSessao(req)),
  );
  servidor.delete('/api/moderacao/filtros/:id', editar, async (req, reply) => {
    moderacao.excluirFiltro(idSchema.parse(req.params).id, autorDaSessao(req));
    return reply.code(204).send();
  });
  servidor.post('/api/moderacao/filtros/testar', ver, async (req) =>
    moderacao.testar(testarFiltrosSchema.parse(req.body).texto),
  );

  registrarRotasBlog(servidor, blog, previas, env, { ver, editar });
  registrarRotasPrompts(servidor, prompts, { ver, editar });
  registrarRotasSprites(servidor, sprites, { ver, editar });
  registrarRotasSelos(servidor, selos, app.cargoDeExpert, { ver, editar });
}
