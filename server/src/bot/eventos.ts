import { CANAIS_EVENTO, eventoSchema, type CanalEvento } from '@cbb/shared';
import { MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction } from 'discord.js';
import { z } from 'zod';
import { lerDataHora } from '../datas';
import type { Autor } from '../services/auditoria';
import { ErroDeUso } from '../services/erro';
import type { ServicoEventos } from '../services/eventos';
import type { Comando } from './comandos';
import { aviso, SEM_MENCOES } from './mensagens';

const autorDe = (i: ChatInputCommandInteraction): Autor => ({
  id: i.user.id,
  nome: i.user.displayName,
  origem: 'discord',
});

const segundos = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

export const criarComandoEvento = (eventos: ServicoEventos): Comando => ({
  dados: new SlashCommandBuilder()
    .setName('evento')
    .setDescription('Eventos da comunidade')
    .addSubcommand((s) => s.setName('listar').setDescription('Mostra os próximos eventos'))
    .addSubcommand((s) =>
      s
        .setName('criar')
        .setDescription('Cria um evento (só Organização)')
        .addStringOption((o) =>
          o.setName('titulo').setDescription('Título').setRequired(true).setMaxLength(100),
        )
        .addStringOption((o) =>
          o.setName('descricao').setDescription('Descrição').setRequired(true).setMaxLength(1000),
        )
        .addStringOption((o) =>
          o.setName('data').setDescription('Data, como 25/12/2026').setRequired(true),
        )
        .addStringOption((o) =>
          o.setName('hora').setDescription('Hora de Brasília, como 19:30').setRequired(true),
        )
        .addIntegerOption((o) =>
          o
            .setName('duracao')
            .setDescription('Duração em minutos')
            .setRequired(true)
            .setMinValue(15)
            .setMaxValue(720),
        )
        .addStringOption((o) =>
          o
            .setName('canal')
            .setDescription('Onde vai acontecer')
            .setRequired(true)
            .addChoices(Object.entries(CANAIS_EVENTO).map(([value, name]) => ({ name, value }))),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('cancelar')
        .setDescription('Cancela um evento (só Organização)')
        .addIntegerOption((o) =>
          o.setName('evento').setDescription('Qual evento').setRequired(true).setAutocomplete(true),
        ),
    )
    .toJSON(),
  acoes: {
    listar: {
      nivel: 'membro',
      async executar(i) {
        const linhas = eventos
          .proximos()
          .slice(0, 10)
          .map(
            (e) =>
              `**${e.titulo}**\n<t:${segundos(e.inicio)}:F> (<t:${segundos(e.inicio)}:R>), ${CANAIS_EVENTO[e.canal]}`,
          );
        const texto = linhas.join('\n\n') || 'Nenhum evento marcado por enquanto.';
        await i.reply({ ...aviso(texto), flags: MessageFlags.Ephemeral });
      },
    },
    criar: {
      nivel: 'organizacao',
      async executar(i) {
        const inicio = lerDataHora(
          i.options.getString('data', true).trim(),
          i.options.getString('hora', true).trim(),
        );
        if (!inicio)
          throw new ErroDeUso('Data ou hora inválida. Use o formato 25/12/2026 e 19:30.');
        const dados = eventoSchema.safeParse({
          titulo: i.options.getString('titulo', true),
          descricao: i.options.getString('descricao', true),
          inicio: inicio.toISOString(),
          duracaoMinutos: i.options.getInteger('duracao', true),
          canal: i.options.getString('canal', true) as CanalEvento,
        });
        if (!dados.success) throw new ErroDeUso(z.prettifyError(dados.error));
        await i.deferReply({ flags: MessageFlags.Ephemeral });
        const evento = await eventos.criar(dados.data, autorDe(i));
        await i.editReply({
          content: `Evento **${evento.titulo}** criado e anunciado na agenda.`,
          allowedMentions: SEM_MENCOES,
        });
      },
    },
    cancelar: {
      nivel: 'organizacao',
      async executar(i) {
        await i.deferReply({ flags: MessageFlags.Ephemeral });
        await eventos.cancelar(i.options.getInteger('evento', true), autorDe(i));
        await i.editReply('Evento cancelado.');
      },
      async autocompletar(i) {
        const busca = i.options.getFocused().toLowerCase();
        const opcoes = eventos.proximos().filter((e) => e.titulo.toLowerCase().includes(busca));
        await i.respond(opcoes.slice(0, 25).map((e) => ({ name: e.titulo, value: e.id })));
      },
    },
  },
});
