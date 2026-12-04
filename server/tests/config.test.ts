import { GatewayIntentBits } from 'discord.js';
import { pino } from 'pino';
import { expect, it, vi } from 'vitest';
import { criarCliente, sairSeNaoConfigurado } from '../src/bot/cliente';
import { configuracoesPadrao, lerAmbiente } from '../src/config';
import { criarLogger } from '../src/logger';
import { envValido, IDS } from './ambiente';

it('aceita um ambiente completo e aplica os padrões, inclusive em linhas vazias', () => {
  const env = lerAmbiente({ ...envValido, PORT: '', MAX_TOKENS: '' });
  expect(env.PORT).toBe(3000);
  expect(configuracoesPadrao(env)).toEqual({
    perguntasPorDia: 20,
    intervaloSegundos: 10,
    tetoDiarioUsd: 1,
    maxTokens: 600,
    tamanhoHistorico: 6,
    tetoTokensPrompt: 20_000,
  });
});

it('diz qual variável falta, sem mostrar valores', () => {
  expect(() => lerAmbiente({ ...envValido, ANTHROPIC_API_KEY: '' })).toThrow(/ANTHROPIC_API_KEY/);
});

it('recusa modelo sem preço cadastrado', () => {
  expect(() => lerAmbiente({ ...envValido, CLAUDE_MODEL: 'outro' })).toThrow(/CLAUDE_MODEL/);
});

it('mascara segredos em qualquer parte do log', () => {
  let saida = '';
  const logger = criarLogger('info', ['token-secreto'], { write: (s) => void (saida += s) });
  logger.error({ err: new Error('falhou com token-secreto') }, 'sk-ant-api03-abcdefghijklmnop');
  expect(saida).toContain('[segredo]');
  expect(saida).not.toMatch(/token-secreto|sk-ant/);
});

it('sai de servidores não configurados e fica no configurado', async () => {
  const logger = pino({ enabled: false });
  const leave = vi.fn();
  await sairSeNaoConfigurado({ id: IDS.guild, leave }, IDS.guild, logger);
  expect(leave).not.toHaveBeenCalled();
  await sairSeNaoConfigurado({ id: 'outro', leave }, IDS.guild, logger);
  expect(leave).toHaveBeenCalledOnce();
});

it('usa só as intents mínimas e não marca ninguém por padrão', () => {
  const { options } = criarCliente();
  expect(options.intents.has(GatewayIntentBits.MessageContent)).toBe(false);
  expect(options.intents.bitfield).toBe(
    GatewayIntentBits.Guilds | GatewayIntentBits.GuildMessages | GatewayIntentBits.GuildMembers,
  );
  expect(options.allowedMentions).toEqual({ parse: [], repliedUser: false });
});
