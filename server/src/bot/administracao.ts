import type { Configuracoes } from '@cbb/shared';
import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { ServicoUso } from '../services/uso';
import type { Comando } from './comandos';
import { aviso } from './mensagens';

const dolar = (valor: number) => `US$ ${valor.toFixed(4).replace('.', ',')}`;

// Only hides the command from the menu. The real check is the level declared in each action.
const restrito = (nome: string, descricao: string) =>
  new SlashCommandBuilder()
    .setName(nome)
    .setDescription(descricao)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .toJSON();

export const criarComandosDeAdministracao = (
  uso: ServicoUso,
  configuracoes: () => Configuracoes,
): Comando[] => [
  {
    dados: restrito('custos', 'Mostra quanto o bot gastou'),
    acoes: {
      '': {
        nivel: 'organizacao',
        async executar(i) {
          const r = uso.resumo();
          const falta = Math.max(0, r.tetoDiarioUsd - r.custoHoje);
          const texto = [
            `**Hoje:** ${dolar(r.custoHoje)}`,
            `**Últimos 7 dias:** ${dolar(r.custo7Dias)}`,
            `**Últimos 30 dias:** ${dolar(r.custo30Dias)}`,
            `**Falta para o teto de hoje:** ${dolar(falta)} de ${dolar(r.tetoDiarioUsd)}`,
          ].join('\n');
          await i.reply({ ...aviso(texto), flags: MessageFlags.Ephemeral });
        },
      },
    },
  },
  {
    dados: restrito('limites', 'Mostra os limites atuais do bot'),
    acoes: {
      '': {
        nivel: 'organizacao',
        async executar(i) {
          const c = configuracoes();
          const texto = [
            `**Perguntas por pessoa por dia:** ${c.perguntasPorDia}`,
            `**Intervalo entre perguntas:** ${c.intervaloSegundos} s`,
            `**Teto diário:** ${dolar(c.tetoDiarioUsd)}`,
            `**Tamanho máximo da resposta:** ${c.maxTokens} tokens`,
            `**Histórico:** ${c.tamanhoHistorico} mensagens`,
            `**Teto do prompt:** ${c.tetoTokensPrompt} tokens`,
          ].join('\n');
          await i.reply({ ...aviso(texto), flags: MessageFlags.Ephemeral });
        },
      },
    },
  },
];

export function textoDoResumoDiario(uso: ServicoUso) {
  const r = uso.resumoDeOntem();
  const dia = r.dia.split('-').reverse().join('/');
  return [
    `📊 **Resumo de ${dia}**`,
    `Perguntas respondidas: ${r.perguntas}`,
    `Custo: ${dolar(r.custo)}`,
    `Limites atingidos: ${r.limites}`,
  ].join('\n');
}
