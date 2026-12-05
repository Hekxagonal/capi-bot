import {
  DURACOES_SUSPENSAO,
  FLAGS_REGEX,
  RETENCAO_DIAS,
  type AbaOcorrencias,
  type AcaoFiltro,
  type AcaoOcorrencia,
  type AcaoRegistrada,
  type ContagemUsuario,
  type DadosFiltro,
  type Filtro,
  type PaginaOcorrencias,
  type ResultadoTeste,
  type ResumoModeracao,
} from '@cbb/shared';
import { and, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { Banco } from '../db';
import { contagemOcorrencias, filtros, ocorrencias } from '../db/schema';
import type { Logger } from '../logger';
import type { Auditoria, Autor } from './auditoria';
import { ErroDeUso } from './erro';

const POR_PAGINA = 50;
const DIA_MS = 86_400_000;

/** Discord actions used by moderation. Errors that the person can fix come as ErroDeUso. */
export interface ModeracaoDiscord {
  apagarMensagem: (canalId: string, mensagemId: string) => Promise<void>;
  suspender: (usuarioId: string, ms: number, motivo: string) => Promise<void>;
  banir: (usuarioId: string, motivo: string) => Promise<void>;
}

export interface MensagemRecebida {
  usuarioId: string;
  usuarioNome: string;
  canalId: string;
  canalNome: string;
  mensagemId: string;
  conteudo: string;
  /** Organização or Moderação, as far as the roles in the cache say. */
  equipe: boolean;
}

/** What the bot can do with the message being checked. */
export interface AcoesNaMensagem {
  apagar: () => Promise<void>;
  avisarAutor: (texto: string) => Promise<void>;
}

type LinhaFiltro = typeof filtros.$inferSelect;

interface Compilado {
  filtro: LinhaFiltro;
  bate: (texto: string, normalizado: string) => boolean;
  mascarar: (texto: string) => string;
}

/** Lower case and no accents, so "Promoção" matches "promocao". */
export const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A whole term: "pix" does not match "pixel". */
const regexDoTermo = (termo: string, flags = 'u') =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escapar(termo)}(?![\\p{L}\\p{N}])`, flags);

const ocultar = (trecho: string) => `${trecho.slice(0, 10)}…[oculto]`;

function compilar(filtro: LinhaFiltro): Compilado {
  if (filtro.tipo === 'regex') {
    const teste = new RegExp(filtro.padrao, FLAGS_REGEX);
    return {
      filtro,
      bate: (texto) => teste.test(texto),
      mascarar: (texto) => texto.replace(new RegExp(filtro.padrao, `g${FLAGS_REGEX}`), ocultar),
    };
  }
  const termos = [...new Set(filtro.termos.map(normalizar))].map((t) => regexDoTermo(t));
  return {
    filtro,
    bate: (_, normalizado) =>
      termos.filter((t) => t.test(normalizado)).length >= filtro.minimoTermos,
    mascarar: (texto) =>
      filtro.termos.reduce((t, termo) => t.replace(regexDoTermo(termo, 'giu'), ocultar), texto),
  };
}

const paraFiltro = (f: LinhaFiltro): Filtro => ({ ...f, criadoEm: f.criadoEm.toISOString() });

interface Dependencias {
  db: Banco;
  auditoria: Auditoria;
  discord: ModeracaoDiscord;
  /** Used before suspending or banning: the team is never punished from the dashboard. */
  ehEquipe: (usuarioId: string) => Promise<boolean>;
  guildId: string;
  avisar: (texto: string) => void;
  logger: Logger;
  agora?: () => Date;
}

export function criarModeracao(deps: Dependencias) {
  const { db, auditoria, discord, ehEquipe, guildId, avisar, logger } = deps;
  const agora = deps.agora ?? (() => new Date());

  let ativos: Compilado[] = [];
  function recompilar() {
    ativos = db
      .select()
      .from(filtros)
      .where(eq(filtros.ativo, true))
      .all()
      .flatMap((f) => {
        try {
          return [compilar(f)];
        } catch (err) {
          // Only possible with a row edited outside the dashboard, which validates the regex.
          logger.error({ err, filtro: f.id }, 'Filtro com expressão inválida');
          return [];
        }
      });
  }
  recompilar();

  function analisar(texto: string, equipe: boolean) {
    const normalizado = normalizar(texto);
    const pegos = ativos.filter(
      (c) => !(equipe && c.filtro.ignorarEquipe) && c.bate(texto, normalizado),
    );
    if (!pegos.length) return null;
    const acao: AcaoFiltro = pegos.some((c) => c.filtro.acao === 'remover') ? 'remover' : 'revisar';
    return { pegos, acao };
  }

  const link = (canalId: string, mensagemId: string) =>
    `https://discord.com/channels/${guildId}/${canalId}/${mensagemId}`;

  const expiraEm = (origem: 'automatica' | 'revisao', de: Date) =>
    new Date(de.getTime() + RETENCAO_DIAS[origem] * DIA_MS);

  function contar(usuarioId: string, nome: string, origem: 'automatica' | 'revisao') {
    const removida = origem === 'automatica' ? 1 : 0;
    const quando = agora();
    db.insert(contagemOcorrencias)
      .values({
        usuarioId,
        nome,
        total: 1,
        removidas: removida,
        revisoes: 1 - removida,
        ultimaEm: quando,
      })
      .onConflictDoUpdate({
        target: contagemOcorrencias.usuarioId,
        set: {
          nome,
          total: sql`${contagemOcorrencias.total} + 1`,
          removidas: sql`${contagemOcorrencias.removidas} + ${removida}`,
          revisoes: sql`${contagemOcorrencias.revisoes} + ${1 - removida}`,
          ultimaEm: quando,
        },
      })
      .run();
  }

  /** Checks a new or edited message. Returns what happened to it. */
  async function verificar(
    m: MensagemRecebida,
    acoes: AcoesNaMensagem,
  ): Promise<'removida' | 'revisao' | null> {
    const resultado = analisar(m.conteudo, m.equipe);
    if (!resultado) return null;
    const { pegos } = resultado;

    let apagada = false;
    if (resultado.acao === 'remover') {
      try {
        await acoes.apagar();
        apagada = true;
      } catch (err) {
        logger.error({ err, mensagem: m.mensagemId }, 'Falha ao apagar mensagem filtrada');
      }
    }
    const origem = apagada ? 'automatica' : 'revisao';
    const nomes = pegos.map((c) => c.filtro.nome);
    const conteudo = pegos
      .filter((c) => c.filtro.sensivel)
      .reduce((texto, c) => c.mascarar(texto), m.conteudo);
    const quando = agora();

    // An edited message that was already caught updates the same occurrence.
    const anterior = db
      .select()
      .from(ocorrencias)
      .where(eq(ocorrencias.mensagemId, m.mensagemId))
      .orderBy(desc(ocorrencias.id))
      .get();
    if (anterior) {
      db.update(ocorrencias)
        .set({
          conteudo,
          filtros: nomes,
          ...(apagada && {
            origem,
            pendente: false,
            mensagemApagada: true,
            expiraEm: expiraEm(origem, anterior.criadoEm),
          }),
        })
        .where(eq(ocorrencias.id, anterior.id))
        .run();
    } else {
      db.insert(ocorrencias)
        .values({
          criadoEm: quando,
          expiraEm: expiraEm(origem, quando),
          usuarioId: m.usuarioId,
          usuarioNome: m.usuarioNome,
          canalId: m.canalId,
          canalNome: m.canalNome,
          mensagemId: m.mensagemId,
          conteudo,
          filtros: nomes,
          origem,
          pendente: !apagada,
          mensagemApagada: apagada,
          acoes: [],
        })
        .run();
      contar(m.usuarioId, m.usuarioNome, origem);
    }

    const falhou = resultado.acao === 'remover' && !apagada ? ' (não consegui apagar)' : '';
    avisar(
      `🛡️ Mensagem de **${m.usuarioNome}** em <#${m.canalId}> ${apagada ? 'removida' : 'enviada para revisão'}${falhou}. Filtros: ${nomes.join(', ')}`,
    );
    const texto = apagada && pegos.find((c) => c.filtro.mensagemAoAutor)?.filtro.mensagemAoAutor;
    // Closed DMs are common and not a problem.
    if (texto) await acoes.avisarAutor(texto).catch(() => {});
    return apagada ? 'removida' : 'revisao';
  }

  const ondeAba: Record<AbaOcorrencias, ReturnType<typeof and>> = {
    revisao: and(eq(ocorrencias.origem, 'revisao'), eq(ocorrencias.pendente, true)),
    removidas: eq(ocorrencias.origem, 'automatica'),
    resolvidas: and(eq(ocorrencias.origem, 'revisao'), eq(ocorrencias.pendente, false)),
  };

  function buscar(id: number) {
    const o = db.select().from(ocorrencias).where(eq(ocorrencias.id, id)).get();
    if (!o) throw new ErroDeUso('Essa ocorrência não existe mais.');
    return o;
  }

  return {
    verificar,

    listarFiltros: (): Filtro[] =>
      db.select().from(filtros).orderBy(filtros.nome).all().map(paraFiltro),

    salvarFiltro({ id, ...dados }: DadosFiltro, autor: Autor): Filtro {
      const antes = id ? db.select().from(filtros).where(eq(filtros.id, id)).get() : undefined;
      if (id && !antes) throw new ErroDeUso('Esse filtro não existe mais.');
      const salvo = antes
        ? db.update(filtros).set(dados).where(eq(filtros.id, antes.id)).returning().get()
        : db
            .insert(filtros)
            .values({ ...dados, criadoEm: agora() })
            .returning()
            .get();
      recompilar();
      auditoria.registrar(autor, {
        acao: antes ? 'Alterou filtro de moderação' : 'Criou filtro de moderação',
        alvo: salvo.nome,
        antes: antes && { ...antes, criadoEm: undefined },
        depois: dados,
      });
      return paraFiltro(salvo);
    },

    excluirFiltro(id: number, autor: Autor) {
      const filtro = db.delete(filtros).where(eq(filtros.id, id)).returning().get();
      if (!filtro) throw new ErroDeUso('Esse filtro não existe mais.');
      recompilar();
      auditoria.registrar(autor, {
        acao: 'Excluiu filtro de moderação',
        alvo: filtro.nome,
        antes: { ...filtro, criadoEm: undefined },
      });
    },

    /** Dry run against the active filters, as for a member outside the team. */
    testar(texto: string): ResultadoTeste {
      const r = analisar(texto, false);
      return {
        acao: r?.acao ?? null,
        filtros: (r?.pegos ?? []).map(({ filtro: { id, nome, acao } }) => ({ id, nome, acao })),
      };
    },

    listar(filtro: { aba: AbaOcorrencias; pagina: number; usuarioId?: string }): PaginaOcorrencias {
      const onde = and(
        ondeAba[filtro.aba],
        filtro.usuarioId ? eq(ocorrencias.usuarioId, filtro.usuarioId) : undefined,
      );
      const linhas = db
        .select()
        .from(ocorrencias)
        .where(onde)
        .orderBy(desc(ocorrencias.id))
        .limit(POR_PAGINA)
        .offset((filtro.pagina - 1) * POR_PAGINA)
        .all();
      const ids = [...new Set(linhas.map((o) => o.usuarioId))];
      const totais = new Map(
        ids.length
          ? db
              .select({ id: contagemOcorrencias.usuarioId, total: contagemOcorrencias.total })
              .from(contagemOcorrencias)
              .where(inArray(contagemOcorrencias.usuarioId, ids))
              .all()
              .map((c) => [c.id, c.total])
          : [],
      );
      return {
        total: db.select({ n: count() }).from(ocorrencias).where(onde).get()?.n ?? 0,
        porPagina: POR_PAGINA,
        itens: linhas.map(({ mensagemId, ...o }) => ({
          ...o,
          criadoEm: o.criadoEm.toISOString(),
          expiraEm: o.expiraEm.toISOString(),
          link: link(o.canalId, mensagemId),
          totalDoUsuario: totais.get(o.usuarioId) ?? 0,
        })),
      };
    },

    contagens: (): ContagemUsuario[] =>
      db
        .select()
        .from(contagemOcorrencias)
        .orderBy(desc(contagemOcorrencias.total))
        .all()
        .map((c) => ({ ...c, ultimaEm: c.ultimaEm.toISOString() })),

    resumo: (): ResumoModeracao => ({
      pendentes: db.select({ n: count() }).from(ocorrencias).where(ondeAba.revisao).get()?.n ?? 0,
    }),

    async agir(id: number, pedido: AcaoOcorrencia, autor: Autor) {
      const o = buscar(id);
      let detalhe: string | undefined;
      switch (pedido.acao) {
        case 'ignorar':
          if (!o.pendente) throw new ErroDeUso('Essa ocorrência já foi resolvida.');
          break;
        case 'apagar':
          if (o.mensagemApagada) throw new ErroDeUso('Essa mensagem já foi apagada.');
          await discord.apagarMensagem(o.canalId, o.mensagemId);
          break;
        case 'suspender':
        case 'banir': {
          if (await ehEquipe(o.usuarioId)) {
            throw new ErroDeUso(
              'Não dá para suspender ou banir alguém da Organização ou da Moderação pelo painel.',
            );
          }
          if (pedido.acao === 'suspender') {
            const duracao =
              DURACOES_SUSPENSAO[pedido.duracaoMinutos as keyof typeof DURACOES_SUSPENSAO];
            await discord.suspender(o.usuarioId, pedido.duracaoMinutos * 60_000, pedido.motivo);
            detalhe = `${duracao}: ${pedido.motivo}`;
          } else {
            await discord.banir(o.usuarioId, pedido.motivo);
            detalhe = pedido.motivo;
          }
          break;
        }
      }
      const registro: AcaoRegistrada = {
        acao: pedido.acao,
        autorNome: autor.nome,
        em: agora().toISOString(),
        ...(detalhe && { detalhe }),
      };
      db.update(ocorrencias)
        .set({
          pendente: false,
          acoes: [...o.acoes, registro],
          ...(pedido.acao === 'apagar' && { mensagemApagada: true }),
        })
        .where(eq(ocorrencias.id, o.id))
        .run();
      const nomes = {
        ignorar: 'Ignorou ocorrência',
        apagar: 'Apagou mensagem filtrada',
        suspender: 'Suspendeu membro',
        banir: 'Baniu membro',
      };
      auditoria.registrar(autor, {
        acao: nomes[pedido.acao],
        alvo: `${o.usuarioNome} (${o.usuarioId})`,
        depois: { ocorrencia: o.id, filtros: o.filtros, ...(detalhe && { detalhe }) },
      });
    },

    /** Retention: 30 days for automatic removals, 60 for reviews. The counts stay. */
    limpar() {
      const apagadas = db
        .delete(ocorrencias)
        .where(lt(ocorrencias.expiraEm, agora()))
        .returning({ id: ocorrencias.id })
        .all().length;
      if (apagadas) logger.info({ apagadas }, 'Ocorrências antigas apagadas');
      return apagadas;
    },
  };
}

export type ServicoModeracao = ReturnType<typeof criarModeracao>;
