import { Events } from 'discord.js';
import cron from 'node-cron';
import { criarServidorWeb } from './api/servidor';
import { montarAplicacao } from './app';
import { textoDoResumoDiario } from './bot/administracao';
import { criarBoasVindas } from './bot/boas-vindas';
import { criarCliente, protegerServidor } from './bot/cliente';
import { criarTratadorDeInteracoes, registrarComandos } from './bot/comandos';
import { criarPonteDiscord } from './bot/discord';
import { carregarArquivoEnv, lerAmbiente, segredosDe } from './config';
import { FUSO } from './datas';
import { abrirBanco } from './db';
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
    <T>(nome: string, tratar: (evento: T) => Promise<unknown>) =>
    (evento: T) => {
      tratar(evento).catch((err: unknown) => logger.error({ err }, `Falha em ${nome}`));
    };

  protegerServidor(cliente, env.DISCORD_GUILD_ID, logger);
  cliente.on(Events.Error, (err) => logger.error({ err }, 'Erro no cliente do Discord'));
  cliente.on(Events.MessageCreate, seguro('perguntas', app.perguntas.aoReceberMensagem));
  cliente.on(
    Events.InteractionCreate,
    seguro(
      'comandos',
      criarTratadorDeInteracoes({
        comandos: app.comandos,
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
  cliente.once(
    Events.ClientReady,
    seguro('início', async (pronto) => {
      logger.info({ bot: pronto.user.tag }, 'Conectado ao Discord');
      await registrarComandos(pronto, env.DISCORD_GUILD_ID, app.comandos);
      cron.schedule('* * * * *', () => app.eventos.enviarLembretes(), { noOverlap: true });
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
