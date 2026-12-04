import { Events } from 'discord.js';
import { criarCliente, protegerServidor } from './bot/cliente';
import { carregarArquivoEnv, lerAmbiente, segredosDe } from './config';
import { criarLogger } from './logger';

async function iniciar() {
  carregarArquivoEnv();
  const env = lerAmbiente(process.env);
  const logger = criarLogger(env.LOG_LEVEL, segredosDe(env));

  const cliente = criarCliente();
  cliente.on(Events.Error, (err) => logger.error({ err }, 'Erro no cliente do Discord'));
  cliente.once(Events.ClientReady, (c) => logger.info({ bot: c.user.tag }, 'Conectado ao Discord'));
  protegerServidor(cliente, env.DISCORD_GUILD_ID, logger);
  await cliente.login(env.DISCORD_TOKEN);
}

iniciar().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
