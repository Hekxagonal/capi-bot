import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { criarClaude } from '../src/claude/cliente';
import { calcularConsumo } from '../src/claude/custo';
import { estimarTokens, montarPrompt, type Mensagem } from '../src/claude/prompt';
import { configuracoesPadrao } from '../src/config';
import { abrirBanco } from '../src/db';
import { criarAuditoria, type Autor } from '../src/services/auditoria';
import { criarConfiguracoes } from '../src/services/configuracoes';
import { criarConteudo } from '../src/services/conteudo';
import { ambienteDeTeste } from './ambiente';

const MODELO = 'claude-haiku-5-5';
const autor: Autor = { id: '1', nome: 'Ana', origem: 'painel' };
const usage = {
  input_tokens: 1000,
  output_tokens: 500,
  cache_read_input_tokens: 2000,
  cache_creation_input_tokens: 4000,
};

describe('custo', () => {
  it('soma entrada, saída, leitura e escrita de cache com o preço de cada uma', () => {
    // 1000×0.10 + 500×0.50 + 2000×0.01 + 4000×0.125 = 870 per million
    expect(calcularConsumo(MODELO, usage).custoUsd).toBeCloseTo(0.00087, 10);
  });

  it('trata campos de cache nulos como zero', () => {
    const semCache = { ...usage, cache_read_input_tokens: null, cache_creation_input_tokens: null };
    expect(calcularConsumo(MODELO, semCache).custoUsd).toBeCloseTo(0.00035, 10);
  });
});

describe('prompt', () => {
  const historico = Array.from({ length: 10 }, (_, i): Mensagem => ({
    papel: i % 2 ? 'assistant' : 'user',
    texto: `${i}`.padEnd(100, '.'),
  }));
  const base = {
    sistema: 'fixo',
    conhecimento: 'base',
    historico,
    pergunta: 'nova',
    tamanhoHistorico: 6,
    tetoTokens: 20_000,
  };
  const inicio = (m?: Anthropic.MessageParam) => String(m?.content)[0];

  it('leva só as últimas 6 mensagens do tópico', () => {
    const { messages } = montarPrompt(base);
    expect(messages).toHaveLength(7);
    expect(inicio(messages[0])).toBe('4');
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'nova' });
  });

  it('corta o histórico mais antigo ao passar do teto e começa sempre pelo usuário', () => {
    const { messages } = montarPrompt({ ...base, tetoTokens: 130 });
    expect(messages.map(inicio)).toEqual(['8', '9', 'n']);
    expect(montarPrompt({ ...base, tetoTokens: 1 }).messages).toHaveLength(1);
    expect(montarPrompt({ ...base, tamanhoHistorico: 0 }).messages).toHaveLength(1);
  });

  it('mantém o prefixo em cache idêntico entre perguntas diferentes', () => {
    const { system } = montarPrompt(base);
    expect(montarPrompt({ ...base, pergunta: 'outra', historico: [] }).system).toEqual(system);
    expect(system).toMatchObject([{ cache_control: { type: 'ephemeral' } }]);
  });
});

describe('cliente do Claude', () => {
  function preparar(resposta: object) {
    const create = vi.fn(async () => ({
      content: [],
      stop_reason: 'end_turn',
      usage,
      ...resposta,
    }));
    const db = abrirBanco(':memory:');
    const auditoria = criarAuditoria(db, () => {});
    const configuracoes = criarConfiguracoes(db, auditoria, configuracoesPadrao(ambienteDeTeste()));
    const conteudo = criarConteudo(db, auditoria);
    const claude = criarClaude({
      anthropic: { messages: { create } } as never,
      modelo: MODELO,
      configuracoes: configuracoes.obter,
      conteudo: conteudo.paraPrompt,
    });
    return { create, claude, configuracoes, conteudo, auditoria };
  }

  it('nunca envia ferramentas ao modelo', async () => {
    const { claude, create } = preparar({ content: [{ type: 'text', text: 'Oi' }] });
    expect(await claude('pergunta', [])).toMatchObject({ texto: 'Oi', recusada: false });
    const [pedido] = create.mock.lastCall as unknown as [Record<string, unknown>];
    expect(pedido).not.toHaveProperty('tools');
    expect(pedido).not.toHaveProperty('mcp_servers');
    expect(pedido).toMatchObject({ max_tokens: 600, thinking: { type: 'disabled' } });
  });

  it('marca recusas e avisa quando a resposta foi cortada', async () => {
    expect((await preparar({ stop_reason: 'refusal' }).claude('x', [])).recusada).toBe(true);
    const cortada = preparar({
      content: [{ type: 'text', text: 'Oi' }],
      stop_reason: 'max_tokens',
    });
    expect((await cortada.claude('x', [])).texto).toContain('cortada');
  });

  it('usa limites e prompt alterados já na pergunta seguinte, com auditoria', async () => {
    const { claude, create, configuracoes, conteudo, auditoria } = preparar({});
    configuracoes.salvar({ ...configuracoes.obter(), maxTokens: 300 }, autor);
    conteudo.salvar('sistema', 'Prompt novo', autor);
    await claude('x', []);
    const [pedido] = create.mock.lastCall as unknown as [Anthropic.MessageCreateParams];
    expect(pedido.max_tokens).toBe(300);
    expect(JSON.stringify(pedido.system)).toContain('Prompt novo');
    expect(auditoria.listar(1).itens).toMatchObject([
      { alvo: 'sistema', depois: 'Prompt novo' },
      { antes: { maxTokens: 600 }, depois: { maxTokens: 300 } },
    ]);
  });

  it('guarda versões, restaura uma anterior e recusa texto grande demais', () => {
    const { conteudo } = preparar({});
    const original = conteudo.paraPrompt().sistema;
    conteudo.salvar('sistema', 'Outro', autor);
    const antiga = conteudo.versoes('sistema').at(-1)!;
    conteudo.restaurar('sistema', antiga.id, autor);
    expect(conteudo.paraPrompt().sistema).toBe(original);
    expect(conteudo.versoes('sistema')).toHaveLength(3);
    expect(() => conteudo.salvar('sistema', 'a'.repeat(50_000), autor)).toThrow(/longo demais/);
  });

  it('tem conteúdo inicial acima do mínimo para o cache funcionar', () => {
    const { sistema, conhecimento } = preparar({}).conteudo.paraPrompt();
    // The estimate runs high, so ask for well over the 512-token minimum.
    expect(estimarTokens(sistema + conhecimento)).toBeGreaterThan(1200);
  });
});
