import type { Logger } from '../logger';

export const NIVEIS = ['membro', 'moderacao', 'organizacao'] as const;
export type Nivel = (typeof NIVEIS)[number];

const VALIDADE_CACHE_MS = 60_000;
const JANELA_RECUSAS_MS = 10 * 60_000;
const RECUSAS_PARA_AVISAR = 3;

interface Dependencias {
  /** Role IDs straight from the Discord API, or null when the person is not in the server. */
  buscarCargos: (usuarioId: string) => Promise<string[] | null>;
  cargos: { organizacao: string; moderacao: string };
  logger: Logger;
  avisar: (texto: string) => void;
  agora?: () => number;
}

/** The single gate for every permission in the bot and in the dashboard. Denies by default. */
export function criarAutorizador(deps: Dependencias) {
  const { buscarCargos, cargos, logger, avisar, agora = Date.now } = deps;
  const cache = new Map<string, { cargos: string[] | null; expira: number }>();
  const recusas = new Map<string, number[]>();

  async function cargosAtuais(usuarioId: string) {
    const guardado = cache.get(usuarioId);
    if (guardado && guardado.expira > agora()) return guardado.cargos;
    cache.delete(usuarioId);
    const expira = agora() + VALIDADE_CACHE_MS;
    const atuais = await buscarCargos(usuarioId);
    cache.set(usuarioId, { cargos: atuais, expira });
    return atuais;
  }

  /** Silent check, for rules that depend on the level but do not deny anything. */
  async function temNivel(usuarioId: string, nivel: Nivel): Promise<boolean> {
    try {
      const atuais = await cargosAtuais(usuarioId);
      if (!atuais) return false;
      const organizacao = atuais.includes(cargos.organizacao);
      switch (nivel) {
        case 'membro':
          return true;
        case 'moderacao':
          return organizacao || atuais.includes(cargos.moderacao);
        case 'organizacao':
          return organizacao;
        default:
          return false;
      }
    } catch (err) {
      logger.error({ err, usuarioId }, 'Falha ao conferir cargos: acesso negado');
      return false;
    }
  }

  function registrarRecusa(usuarioId: string, nivel: Nivel | undefined, acao: string) {
    logger.warn({ usuarioId, acao, nivel }, 'Permissão negada');
    const recentes = (recusas.get(usuarioId) ?? []).filter((t) => t > agora() - JANELA_RECUSAS_MS);
    recentes.push(agora());
    recusas.set(usuarioId, recentes);
    if (recentes.length === RECUSAS_PARA_AVISAR) {
      avisar(`⚠️ <@${usuarioId}> teve ${recentes.length} acessos negados em 10 minutos (${acao}).`);
    }
  }

  async function autorizar(usuarioId: string, nivel: Nivel | undefined, acao: string) {
    if (nivel && (await temNivel(usuarioId, nivel))) return true;
    registrarRecusa(usuarioId, nivel, acao);
    return false;
  }

  return { autorizar, temNivel };
}

export type Autorizador = ReturnType<typeof criarAutorizador>;
