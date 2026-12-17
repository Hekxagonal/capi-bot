import { eq, notInArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Banco } from '../db';
import { contribuicoes, selos } from '../db/schema';
import type { Logger } from '../logger';
import type { Buscar } from './fontes';

const PRAZO_MS = 8_000;
/** Without a token, GitHub takes 60 requests an hour. */
const VALIDADE_MS = 6 * 60 * 60_000;
const POR_PAGINA = 100;
/** GitHub links only the first 500 e-mails of a repository to accounts. */
const MAXIMO_PAGINAS = 5;

const paginaSchema = z.array(z.object({ login: z.string(), contributions: z.number() }));

/** No more requests for now: insisting only makes GitHub block for longer. */
class LimiteDoGithub extends Error {}

interface Dependencias {
  db: Banco;
  logger: Pick<Logger, 'warn'>;
  buscar?: Buscar;
  agora?: () => Date;
}

/** Keeps the commits of the projects with a seal, so that no page waits for GitHub. */
export function criarContribuicoes({
  db,
  logger,
  buscar = fetch,
  agora = () => new Date(),
}: Dependencias) {
  async function ler(repositorio: string) {
    const commits: Record<string, number> = {};
    for (let pagina = 1; pagina <= MAXIMO_PAGINAS; pagina++) {
      // A project that changed its name is found through a redirect.
      const resposta = await buscar(
        `https://api.github.com/repos/${repositorio}/contributors?per_page=${POR_PAGINA}&page=${pagina}`,
        {
          headers: { accept: 'application/vnd.github+json' },
          signal: AbortSignal.timeout(PRAZO_MS),
        },
      );
      // 204: no commits yet. 404: deleted or private, and then its numbers leave the pages.
      if (resposta.status === 204 || resposta.status === 404) return {};
      if (!resposta.ok) {
        const semLimite =
          resposta.status === 429 || resposta.headers.get('x-ratelimit-remaining') === '0';
        throw new (semLimite ? LimiteDoGithub : Error)(`O GitHub respondeu ${resposta.status}`);
      }
      const pessoas = paginaSchema.parse(await resposta.json());
      for (const { login, contributions } of pessoas) commits[login.toLowerCase()] = contributions;
      if (pessoas.length < POR_PAGINA) break;
    }
    return commits;
  }

  return {
    /** Runs with no caller to catch the error. What fails keeps the last numbers. */
    async atualizar() {
      const projetos = db
        .select({ github: selos.github })
        .from(selos)
        .where(eq(selos.tipo, 'projeto'))
        .all()
        .map(({ github }) => github.toLowerCase())
        // The seal of a project can have only the owner, and then there is no repository to read.
        .filter((github) => github.includes('/'));
      const repositorios = [...new Set(projetos)];
      db.delete(contribuicoes).where(notInArray(contribuicoes.repositorio, repositorios)).run();

      const lidos = new Map(
        db
          .select({ repositorio: contribuicoes.repositorio, lidoEm: contribuicoes.lidoEm })
          .from(contribuicoes)
          .all()
          .map((c) => [c.repositorio, c.lidoEm.getTime()]),
      );
      for (const repositorio of repositorios) {
        const lidoEm = agora();
        if (lidoEm.getTime() - (lidos.get(repositorio) ?? 0) < VALIDADE_MS) continue;
        try {
          const commits = await ler(repositorio);
          db.insert(contribuicoes)
            .values({ repositorio, lidoEm, commits })
            .onConflictDoUpdate({ target: contribuicoes.repositorio, set: { lidoEm, commits } })
            .run();
        } catch (err) {
          logger.warn({ err, repositorio }, 'Falha ao ler os commits no GitHub');
          if (err instanceof LimiteDoGithub) return;
        }
      }
    },
  };
}

export type Contribuicoes = ReturnType<typeof criarContribuicoes>;
