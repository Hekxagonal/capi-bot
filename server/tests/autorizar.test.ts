import type { Interaction } from 'discord.js';
import { pino } from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarAutorizador, type Nivel } from '../src/auth/autorizar';
import { criarTratadorDeInteracoes, type Acao } from '../src/bot/comandos';
import { IDS } from './ambiente';

const logger = pino({ enabled: false });
let cargos: Record<string, string[]>;
let relogio: number;
const avisar = vi.fn();
const buscarCargos = vi.fn(async (id: string) => cargos[id] ?? null);

const novo = () =>
  criarAutorizador({ buscarCargos, cargos: IDS, logger, avisar, agora: () => relogio });

beforeEach(() => {
  vi.clearAllMocks();
  relogio = 1_000_000;
  cargos = { org: [IDS.organizacao], mod: [IDS.moderacao], membro: [] };
});

describe('autorizar', () => {
  it.each<[string, Nivel, boolean]>([
    ['org', 'organizacao', true],
    ['org', 'moderacao', true],
    ['org', 'membro', true],
    ['mod', 'organizacao', false],
    ['mod', 'moderacao', true],
    ['membro', 'moderacao', false],
    ['membro', 'membro', true],
    ['fora-do-servidor', 'membro', false],
  ])('%s pedindo %s: %s', async (usuario, nivel, esperado) => {
    expect(await novo().autorizar(usuario, nivel, 'teste')).toBe(esperado);
  });

  it('corta o acesso em até 60 segundos depois que o cargo é removido', async () => {
    const { autorizar } = novo();
    expect(await autorizar('org', 'organizacao', 'x')).toBe(true);
    cargos.org = [];
    relogio += 60_000;
    expect(await autorizar('org', 'organizacao', 'x')).toBe(false);
  });

  it('nega quando a ação não declara nível, o nível é desconhecido ou a API falha', async () => {
    const { autorizar } = novo();
    expect(await autorizar('org', undefined, 'x')).toBe(false);
    expect(await autorizar('org', 'dono' as Nivel, 'x')).toBe(false);
    buscarCargos.mockRejectedValueOnce(new Error('fora do ar'));
    expect(await novo().autorizar('org', 'organizacao', 'x')).toBe(false);
  });

  it('avisa uma vez quando as recusas se repetem', async () => {
    const { autorizar } = novo();
    for (let i = 0; i < 5; i++) await autorizar('membro', 'organizacao', 'x');
    expect(avisar).toHaveBeenCalledOnce();
  });
});

describe('comandos', () => {
  const executar = vi.fn(async () => {});
  const acoes = {
    '': { nivel: 'organizacao', executar },
    livre: { executar } as unknown as Acao,
  } satisfies Record<string, Acao>;

  async function usar(usuario: string, opcoes: { guildId?: string | null; sub?: string } = {}) {
    const reply = vi.fn(async () => {});
    const { guildId = IDS.guild, sub = null } = opcoes;
    await criarTratadorDeInteracoes({
      comandos: [{ dados: { name: 'custos', description: 'x' }, acoes }],
      autorizar: novo().autorizar,
      guildId: IDS.guild,
      logger,
    })({
      isChatInputCommand: () => true,
      isAutocomplete: () => false,
      isMessageComponent: () => false,
      options: { getSubcommand: () => sub },
      commandName: 'custos',
      guildId,
      user: { id: usuario },
      reply,
    } as unknown as Interaction);
    return { reply };
  }

  it('executa para quem tem o cargo', async () => {
    await usar('org');
    expect(executar).toHaveBeenCalledOnce();
  });

  it.each([
    ['sem cargo', 'membro', {}],
    ['em DM', 'org', { guildId: null }],
    ['em outro servidor', 'org', { guildId: 'outro' }],
    ['sem nível declarado', 'org', { sub: 'livre' }],
    ['subcomando inexistente', 'org', { sub: 'nada' }],
  ])('recusa %s', async (_, usuario, opcoes) => {
    const { reply } = await usar(usuario, opcoes);
    expect(executar).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledOnce();
  });
});
