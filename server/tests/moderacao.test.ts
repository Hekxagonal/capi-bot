import type { DadosFiltro } from '@cbb/shared';
import { filtroSchema } from '@cbb/shared';
import { pino } from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirBanco } from '../src/db';
import { criarAuditoria } from '../src/services/auditoria';
import { ErroDeUso } from '../src/services/erro';
import { criarModeracao, type MensagemRecebida } from '../src/services/moderacao';

const AUTOR = { id: '1', nome: 'Ana', origem: 'painel' } as const;
const CHAVE = `sk-ant-api03-${'a'.repeat(40)}`;

let agora: Date;
let equipe: Set<string>;

function preparar() {
  const discord = {
    apagarMensagem: vi.fn(async () => {}),
    suspender: vi.fn(async () => {}),
    banir: vi.fn(async () => {}),
  };
  const avisar = vi.fn();
  const db = abrirBanco(':memory:');
  const moderacao = criarModeracao({
    db,
    auditoria: criarAuditoria(db, () => {}),
    discord,
    ehEquipe: async (id) => equipe.has(id),
    guildId: '9',
    avisar,
    logger: pino({ enabled: false }),
    agora: () => agora,
  });
  const acoes = () => ({ apagar: vi.fn(async () => {}), avisarAutor: vi.fn(async () => {}) });
  let proxima = 0;
  const mensagem = (conteudo: string, extra: Partial<MensagemRecebida> = {}): MensagemRecebida => ({
    usuarioId: '300000000000000001',
    usuarioNome: 'Bia',
    canalId: '400000000000000001',
    canalNome: 'geral',
    mensagemId: String(++proxima),
    conteudo,
    equipe: false,
    ...extra,
  });
  return { moderacao, discord, avisar, acoes, mensagem };
}

beforeEach(() => {
  agora = new Date('2026-12-05T12:00:00Z');
  equipe = new Set();
});

describe('filtros padrão', () => {
  it('apaga chave da Anthropic, guarda mascarada e avisa o autor por DM', async () => {
    const { moderacao, acoes, mensagem } = preparar();
    const a = acoes();
    expect(await moderacao.verificar(mensagem(`minha chave: ${CHAVE} funciona?`), a)).toBe(
      'removida',
    );
    expect(a.apagar).toHaveBeenCalled();
    expect(a.avisarAutor).toHaveBeenCalledWith(expect.stringContaining('Revogue'));
    const [o] = moderacao.listar({ aba: 'removidas', pagina: 1 }).itens;
    expect(o?.conteudo).not.toContain(CHAVE);
    expect(o?.conteudo).toContain('sk-ant-api…[oculto]');
    expect(o?.expiraEm).toBe('2027-01-04T12:00:00.000Z');
  });

  it('apaga a chave mesmo vinda da equipe', async () => {
    const { moderacao, acoes, mensagem } = preparar();
    expect(await moderacao.verificar(mensagem(CHAVE, { equipe: true }), acoes())).toBe('removida');
  });

  it('manda anúncio de venda para revisão, sem apagar', async () => {
    const { moderacao, acoes, mensagem } = preparar();
    const a = acoes();
    expect(await moderacao.verificar(mensagem('Vendo curso de IA, só R$ 50 no Pix'), a)).toBe(
      'revisao',
    );
    expect(a.apagar).not.toHaveBeenCalled();
    const [o] = moderacao.listar({ aba: 'revisao', pagina: 1 }).itens;
    expect(o).toMatchObject({ pendente: true, filtros: ['Anúncio de venda'] });
    expect(o?.expiraEm).toBe('2027-02-03T12:00:00.000Z');
    expect(o?.link).toBe(`https://discord.com/channels/9/400000000000000001/1`);
  });

  it('não pega termo solto, pedaço de palavra nem a equipe', async () => {
    const { moderacao, acoes, mensagem } = preparar();
    expect(await moderacao.verificar(mensagem('Qual o preço da API?'), acoes())).toBeNull();
    expect(await moderacao.verificar(mensagem('pixel art com desconto'), acoes())).toBeNull();
    expect(
      await moderacao.verificar(mensagem('Vendo ingresso, R$ 20', { equipe: true }), acoes()),
    ).toBeNull();
  });

  it('ignora acentos e maiúsculas', () => {
    const { moderacao } = preparar();
    expect(moderacao.testar('PROMOCAO, chama no PV').acao).toBe('revisar');
  });
});

describe('ocorrências', () => {
  it('manda para revisão quando não consegue apagar', async () => {
    const { moderacao, acoes, mensagem, avisar } = preparar();
    const a = acoes();
    a.apagar.mockRejectedValue(new Error('sem permissão'));
    expect(await moderacao.verificar(mensagem(CHAVE), a)).toBe('revisao');
    expect(a.avisarAutor).not.toHaveBeenCalled();
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining('não consegui apagar'));
  });

  it('mensagem editada atualiza a mesma ocorrência e não conta de novo', async () => {
    const { moderacao, acoes, mensagem } = preparar();
    const m = mensagem('Vendo conta, R$ 10');
    await moderacao.verificar(m, acoes());
    await moderacao.verificar({ ...m, conteudo: 'Vendo conta, R$ 5' }, acoes());
    const { itens, total } = moderacao.listar({ aba: 'revisao', pagina: 1 });
    expect(total).toBe(1);
    expect(itens[0]).toMatchObject({ conteudo: 'Vendo conta, R$ 5', totalDoUsuario: 1 });
  });

  it('conta por pessoa e mantém a contagem depois da retenção', async () => {
    const { moderacao, acoes, mensagem } = preparar();
    await moderacao.verificar(mensagem(CHAVE), acoes());
    await moderacao.verificar(mensagem('Vendo conta, R$ 10'), acoes());
    expect(moderacao.contagens()[0]).toMatchObject({
      nome: 'Bia',
      total: 2,
      removidas: 1,
      revisoes: 1,
    });

    agora = new Date('2027-01-05T12:00:00Z'); // 31 days later
    expect(moderacao.limpar()).toBe(1);
    expect(moderacao.listar({ aba: 'removidas', pagina: 1 }).total).toBe(0);
    expect(moderacao.listar({ aba: 'revisao', pagina: 1 }).total).toBe(1);

    agora = new Date('2027-02-04T12:00:00Z'); // 61 days later
    expect(moderacao.limpar()).toBe(1);
    expect(moderacao.contagens()[0]?.total).toBe(2);
  });

  it('suspende, bane, apaga e ignora, registrando quem fez', async () => {
    const { moderacao, acoes, mensagem, discord } = preparar();
    await moderacao.verificar(mensagem('Vendo conta, R$ 10'), acoes());
    const id = moderacao.listar({ aba: 'revisao', pagina: 1 }).itens[0]!.id;

    await moderacao.agir(id, { acao: 'apagar' }, AUTOR);
    await moderacao.agir(id, { acao: 'suspender', duracaoMinutos: 60, motivo: 'spam' }, AUTOR);
    await moderacao.agir(id, { acao: 'banir', motivo: 'reincidente' }, AUTOR);
    expect(discord.apagarMensagem).toHaveBeenCalledWith('400000000000000001', '1');
    expect(discord.suspender).toHaveBeenCalledWith('300000000000000001', 3_600_000, 'spam');
    expect(discord.banir).toHaveBeenCalledWith('300000000000000001', 'reincidente');

    const [o] = moderacao.listar({ aba: 'resolvidas', pagina: 1 }).itens;
    expect(o?.mensagemApagada).toBe(true);
    expect(o?.acoes.map((a) => a.acao)).toEqual(['apagar', 'suspender', 'banir']);
    expect(o?.acoes[1]).toMatchObject({ autorNome: 'Ana', detalhe: '1 hora: spam' });
    await expect(moderacao.agir(id, { acao: 'ignorar' }, AUTOR)).rejects.toThrow(ErroDeUso);
    await expect(moderacao.agir(id, { acao: 'apagar' }, AUTOR)).rejects.toThrow(/já foi apagada/);
  });

  it('não suspende nem bane a equipe', async () => {
    const { moderacao, acoes, mensagem, discord } = preparar();
    await moderacao.verificar(mensagem(CHAVE), acoes());
    const id = moderacao.listar({ aba: 'removidas', pagina: 1 }).itens[0]!.id;
    equipe.add('300000000000000001');
    await expect(moderacao.agir(id, { acao: 'banir', motivo: 'teste' }, AUTOR)).rejects.toThrow(
      /Organização/,
    );
    expect(discord.banir).not.toHaveBeenCalled();
  });
});

describe('gestão de filtros', () => {
  const novo: DadosFiltro = {
    nome: 'Convite de servidor',
    tipo: 'regex',
    termos: [],
    minimoTermos: 1,
    padrao: 'discord\\.gg/\\w+',
    acao: 'remover',
    ativo: true,
    ignorarEquipe: true,
    sensivel: false,
    mensagemAoAutor: '',
  };

  it('cria, desativa e exclui, e o bot passa a usar na hora', async () => {
    const { moderacao } = preparar();
    const filtro = moderacao.salvarFiltro(novo, AUTOR);
    expect(moderacao.testar('entra lá: discord.gg/abc').filtros).toEqual([
      { id: filtro.id, nome: 'Convite de servidor', acao: 'remover' },
    ]);
    moderacao.salvarFiltro({ ...novo, id: filtro.id, ativo: false }, AUTOR);
    expect(moderacao.testar('discord.gg/abc').acao).toBeNull();
    moderacao.excluirFiltro(filtro.id, AUTOR);
    expect(moderacao.listarFiltros().map((f) => f.nome)).not.toContain('Convite de servidor');
  });

  it('recusa expressão inválida e mínimo maior que a lista', () => {
    expect(filtroSchema.safeParse({ ...novo, padrao: '(' }).success).toBe(false);
    expect(
      filtroSchema.safeParse({ ...novo, tipo: 'termos', termos: ['a'], minimoTermos: 2 }).success,
    ).toBe(false);
  });
});
