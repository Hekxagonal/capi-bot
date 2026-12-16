import {
  ApplicationCommandOptionType,
  ChannelType,
  Collection,
  type GuildMember,
} from 'discord.js';
import { pino } from 'pino';
import { expect, it, vi } from 'vitest';
import { montarAplicacao } from '../src/app';
import { NIVEIS } from '../src/auth/autorizar';
import { textoDoResumoDiario } from '../src/bot/administracao';
import { criarBoasVindas } from '../src/bot/boas-vindas';
import { abrirBanco } from '../src/db';
import { usos } from '../src/db/schema';
import { inicioDoDia } from '../src/datas';
import { ambienteDeTeste } from './ambiente';

const db = abrirBanco(':memory:');
const app = montarAplicacao(ambienteDeTeste(), db, pino({ enabled: false }), {
  buscarCargos: async () => null,
  avisar: () => {},
  agenda: {} as never,
  moderacao: {} as never,
  membros: {} as never,
  publicarAtualizacao: async () => {},
});

it('todo comando registrado no Discord declara o nível de acesso', () => {
  expect(app.comandos.map((c) => c.dados.name)).toEqual([
    'pergunta',
    'evento',
    'custos',
    'limites',
    'membros',
    'nivel',
  ]);
  for (const { dados, acoes } of app.comandos) {
    const subcomandos = (dados.options ?? [])
      .filter((o) => o.type === ApplicationCommandOptionType.Subcommand)
      .map((o) => o.name);
    expect(Object.keys(acoes).sort()).toEqual(subcomandos.length ? subcomandos.sort() : ['']);
    for (const acao of Object.values(acoes)) expect(NIVEIS).toContain(acao.nivel);
  }
});

it('resume os custos por período e o dia anterior', () => {
  const gasto = (dias: number, custoUsd: number) => ({
    criadoEm: new Date(inicioDoDia(new Date(), dias).getTime() + 1),
    usuarioId: '1',
    usuarioNome: 'Ana',
    modelo: 'x',
    status: 'ok' as const,
    entrada: 25,
    cacheLido: 75,
    custoUsd,
  });
  db.insert(usos)
    .values([gasto(0, 1), gasto(1, 2), gasto(10, 4), gasto(40, 8)])
    .run();
  const r = app.uso.resumo();
  expect(r).toMatchObject({ custoHoje: 1, custo7Dias: 3, custo30Dias: 7, taxaCache: 0.75 });
  expect(r.perguntasPorDia).toHaveLength(30);
  expect(r.perguntasPorDia.at(-1)?.perguntas).toBe(1);
  expect(textoDoResumoDiario(app.uso)).toMatch(/respondidas: 1\nCusto: US\$ 2,0000/);
  expect(app.uso.membros()).toMatchObject([{ nome: 'Ana', perguntas: 4, custoUsd: 15 }]);
});

it('dá boas-vindas com texto fixo, o nome da pessoa e sem marcar ninguém', async () => {
  const send = vi.fn(async () => {});
  const channels = new Collection([
    ['canal', { id: 'canal', name: 'boas-vindas', type: ChannelType.GuildText, send }],
    ['9', { id: '9', name: 'regras' }],
  ]);
  const receber = criarBoasVindas({
    guildId: 'g',
    canalId: 'canal',
    texto: () => 'Oi, {nome}! Veja #regras',
  });
  const membro = (bot: boolean) =>
    ({
      user: { bot },
      displayName: '@everyone',
      guild: { id: 'g', channels: { cache: channels } },
    }) as unknown as GuildMember;
  await receber(membro(true));
  expect(send).not.toHaveBeenCalled();
  await receber(membro(false));
  expect(send).toHaveBeenCalledWith({
    content: 'Oi, @everyone! Veja <#9>',
    components: [expect.objectContaining({ components: [expect.anything()] })],
    allowedMentions: { parse: [], repliedUser: false },
  });
});
