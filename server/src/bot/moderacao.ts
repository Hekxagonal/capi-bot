import type { Message, PartialMessage } from 'discord.js';
import type { ServicoModeracao } from '../services/moderacao';
import { aviso } from './mensagens';

interface Dependencias {
  moderacao: ServicoModeracao;
  guildId: string;
  /** Organização and Moderação. */
  cargosEquipe: string[];
}

/** Runs the filters on every message, before the bot answers anything. */
export function criarFiltroDeMensagens({ moderacao, guildId, cargosEquipe }: Dependencias) {
  /** True when the message was removed, so nothing else should handle it. */
  async function verificar(mensagem: Message | PartialMessage): Promise<boolean> {
    if (mensagem.partial) return false;
    if (mensagem.author.bot || mensagem.system || mensagem.guildId !== guildId) return false;
    if (!mensagem.content) return false;
    const { channel, member, author } = mensagem;
    const resultado = await moderacao.verificar(
      {
        usuarioId: author.id,
        usuarioNome: member?.displayName ?? author.displayName,
        canalId: channel.id,
        canalNome: ('name' in channel && channel.name) || channel.id,
        mensagemId: mensagem.id,
        conteudo: mensagem.content,
        equipe: member?.roles.cache.hasAny(...cargosEquipe) ?? false,
      },
      {
        apagar: async () => {
          await mensagem.delete();
        },
        avisarAutor: async (texto) => {
          await author.send(aviso(texto));
        },
      },
    );
    return resultado === 'removida';
  }

  return { verificar };
}
