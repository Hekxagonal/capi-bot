import { criarAutorizador } from './auth/autorizar';
import { criarComandosDeAdministracao } from './bot/administracao';
import type { Comando } from './bot/comandos';
import { criarComandoEvento } from './bot/eventos';
import { criarCargoDeExpert } from './bot/expert';
import {
  criarCargoDeEntrada,
  criarComandoMembros,
  criarTravaDeCargos,
  type MembrosDiscord,
} from './bot/membros';
import { criarComandoNivel, criarComponenteNivel, criarNivel } from './bot/nivel';
import { criarPerguntas } from './bot/perguntas';
import { criarAnthropic, criarClaude } from './claude/cliente';
import { criarResumo } from './claude/resumo';
import { configuracoesPadrao, type Ambiente } from './config';
import type { Banco } from './db';
import { criarLimites } from './limits/limites';
import type { Logger } from './logger';
import { criarFerramentas } from './claude/ferramentas';
import { criarAcervo } from './services/acervo';
import { criarAgentes } from './services/agentes';
import { criarAtualizacoes, type Atualizacao } from './services/atualizacoes';
import { criarAuditoria } from './services/auditoria';
import { criarBlog } from './services/blog';
import { criarConfiguracoes } from './services/configuracoes';
import { criarConteudo } from './services/conteudo';
import { criarContribuicoes } from './services/contribuicoes';
import { criarDocumentacao } from './services/documentacao';
import { criarEnvios } from './services/envios';
import { criarEventos, type AgendaDiscord } from './services/eventos';
import { criarModeracao, type ModeracaoDiscord } from './services/moderacao';
import { criarRegistroDeNiveis } from './services/niveis';
import { criarNovidades } from './services/novidades';
import { criarPresets } from './services/presets';
import { criarPrevias } from './services/previas';
import { criarSelos } from './services/selos';
import { criarPrompts } from './services/prompts';
import { criarSprites } from './services/sprites';
import { criarUso } from './services/uso';

interface Ponte {
  buscarCargos: (usuarioId: string) => Promise<string[] | null>;
  avisar: (texto: string) => void;
  agenda: AgendaDiscord;
  moderacao: ModeracaoDiscord;
  membros: MembrosDiscord;
  publicarAtualizacao: (atualizacao: Atualizacao) => Promise<void>;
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
  const envios = criarEnvios(agentes);
  const configuracoes = criarConfiguracoes(db, auditoria, configuracoesPadrao(env));
  const conteudo = criarConteudo(db, auditoria);
  const presets = criarPresets(db, auditoria);
  const blog = criarBlog({ db, auditoria, urlBase: env.PUBLIC_URL });
  const prompts = criarPrompts({ db, auditoria });
  const sprites = criarSprites({ db, auditoria });
  const site = env.SITE_URL ?? env.PUBLIC_URL;
  const selos = criarSelos({
    db,
    auditoria,
    sprites,
    site,
  });
  const contribuicoes = criarContribuicoes({ db, logger });
  const previas = criarPrevias(sprites);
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
  const cargoDeExpert = criarCargoDeExpert({
    cargoId: env.CARGO_EXPERT_ID,
    discord: ponte.membros,
    trava,
    auditoria,
    avisar,
    selos: selos.listar,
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
  const anthropic = criarAnthropic(env.ANTHROPIC_API_KEY);
  const documentacao = criarDocumentacao();
  const novidades = criarNovidades();
  const atualizacoes = criarAtualizacoes({
    db,
    auditoria,
    ativo: Boolean(env.CANAL_ATUALIZACOES_ID),
    novidades,
    documentacao,
    resumir: criarResumo({
      anthropic,
      modelo: env.CLAUDE_MODEL,
      registrar: limites.registrarDoBot,
    }),
    temOrcamento: limites.temOrcamento,
    publicar: ponte.publicarAtualizacao,
    avisar,
    logger,
  });
  const perguntas = criarPerguntas({
    autorizador,
    limites,
    claude: criarClaude({
      anthropic,
      modelo: env.CLAUDE_MODEL,
      configuracoes: configuracoes.obter,
      conteudo: conteudo.paraPrompt,
      ferramentas: criarFerramentas({
        acervo: criarAcervo({ db, site }),
        selos,
        documentacao,
        novidades,
        site,
        logger,
      }),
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
    atualizacoes,
    auditoria,
    agentes,
    envios,
    configuracoes,
    conteudo,
    presets,
    blog,
    prompts,
    sprites,
    previas,
    selos,
    contribuicoes,
    uso,
    eventos,
    moderacao,
    cargoDeEntrada,
    cargoDeExpert,
    nivel,
    niveis,
    perguntas,
    comandos,
    componentes,
  };
}

export type Aplicacao = ReturnType<typeof montarAplicacao>;
