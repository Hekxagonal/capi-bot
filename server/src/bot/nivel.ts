import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  DiscordAPIError,
  MessageFlags,
  RESTJSONErrorCodes,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type ChatInputCommandInteraction,
  type Client,
  type MessageComponentInteraction,
} from 'discord.js';
import { NIVEIS_DE_PROGRAMACAO, type NivelDeProgramacao } from '@cbb/shared';
import type { Logger } from '../logger';
import type { RegistroDeNiveis } from '../services/niveis';
import { ErroDeUso } from '../services/erro';
import type { Comando, Componente } from './comandos';
import type { MembrosDiscord, Pessoa, TravaDeCargos } from './membros';
import { SEM_MENCOES } from './mensagens';

/** Each answer is worth its position: from 0 to 3 points. */
export const PERGUNTAS = [
  {
    texto: 'Há quanto tempo você programa?',
    respostas: ['Ainda não programo', 'Menos de 1 ano', 'De 1 a 3 anos', 'Mais de 3 anos'],
  },
  {
    texto: 'Já colocou um projeto no ar?',
    respostas: [
      'Ainda não',
      'Um projeto pessoal',
      'Um projeto que outras pessoas usam',
      'Um sistema em produção no trabalho',
    ],
  },
  {
    texto: 'Como você usa o Claude hoje?',
    respostas: ['Só no chat', 'No Claude Code', 'Pela API ou pelo SDK', 'Com MCP ou agentes'],
  },
  {
    texto: 'Aparece um erro com stack trace. O que você faz?',
    respostas: [
      'Peço ajuda',
      'Procuro a mensagem na internet',
      'Leio e acho a linha do problema',
      'Depuro e corrijo sozinho',
    ],
  },
] as const;

export function nivelPorPontos(pontos: number): NivelDeProgramacao {
  if (pontos <= 4) return 'iniciante';
  if (pontos <= 8) return 'intermediario';
  return 'avancado';
}

/** One entry per question; empty while it has no answer. */
export type Respostas = (number | undefined)[];

const PREFIXO = 'nivel';
const ID_ABRIR = `${PREFIXO}:abrir`;
const ID_CONFIRMAR = `${PREFIXO}:confirmar`;
const idPergunta = (n: number) => `${PREFIXO}:p${n}`;

const MOTIVO_NO_DISCORD = 'Nível escolhido no questionário da Capi';
const FALHA =
  'Não consegui mudar o seu cargo agora. A equipe já foi avisada; tente de novo mais tarde.';

const TEXTO_DO_QUESTIONARIO = [
  '**Qual é o seu nível em programação?**',
  'Responda as 4 perguntas e clique em **Confirmar**. Não é uma prova: o nível é o que você declara, e dá para refazer quando quiser com `/nivel`.',
  '',
  ...PERGUNTAS.map((p, n) => `${n + 1}. ${p.texto}`),
].join('\n');

const TEXTO_FIXO = [
  '**Qual é o seu nível em programação?**',
  'Responda 4 perguntas rápidas e receba o cargo Iniciante, Intermediário ou Avançado. Só você vê as perguntas, e dá para refazer quando quiser com `/nivel`.',
].join('\n');

export const botaoDoNivel = () =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(ID_ABRIR)
      .setLabel('Descobrir meu nível')
      .setStyle(ButtonStyle.Primary),
  );

export function montarQuestionario(respostas: Respostas) {
  const completo = PERGUNTAS.every((_, n) => respostas[n] !== undefined);
  const perguntas = PERGUNTAS.map((pergunta, n) =>
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(idPergunta(n))
        .setPlaceholder(`${n + 1}. ${pergunta.texto}`)
        .addOptions(
          pergunta.respostas.map((label, pontos) => ({
            label,
            value: String(pontos),
            default: respostas[n] === pontos,
          })),
        ),
    ),
  );
  const confirmar = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(ID_CONFIRMAR)
      .setLabel('Confirmar')
      .setStyle(ButtonStyle.Success)
      .setDisabled(!completo),
  );
  return {
    content: TEXTO_DO_QUESTIONARIO,
    components: [...perguntas, confirmar],
    allowedMentions: SEM_MENCOES,
  };
}

interface ComponenteLido {
  custom_id?: string;
  options?: { value: string; default?: boolean }[];
  components?: ComponenteLido[];
}

const pontoValido = (valor: number) => Number.isInteger(valor) && valor >= 0 && valor <= 3;

/**
 * The answers live in the message itself, as the options already chosen. Nothing is kept in
 * memory, so a questionnaire opened before a restart still works.
 */
export function respostasDaMensagem(componentes: readonly unknown[]): Respostas {
  const respostas: Respostas = [];
  const linhas = componentes as ComponenteLido[];
  for (const componente of linhas.flatMap((linha) => linha.components ?? [])) {
    const n = PERGUNTAS.findIndex((_, i) => componente.custom_id === idPergunta(i));
    const escolhida = Number(componente.options?.find((o) => o.default)?.value);
    if (n >= 0 && pontoValido(escolhida)) respostas[n] = escolhida;
  }
  return respostas;
}

interface Dependencias {
  cargos: Record<NivelDeProgramacao, string>;
  discord: MembrosDiscord;
  trava: TravaDeCargos;
  registro: Pick<RegistroDeNiveis, 'salvar'>;
  logger: Logger;
}

/** Gives one level role and takes away the other two. Nothing else is ever touched. */
export function criarNivel({ cargos, discord, trava, registro, logger }: Dependencias) {
  async function mudar(acao: () => Promise<boolean>) {
    let continua: boolean;
    try {
      continua = await acao();
    } catch (err) {
      trava.avisarRecusa(err);
      throw new ErroDeUso(FALHA);
    }
    if (!continua) throw new ErroDeUso('Você não está mais no servidor.');
  }

  async function definir(pessoa: Pessoa, respostas: Respostas, cargosAtuais: string[]) {
    const usuarioId = pessoa.id;
    const pontos = PERGUNTAS.map((_, n) => respostas[n]);
    if (pontos.some((p) => p === undefined || !pontoValido(p))) {
      throw new ErroDeUso('Responda as 4 perguntas antes de confirmar.');
    }
    const soma = pontos.reduce<number>((total, p) => total + (p ?? 0), 0);
    const nivel = nivelPorPontos(soma);
    const cargoId = cargos[nivel];
    if (await trava.conferir(cargoId)) throw new ErroDeUso(FALHA);
    if (!cargosAtuais.includes(cargoId)) {
      await mudar(() => discord.darCargo(usuarioId, cargoId, MOTIVO_NO_DISCORD));
    }
    for (const outro of Object.values(cargos)) {
      if (outro !== cargoId && cargosAtuais.includes(outro)) {
        await mudar(() => discord.tirarCargo(usuarioId, outro, MOTIVO_NO_DISCORD));
      }
    }
    registro.salvar({ usuarioId, nome: pessoa.nome, nivel, pontos: soma });
    logger.info({ usuarioId, nivel }, 'Nível de programação definido');
    return nivel;
  }

  return { definir };
}

export type Nivel = ReturnType<typeof criarNivel>;

function cargosDe(i: MessageComponentInteraction): string[] {
  const cargos = i.member?.roles;
  if (!cargos) return [];
  return Array.isArray(cargos) ? cargos : [...cargos.cache.keys()];
}

const abrir = (i: ChatInputCommandInteraction | MessageComponentInteraction) =>
  i.reply({ ...montarQuestionario([]), flags: MessageFlags.Ephemeral });

export const criarComandoNivel = (): Comando => ({
  dados: new SlashCommandBuilder()
    .setName('nivel')
    .setDescription('Responde 4 perguntas e escolhe o seu nível em programação')
    .toJSON(),
  acoes: { '': { nivel: 'membro', executar: abrir } },
});

export const criarComponenteNivel = (servico: Nivel): Componente => ({
  prefixo: PREFIXO,
  nivel: 'membro',
  async tratar(i) {
    if (i.customId === ID_ABRIR) return abrir(i);
    const respostas = respostasDaMensagem(i.message.components.map((c) => c.toJSON()));
    if (i.isStringSelectMenu()) {
      const n = PERGUNTAS.findIndex((_, indice) => i.customId === idPergunta(indice));
      const escolhida = Number(i.values[0]);
      if (n >= 0 && pontoValido(escolhida)) respostas[n] = escolhida;
      return i.update(montarQuestionario(respostas));
    }
    if (i.customId !== ID_CONFIRMAR) return;
    await i.deferUpdate();
    const nome = i.inCachedGuild() ? i.member.displayName : i.user.displayName;
    const nivel = await servico.definir({ id: i.user.id, nome }, respostas, cargosDe(i));
    return i.editReply({
      content: `Pronto! Agora você tem o cargo **${NIVEIS_DE_PROGRAMACAO[nivel]}**. Se mudar de ideia, refaça com \`/nivel\`.`,
      components: [],
      allowedMentions: SEM_MENCOES,
    });
  },
});

/** Keeps one pinned message with the button in the welcome channel, for whoever missed theirs. */
export async function garantirMensagemFixa(
  cliente: Client,
  canalId: string,
  guarda: { obter: () => string | undefined; salvar: (mensagemId: string) => void },
) {
  const canal = await cliente.channels.fetch(canalId);
  if (canal?.type !== ChannelType.GuildText) throw new Error('Canal de boas-vindas inválido');
  const salva = guarda.obter();
  if (salva) {
    try {
      await canal.messages.fetch(salva);
      return;
    } catch (err) {
      // Only a deleted message is published again: any other error could mean a duplicate.
      if (!(err instanceof DiscordAPIError) || err.code !== RESTJSONErrorCodes.UnknownMessage) {
        throw err;
      }
    }
  }
  const mensagem = await canal.send({
    content: TEXTO_FIXO,
    components: [botaoDoNivel()],
    allowedMentions: SEM_MENCOES,
  });
  guarda.salvar(mensagem.id);
  await mensagem.pin();
}

/** Whoever leaves the server stops counting in the level distribution. */
export const criarSaida =
  (registro: Pick<RegistroDeNiveis, 'remover'>, guildId: string) =>
  async (membro: { id: string; guild: { id: string } }) => {
    if (membro.guild.id === guildId) registro.remover(membro.id);
  };
