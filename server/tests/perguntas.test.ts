import { Collection, type Message } from 'discord.js';
import { pino } from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dividirMensagem } from '../src/bot/mensagens';
import { criarPerguntas } from '../src/bot/perguntas';
import type { Limites } from '../src/limits/limites';
import { IDS } from './ambiente';

describe('dividirMensagem', () => {
  it('não mexe em mensagens curtas', () => {
    expect(dividirMensagem('oi\n\ntudo bem?')).toEqual(['oi\n\ntudo bem?']);
  });

  it('fecha e reabre blocos de código e respeita o limite', () => {
    const codigo = Array.from({ length: 200 }, (_, i) => `console.log(${i});`);
    const partes = dividirMensagem(['Veja:', '```ts', ...codigo, '```', 'Fim'].join('\n'));
    expect(partes.length).toBeGreaterThan(1);
    for (const parte of partes) {
      expect(parte.length).toBeLessThanOrEqual(2000);
      expect(parte.match(/```/g)!.length % 2).toBe(0);
    }
    expect(partes[1]).toMatch(/^```ts\nconsole/);
    const linhas = partes
      .join('\n')
      .split('\n')
      .filter((l) => l.startsWith('console'));
    expect(linhas).toEqual(codigo);
  });

  it('corta linhas enormes, dentro e fora de código, sem perder texto', () => {
    expect(dividirMensagem('a'.repeat(5000)).join('')).toBe('a'.repeat(5000));
    const partes = dividirMensagem(`\`\`\`\n${'b'.repeat(5000)}\n\`\`\``);
    expect(partes.join('').replace(/[`\n]/g, '')).toBe('b'.repeat(5000));
    expect(partes.every((p) => p.length <= 2000 && p.match(/```/g)!.length === 2)).toBe(true);
  });
});

describe('perguntas', () => {
  const claude = vi.fn();
  const avisar = vi.fn();
  const limites = {
    reservar: vi.fn(() => ({ ok: true, usoId: 7 })),
    concluir: vi.fn(),
    falhar: vi.fn(),
  };
  const autorizador = { autorizar: vi.fn(async () => true), temNivel: vi.fn(async () => false) };
  const { aoReceberMensagem, comando } = criarPerguntas({
    autorizador,
    limites: limites as unknown as Limites,
    claude,
    canalId: IDS.perguntas,
    guildId: IDS.guild,
    avisar,
    logger: pino({ enabled: false }),
  });

  const topico = {
    send: vi.fn(async (_: unknown) => {}),
    sendTyping: vi.fn(async () => {}),
    members: { add: vi.fn(async () => {}) },
    messages: { fetch: vi.fn() },
    fetchStarterMessage: vi.fn(),
    parentId: IDS.perguntas,
    isThread: () => true,
  };
  const criarMensagem = (extra: object = {}) => {
    const mensagem = {
      id: '99',
      client: { user: { id: IDS.bot } },
      author: { id: 'ana', bot: false, displayName: 'Ana' },
      guildId: IDS.guild,
      channelId: IDS.perguntas,
      channel: { isThread: () => false },
      content: `<@${IDS.bot}> o que é MCP?`,
      mentions: { users: new Map([[IDS.bot, {}]]) },
      reply: vi.fn(async (_: unknown) => {}),
      startThread: vi.fn(async (_: unknown) => topico),
      ...extra,
    };
    return mensagem as typeof mensagem & Message;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    claude.mockResolvedValue({ texto: 'resposta', recusada: false, consumo: {} });
  });

  it('abre um tópico e responde nele', async () => {
    const mensagem = criarMensagem();
    await aoReceberMensagem(mensagem);
    expect(mensagem.startThread).toHaveBeenCalledWith({ name: 'o que é MCP?' });
    expect(claude).toHaveBeenCalledWith('o que é MCP?', []);
    expect(limites.concluir).toHaveBeenCalledWith(7, {}, false);
  });

  it('não marca ninguém, mesmo que a resposta contenha @everyone', async () => {
    claude.mockResolvedValue({ texto: '@everyone @here <@&1> oi', recusada: false, consumo: {} });
    await aoReceberMensagem(criarMensagem());
    expect(topico.send).toHaveBeenCalledWith({
      content: '@everyone @here <@&1> oi',
      allowedMentions: { parse: [], repliedUser: false },
    });
  });

  it('continua a conversa do tópico com o histórico, sem os avisos do bot', async () => {
    const item = (id: string, autor: string, content: string) =>
      [id, { author: { id: autor }, content, system: false }] as const;
    topico.messages.fetch.mockResolvedValue(
      new Collection([
        item('3', IDS.bot, ''), // notice: embed only
        item('2', 'bia', ''), // did not mention the bot, so Discord hides the text
        item('1', IDS.bot, 'É um protocolo.'),
      ]),
    );
    topico.fetchStarterMessage.mockResolvedValue({
      content: '',
      embeds: [{ description: 'MCP?' }],
    });
    const mensagem = criarMensagem({ channel: topico, channelId: 'topico' });
    await aoReceberMensagem(mensagem);
    expect(claude).toHaveBeenCalledWith('o que é MCP?', [
      { papel: 'user', texto: 'MCP?' },
      { papel: 'assistant', texto: 'É um protocolo.' },
    ]);
    expect(mensagem.reply).toHaveBeenCalledWith({
      content: 'resposta',
      allowedMentions: { parse: [], repliedUser: true },
    });
  });

  it('em outro canal só dá a dica, sem chamar a API', async () => {
    const mensagem = criarMensagem({ channelId: 'geral' });
    await aoReceberMensagem(mensagem);
    expect(mensagem.reply).toHaveBeenCalledOnce();
    expect(claude).not.toHaveBeenCalled();
  });

  it.each([
    ['de bots', { author: { id: 'x', bot: true } }],
    ['em DM', { guildId: null }],
    ['sem menção', { mentions: { users: new Map() } }],
  ])('ignora mensagens %s', async (_, extra) => {
    const mensagem = criarMensagem(extra);
    await aoReceberMensagem(mensagem);
    expect(mensagem.reply).not.toHaveBeenCalled();
    expect(autorizador.autorizar).not.toHaveBeenCalled();
  });

  it.each([
    ['longas demais', 'a'.repeat(2001)],
    ['vazias', ''],
    ['com chave de API', 'minha chave é sk-ant-api03-abcdefghijklmnop'],
  ])('recusa perguntas %s antes de gastar', async (_, content) => {
    const mensagem = criarMensagem({ content });
    await aoReceberMensagem(mensagem);
    expect(mensagem.reply).toHaveBeenCalledOnce();
    expect(limites.reservar).not.toHaveBeenCalled();
    expect(claude).not.toHaveBeenCalled();
  });

  it('em erro da API mostra só uma mensagem amigável e detalha nos logs', async () => {
    claude.mockRejectedValue(new Error('529 overloaded'));
    await aoReceberMensagem(criarMensagem());
    expect(limites.falhar).toHaveBeenCalledWith(7);
    expect(JSON.stringify(topico.send.mock.calls)).not.toContain('529');
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining('529'));
  });

  it('/pergunta abre o tópico no canal de perguntas', async () => {
    const canal = { type: 0, send: vi.fn(async () => ({ startThread: async () => topico })) };
    await comando.acoes['']!.executar({
      options: { getString: () => 'o que é MCP?' },
      deferReply: vi.fn(),
      editReply: vi.fn(),
      inCachedGuild: () => false,
      user: { id: 'ana', displayName: 'Ana', displayAvatarURL: () => 'https://cdn.example/a.png' },
      client: { channels: { fetch: async () => canal } },
    } as never);
    expect(canal.send).toHaveBeenCalledOnce();
    expect(topico.send).toHaveBeenCalledOnce();
  });
});
