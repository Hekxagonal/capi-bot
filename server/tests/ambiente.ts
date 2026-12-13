import { lerAmbiente } from '../src/config';

export const IDS = {
  guild: '100000000000000001',
  organizacao: '100000000000000002',
  moderacao: '100000000000000003',
  perguntas: '100000000000000004',
  bot: '100000000000000005',
};

export const envValido = {
  DISCORD_TOKEN: 'token-do-bot-secreto',
  DISCORD_CLIENT_ID: IDS.bot,
  DISCORD_CLIENT_SECRET: 'client-secret-secreto',
  DISCORD_GUILD_ID: IDS.guild,
  ANTHROPIC_API_KEY: 'chave-anthropic-secreta',
  SESSION_SECRET: 's'.repeat(32),
  PUBLIC_URL: 'http://localhost:3000',
  CARGO_ORGANIZACAO_ID: IDS.organizacao,
  CARGO_MODERACAO_ID: IDS.moderacao,
  CARGO_MEMBRO_ID: '100000000000000011',
  CANAL_PERGUNTAS_ID: IDS.perguntas,
  CANAL_BOAS_VINDAS_ID: '100000000000000006',
  CANAL_AGENDA_ID: '100000000000000007',
  CANAL_LOGS_ID: '100000000000000008',
  CANAL_PALCO_ID: '100000000000000009',
  CANAL_SALA_DE_CODIGO_ID: '100000000000000010',
};

export const ambienteDeTeste = () => lerAmbiente(envValido);
