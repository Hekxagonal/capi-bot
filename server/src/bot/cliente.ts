import { Client, Events, GatewayIntentBits, type Guild } from 'discord.js';
import type { Logger } from '../logger';

export function criarCliente() {
  return new Client({
    // MessageContent stays off on purpose: Discord already delivers messages that mention the bot.
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMembers,
    ],
    // Safety net: no message can ping anyone unless the call explicitly allows it.
    allowedMentions: { parse: [], repliedUser: false },
  });
}

export async function sairSeNaoConfigurado(
  guild: Pick<Guild, 'id' | 'leave'>,
  guildId: string,
  logger: Logger,
) {
  if (guild.id === guildId) return;
  logger.warn({ guildId: guild.id }, 'Saindo de servidor não configurado');
  await guild.leave();
}

export function protegerServidor(cliente: Client, guildId: string, logger: Logger) {
  const sair = (guild: Guild) =>
    sairSeNaoConfigurado(guild, guildId, logger).catch((err: unknown) =>
      logger.error({ err, guildId: guild.id }, 'Falha ao sair do servidor'),
    );
  cliente.on(Events.GuildCreate, (guild) => void sair(guild));
  cliente.once(Events.ClientReady, (c) => c.guilds.cache.forEach((guild) => void sair(guild)));
}
