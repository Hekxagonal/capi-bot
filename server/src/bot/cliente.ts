import { Client, Events, GatewayIntentBits, Partials, type Guild } from 'discord.js';
import type { Logger } from '../logger';

export function criarCliente() {
  return new Client({
    // MessageContent is only for threads in the questions channel, where no mention is needed.
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.MessageContent,
    ],
    // Someone who accepts the rules after a restart is not in memory; without this, the bot misses it.
    partials: [Partials.GuildMember],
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
