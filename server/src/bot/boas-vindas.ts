import { ChannelType, escapeMarkdown, type GuildMember } from 'discord.js';
import { SEM_MENCOES } from './mensagens';
import { botaoDoNivel } from './nivel';

/** Fixed text: welcoming someone never calls the Claude API. */
export function criarBoasVindas(opcoes: { guildId: string; canalId: string; texto: () => string }) {
  return async (membro: GuildMember) => {
    if (membro.user.bot || membro.guild.id !== opcoes.guildId) return;
    const canais = membro.guild.channels.cache;
    const canal = canais.get(opcoes.canalId);
    if (canal?.type !== ChannelType.GuildText) throw new Error('Canal de boas-vindas inválido');
    const content = opcoes
      .texto()
      // "#regras" becomes a clickable channel link.
      .replace(/#([\p{L}\d-]+)/gu, (original, nome: string) => {
        const citado = canais.find((c) => c.name === nome);
        return citado ? `<#${citado.id}>` : original;
      })
      .replaceAll('{nome}', () => escapeMarkdown(membro.displayName));
    await canal.send({ content, components: [botaoDoNivel()], allowedMentions: SEM_MENCOES });
  };
}
