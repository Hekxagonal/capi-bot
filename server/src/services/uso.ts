import type { Configuracoes, Membro, PaginaUso, ResumoUso } from '@cbb/shared';
import { and, count, desc, eq, gte, inArray, lt, max, ne, sql, sum } from 'drizzle-orm';
import { diaLocal, inicioDoDia } from '../datas';
import type { Banco } from '../db';
import { bloqueios, limitesAtingidos, usos } from '../db/schema';
import type { Auditoria, Autor } from './auditoria';
import { ErroDeUso } from './erro';

const POR_PAGINA = 50;
/** Owner of what the bot spends on its own. It is not a person, and what it does is no question. */
export const USUARIO_CAPI = 'capi';
const respondidas = and(inArray(usos.status, ['ok', 'recusada']), ne(usos.usuarioId, USUARIO_CAPI));

export interface FiltroUso {
  pagina: number;
  de?: Date;
  ate?: Date;
  usuarioId?: string;
}

export function criarUso(
  db: Banco,
  auditoria: Auditoria,
  configuracoes: () => Configuracoes,
  agora = () => new Date(),
) {
  const entre = (de: Date, ate?: Date) =>
    and(gte(usos.criadoEm, de), ate ? lt(usos.criadoEm, ate) : undefined);

  function totais(de: Date, ate?: Date) {
    const t = db
      .select({
        custo: sum(usos.custoUsd).mapWith(Number),
        entrada: sum(usos.entrada).mapWith(Number),
        lido: sum(usos.cacheLido).mapWith(Number),
        escrito: sum(usos.cacheEscrito).mapWith(Number),
      })
      .from(usos)
      .where(entre(de, ate))
      .get();
    const prompt = (t?.entrada ?? 0) + (t?.lido ?? 0) + (t?.escrito ?? 0);
    return { custo: t?.custo ?? 0, taxaCache: prompt ? (t?.lido ?? 0) / prompt : 0 };
  }

  const perguntas = (de: Date, ate?: Date) =>
    db
      .select({ n: count() })
      .from(usos)
      .where(and(entre(de, ate), respondidas))
      .get()?.n ?? 0;

  const limites = (de: Date, ate?: Date) =>
    db
      .select({ n: count() })
      .from(limitesAtingidos)
      .where(
        and(
          gte(limitesAtingidos.criadoEm, de),
          ate ? lt(limitesAtingidos.criadoEm, ate) : undefined,
        ),
      )
      .get()?.n ?? 0;

  return {
    resumo(): ResumoUso {
      const dia = (diasAtras: number) => inicioDoDia(agora(), diasAtras);
      const trinta = totais(dia(29));
      return {
        custoHoje: totais(dia(0)).custo,
        custo7Dias: totais(dia(6)).custo,
        custo30Dias: trinta.custo,
        tetoDiarioUsd: configuracoes().tetoDiarioUsd,
        taxaCache: trinta.taxaCache,
        limitesAtingidos30Dias: limites(dia(29)),
        perguntasPorDia: Array.from({ length: 30 }, (_, i) => ({
          dia: diaLocal(dia(29 - i)),
          perguntas: perguntas(dia(29 - i), dia(28 - i)),
        })),
      };
    },

    resumoDeOntem() {
      const [de, ate] = [inicioDoDia(agora(), 1), inicioDoDia(agora())];
      return {
        dia: diaLocal(de),
        perguntas: perguntas(de, ate),
        custo: totais(de, ate).custo,
        limites: limites(de, ate),
      };
    },

    listar({ pagina, de, ate, usuarioId }: FiltroUso): PaginaUso {
      const filtro = and(
        de ? gte(usos.criadoEm, de) : undefined,
        ate ? lt(usos.criadoEm, ate) : undefined,
        usuarioId ? eq(usos.usuarioId, usuarioId) : undefined,
      );
      return {
        total: db.select({ n: count() }).from(usos).where(filtro).get()?.n ?? 0,
        porPagina: POR_PAGINA,
        itens: db
          .select()
          .from(usos)
          .where(filtro)
          .orderBy(desc(usos.id))
          .limit(POR_PAGINA)
          .offset((pagina - 1) * POR_PAGINA)
          .all()
          .map((u) => ({ ...u, criadoEm: u.criadoEm.toISOString() })),
      };
    },

    membros(): Membro[] {
      const bloqueados = new Map(
        db
          .select()
          .from(bloqueios)
          .all()
          .map((b) => [b.usuarioId, b]),
      );
      return db
        .select({
          usuarioId: usos.usuarioId,
          // With max() in the query, SQLite takes this column from the newest row.
          nome: usos.usuarioNome,
          ultima: max(usos.criadoEm),
          perguntas: sql`sum(${usos.status} in ('ok', 'recusada'))`.mapWith(Number),
          custoUsd: sum(usos.custoUsd).mapWith(Number),
        })
        .from(usos)
        .where(ne(usos.usuarioId, USUARIO_CAPI))
        .groupBy(usos.usuarioId)
        .all()
        .map(({ ultima, ...membro }) => {
          const b = bloqueados.get(membro.usuarioId);
          return {
            ...membro,
            ultimaPergunta: (ultima ?? new Date(0)).toISOString(),
            bloqueio: b
              ? { motivo: b.motivo, autorNome: b.autorNome, criadoEm: b.criadoEm.toISOString() }
              : null,
          };
        });
    },

    bloquear(usuarioId: string, motivo: string, autor: Autor) {
      const conhecido = db
        .select({ nome: usos.usuarioNome })
        .from(usos)
        .where(eq(usos.usuarioId, usuarioId))
        .orderBy(desc(usos.id))
        .get();
      if (!conhecido) throw new ErroDeUso('Essa pessoa nunca usou o bot.');
      db.insert(bloqueios)
        .values({ usuarioId, motivo, autorNome: autor.nome, criadoEm: agora() })
        .onConflictDoUpdate({ target: bloqueios.usuarioId, set: { motivo, autorNome: autor.nome } })
        .run();
      auditoria.registrar(autor, {
        acao: 'Bloqueou membro',
        alvo: `${conhecido.nome} (${usuarioId})`,
        depois: { motivo },
      });
    },

    desbloquear(usuarioId: string, autor: Autor) {
      const bloqueio = db
        .delete(bloqueios)
        .where(eq(bloqueios.usuarioId, usuarioId))
        .returning()
        .get();
      if (!bloqueio) return;
      auditoria.registrar(autor, {
        acao: 'Desbloqueou membro',
        alvo: usuarioId,
        antes: { motivo: bloqueio.motivo },
      });
    },
  };
}

export type ServicoUso = ReturnType<typeof criarUso>;
