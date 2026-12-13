import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { ChannelType, Client, Events, GatewayIntentBits } from 'discord.js';
import { eq } from 'drizzle-orm';
import { carregarArquivoEnv, lerAmbienteBasico, segredosDe } from './config';
import { abrirBanco } from './db';
import { mensagensFixas } from './db/schema';
import { criarMascara } from './logger';
import { caminhoServidor } from './paths';
import { criarAuditoria } from './services/auditoria';
import { lerEstrutura } from './setup/estrutura';
import { aplicar, passosParaAplicar, planejar, type Passo } from './setup/plano';
import { criarServidorDiscord } from './setup/servidor-discord';

const SIMBOLOS = { criar: '+', atualizar: '~', manter: '=' };

const IDS_DO_ENV = {
  CARGO_ORGANIZACAO_ID: 'Organização',
  CARGO_MODERACAO_ID: 'Moderação',
  CARGO_MEMBRO_ID: 'Membro',
  CANAL_PERGUNTAS_ID: 'pergunte-ao-bot',
  CANAL_BOAS_VINDAS_ID: 'boas-vindas',
  CANAL_AGENDA_ID: 'agenda',
  CANAL_LOGS_ID: 'logs-do-bot',
  CANAL_PALCO_ID: 'Palco',
  CANAL_SALA_DE_CODIGO_ID: 'Sala de código',
};

function mostrarPlano(passos: Passo[], atualizar: boolean) {
  console.log('\nPlano (+ criar, ~ diferente, = já existe):');
  for (const p of passos) {
    const detalhe = p.diferencas.length ? ` (${p.diferencas.join('; ')})` : '';
    console.log(`  ${SIMBOLOS[p.situacao]} ${p.titulo}${detalhe}`);
  }
  if (!atualizar && passos.some((p) => p.situacao === 'atualizar')) {
    console.log('\nItens com ~ ficam como estão. Para corrigi-los, use --atualizar.');
  }
}

async function confirmar(nome: string) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const resposta = await terminal.question(`\nPara aplicar, digite o nome do servidor (${nome}): `);
  terminal.close();
  return resposta.trim() === nome;
}

async function principal() {
  const { values: opcoes } = parseArgs({
    options: {
      aplicar: { type: 'boolean', default: false },
      atualizar: { type: 'boolean', default: false },
    },
  });
  const estrutura = lerEstrutura(readFileSync(caminhoServidor('structure/servidor.yaml'), 'utf8'));
  carregarArquivoEnv();
  const env = lerAmbienteBasico(process.env);
  const mascarar = criarMascara(segredosDe(env));
  const db = abrirBanco(env.DATABASE_PATH);

  const cliente = new Client({ intents: [GatewayIntentBits.Guilds] });
  try {
    const pronto = new Promise((resolve) => cliente.once(Events.ClientReady, resolve));
    await cliente.login(env.DISCORD_TOKEN);
    await pronto;
    const guild = await cliente.guilds.fetch(env.DISCORD_GUILD_ID);
    const servidor = criarServidorDiscord(guild, estrutura.mensagens_fixas, {
      obter: (canal) =>
        db.select().from(mensagensFixas).where(eq(mensagensFixas.canal, canal)).get()?.mensagemId,
      salvar: (canal, mensagemId) =>
        db
          .insert(mensagensFixas)
          .values({ canal, mensagemId })
          .onConflictDoUpdate({ target: mensagensFixas.canal, set: { mensagemId } })
          .run(),
    });

    const estado = await servidor.lerEstado();
    const passos = planejar(estrutura, estado);
    mostrarPlano(passos, opcoes.atualizar);
    if (estado.cargosAcimaDoBot.length) {
      console.warn(
        `\nATENÇÃO: o cargo do bot precisa ficar acima de todos. Hoje estão acima dele: ${estado.cargosAcimaDoBot.join(', ')}.` +
          '\nArraste o cargo do bot para o topo em Configurações do servidor > Cargos.',
      );
    }

    const pendentes = passosParaAplicar(passos, opcoes.atualizar);
    if (!opcoes.aplicar) {
      console.log(`\nSimulação: nada foi alterado. ${pendentes.length} item(ns) para aplicar.`);
      if (pendentes.length) console.log('Para aplicar: npm run setup-servidor "--" --aplicar');
    } else if (!pendentes.length) {
      console.log('\nNada para aplicar.');
    } else if (!(await confirmar(estado.nome))) {
      console.log('O nome não confere. Nada foi alterado.');
    } else {
      const auditoria = criarAuditoria(db, () => {});
      const feitos: string[] = [];
      const falhas: string[] = [];
      await aplicar(pendentes, servidor, (passo, erro) => {
        if (erro) {
          const motivo = mascarar(erro instanceof Error ? erro.message : String(erro));
          falhas.push(passo.titulo);
          console.error(`  ✗ ${passo.titulo}: ${motivo}`);
          if (passo.tipo === 'comunidade') {
            console.error(
              '    Ative em Configurações do servidor > Ativar Comunidade e rode o script de novo.',
            );
          }
          if (passo.tipo === 'ordem-cargos') {
            console.error(
              `    Em Configurações do servidor > Cargos, deixe o cargo do bot no topo e, abaixo dele: ${passo.nomes.join(', ')}.`,
            );
          }
          return;
        }
        feitos.push(passo.titulo);
        console.log(`  ✓ ${passo.titulo}`);
        auditoria.registrar(
          { id: 'script', nome: 'script de configuração', origem: 'script' },
          {
            acao: passo.situacao === 'criar' ? 'Criou' : 'Atualizou',
            alvo: passo.titulo,
            depois: passo.diferencas.length ? passo.diferencas : null,
          },
        );
      });

      const logs = guild.channels.cache.find(
        (c) => c.name === IDS_DO_ENV.CANAL_LOGS_ID && c.type === ChannelType.GuildText,
      );
      if (logs?.isTextBased()) {
        const resumo = `🛠️ Script de configuração: ${feitos.length} item(ns) aplicados, ${falhas.length} falha(s).\n${feitos.join(', ')}`;
        await logs.send({ content: resumo.slice(0, 2000), allowedMentions: { parse: [] } });
      }
      console.log(`\n${feitos.length} aplicados, ${falhas.length} falhas.`);
      if (falhas.length) process.exitCode = 1;
    }

    console.log('\nIDs para o .env:');
    for (const [variavel, nome] of Object.entries(IDS_DO_ENV)) {
      const lista = variavel.startsWith('CARGO') ? guild.roles.cache : guild.channels.cache;
      const tipoErrado = (item: object) =>
        'type' in item && item.type === ChannelType.GuildCategory;
      const id = [...lista.values()].find((i) => i.name === nome && !tipoErrado(i))?.id;
      console.log(`${variavel}=${id ?? ''}`);
    }
  } finally {
    await cliente.destroy();
  }
}

principal().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
