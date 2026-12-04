import {
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
  type Message,
  type ThreadChannel,
  type User,
} from 'discord.js';
import type { Autorizador } from '../auth/autorizar';
import type { Claude } from '../claude/cliente';
import type { Mensagem } from '../claude/prompt';
import type { Limites } from '../limits/limites';
import type { Logger } from '../logger';
import type { Comando } from './comandos';
import { aviso, dividirMensagem, SEM_MENCOES, SO_QUEM_PERGUNTOU } from './mensagens';

const MAXIMO_PERGUNTA = 2000;
const RENOVAR_DIGITANDO_MS = 8000;

interface Dependencias {
  autorizador: Autorizador;
  limites: Limites;
  claude: Claude;
  canalId: string;
  guildId: string;
  avisar: (texto: string) => void;
  logger: Logger;
}

function problemaNaPergunta(texto: string): string | null {
  if (!texto) return 'Escreva sua pergunta junto com a menção.';
  if (texto.length > MAXIMO_PERGUNTA) {
    return `Sua pergunta tem ${texto.length} caracteres e o limite é ${MAXIMO_PERGUNTA}. Pode resumir?`;
  }
  // Checked here so that a leaked key is never sent to the API nor repeated in a thread.
  if (/sk-ant-[A-Za-z0-9_-]{10,}/.test(texto)) {
    return 'Sua mensagem parece ter uma chave de API. Apague a mensagem e revogue a chave agora no Console da Anthropic.';
  }
  return null;
}

const tirarMencao = (texto: string, botId: string) =>
  texto.replace(new RegExp(`<@!?${botId}>`, 'g'), '').trim();

function nomeDoTopico(pergunta: string) {
  const limpo = pergunta
    .replace(/<[^>\s]*>|[`*_~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return limpo.length > 80 ? `${limpo.slice(0, 79)}…` : limpo || 'Pergunta';
}

/** Without the MessageContent intent, only messages that mention the bot (and its own) have text. */
async function lerHistorico(topico: ThreadChannel, antesDe: string, botId: string) {
  const anteriores = [...(await topico.messages.fetch({ limit: 50, before: antesDe })).values()];
  const mensagens = anteriores
    .reverse()
    .filter((m) => !m.system && m.content)
    .map((m): Mensagem => ({
      papel: m.author.id === botId ? 'assistant' : 'user',
      texto: tirarMencao(m.content, botId),
    }));
  // The first question lives in the parent channel. From /pergunta, it is an embed by the bot.
  const inicial = await topico.fetchStarterMessage().catch(() => null);
  const pergunta =
    inicial && (tirarMencao(inicial.content, botId) || inicial.embeds[0]?.description);
  if (pergunta) mensagens.unshift({ papel: 'user', texto: pergunta });
  return mensagens.filter((m) => m.texto);
}

export function criarPerguntas(deps: Dependencias) {
  const { autorizador, limites, claude, canalId, guildId, avisar, logger } = deps;

  const reservar = async (usuario: User, nome: string) =>
    limites.reservar(
      { id: usuario.id, nome },
      await autorizador.temNivel(usuario.id, 'organizacao'),
    );

  async function responder(opcoes: {
    topico: ThreadChannel;
    usuario: User;
    usoId: number;
    pergunta: string;
    /** Set when continuing a conversation inside the thread. */
    mensagem?: Message;
  }) {
    const { topico, usuario, usoId, pergunta, mensagem } = opcoes;
    const digitar = () => void topico.sendTyping().catch(() => {});
    digitar();
    const digitando = setInterval(digitar, RENOVAR_DIGITANDO_MS);
    try {
      const historico = mensagem
        ? await lerHistorico(topico, mensagem.id, mensagem.client.user.id)
        : [];
      const { texto, recusada, consumo } = await claude(pergunta, historico);
      limites.concluir(usoId, consumo, recusada);
      logger.info(
        { usuario: usuario.id, tamanho: pergunta.length, recusada, ...consumo },
        'Pergunta',
      );
      if (recusada) {
        await topico.send(
          aviso('Não consigo ajudar com essa pergunta. Tente perguntar de outro jeito.'),
        );
        return;
      }
      for (const [i, content] of dividirMensagem(texto).entries()) {
        if (i === 0 && mensagem)
          await mensagem.reply({ content, allowedMentions: SO_QUEM_PERGUNTOU });
        else await topico.send({ content, allowedMentions: SEM_MENCOES });
      }
    } catch (err) {
      limites.falhar(usoId);
      logger.error({ err, usuario: usuario.id }, 'Falha ao responder pergunta');
      avisar(
        `⚠️ Falha ao responder uma pergunta: ${err instanceof Error ? err.message : String(err)}`,
      );
      await topico
        .send(aviso('Tive um problema para responder agora. Tente de novo em alguns minutos.'))
        .catch(() => {});
    } finally {
      clearInterval(digitando);
    }
  }

  async function aoReceberMensagem(mensagem: Message) {
    const botId = mensagem.client.user.id;
    if (mensagem.author.bot || mensagem.system || mensagem.guildId !== guildId) return;
    if (!mensagem.mentions.users.has(botId)) return;
    if (!(await autorizador.autorizar(mensagem.author.id, 'membro', 'perguntar'))) return;

    const { channel } = mensagem;
    const noTopico = channel.isThread() && channel.parentId === canalId;
    if (!noTopico && mensagem.channelId !== canalId) {
      await mensagem.reply(aviso(`Me chame em <#${canalId}> que eu respondo por lá.`));
      return;
    }
    const pergunta = tirarMencao(mensagem.content, botId);
    const problema = problemaNaPergunta(pergunta);
    if (problema) {
      await mensagem.reply(aviso(problema));
      return;
    }
    const reserva = await reservar(
      mensagem.author,
      mensagem.member?.displayName ?? mensagem.author.displayName,
    );
    if (!reserva.ok) {
      await mensagem.reply(aviso(reserva.mensagem));
      return;
    }
    const base = { usuario: mensagem.author, usoId: reserva.usoId, pergunta };
    if (noTopico) {
      await responder({ ...base, topico: channel, mensagem });
      return;
    }
    try {
      const topico = await mensagem.startThread({ name: nomeDoTopico(pergunta) });
      await responder({ ...base, topico });
    } catch (err) {
      limites.falhar(reserva.usoId);
      throw err;
    }
  }

  const comando: Comando = {
    dados: new SlashCommandBuilder()
      .setName('pergunta')
      .setDescription('Pergunte sobre Claude, Claude Code, API, MCP e agentes')
      .addStringOption((o) => o.setName('texto').setDescription('Sua pergunta').setRequired(true))
      .toJSON(),
    acoes: {
      '': {
        nivel: 'membro',
        async executar(interacao) {
          const pergunta = interacao.options.getString('texto', true).trim();
          const problema = problemaNaPergunta(pergunta);
          if (problema) {
            return interacao.reply({ ...aviso(problema), flags: MessageFlags.Ephemeral });
          }
          await interacao.deferReply({ flags: MessageFlags.Ephemeral });
          const nome = interacao.inCachedGuild()
            ? interacao.member.displayName
            : interacao.user.displayName;
          const reserva = await reservar(interacao.user, nome);
          if (!reserva.ok) return interacao.editReply(aviso(reserva.mensagem));
          try {
            const canal = await interacao.client.channels.fetch(canalId);
            if (canal?.type !== ChannelType.GuildText)
              throw new Error('Canal de perguntas inválido');
            const inicial = await canal.send({
              embeds: [
                new EmbedBuilder()
                  .setAuthor({ name: nome, iconURL: interacao.user.displayAvatarURL() })
                  .setDescription(pergunta),
              ],
              allowedMentions: SEM_MENCOES,
            });
            const topico = await inicial.startThread({ name: nomeDoTopico(pergunta) });
            await topico.members.add(interacao.user.id);
            await interacao.editReply(`Estou respondendo em <#${topico.id}>.`);
            await responder({ topico, usuario: interacao.user, usoId: reserva.usoId, pergunta });
          } catch (err) {
            limites.falhar(reserva.usoId);
            throw err;
          }
        },
      },
    },
  };

  return { aoReceberMensagem, comando };
}
