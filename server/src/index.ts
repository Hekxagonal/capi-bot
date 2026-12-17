import { Events } from 'discord.js';
import cron from 'node-cron';
import { criarServidorWeb } from './api/servidor';
import { montarAplicacao } from './app';
import { textoDoResumoDiario } from './bot/administracao';
import { criarBoasVindas } from './bot/boas-vindas';
import { criarCliente, protegerServidor } from './bot/cliente';
import { criarTratadorDeInteracoes, registrarComandos } from './bot/comandos';
import { criarPonteDiscord } from './bot/discord';
import { criarEventosDeEntrada } from './bot/membros';
import { criarSaida, garantirMensagemFixa } from './bot/nivel';
import { criarFiltroDeMensagens } from './bot/moderacao';
import { carregarArquivoEnv, lerAmbiente, segredosDe } from './config';
import { FUSO } from './datas';
import { abrirBanco } from './db';
import { mensagensFixasNoBanco } from './db/mensagens-fixas';
import { criarLogger, criarMascara } from './logger';

async function iniciar() {
  carregarArquivoEnv();
  const env = lerAmbiente(process.env);
  const segredos = segredosDe(env);
  const logger = criarLogger(env.LOG_LEVEL, segredos);
  const db = abrirBanco(env.DATABASE_PATH);

  const cliente = criarCliente();
  const ponte = criarPonteDiscord(cliente, env, logger, criarMascara(segredos));
  const app = montarAplicacao(env, db, logger, ponte);

  /** Event handlers have no caller to catch their errors, so each one is logged here. */
  const seguro =
    <A extends unknown[]>(nome: string, tratar: (...evento: A) => Promise<unknown>) =>
    (...evento: A) => {
      tratar(...evento).catch((err: unknown) => logger.error({ err }, `Falha em ${nome}`));
    };

  protegerServidor(cliente, env.DISCORD_GUILD_ID, logger);
  cliente.on(Events.Error, (err) => logger.error({ err }, 'Erro no cliente do Discord'));
  const filtro = criarFiltroDeMensagens({
    moderacao: app.moderacao,
    guildId: env.DISCORD_GUILD_ID,
    cargosEquipe: [env.CARGO_ORGANIZACAO_ID, env.CARGO_MODERACAO_ID],
  });
  cliente.on(
    Events.MessageCreate,
    seguro('mensagem', async (mensagem) => {
      // A removed message is not answered: it could be a leaked key or spam.
      if (await filtro.verificar(mensagem)) return;
      await app.perguntas.aoReceberMensagem(mensagem);
    }),
  );
  const aoEditar = seguro('mensagem editada', filtro.verificar);
  cliente.on(Events.MessageUpdate, (_, nova) => aoEditar(nova));
  cliente.on(
    Events.InteractionCreate,
    seguro(
      'comandos',
      criarTratadorDeInteracoes({
        comandos: app.comandos,
        componentes: app.componentes,
        autorizar: app.autorizador.autorizar,
        guildId: env.DISCORD_GUILD_ID,
        logger,
      }),
    ),
  );
  cliente.on(
    Events.GuildMemberAdd,
    seguro(
      'boas-vindas',
      criarBoasVindas({
        guildId: env.DISCORD_GUILD_ID,
        canalId: env.CANAL_BOAS_VINDAS_ID,
        texto: app.conteudo.boasVindas,
      }),
    ),
  );
  const entrada = criarEventosDeEntrada(
    app.cargoDeEntrada,
    env.DISCORD_GUILD_ID,
    env.CARGO_MEMBRO_ID,
  );
  cliente.on(Events.GuildMemberAdd, seguro('cargo de entrada', entrada.aoEntrar));
  cliente.on(Events.GuildMemberUpdate, seguro('cargo de entrada', entrada.aoAtualizar));
  cliente.on(
    Events.GuildMemberRemove,
    seguro('saída', criarSaida(app.niveis, env.DISCORD_GUILD_ID)),
  );
  cliente.once(
    Events.ClientReady,
    seguro('início', async (pronto) => {
      logger.info({ bot: pronto.user.tag }, 'Conectado ao Discord');
      await registrarComandos(pronto, env.DISCORD_GUILD_ID, app.comandos);
      const fixas = mensagensFixasNoBanco(db);
      // Apart from the rest: a problem with this message must not stop the reminders below.
      void garantirMensagemFixa(pronto, env.CANAL_BOAS_VINDAS_ID, {
        obter: () => fixas.obter('nivel'),
        salvar: (id) => fixas.salvar('nivel', id),
      }).catch((err: unknown) => logger.error({ err }, 'Falha na mensagem fixa do nível'));
      cron.schedule('* * * * *', () => app.eventos.enviarLembretes(), { noOverlap: true });
      cron.schedule('0 10 * * 1-5', () => app.atualizacoes.doClaude(), {
        timezone: FUSO,
        noOverlap: true,
      });
      // Reads only what is due, so running often just makes a new seal show up soon.
      const lerCommits = seguro('commits do GitHub', app.contribuicoes.atualizar);
      cron.schedule('*/10 * * * *', lerCommits);
      lerCommits();
      app.moderacao.limpar();
      cron.schedule('0 4 * * *', () => app.moderacao.limpar(), { timezone: FUSO });
      cron.schedule('30 4 * * *', () => app.agentes.limpar(), { timezone: FUSO });
      cron.schedule('0 9 * * *', () => ponte.avisar(textoDoResumoDiario(app.uso)), {
        timezone: FUSO,
      });
    }),
  );

  await cliente.login(env.DISCORD_TOKEN);

  const web = await criarServidorWeb(app, env, logger);
  await web.listen({ host: env.HOST, port: env.PORT });

  const encerrar = async () => {
    await web.close();
    await cliente.destroy();
    process.exit(0);
  };
  process.once('SIGINT', () => void encerrar());
  process.once('SIGTERM', () => void encerrar());
}

iniciar().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
