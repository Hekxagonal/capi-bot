import type { Configuracoes } from '@cbb/shared';
import { and, count, desc, eq, gte, inArray, sum } from 'drizzle-orm';
import type { Consumo } from '../claude/custo';
import { inicioDoDia } from '../datas';
import type { Banco } from '../db';
import { bloqueios, limitesAtingidos, usos } from '../db/schema';
import { USUARIO_CAPI } from '../services/uso';

type Tipo = (typeof limitesAtingidos.$inferSelect)['tipo'];
export type Reserva = { ok: true; usoId: number } | { ok: false; tipo: Tipo; mensagem: string };

interface Dependencias {
  db: Banco;
  modelo: string;
  configuracoes: () => Configuracoes;
  avisar: (texto: string) => void;
  agora?: () => Date;
}

export function criarLimites({
  db,
  modelo,
  configuracoes,
  avisar,
  agora = () => new Date(),
}: Dependencias) {
  // Questions that were running when the process stopped must not count as answered.
  db.update(usos).set({ status: 'erro' }).where(eq(usos.status, 'em_andamento')).run();

  const gastoDeHoje = () =>
    Number(
      db
        .select({ total: sum(usos.custoUsd) })
        .from(usos)
        .where(gte(usos.criadoEm, inicioDoDia(agora())))
        .get()?.total ?? 0,
    );

  function verificar(usuarioId: string, isento: boolean): { tipo: Tipo; mensagem: string } | null {
    const { tetoDiarioUsd, intervaloSegundos, perguntasPorDia } = configuracoes();

    if (db.select().from(bloqueios).where(eq(bloqueios.usuarioId, usuarioId)).get()) {
      return {
        tipo: 'bloqueado',
        mensagem:
          'Seu acesso ao bot está suspenso. Para entender o motivo, fale com a Organização.',
      };
    }
    if (gastoDeHoje() >= tetoDiarioUsd) {
      return {
        tipo: 'teto',
        mensagem:
          'Por hoje já respondi tudo o que cabia no orçamento da comunidade. Volto amanhã! Enquanto isso, pergunte em #ajuda. 💛',
      };
    }
    if (isento) return null;

    const ultima = db
      .select({ criadoEm: usos.criadoEm })
      .from(usos)
      .where(eq(usos.usuarioId, usuarioId))
      .orderBy(desc(usos.criadoEm))
      .limit(1)
      .get();
    const espera = ultima
      ? Math.ceil((ultima.criadoEm.getTime() - agora().getTime()) / 1000 + intervaloSegundos)
      : 0;
    if (espera > 0) {
      return { tipo: 'intervalo', mensagem: `Calma! Espere ${espera} s para perguntar de novo.` };
    }

    const hoje = db
      .select({ n: count() })
      .from(usos)
      .where(
        and(
          eq(usos.usuarioId, usuarioId),
          gte(usos.criadoEm, inicioDoDia(agora())),
          inArray(usos.status, ['ok', 'recusada', 'em_andamento']),
        ),
      )
      .get();
    if ((hoje?.n ?? 0) >= perguntasPorDia) {
      return {
        tipo: 'diario',
        mensagem: `Você já fez ${perguntasPorDia} perguntas hoje. Amanhã tem mais! Enquanto isso, pergunte em #ajuda.`,
      };
    }
    return null;
  }

  function registrarLimite(usuarioId: string, tipo: Tipo) {
    const tetoHoje = and(
      eq(limitesAtingidos.tipo, 'teto'),
      gte(limitesAtingidos.criadoEm, inicioDoDia(agora())),
    );
    const primeiroTeto =
      tipo === 'teto' && !db.select().from(limitesAtingidos).where(tetoHoje).limit(1).get();
    db.insert(limitesAtingidos).values({ usuarioId, tipo, criadoEm: agora() }).run();
    if (primeiroTeto) {
      avisar(
        `🛑 Teto diário atingido: US$ ${gastoDeHoje().toFixed(4)}. O bot volta a responder amanhã.`,
      );
    }
  }

  return {
    gastoDeHoje,

    temOrcamento: () => gastoDeHoje() < configuracoes().tetoDiarioUsd,

    /** What the bot spends on its own also counts for the daily budget. */
    registrarDoBot(consumo: Consumo) {
      db.insert(usos)
        .values({
          ...consumo,
          criadoEm: agora(),
          usuarioId: USUARIO_CAPI,
          usuarioNome: 'Capi (novidades)',
          modelo,
          status: 'ok',
        })
        .run();
    },

    /**
     * Checks every limit and records the question in the same synchronous step,
     * so simultaneous questions cannot slip past the limits.
     */
    reservar(usuario: { id: string; nome: string }, isento: boolean): Reserva {
      const barrado = verificar(usuario.id, isento);
      if (barrado) {
        registrarLimite(usuario.id, barrado.tipo);
        return { ok: false, ...barrado };
      }
      const { lastInsertRowid } = db
        .insert(usos)
        .values({
          criadoEm: agora(),
          usuarioId: usuario.id,
          usuarioNome: usuario.nome,
          modelo,
          status: 'em_andamento',
        })
        .run();
      return { ok: true, usoId: Number(lastInsertRowid) };
    },

    concluir(usoId: number, consumo: Consumo, recusada: boolean) {
      const status = recusada ? 'recusada' : 'ok';
      db.update(usos)
        .set({ ...consumo, status })
        .where(eq(usos.id, usoId))
        .run();
    },

    /**
     * Does not touch a question that was already paid for and recorded. The cost is of what was
     * spent before the failure: it counts for the daily budget.
     */
    falhar(usoId: number, consumo?: Consumo) {
      db.update(usos)
        .set({ ...consumo, status: 'erro' })
        .where(and(eq(usos.id, usoId), eq(usos.status, 'em_andamento')))
        .run();
    },
  };
}

export type Limites = ReturnType<typeof criarLimites>;
