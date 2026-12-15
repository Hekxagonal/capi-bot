import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type GuildMember,
  type PartialGuildMember,
} from 'discord.js';
import type { Logger } from '../logger';
import type { Auditoria, Autor } from '../services/auditoria';
import { ErroDeUso } from '../services/erro';
import type { Comando } from './comandos';

/** What the bot needs to know about a role before giving it to anyone. */
export interface CargoLido {
  nome: string;
  permissoes: bigint;
  gerenciado: boolean;
  /** Channels where the role has its own overwrite that allows something. */
  canaisQueLibera: string[];
}

export interface Pessoa {
  id: string;
  nome: string;
}

/** Someone found by the user name. */
export interface Encontrado extends Pessoa {
  cargos: string[];
  /** Still has to accept the rules of the server. */
  pendente: boolean;
}

/** Discord actions for the automatic roles. The bridge refuses any role outside its fixed lists. */
export interface MembrosDiscord {
  lerCargo: (cargoId: string) => Promise<CargoLido | null>;
  /** False when the person already left the server. */
  darCargo: (usuarioId: string, cargoId: string, motivo: string) => Promise<boolean>;
  /** Only the level and expert roles can be taken away. Membro never is. */
  tirarCargo: (usuarioId: string, cargoId: string, motivo: string) => Promise<boolean>;
  /** People who passed the rules screening and still lack the role. Bots are left out. */
  semCargo: (cargoId: string) => Promise<Pessoa[]>;
  /** By the exact user name, which is unique in Discord. Null when not in the server. */
  procurar: (usuario: string) => Promise<Encontrado | null>;
}

/** Why the role cannot be given, or null when it grants nothing at all. */
export function motivoParaRecusar(cargo: CargoLido | null): string | null {
  if (!cargo) return 'o cargo não existe mais no servidor';
  if (cargo.gerenciado) return `o cargo ${cargo.nome} é de uma integração`;
  if (cargo.permissoes !== 0n) return `o cargo ${cargo.nome} tem permissões`;
  if (cargo.canaisQueLibera.length) {
    return `o cargo ${cargo.nome} libera acesso nos canais ${cargo.canaisQueLibera.join(', ')}`;
  }
  return null;
}

const MOTIVO_NO_DISCORD = 'Cargo de entrada, dado pela Capi';
const AVISO_REPETIDO_MS = 60 * 60_000;
/** The role is checked again every so many people, in case someone changes it mid-way. */
const LOTE = 50;

/** Every role the bot gives on its own goes through here, right before it is given. */
export function criarTravaDeCargos(deps: {
  lerCargo: MembrosDiscord['lerCargo'];
  avisar: (texto: string) => void;
  agora?: () => number;
}) {
  const { lerCargo, avisar, agora = Date.now } = deps;
  const avisados = new Map<string, number>();

  /** A broken setup would repeat the same notice on every join, so each one waits an hour. */
  function avisarSemRepetir(texto: string) {
    if ((avisados.get(texto) ?? 0) > agora()) return;
    avisados.set(texto, agora() + AVISO_REPETIDO_MS);
    avisar(texto);
  }

  /** Null when the role can be given. Otherwise the reason, already reported in the logs. */
  async function conferir(cargoId: string) {
    const motivo = motivoParaRecusar(await lerCargo(cargoId));
    if (motivo) {
      avisarSemRepetir(
        `⚠️ Não dei um cargo automático: ${motivo}. Ele precisa ficar sem nenhuma permissão, nem em canais.`,
      );
    }
    return motivo;
  }

  /** A refusal from Discord, like the bot's role sitting too low, becomes a notice. */
  function avisarRecusa(err: unknown) {
    if (!(err instanceof ErroDeUso)) throw err;
    avisarSemRepetir(`⚠️ Não dei um cargo automático: ${err.message}`);
  }

  return { conferir, avisarRecusa };
}

export type TravaDeCargos = ReturnType<typeof criarTravaDeCargos>;

interface Dependencias {
  cargoId: string;
  discord: MembrosDiscord;
  trava: TravaDeCargos;
  auditoria: Auditoria;
  logger: Logger;
}

/** Gives the Membro role. It is only ever given while it grants no permission anywhere. */
export function criarCargoDeEntrada(deps: Dependencias) {
  const { cargoId, discord, trava, auditoria, logger } = deps;
  let sincronizando = false;
  const conferirCargo = () => trava.conferir(cargoId);

  async function receber(pessoa: Pessoa) {
    if (await conferirCargo()) return;
    try {
      if (await discord.darCargo(pessoa.id, cargoId, MOTIVO_NO_DISCORD)) {
        logger.info({ usuarioId: pessoa.id }, 'Cargo de entrada dado');
      }
    } catch (err) {
      trava.avisarRecusa(err);
    }
  }

  async function darATodos(pessoas: Pessoa[], autor: Autor) {
    const total = { dados: 0, saiu: 0, falhas: 0 };
    try {
      for (const [i, pessoa] of pessoas.entries()) {
        if (i > 0 && i % LOTE === 0 && (await conferirCargo())) break;
        try {
          if (await discord.darCargo(pessoa.id, cargoId, MOTIVO_NO_DISCORD)) total.dados++;
          else total.saiu++;
        } catch (err) {
          // The same refusal would repeat for everyone else, so it stops here.
          if (err instanceof ErroDeUso) {
            trava.avisarRecusa(err);
            break;
          }
          total.falhas++;
          logger.error({ err, usuarioId: pessoa.id }, 'Falha ao dar o cargo de entrada');
        }
      }
    } finally {
      sincronizando = false;
      auditoria.registrar(autor, {
        acao: 'Deu o cargo de entrada a quem não tinha',
        alvo: `${total.dados} de ${pessoas.length} pessoa(s)`,
        depois: total,
      });
    }
  }

  /** Runs in the background: a large server takes longer than a Discord reply can wait. */
  async function sincronizar(autor: Autor) {
    if (sincronizando) throw new ErroDeUso('Já tem uma sincronização em andamento.');
    const motivo = await conferirCargo();
    if (motivo) throw new ErroDeUso(`Não dá para sincronizar: ${motivo}.`);
    sincronizando = true;
    let pessoas: Pessoa[];
    try {
      pessoas = await discord.semCargo(cargoId);
    } catch (err) {
      sincronizando = false;
      throw err;
    }
    if (!pessoas.length) {
      sincronizando = false;
      return { total: 0, concluir: Promise.resolve() };
    }
    const concluir = darATodos(pessoas, autor).catch((err: unknown) => {
      logger.error({ err }, 'Falha ao sincronizar o cargo de entrada');
    });
    return { total: pessoas.length, concluir };
  }

  return { receber, sincronizar };
}

export type CargoDeEntrada = ReturnType<typeof criarCargoDeEntrada>;

const pessoaDe = (m: GuildMember): Pessoa => ({ id: m.id, nome: m.displayName });

/** Discord events. With rules screening on, the role waits until the person accepts the rules. */
export function criarEventosDeEntrada(servico: CargoDeEntrada, guildId: string, cargoId: string) {
  const ignorar = (m: GuildMember) => m.user.bot || m.guild.id !== guildId || m.pending;
  return {
    async aoEntrar(membro: GuildMember) {
      if (!ignorar(membro)) await servico.receber(pessoaDe(membro));
    },
    async aoAtualizar(antigo: GuildMember | PartialGuildMember, novo: GuildMember) {
      if (ignorar(novo) || novo.roles.cache.has(cargoId)) return;
      // Someone the bot did not have in memory: it cannot know whether they were just let in.
      const acabouDePassar = antigo.partial || antigo.pending;
      if (acabouDePassar) await servico.receber(pessoaDe(novo));
    },
  };
}

const autorDe = (i: ChatInputCommandInteraction): Autor => ({
  id: i.user.id,
  nome: i.user.displayName,
  origem: 'discord',
});

export const criarComandoMembros = (servico: CargoDeEntrada): Comando => ({
  dados: new SlashCommandBuilder()
    .setName('membros')
    .setDescription('Cargos dos membros')
    // Only hides the command from the menu. The real check is the level of the action.
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) =>
      s.setName('sincronizar').setDescription('Dá o cargo Membro a quem ainda não tem'),
    )
    .toJSON(),
  acoes: {
    sincronizar: {
      nivel: 'organizacao',
      async executar(i) {
        await i.deferReply({ flags: MessageFlags.Ephemeral });
        const { total } = await servico.sincronizar(autorDe(i));
        await i.editReply(
          total
            ? `Dando o cargo Membro a ${total} pessoa(s). Aviso em #logs-do-bot quando terminar.`
            : 'Todo mundo já tem o cargo Membro.',
        );
      },
    },
  },
});
