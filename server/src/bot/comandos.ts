import {
  MessageFlags,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type Interaction,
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

interface Dependencias {
  comandos: Comando[];
  autorizar: Autorizador['autorizar'];
  guildId: string;
  logger: Logger;
}

export function criarTratadorDeInteracoes({ comandos, autorizar, guildId, logger }: Dependencias) {
  const porNome = new Map(comandos.map((c) => [c.dados.name, c]));

  return async (interacao: Interaction) => {
    if (!interacao.isChatInputCommand() && !interacao.isAutocomplete()) return;
    const subcomando = interacao.options.getSubcommand(false) ?? '';
    const nome = `/${interacao.commandName} ${subcomando}`.trim();
    const responder = async (texto: string) => {
      if (interacao.isAutocomplete()) return interacao.respond([]);
      if (interacao.deferred) return interacao.editReply(texto);
      return interacao.reply({ content: texto, flags: MessageFlags.Ephemeral });
    };

    try {
      if (interacao.guildId !== guildId) {
        return await responder('Este comando só funciona no servidor da Claude Builders Brasil.');
      }
      const acao = porNome.get(interacao.commandName)?.acoes[subcomando];
      // Never rely on default_member_permissions: server admins can change it in the Discord UI.
      if (!(await autorizar(interacao.user.id, acao?.nivel, nome)) || !acao) {
        return await responder('Você não tem permissão para usar este comando.');
      }
      if (interacao.isAutocomplete()) await acao.autocompletar?.(interacao);
      else await acao.executar(interacao);
    } catch (err) {
      if (err instanceof ErroDeUso) return await responder(err.message);
      logger.error({ err, comando: nome }, 'Falha ao executar comando');
      await responder('Algo deu errado por aqui. Tente de novo em alguns minutos.').catch(() => {});
    }
  };
}
