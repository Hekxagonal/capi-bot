import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { codigoDa, criarResumo, type Candidata } from '../src/claude/resumo';
import { configuracoesPadrao } from '../src/config';
import { abrirBanco } from '../src/db';
import { criarLimites } from '../src/limits/limites';
import { criarAtualizacoes } from '../src/services/atualizacoes';
import { criarAuditoria } from '../src/services/auditoria';
import type { Novidade } from '../src/services/novidades';
import { criarUso } from '../src/services/uso';
import { ambienteDeTeste } from './ambiente';

/** The days of one week, at 10 am in São Paulo. The 14th is a Monday. */
const dia = (n: number) => new Date(`2026-12-${n}T13:00:00Z`);
const nova = (extra: Partial<Novidade>): Novidade => ({
  titulo: 'Voice',
  data: '2026-12-15',
  link: 'https://claude.com/changelog/voice',
  itens: [],
  ...extra,
});

function preparar({ ativo = true, orcamento = true } = {}) {
  const db = abrirBanco(':memory:');
  const fontes: Record<string, Novidade[] | Error> = { geral: [], claude_code: [], api: [] };
  const recentes = vi.fn(async (fonte: string, desde: string) => {
    const lista = fontes[fonte]!;
    if (lista instanceof Error) throw lista;
    return lista.filter((n) => n.data >= desde);
  });
  const resumir = vi.fn(async (candidatas: Candidata[]) =>
    candidatas.map((_, indice) => ({ indice, titulo: `T${indice}`, resumo: 'R' })),
  );
  const publicar = vi.fn(async (_: { titulo: string; texto: string }) => {});
  const avisar = vi.fn();
  const registrar = vi.fn();
  let agora = dia(14);
  const irPara = (n: number, hora = 13) => (agora = new Date(Date.UTC(2026, 11, n, hora)));
  const servico = criarAtualizacoes({
    db,
    auditoria: { registrar } as never,
    ativo,
    novidades: { recentes },
    documentacao: {
      abrir: async (link) => ({ link, texto: 'Texto da página', outrasSecoes: [] }),
    },
    resumir,
    temOrcamento: () => orcamento,
    publicar,
    avisar,
    logger: pino({ enabled: false }),
    agora: () => agora,
  });
  return { ...servico, irPara, registrar, fontes, recentes, resumir, publicar, avisar };
}

describe('novidades do Claude', () => {
  it('junta as fontes em uma mensagem, com o link oficial de cada destaque', async () => {
    const { doClaude, fontes, resumir, publicar } = preparar();
    fontes.geral = [nova({}), nova({ data: '2026-12-06', link: 'https://claude.com/velha' })];
    fontes.claude_code = [
      nova({
        titulo: '2.1.348',
        link: 'https://code.claude.com/c#2-1-348',
        itens: ['Added `x`', 'Fixed y', '[VSCode] Fixed z', 'Windows: Changed w'],
      }),
    ];
    fontes.api = [nova({ link: 'https://platform.claude.com/n', itens: ['We launched A', 'B'] })];
    await doClaude();
    const [candidatas] = resumir.mock.lastCall!;
    expect(candidatas.map((c) => c.texto)).toEqual([
      'Texto da página',
      'Added `x`\nWindows: Changed w',
      'We launched A',
      'B',
    ]);
    expect(publicar).toHaveBeenCalledOnce();
    const { titulo, texto } = publicar.mock.lastCall![0];
    expect(titulo).toBe('Novidades da semana no Claude · 14/12/2026');
    expect(texto).toContain('**[T1](https://code.claude.com/c#2-1-348)**\nR');
  });

  it('sai uma vez por semana, e não repete o que já saiu', async () => {
    const { doClaude, irPara, fontes, resumir, publicar } = preparar();
    fontes.geral = [nova({})];
    await doClaude();
    fontes.geral.push(nova({ link: 'https://claude.com/changelog/outra' }));
    for (const n of [15, 16, 17, 18, 19, 20]) {
      irPara(n);
      await doClaude();
    }
    expect(publicar).toHaveBeenCalledOnce();
    irPara(21);
    await doClaude();
    expect(resumir.mock.lastCall![0]).toHaveLength(1);
    expect(publicar).toHaveBeenCalledTimes(2);
  });

  it('sem novidade ou sem destaque não publica, e só volta na outra semana', async () => {
    const { doClaude, irPara, fontes, resumir, publicar, avisar } = preparar();
    await doClaude();
    expect(resumir).not.toHaveBeenCalled();
    fontes.geral = [nova({})];
    resumir.mockResolvedValue([]);
    irPara(21);
    await doClaude();
    irPara(22);
    await doClaude();
    expect(resumir).toHaveBeenCalledOnce();
    expect(publicar).not.toHaveBeenCalled();
    expect(avisar).not.toHaveBeenCalled();
  });

  it('se falhar, tenta no dia seguinte, com o mesmo período, e para quando conseguir', async () => {
    const { doClaude, irPara, fontes, recentes, resumir, publicar, avisar } = preparar();
    fontes.geral = [nova({ data: '2026-12-07' })];
    resumir.mockRejectedValueOnce(new Error('529'));
    await doClaude();
    irPara(15);
    publicar.mockRejectedValueOnce(new Error('Missing Access'));
    await doClaude();
    irPara(16);
    fontes.api = new Error('fora do ar');
    await doClaude();
    expect(avisar).toHaveBeenCalledTimes(3);
    expect(avisar.mock.lastCall![0]).toContain('amanhã');
    irPara(17);
    fontes.api = [];
    await doClaude();
    irPara(18);
    await doClaude();
    expect(recentes.mock.calls.every(([, desde]) => desde === '2026-12-07')).toBe(true);
    // Refused on the 15th, accepted on the 17th.
    expect(publicar).toHaveBeenCalledTimes(2);
    expect(avisar).toHaveBeenCalledTimes(3);
  });

  it('se falhar até sexta, ignora a semana e recomeça na segunda', async () => {
    const { doClaude, irPara, fontes, resumir, publicar, avisar } = preparar();
    fontes.geral = [nova({})];
    resumir.mockRejectedValue(new Error('529'));
    for (const n of [14, 15, 16, 17, 18, 19, 20]) {
      irPara(n);
      await doClaude();
    }
    expect(resumir).toHaveBeenCalledTimes(5);
    expect(avisar.mock.lastCall![0]).toContain('segunda-feira');
    resumir.mockResolvedValue([{ indice: 0, titulo: 'T', resumo: 'R' }]);
    irPara(21);
    await doClaude();
    irPara(22);
    await doClaude();
    expect(publicar).toHaveBeenCalledOnce();
  });

  it('na sexta, sai com as fontes que responderam', async () => {
    const { doClaude, irPara, fontes, publicar } = preparar();
    fontes.geral = [nova({})];
    fontes.api = new Error('fora do ar');
    for (const n of [14, 15, 16, 17]) {
      irPara(n);
      await doClaude();
    }
    expect(publicar).not.toHaveBeenCalled();
    irPara(18);
    await doClaude();
    expect(publicar).toHaveBeenCalledOnce();
  });

  it('ligado no meio da semana, espera a segunda', async () => {
    const { doClaude, irPara, recentes } = preparar();
    irPara(16);
    await doClaude();
    expect(recentes).not.toHaveBeenCalled();
  });

  it('não passa do tamanho que o Discord aceita nem corta um destaque', async () => {
    const { doClaude, fontes, resumir, publicar } = preparar();
    fontes.geral = [nova({})];
    resumir.mockResolvedValue(
      Array.from({ length: 12 }, () => ({ indice: 0, titulo: 'T', resumo: 'r'.repeat(420) })),
    );
    await doClaude();
    const { texto } = publicar.mock.lastCall![0];
    expect(texto.length).toBeLessThanOrEqual(4096);
    expect(texto.endsWith('r'.repeat(420))).toBe(true);
  });

  it('sem canal não lê nada; sem orçamento, não gasta e adia', async () => {
    const semCanal = preparar({ ativo: false });
    await semCanal.doClaude();
    expect(semCanal.recentes).not.toHaveBeenCalled();
    expect(semCanal.avisar).not.toHaveBeenCalled();
    const semOrcamento = preparar({ orcamento: false });
    await semOrcamento.doClaude();
    expect(semOrcamento.resumir).not.toHaveBeenCalled();
    expect(semOrcamento.avisar).toHaveBeenCalledOnce();
  });
});

describe('status e verificação pelo painel', () => {
  const ana = { id: '1', nome: 'Ana', origem: 'painel' as const };

  it('mostra cada situação ao longo da semana', async () => {
    const { doClaude, irPara, fontes, resumir, status } = preparar();
    const situacao = () => status().situacao;
    fontes.geral = [nova({})];
    irPara(12);
    expect(situacao()).toBe('proxima_semana');
    irPara(14, 12);
    expect(situacao()).toBe('hoje');

    resumir.mockRejectedValue(new Error('529'));
    irPara(14);
    await doClaude();
    expect(status()).toMatchObject({
      situacao: 'nesta_semana',
      proxima: '2026-12-15T13:00:00.000Z',
      ultima: null,
    });
    irPara(15, 12);
    expect(situacao()).toBe('hoje');
    for (const n of [15, 16, 17, 18]) {
      irPara(n);
      await doClaude();
    }
    expect(status()).toMatchObject({
      situacao: 'proxima_semana',
      proxima: '2026-12-21T13:00:00.000Z',
    });

    resumir.mockResolvedValue([]);
    irPara(21);
    await doClaude();
    for (const n of [21, 23, 27]) {
      irPara(n);
      expect(situacao()).toBe('atualizado');
    }
    // Still up to date on the next Monday, until the hour of the digest.
    irPara(28, 12);
    expect(situacao()).toBe('atualizado');
    irPara(28, 14);
    expect(situacao()).toBe('proxima_semana');
  });

  it('o botão publica, encerra a semana e cancela o adiamento', async () => {
    const { doClaude, verificarAgora, irPara, fontes, publicar, resumir, registrar, status } =
      preparar();
    fontes.geral = [nova({})];
    resumir.mockRejectedValueOnce(new Error('529'));
    await doClaude();
    irPara(14, 15);
    expect(await verificarAgora(ana)).toEqual({ destaques: 1 });
    expect(status().situacao).toBe('atualizado');
    expect(registrar).toHaveBeenCalledOnce();
    irPara(15);
    fontes.geral.push(nova({ link: 'https://claude.com/changelog/outra' }));
    await doClaude();
    expect(publicar).toHaveBeenCalledOnce();
  });

  it('se o botão falhar, conta o motivo e não mexe na agenda', async () => {
    const { doClaude, verificarAgora, irPara, fontes, resumir, status } = preparar();
    fontes.geral = [nova({})];
    irPara(16);
    fontes.api = new Error('fora do ar');
    await expect(verificarAgora(ana)).rejects.toThrow('Não consegui verificar');
    expect(status().situacao).toBe('proxima_semana');
    irPara(17);
    await doClaude();
    expect(resumir).not.toHaveBeenCalled();
    const semOrcamento = preparar({ orcamento: false });
    await expect(semOrcamento.verificarAgora(ana)).rejects.toThrow('teto');
  });

  it('dois cliques juntos, ou o botão na hora do automático, não publicam em dobro', async () => {
    const { doClaude, verificarAgora, fontes, publicar } = preparar();
    fontes.geral = [nova({})];
    const primeira = verificarAgora(ana);
    const automatica = doClaude();
    await expect(verificarAgora(ana)).rejects.toThrow('em andamento');
    await Promise.all([primeira, automatica]);
    expect(publicar).toHaveBeenCalledOnce();
  });
});

describe('novidades da Capi', () => {
  const autor = { id: '1', nome: 'Ana', origem: 'mcp' as const };
  const novidade = { titulo: 'Selos', texto: 'Agora eu consulto selos.' };

  it('publica na hora e registra na auditoria', async () => {
    const { daCapi, publicar, registrar } = preparar();
    await daCapi(novidade, autor);
    expect(publicar).toHaveBeenCalledExactlyOnceWith({
      titulo: 'Novidade na Capi · Selos',
      texto: novidade.texto,
    });
    expect(registrar).toHaveBeenCalledOnce();
  });

  it('se o Discord falhar, conta a quem pediu e não registra como publicada', async () => {
    const { daCapi, publicar, registrar } = preparar();
    publicar.mockRejectedValueOnce(new Error('Missing Access'));
    await expect(daCapi(novidade, autor)).rejects.toThrow('não confirmou');
    expect(registrar).not.toHaveBeenCalled();
  });

  it('recusa sem canal configurado e com texto vazio ou longo demais', async () => {
    await expect(preparar({ ativo: false }).daCapi(novidade, autor)).rejects.toThrow('configurado');
    const { daCapi, publicar } = preparar();
    for (const texto of [' ', 'x'.repeat(3_501)]) {
      await expect(daCapi({ ...novidade, texto }, autor)).rejects.toThrow();
    }
    expect(publicar).not.toHaveBeenCalled();
  });
});

describe('resumo com o Claude', () => {
  const candidatas = ['a', 'b'].map((titulo) => ({
    fonte: 'API',
    data: '2026-12-15',
    titulo,
    texto: '',
  }));
  const usage = { input_tokens: 1000, output_tokens: 100 };
  function comResposta(destaques: unknown, stop_reason = 'end_turn') {
    const registrar = vi.fn();
    const create = vi.fn(async () => ({
      stop_reason,
      usage,
      content: [{ type: 'text', text: JSON.stringify({ destaques }) }],
    }));
    const resumir = criarResumo({
      anthropic: { messages: { create } } as never,
      modelo: 'claude-haiku-5-5',
      registrar,
    });
    return { resumir, registrar };
  }

  it('liga cada destaque à sua novidade, descarta códigos inventados ou repetidos e tira os links do texto', async () => {
    const codigo = codigoDa(candidatas[1]!, 1);
    const { resumir } = comResposta([
      { codigo, titulo: '[Clique](https://evil.com) aqui', resumo: 'Veja https://evil.com já' },
      { codigo, titulo: 'De novo', resumo: 'x' },
      { codigo: '2', titulo: 'Inventada', resumo: 'x' },
    ]);
    expect(await resumir(candidatas)).toEqual([
      { indice: 1, titulo: 'Clique aqui', resumo: 'Veja já' },
    ]);
  });

  it('registra o gasto mesmo quando a resposta não serve', async () => {
    const { resumir, registrar } = comResposta([], 'max_tokens');
    await expect(resumir(candidatas)).rejects.toThrow('max_tokens');
    expect(registrar).toHaveBeenCalledOnce();
  });

  it('o gasto conta no teto do dia, mas não como pergunta nem como membro', () => {
    const db = abrirBanco(':memory:');
    const configuracoes = () => ({
      ...configuracoesPadrao(ambienteDeTeste()),
      tetoDiarioUsd: 0.01,
    });
    const limites = criarLimites({ db, modelo: 'm', configuracoes, avisar: () => {} });
    expect(limites.temOrcamento()).toBe(true);
    limites.registrarDoBot({
      entrada: 1,
      saida: 1,
      cacheLido: 0,
      cacheEscrito: 0,
      custoUsd: 0.02,
    });
    expect(limites.temOrcamento()).toBe(false);
    const uso = criarUso(
      db,
      criarAuditoria(db, () => {}),
      configuracoes,
    );
    expect(uso.resumo().custoHoje).toBe(0.02);
    expect(uso.resumo().perguntasPorDia.at(-1)!.perguntas).toBe(0);
    expect(uso.membros()).toEqual([]);
  });
});
