import { existsSync, readFileSync } from 'node:fs';
import { criarAutorizador } from './auth/autorizar';
import { criarComandosDeAdministracao } from './bot/administracao';
import type { Comando } from './bot/comandos';
import { criarComandoEvento } from './bot/eventos';
import {
  criarCargoDeEntrada,
  criarComandoMembros,
  criarTravaDeCargos,
  type MembrosDiscord,
} from './bot/membros';
import { criarComandoNivel, criarComponenteNivel, criarNivel } from './bot/nivel';
import { criarPerguntas } from './bot/perguntas';
import { criarAnthropic, criarClaude } from './claude/cliente';
import { configuracoesPadrao, type Ambiente } from './config';
import type { Banco } from './db';
import { criarLimites } from './limits/limites';
import type { Logger } from './logger';
import { caminhoServidor } from './paths';
import { criarAgentes } from './services/agentes';
import { criarAuditoria } from './services/auditoria';
import { criarBlog } from './services/blog';
import { criarConfiguracoes } from './services/configuracoes';
import { criarConteudo } from './services/conteudo';
import { criarEventos, type AgendaDiscord } from './services/eventos';
import { criarModeracao, type ModeracaoDiscord } from './services/moderacao';
import { criarRegistroDeNiveis } from './services/niveis';
import { criarPresets } from './services/presets';
import { criarPrevias } from './services/previas';
import { criarSprites } from './services/sprites';
import { criarUso } from './services/uso';

interface Ponte {
  buscarCargos: (usuarioId: string) => Promise<string[] | null>;
  avisar: (texto: string) => void;
  agenda: AgendaDiscord;
  moderacao: ModeracaoDiscord;
  membros: MembrosDiscord;
}

/** Wires everything together. The bot and the dashboard share these same services. */
export function montarAplicacao(env: Ambiente, db: Banco, logger: Logger, ponte: Ponte) {
  const { avisar, agenda, buscarCargos } = ponte;
  const autorizador = criarAutorizador({
    buscarCargos,
    cargos: { organizacao: env.CARGO_ORGANIZACAO_ID, moderacao: env.CARGO_MODERACAO_ID },
    logger,
    avisar,
  });
  const auditoria = criarAuditoria(db, avisar);
  const agentes = criarAgentes(db, auditoria);
  const configuracoes = criarConfiguracoes(db, auditoria, configuracoesPadrao(env));
  const conteudo = criarConteudo(db, auditoria);
  const presets = criarPresets(db, auditoria);
  const blog = criarBlog({ db, auditoria, urlBase: env.PUBLIC_URL });
  const sprites = criarSprites({ db, auditoria });
  const spritePadrao = caminhoServidor('assets/sprite-padrao.png');
  const previas = criarPrevias({
    sprites,
    spritePadrao: existsSync(spritePadrao) ? readFileSync(spritePadrao) : null,
  });
  const uso = criarUso(db, auditoria, configuracoes.obter);
  const eventos = criarEventos({ db, agenda, auditoria, logger });
  const moderacao = criarModeracao({
    db,
    auditoria,
    discord: ponte.moderacao,
    ehEquipe: (id) => autorizador.temNivel(id, 'moderacao'),
    guildId: env.DISCORD_GUILD_ID,
    avisar,
    logger,
  });
  const trava = criarTravaDeCargos({ lerCargo: ponte.membros.lerCargo, avisar });
  const cargoDeEntrada = criarCargoDeEntrada({
    cargoId: env.CARGO_MEMBRO_ID,
    discord: ponte.membros,
    trava,
    auditoria,
    logger,
  });
  const niveis = criarRegistroDeNiveis(db);
  const nivel = criarNivel({
    cargos: {
      iniciante: env.CARGO_INICIANTE_ID,
      intermediario: env.CARGO_INTERMEDIARIO_ID,
      avancado: env.CARGO_AVANCADO_ID,
    },
    discord: ponte.membros,
    trava,
    registro: niveis,
    logger,
  });
  const limites = criarLimites({
    db,
    modelo: env.CLAUDE_MODEL,
    configuracoes: configuracoes.obter,
    avisar,
  });
  const perguntas = criarPerguntas({
    autorizador,
    limites,
    claude: criarClaude({
      anthropic: criarAnthropic(env.ANTHROPIC_API_KEY),
      modelo: env.CLAUDE_MODEL,
      configuracoes: configuracoes.obter,
      conteudo: conteudo.paraPrompt,
    }),
    canalId: env.CANAL_PERGUNTAS_ID,
    guildId: env.DISCORD_GUILD_ID,
    avisar,
    logger,
  });
  const comandos: Comando[] = [
    perguntas.comando,
    criarComandoEvento(eventos),
    ...criarComandosDeAdministracao(uso, configuracoes.obter),
    criarComandoMembros(cargoDeEntrada),
    criarComandoNivel(),
  ];
  const componentes = [criarComponenteNivel(nivel)];
  return {
    autorizador,
    auditoria,
    agentes,
    configuracoes,
    conteudo,
    presets,
    blog,
    sprites,
    previas,
    uso,
    eventos,
    moderacao,
    cargoDeEntrada,
    nivel,
    niveis,
    perguntas,
    comandos,
    componentes,
  };
}

export type Aplicacao = ReturnType<typeof montarAplicacao>;
