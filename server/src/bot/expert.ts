import type { CargoDoSelo, DadosSelo, Selo } from '@cbb/shared';
import type { Logger } from '../logger';
import type { Auditoria, Autor } from '../services/auditoria';
import { ErroDeUso } from '../services/erro';
import type { MembrosDiscord, TravaDeCargos } from './membros';

const MOTIVO_NO_DISCORD = 'Selo de expert, cargo dado pela Capi';
const MOTIVO_AO_TIRAR = 'Sem selo de expert, cargo tirado pela Capi';

/** The Discord user name in an expert seal. Null when there is none, or only an invite. */
function usuarioDe(selo: DadosSelo | null): string | null {
  if (selo?.tipo !== 'expert' || !selo.discord || selo.discord.includes('/')) return null;
  return selo.discord.toLowerCase();
}

interface Dependencias {
  cargoId: string;
  discord: MembrosDiscord;
  trava: TravaDeCargos;
  auditoria: Auditoria;
  avisar: (texto: string) => void;
  /** Every seal, to know whether a person still has one. */
  selos: () => DadosSelo[];
  logger: Logger;
}

/** Gives the expert role to who has an expert seal. A problem here never undoes the seal. */
export function criarCargoDeExpert(deps: Dependencias) {
  const { cargoId, discord, trava, auditoria, avisar, selos, logger } = deps;

  async function dar(usuario: string, autor: Autor): Promise<CargoDoSelo> {
    const pessoa = await discord.procurar(usuario);
    if (!pessoa) return 'fora';
    // A role would let them skip the rules screening.
    if (pessoa.pendente) return 'pendente';
    if (pessoa.cargos.includes(cargoId)) return 'dado';
    if (await trava.conferir(cargoId)) return 'falha';
    try {
      if (!(await discord.darCargo(pessoa.id, cargoId, MOTIVO_NO_DISCORD))) return 'fora';
    } catch (err) {
      trava.avisarRecusa(err);
      return 'falha';
    }
    auditoria.registrar(autor, {
      acao: 'Deu o cargo de expert',
      alvo: pessoa.nome,
      depois: { usuarioId: pessoa.id, discord: usuario },
    });
    return 'dado';
  }

  async function tirar(usuario: string, autor: Autor) {
    const pessoa = await discord.procurar(usuario);
    if (!pessoa?.cargos.includes(cargoId)) return;
    if (!(await discord.tirarCargo(pessoa.id, cargoId, MOTIVO_AO_TIRAR))) return;
    auditoria.registrar(autor, {
      acao: 'Tirou o cargo de expert',
      alvo: pessoa.nome,
      antes: { usuarioId: pessoa.id, discord: usuario },
    });
  }

  return {
    /**
     * Runs after a seal is saved or deleted, also when nothing changed in it: saving again is how
     * someone who already had a seal gets the role. Null when the seal is not of an expert.
     */
    async aoMudar(antes: Selo | null, depois: Selo | null, autor: Autor) {
      const anterior = usuarioDe(antes);
      const atual = usuarioDe(depois);
      if (anterior && anterior !== atual && !selos().some((s) => usuarioDe(s) === anterior)) {
        try {
          await tirar(anterior, autor);
        } catch (err) {
          logger.error({ err }, 'Falha ao tirar o cargo de expert');
          const motivo = err instanceof ErroDeUso ? err.message : 'o Discord não respondeu.';
          avisar(`⚠️ Não tirei o cargo de expert de @${anterior}: ${motivo} Tire à mão.`);
        }
      }
      if (depois?.tipo !== 'expert') return null;
      if (!atual) return 'sem_usuario' satisfies CargoDoSelo;
      try {
        return await dar(atual, autor);
      } catch (err) {
        logger.error({ err }, 'Falha ao dar o cargo de expert');
        avisar(`⚠️ Não dei o cargo de expert a @${atual}: o Discord não respondeu.`);
        return 'falha' satisfies CargoDoSelo;
      }
    },
  };
}

export type CargoDeExpert = ReturnType<typeof criarCargoDeExpert>;
