import type { DadosEvento } from '@cbb/shared';
import {
  ChannelType,
  DiscordAPIError,
  GuildScheduledEventEntityType,
  GuildScheduledEventPrivacyLevel,
  GuildScheduledEventStatus,
  RESTJSONErrorCodes,
  type Client,
} from 'discord.js';
import type { Ambiente } from '../config';
import type { Logger } from '../logger';
import { ErroDeUso } from '../services/erro';
import type { AgendaDiscord } from '../services/eventos';
import type { ModeracaoDiscord } from '../services/moderacao';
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

  async function publicarEm(canalId: string, texto: string) {
    const canal = await cliente.channels.fetch(canalId);
    if (canal?.type !== ChannelType.GuildText && canal?.type !== ChannelType.GuildAnnouncement) {
      throw new Error(`Canal ${canalId} não é de texto`);
    }
    await canal.send({ content: texto.slice(0, LIMITE_DISCORD), allowedMentions: SEM_MENCOES });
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

  return { buscarCargos, avisar, agenda, moderacao };
}
