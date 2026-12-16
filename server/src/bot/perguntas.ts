import {
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
  type Client,
  type Message,
  type ThreadChannel,
  type User,
} from 'discord.js';
import type { Autorizador } from '../auth/autorizar';
import { FalhaDoClaude, type Claude } from '../claude/cliente';
import type { Mensagem } from '../claude/prompt';
import type { Limites } from '../limits/limites';
import type { Logger } from '../logger';
import type { Comando } from './comandos';
import { aviso, dividirMensagem, SEM_MENCOES, SO_QUEM_PERGUNTOU } from './mensagens';

const MAXIMO_PERGUNTA = 2000;
const RENOVAR_DIGITANDO_MS = 8000;
/** In each message. Each one may be a request to Discord. */
const MAXIMO_MENCOES = 5;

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

/** The mention menu also offers the bot's own role, which has the same name as the bot. */
const cargoDoBot = (m: Message) => m.guild?.roles.botRoleFor(m.client.user.id)?.id ?? '';

const tirarMencao = (m: Message) =>
  m.content.replace(new RegExp(`<@(!?${m.client.user.id}|&${cargoDoBot(m)})>`, 'g'), '').trim();

/**
 * The model gets "@ana" in place of "<@123>", which says nothing to it. The user names also go
 * apart, so that the tools know they are Discord accounts.
 */
async function nomearMencoes(texto: string, client: Client, mencionados: Set<string>) {
  const ids = [...new Set([...texto.matchAll(/<@!?(\d+)>/g)].map((m) => m[1]!))];
  const nomes = new Map<string, string>();
  for (const id of ids.slice(0, MAXIMO_MENCOES)) {
    const usuario = await client.users.fetch(id).catch(() => null);
    if (!usuario) continue;
    nomes.set(id, usuario.username);
    mencionados.add(usuario.username);
  }
  return texto.replace(/<@!?(\d+)>/g, (_, id: string) =>
    nomes.has(id) ? `@${nomes.get(id)}` : '@alguém',
  );
}

const perfil = (usuarioId: string) => `https://discord.com/users/${usuarioId}`;

/** Who asked the question that opened the thread, or null when the bot did not open it. */
async function buscarDono(topico: ThreadChannel, botId: string) {
  if (topico.ownerId !== botId) return null;
  const inicial = await topico.fetchStarterMessage().catch(() => null);
  // From /pergunta, the first message is an embed by the bot that links to the person.
  return inicial?.author.id === botId
    ? (inicial.embeds[0]?.author?.url?.split('/').pop() ?? null)
    : (inicial?.author.id ?? null);
}

/** The owner of a thread talks to the bot without mentioning it, unless they mention someone else. */
function falaComOBot(m: Message, dono: string | null) {
  const { users, roles } = m.mentions;
  if (users.has(m.client.user.id) || roles.has(cargoDoBot(m))) return true;
  return m.author.id === dono && users.size === 0 && m.content !== '';
}

function nomeDoTopico(pergunta: string) {
  const limpo = pergunta
    .replace(/<[^>\s]*>|[`*_~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return limpo.length > 80 ? `${limpo.slice(0, 79)}…` : limpo || 'Pergunta';
}

/** Only the conversation with the bot: what people say to each other in the thread stays out. */
async function lerHistorico(topico: ThreadChannel, antesDe: string, botId: string) {
  const dono = await buscarDono(topico, botId);
  const anteriores = [...(await topico.messages.fetch({ limit: 50, before: antesDe })).values()];
  const mensagens = anteriores
    .reverse()
    .filter((m) => !m.system && (m.author.id === botId || falaComOBot(m, dono)))
    .map((m): Mensagem => ({
      papel: m.author.id === botId ? 'assistant' : 'user',
      texto: tirarMencao(m),
    }));
  // The first question lives in the parent channel. From /pergunta, it is an embed by the bot.
  const inicial = await topico.fetchStarterMessage().catch(() => null);
  const pergunta = inicial && (tirarMencao(inicial) || inicial.embeds[0]?.description);
  if (pergunta) mensagens.unshift({ papel: 'user', texto: pergunta });

  // Long answers are sent in several messages, which count as one.
  const turnos: Mensagem[] = [];
  for (const m of mensagens.filter((m) => m.texto)) {
    const ultimo = turnos.at(-1);
    if (ultimo?.papel === m.papel) ultimo.texto += `\n${m.texto}`;
    else turnos.push(m);
  }
  return turnos;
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
      const { client } = usuario;
      const mencionados = new Set<string>();
      const historico = mensagem ? await lerHistorico(topico, mensagem.id, client.user.id) : [];
      for (const m of historico) m.texto = await nomearMencoes(m.texto, client, mencionados);
      const { texto, recusada, consumo, consultas } = await claude(
        await nomearMencoes(pergunta, client, mencionados),
        historico,
        { usuario: usuario.username, mencionados: [...mencionados] },
      );
      limites.concluir(usoId, consumo, recusada);
      logger.info(
        { usuario: usuario.id, tamanho: pergunta.length, recusada, consultas, ...consumo },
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
      limites.falhar(usoId, err instanceof FalhaDoClaude ? err.consumo : undefined);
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
    const { channel } = mensagem;
    const noTopico = channel.isThread() && channel.parentId === canalId;
    if (!falaComOBot(mensagem, noTopico ? await buscarDono(channel, botId) : null)) return;
    if (!(await autorizador.autorizar(mensagem.author.id, 'membro', 'perguntar'))) return;

    if (!noTopico && mensagem.channelId !== canalId) {
      await mensagem.reply(aviso(`Me chame em <#${canalId}> que eu respondo por lá.`));
      return;
    }
    const pergunta = tirarMencao(mensagem);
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
                  .setAuthor({
                    name: nome,
                    iconURL: interacao.user.displayAvatarURL(),
                    url: perfil(interacao.user.id),
                  })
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
