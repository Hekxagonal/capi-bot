import {
  MessageFlags,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type Interaction,
  type MessageComponentInteraction,
  type RESTPostAPIChatInputApplicationCommandsJSONBody,
} from 'discord.js';
import type { Autorizador, Nivel } from '../auth/autorizar';
import type { Logger } from '../logger';
import { ErroDeUso } from '../services/erro';

export interface Acao {
  nivel: Nivel;
  executar: (interacao: ChatInputCommandInteraction) => Promise<unknown>;
  autocompletar?: (interacao: AutocompleteInteraction) => Promise<unknown>;
}

export interface Comando {
  dados: RESTPostAPIChatInputApplicationCommandsJSONBody;
  /** One entry per subcommand, or a single entry with an empty key. */
  acoes: Record<string, Acao>;
}

/** Guild commands only exist inside this server, so they never show up in DMs or elsewhere. */
export const registrarComandos = (cliente: Client<true>, guildId: string, comandos: Comando[]) =>
  cliente.application.commands.set(
    comandos.map((c) => c.dados),
    guildId,
  );

/** Buttons and menus whose custom ID starts with the prefix and a colon. */
export interface Componente {
  prefixo: string;
  nivel: Nivel;
  tratar: (interacao: MessageComponentInteraction) => Promise<unknown>;
}

interface Dependencias {
  comandos: Comando[];
  componentes?: Componente[];
  autorizar: Autorizador['autorizar'];
  guildId: string;
  logger: Logger;
}

export function criarTratadorDeInteracoes(deps: Dependencias) {
  const { comandos, componentes = [], autorizar, guildId, logger } = deps;
  const porNome = new Map(comandos.map((c) => [c.dados.name, c]));
  const porPrefixo = new Map(componentes.map((c) => [c.prefixo, c]));

  return async (interacao: Interaction) => {
    if (
      !interacao.isChatInputCommand() &&
      !interacao.isAutocomplete() &&
      !interacao.isMessageComponent()
    ) {
      return;
    }
    let nome: string;
    let acao: Acao | undefined;
    let componente: Componente | undefined;
    if (interacao.isMessageComponent()) {
      nome = `componente ${interacao.customId}`;
      componente = porPrefixo.get(interacao.customId.split(':')[0] ?? '');
    } else {
      const subcomando = interacao.options.getSubcommand(false) ?? '';
      nome = `/${interacao.commandName} ${subcomando}`.trim();
      acao = porNome.get(interacao.commandName)?.acoes[subcomando];
    }
    const nivel = (componente ?? acao)?.nivel;
    const responder = async (texto: string) => {
      if (interacao.isAutocomplete()) return interacao.respond([]);
      // A button that already changed its message answers in a new message, seen only by its user.
      if (interacao.isMessageComponent() && (interacao.deferred || interacao.replied)) {
        return interacao.followUp({ content: texto, flags: MessageFlags.Ephemeral });
      }
      if (interacao.deferred) return interacao.editReply(texto);
      return interacao.reply({ content: texto, flags: MessageFlags.Ephemeral });
    };

    try {
      if (interacao.guildId !== guildId) {
        return await responder('Este comando só funciona no servidor da Claude Builders Brasil.');
      }
      // Never rely on default_member_permissions: server admins can change it in the Discord UI.
      if (!(await autorizar(interacao.user.id, nivel, nome))) {
        return await responder('Você não tem permissão para usar este comando.');
      }
      if (interacao.isMessageComponent()) await componente?.tratar(interacao);
      else if (interacao.isAutocomplete()) await acao?.autocompletar?.(interacao);
      else await acao?.executar(interacao);
    } catch (err) {
      if (err instanceof ErroDeUso) return await responder(err.message);
      logger.error({ err, comando: nome }, 'Falha ao executar comando');
      await responder('Algo deu errado por aqui. Tente de novo em alguns minutos.').catch(() => {});
    }
  };
}
