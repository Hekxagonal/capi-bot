import { createHash } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Candidata, Resumir } from '../claude/resumo';
import { diaLocal } from '../datas';
import type { Banco } from '../db';
import { atualizacoes } from '../db/schema';
import type { Logger } from '../logger';
import type { Auditoria, Autor } from './auditoria';
import type { Documentacao } from './documentacao';
import { ErroDeUso } from './erro';
import type { FonteDeNovidades, Novidades } from './novidades';

export interface Atualizacao {
  titulo: string;
  texto: string;
  rodape?: string;
}

const DIA = 86_400_000;
const SEGUNDA = 1;
const SEXTA = 5;
/** Kept with what was already seen, so that a restart does not forget the postponed digest. */
const ADIADO = 'resumo:adiado';
const MAXIMO_CANDIDATAS = 120;
/** Limit of Discord for the text of an embed. */
const MAXIMO_MENSAGEM = 4_096;
const MAXIMO_TEXTO = 700;
const MAXIMO_VERSAO = 2_500;

const NOMES: Record<FonteDeNovidades, string> = {
  geral: 'Changelog do Claude',
  claude_code: 'Claude Code',
  api: 'API e plataforma',
};

export const novidadeCapiSchema = z.object({
  titulo: z.string().trim().min(1).max(120),
  texto: z.string().trim().min(1).max(3_500),
});

interface Dependencias {
  db: Banco;
  auditoria: Auditoria;
  /** False while the channel is not set: then nothing is read, paid for or posted. */
  ativo: boolean;
  novidades: Pick<Novidades, 'recentes'>;
  documentacao: Pick<Documentacao, 'abrir'>;
  resumir: Resumir;
  /** False when the budget of the day is over. */
  temOrcamento: () => boolean;
  publicar: (atualizacao: Atualizacao) => Promise<void>;
  avisar: (texto: string) => void;
  logger: Pick<Logger, 'info' | 'warn' | 'error'>;
  agora?: () => Date;
}

interface Nova extends Candidata {
  chave: string;
  link: string;
}

const impressao = (texto: string) => createHash('sha256').update(texto).digest('hex').slice(0, 16);

/** Posts in the updates channel: a weekly digest of the news of Claude, and the news of the bot. */
export function criarAtualizacoes({
  db,
  auditoria,
  ativo,
  novidades,
  documentacao,
  resumir,
  temOrcamento,
  publicar,
  avisar,
  logger,
  agora = () => new Date(),
}: Dependencias) {
  /** 0 is Sunday, in the time zone of the community. */
  const diaDaSemana = () => new Date(diaLocal(agora())).getUTCDay();
  /** Monday of the week before, even when the digest is late: nothing falls between two weeks. */
  const inicioDoPeriodo = () =>
    new Date(Date.parse(diaLocal(agora())) - (diaDaSemana() - SEGUNDA + 7) * DIA)
      .toISOString()
      .slice(0, 10);

  function naoVistas<T>(itens: T[], chave: (item: T) => string) {
    const vistas = new Set(
      db
        .select({ chave: atualizacoes.chave })
        .from(atualizacoes)
        .where(inArray(atualizacoes.chave, itens.map(chave)))
        .all()
        .map((v) => v.chave),
    );
    return itens.filter((item) => !vistas.has(chave(item)));
  }

  /**
   * Marked before sending: if the process stops in the middle, the channel misses a message
   * instead of getting it twice. When Discord refuses it, the next run tries again.
   */
  async function publicarUmaVez(chaves: string[], atualizacao: Atualizacao | null) {
    if (!chaves.length) return;
    db.insert(atualizacoes)
      .values(chaves.map((chave) => ({ chave, criadoEm: agora() })))
      .onConflictDoNothing()
      .run();
    if (!atualizacao) return;
    try {
      await publicar(atualizacao);
    } catch (err) {
      db.delete(atualizacoes).where(inArray(atualizacoes.chave, chaves)).run();
      throw err;
    }
  }

  async function lerFonte(fonte: FonteDeNovidades): Promise<Nova[]> {
    const recentes = await novidades.recentes(fonte, inicioDoPeriodo());
    return recentes.flatMap(({ titulo, data, link, itens }): Nova[] => {
      const base = { fonte: NOMES[fonte], data, link };
      if (fonte === 'geral') return [{ ...base, titulo, texto: '', chave: link }];
      if (fonte === 'claude_code') {
        const mudancas = itens.filter((i) => !/^(\[?[\w -]+\]?:? )?(Fixed|Improved)\b/.test(i));
        return [
          {
            ...base,
            titulo: `Claude Code ${titulo}`,
            texto: mudancas.join('\n').slice(0, MAXIMO_VERSAO),
            chave: `claude_code:${titulo}`,
          },
        ];
      }
      return itens.map((item) => ({
        ...base,
        titulo: '',
        texto: item,
        chave: `api:${data}:${impressao(item)}`,
      }));
    });
  }

  /**
   * A source that fails postpones the digest. On the last try the others go out without it, or one
   * source broken for good would end all the digests.
   */
  async function lerFontes(ultimaTentativa: boolean) {
    const lidas: Nova[] = [];
    const falhas: unknown[] = [];
    const fontes = ['geral', 'claude_code', 'api'] as const;
    for (const fonte of fontes) {
      try {
        lidas.push(...(await lerFonte(fonte)));
      } catch (err) {
        logger.warn({ err, fonte }, 'Falha ao ler novidades para o resumo');
        falhas.push(err);
      }
    }
    if (falhas.length && (!ultimaTentativa || falhas.length === fontes.length)) throw falhas[0];
    return lidas;
  }

  async function resumirSemana(ultimaTentativa: boolean) {
    if (!temOrcamento()) throw new Error('Teto diário atingido');
    const lidas = await lerFontes(ultimaTentativa);
    const novas = naoVistas(lidas, (n) => n.chave).slice(0, MAXIMO_CANDIDATAS);
    if (!novas.length) return;
    for (const nova of novas) {
      if (nova.texto) continue;
      // The feed has only titles, and a title alone is easy to misunderstand.
      const pagina = await documentacao.abrir(nova.link, '').catch(() => null);
      nova.texto = pagina?.texto.slice(0, MAXIMO_TEXTO) ?? '';
    }
    const destaques = await resumir(novas);
    await publicarUmaVez(
      novas.map((n) => n.chave),
      destaques.length
        ? {
            titulo: `Novidades da semana no Claude · ${diaLocal(agora()).split('-').reverse().join('/')}`,
            texto: destaques
              .map((d) => `**[${d.titulo}](${novas[d.indice]!.link})**\n${d.resumo}`)
              // The most important come first: what does not fit is left out whole.
              .reduce((texto, d) => {
                const junto = texto ? `${texto}\n\n${d}` : d;
                return junto.length > MAXIMO_MENSAGEM ? texto : junto;
              }, ''),
            rodape: 'Resumo feito por IA a partir das notas oficiais. Confira os detalhes no link.',
          }
        : null,
    );
    logger.info({ novas: novas.length, destaques: destaques.length }, 'Resumo de novidades');
  }

  return {
    /**
     * Runs every weekday, with no caller to catch the error. The digest goes out on Monday; when it
     * fails, the next day tries again, up to Friday. After that the week is left out.
     */
    async doClaude() {
      const dia = diaDaSemana();
      if (!ativo || dia < SEGUNDA || dia > SEXTA) return;
      if (dia !== SEGUNDA && naoVistas([ADIADO], (c) => c).length) return;
      // Written before trying: if the process stops in the middle, tomorrow tries again.
      db.insert(atualizacoes)
        .values({ chave: ADIADO, criadoEm: agora() })
        .onConflictDoNothing()
        .run();
      const encerrar = () => db.delete(atualizacoes).where(eq(atualizacoes.chave, ADIADO)).run();
      try {
        await resumirSemana(dia === SEXTA);
        encerrar();
      } catch (err) {
        logger.error({ err }, 'Falha ao publicar o resumo de novidades do Claude');
        if (dia === SEXTA) encerrar();
        avisar(
          `⚠️ Não consegui publicar o resumo de novidades do Claude em #atualizações. ${
            dia === SEXTA
              ? 'Esta semana fica sem resumo, e volto na segunda-feira.'
              : 'Tento de novo amanhã, às 10h.'
          }`,
        );
      }
    },

    /** News of the bot itself, written by who published the version. Posted at once. */
    async daCapi(dados: z.input<typeof novidadeCapiSchema>, autor: Autor) {
      if (!ativo) throw new ErroDeUso('O canal de atualizações não está configurado.');
      const { titulo, texto } = novidadeCapiSchema.parse(dados);
      try {
        await publicar({ titulo: `Novidade na Capi · ${titulo}`, texto });
      } catch (err) {
        logger.error({ err }, 'Falha ao publicar a novidade da Capi');
        throw new ErroDeUso(
          'O Discord não confirmou o envio. Confira o #atualizações antes de tentar de novo, para não repetir a mensagem.',
        );
      }
      auditoria.registrar(autor, {
        acao: 'Publicou novidade da Capi',
        alvo: titulo,
        depois: { titulo, texto },
      });
    },
  };
}

export type Atualizacoes = ReturnType<typeof criarAtualizacoes>;
