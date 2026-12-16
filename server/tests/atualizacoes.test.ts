import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { codigoDa, criarResumo, type Candidata } from '../src/claude/resumo';
import { configuracoesPadrao } from '../src/config';
import { abrirBanco } from '../src/db';
import { criarLimites } from '../src/limits/limites';
import { criarAtualizacoes, lerNovidadesDaCapi } from '../src/services/atualizacoes';
import { criarAuditoria } from '../src/services/auditoria';
import type { Novidade } from '../src/services/novidades';
import { criarUso } from '../src/services/uso';
import { ambienteDeTeste } from './ambiente';

const HOJE = new Date('2026-12-15T13:00:00Z');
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
  const daCapi = vi.fn(() => [
    { id: 'segunda', data: '2026-12-14', titulo: 'Segunda', texto: 'b' },
    { id: 'primeira', data: '2026-12-10', titulo: 'Primeira', texto: 'a' },
    { id: 'velha', data: '2026-11-01', titulo: 'Velha', texto: 'x' },
  ]);
  const servico = criarAtualizacoes({
    db,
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
    daCapi,
    agora: () => HOJE,
  });
  return { ...servico, fontes, recentes, resumir, publicar, avisar };
}

describe('novidades do Claude', () => {
  it('junta as fontes em uma mensagem, com o link oficial de cada destaque', async () => {
    const { doClaude, fontes, resumir, publicar } = preparar();
    fontes.geral = [nova({}), nova({ data: '2026-12-01', link: 'https://claude.com/velha' })];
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
    expect(titulo).toBe('Novidades do Claude · 15/12/2026');
    expect(texto).toContain('**[T1](https://code.claude.com/c#2-1-348)**\nR');
  });

  it('não repete o que já saiu, e não gasta quando não há nada novo', async () => {
    const { doClaude, fontes, resumir, publicar } = preparar();
    fontes.geral = [nova({})];
    await doClaude();
    await doClaude();
    expect(resumir).toHaveBeenCalledOnce();
    fontes.geral.push(nova({ link: 'https://claude.com/changelog/outra' }));
    await doClaude();
    expect(resumir.mock.lastCall![0]).toHaveLength(1);
    expect(publicar).toHaveBeenCalledTimes(2);
  });

  it('sem destaque nenhum não publica, e não avalia de novo no dia seguinte', async () => {
    const { doClaude, fontes, resumir, publicar } = preparar();
    fontes.geral = [nova({})];
    resumir.mockResolvedValue([]);
    await doClaude();
    await doClaude();
    expect(resumir).toHaveBeenCalledOnce();
    expect(publicar).not.toHaveBeenCalled();
  });

  it('se o resumo ou o Discord falhar, avisa a equipe e tenta de novo depois', async () => {
    const { doClaude, fontes, resumir, publicar, avisar } = preparar();
    fontes.geral = [nova({})];
    resumir.mockRejectedValueOnce(new Error('529'));
    await doClaude();
    publicar.mockRejectedValueOnce(new Error('Missing Access'));
    await doClaude();
    expect(avisar).toHaveBeenCalledTimes(2);
    await doClaude();
    expect(publicar).toHaveBeenCalledTimes(2);
    expect(resumir).toHaveBeenCalledTimes(3);
  });

  it('uma fonte fora do ar não impede as outras, e sai depois que voltar', async () => {
    const { doClaude, fontes, resumir, publicar } = preparar();
    fontes.geral = [nova({})];
    fontes.api = new Error('fora do ar');
    await doClaude();
    expect(publicar).toHaveBeenCalledOnce();
    fontes.api = [nova({ itens: ['Voltou'] })];
    await doClaude();
    expect(resumir.mock.lastCall![0]).toMatchObject([{ texto: 'Voltou' }]);
  });

  it('sem canal ou sem orçamento, não lê, não gasta e não publica', async () => {
    for (const opcoes of [{ ativo: false }, { orcamento: false }]) {
      const { doClaude, fontes, recentes, resumir } = preparar(opcoes);
      fontes.geral = [nova({})];
      await doClaude();
      expect(recentes).not.toHaveBeenCalled();
      expect(resumir).not.toHaveBeenCalled();
    }
  });
});

describe('novidades da Capi', () => {
  it('publica cada uma uma vez só, da mais antiga para a mais nova, e ignora as velhas', async () => {
    const { daCapi, publicar } = preparar();
    await daCapi();
    await daCapi();
    expect(publicar.mock.calls.map(([a]) => a.titulo)).toEqual([
      'Novidade na Capi · Primeira',
      'Novidade na Capi · Segunda',
    ]);
  });

  it('o arquivo do repositório é válido e não repete nenhum id', () => {
    const ids = lerNovidadesDaCapi().map((n) => n.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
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
