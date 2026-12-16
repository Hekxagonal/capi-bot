import type { DadosEvento } from '@cbb/shared';
import {
  ChannelType,
  DiscordAPIError,
  EmbedBuilder,
  GuildScheduledEventEntityType,
  GuildScheduledEventPrivacyLevel,
  GuildScheduledEventStatus,
  RESTJSONErrorCodes,
  type Client,
  type MessageCreateOptions,
} from 'discord.js';
import type { Ambiente } from '../config';
import type { Logger } from '../logger';
import { ErroDeUso } from '../services/erro';
import type { Atualizacao } from '../services/atualizacoes';
import type { AgendaDiscord } from '../services/eventos';
import type { ModeracaoDiscord } from '../services/moderacao';
import type { MembrosDiscord } from './membros';
import { LIMITE_DISCORD, SEM_MENCOES } from './mensagens';

const codigo = (err: unknown) => (err instanceof DiscordAPIError ? err.code : null);

/** Specific Discord actions used by the services. There is no generic "run any action" here. */
export function criarPonteDiscord(
  cliente: Client,
  env: Ambiente,
  logger: Logger,
  mascarar: (texto: string) => string,
) {
  const guild = () => cliente.guilds.fetch(env.DISCORD_GUILD_ID);

  async function enviarEm(canalId: string, mensagem: MessageCreateOptions) {
    const canal = await cliente.channels.fetch(canalId);
    if (canal?.type !== ChannelType.GuildText && canal?.type !== ChannelType.GuildAnnouncement) {
      throw new Error(`Canal ${canalId} não é de texto`);
    }
    await canal.send({ ...mensagem, allowedMentions: SEM_MENCOES });
  }
  const publicarEm = (canalId: string, texto: string) =>
    enviarEm(canalId, { content: texto.slice(0, LIMITE_DISCORD) });

  async function publicarAtualizacao({ titulo, texto, rodape }: Atualizacao) {
    if (!env.CANAL_ATUALIZACOES_ID) throw new Error('CANAL_ATUALIZACOES_ID não preenchido');
    const embed = new EmbedBuilder()
      .setTitle(titulo.slice(0, 256))
      .setDescription(texto.slice(0, 4096))
      .setColor(0xd97757);
    if (rodape) embed.setFooter({ text: rodape });
    await enviarEm(env.CANAL_ATUALIZACOES_ID, { embeds: [embed] });
  }

  /** Always asks the API: the local cache could keep a role that was already removed. */
  async function buscarCargos(usuarioId: string): Promise<string[] | null> {
    try {
      const membro = await (await guild()).members.fetch({ user: usuarioId, force: true });
      return [...membro.roles.cache.keys()];
    } catch (err) {
      if (codigo(err) === RESTJSONErrorCodes.UnknownMember) return null;
      throw err;
    }
  }

  /** Never throws: a failed notice must not break what it reports. */
  function avisar(texto: string) {
    publicarEm(env.CANAL_LOGS_ID, mascarar(texto)).catch((err: unknown) => {
      logger.error({ err }, 'Falha ao avisar no canal de logs');
    });
  }

  function paraDiscord(dados: DadosEvento) {
    const inicio = new Date(dados.inicio);
    const noPalco = dados.canal === 'palco';
    return {
      name: dados.titulo,
      description: dados.descricao,
      scheduledStartTime: inicio,
      scheduledEndTime: new Date(inicio.getTime() + dados.duracaoMinutos * 60_000),
      entityType: noPalco
        ? GuildScheduledEventEntityType.StageInstance
        : GuildScheduledEventEntityType.Voice,
      channel: noPalco ? env.CANAL_PALCO_ID : env.CANAL_SALA_DE_CODIGO_ID,
    };
  }

  const agenda: AgendaDiscord = {
    publicar: (texto) => publicarEm(env.CANAL_AGENDA_ID, texto),
    link: (id) => `https://discord.com/events/${env.DISCORD_GUILD_ID}/${id}`,
    async criar(dados) {
      const { scheduledEvents } = await guild();
      const evento = await scheduledEvents.create({
        ...paraDiscord(dados),
        privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly,
      });
      return evento.id;
    },
    async editar(id, dados) {
      const { scheduledEvents } = await guild();
      await scheduledEvents.edit(id, paraDiscord(dados));
    },
    async cancelar(id) {
      const { scheduledEvents } = await guild();
      try {
        await scheduledEvents.edit(id, { status: GuildScheduledEventStatus.Canceled });
      } catch (err) {
        // Someone already removed it in Discord, which is what we wanted.
        if (codigo(err) !== RESTJSONErrorCodes.UnknownGuildScheduledEvent) throw err;
      }
    },
  };

  /** Errors the moderator can understand and act on become a message in the dashboard. */
  async function moderar(acao: () => Promise<unknown>) {
    try {
      await acao();
    } catch (err) {
      switch (codigo(err)) {
        case RESTJSONErrorCodes.MissingPermissions:
        case RESTJSONErrorCodes.MissingAccess:
          throw new ErroDeUso(
            'O bot não tem permissão para isso. O cargo dele precisa ficar acima do cargo da pessoa.',
          );
        case RESTJSONErrorCodes.UnknownMember:
          throw new ErroDeUso('Essa pessoa não está mais no servidor.');
        case RESTJSONErrorCodes.UnknownUser:
          throw new ErroDeUso('Essa conta não existe mais no Discord.');
        default:
          throw err;
      }
    }
  }

  const moderacao: ModeracaoDiscord = {
    async apagarMensagem(canalId, mensagemId) {
      const canal = await cliente.channels.fetch(canalId).catch(() => null);
      if (!canal?.isTextBased()) throw new ErroDeUso('O canal dessa mensagem não existe mais.');
      try {
        await moderar(() => canal.messages.delete(mensagemId));
      } catch (err) {
        // Someone already deleted it in Discord, which is what we wanted.
        if (codigo(err) !== RESTJSONErrorCodes.UnknownMessage) throw err;
      }
    },
    suspender: (usuarioId, ms, motivo) =>
      moderar(async () =>
        (await guild()).members.edit(usuarioId, {
          communicationDisabledUntil: new Date(Date.now() + ms).toISOString(),
          reason: motivo,
        }),
      ),
    banir: (usuarioId, motivo) =>
      moderar(async () => (await guild()).bans.create(usuarioId, { reason: motivo })),
  };

  /** The only roles the bot touches on its own. Anything else is refused before reaching Discord. */
  const niveis = [env.CARGO_INICIANTE_ID, env.CARGO_INTERMEDIARIO_ID, env.CARGO_AVANCADO_ID];
  const podeDar = new Set([env.CARGO_MEMBRO_ID, env.CARGO_EXPERT_ID, ...niveis]);
  const podeTirar = new Set([env.CARGO_EXPERT_ID, ...niveis]);
  function soDeEntrada(cargoId: string, lista = podeDar) {
    if (!lista.has(cargoId))
      throw new Error(`Cargo ${cargoId} fora da lista de cargos automáticos`);
  }

  /** A refusal the organizers can fix becomes a message; a person who left is just false. */
  async function mudarCargo(acao: () => Promise<unknown>) {
    try {
      await acao();
      return true;
    } catch (err) {
      switch (codigo(err)) {
        case RESTJSONErrorCodes.UnknownMember:
          return false;
        case RESTJSONErrorCodes.MissingPermissions:
        case RESTJSONErrorCodes.MissingAccess:
          throw new ErroDeUso(
            'o Discord recusou. O cargo do bot precisa ficar acima dos cargos automáticos.',
          );
        default:
          throw err;
      }
    }
  }

  const membros: MembrosDiscord = {
    async lerCargo(cargoId) {
      soDeEntrada(cargoId);
      const servidor = await guild();
      // Fresh from the API: a permission added a minute ago must already count.
      const cargo = await servidor.roles.fetch(cargoId, { force: true }).catch((err: unknown) => {
        if (codigo(err) === RESTJSONErrorCodes.UnknownRole) return null;
        throw err;
      });
      if (!cargo) return null;
      const canais = await servidor.channels.fetch();
      const canaisQueLibera = [...canais.values()]
        .filter(
          (c) => c && (c.permissionOverwrites.cache.get(cargoId)?.allow.bitfield ?? 0n) !== 0n,
        )
        .map((c) => `#${c?.name}`);
      return {
        nome: cargo.name,
        permissoes: cargo.permissions.bitfield,
        gerenciado: cargo.managed,
        canaisQueLibera,
      };
    },
    async darCargo(usuarioId, cargoId, motivo) {
      soDeEntrada(cargoId);
      const { members } = await guild();
      return mudarCargo(() => members.addRole({ user: usuarioId, role: cargoId, reason: motivo }));
    },
    async tirarCargo(usuarioId, cargoId, motivo) {
      soDeEntrada(cargoId, podeTirar);
      const { members } = await guild();
      return mudarCargo(() =>
        members.removeRole({ user: usuarioId, role: cargoId, reason: motivo }),
      );
    },
    async semCargo(cargoId) {
      soDeEntrada(cargoId);
      const todos = await (await guild()).members.fetch();
      return [...todos.values()]
        .filter((m) => !m.user.bot && !m.pending && !m.roles.cache.has(cargoId))
        .map((m) => ({ id: m.id, nome: m.displayName }));
    },
    async procurar(usuario) {
      // Discord returns everyone whose user name or nickname starts with the text.
      const achados = await (await guild()).members.search({ query: usuario, limit: 1000 });
      const membro = achados.find((m) => !m.user.bot && m.user.username === usuario);
      if (!membro) return null;
      return {
        id: membro.id,
        nome: membro.displayName,
        cargos: [...membro.roles.cache.keys()],
        pendente: membro.pending,
      };
    },
  };

  return { buscarCargos, avisar, agenda, moderacao, membros, publicarAtualizacao };
}
