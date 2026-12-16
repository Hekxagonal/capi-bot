import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inArray } from 'drizzle-orm';
import { parse } from 'yaml';
import { z } from 'zod';
import type { Candidata, Resumir } from '../claude/resumo';
import { diaLocal } from '../datas';
import type { Banco } from '../db';
import { atualizacoes } from '../db/schema';
import type { Logger } from '../logger';
import { caminhoServidor } from '../paths';
import type { Documentacao } from './documentacao';
import type { FonteDeNovidades, Novidades } from './novidades';

export interface Atualizacao {
  titulo: string;
  texto: string;
  rodape?: string;
}

/** Older than this is no longer news: it also keeps the first run from posting years of notes. */
const DIAS_DO_CLAUDE = 3;
const DIAS_DA_CAPI = 14;
const MAXIMO_CANDIDATAS = 40;
const MAXIMO_TEXTO = 700;
const MAXIMO_VERSAO = 2_500;

const NOMES: Record<FonteDeNovidades, string> = {
  geral: 'Changelog do Claude',
  claude_code: 'Claude Code',
  api: 'API e plataforma',
};

const capiSchema = z.array(
  z.strictObject({
    id: z.string().regex(/^[a-z0-9-]{3,60}$/),
    data: z.iso.date(),
    titulo: z.string().min(1).max(200),
    texto: z.string().trim().min(1).max(3_500),
  }),
);
export type NovidadeDaCapi = z.infer<typeof capiSchema>[number];

export const lerNovidadesDaCapi = (
  yaml = readFileSync(caminhoServidor('knowledge/novidades-da-capi.yaml'), 'utf8'),
) => capiSchema.parse(parse(yaml));

interface Dependencias {
  db: Banco;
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
  daCapi?: () => NovidadeDaCapi[];
  agora?: () => Date;
}

interface Nova extends Candidata {
  chave: string;
  link: string;
}

const impressao = (texto: string) => createHash('sha256').update(texto).digest('hex').slice(0, 16);

/** Posts in the updates channel: a daily digest of the news of Claude, and the news of the bot. */
export function criarAtualizacoes({
  db,
  ativo,
  novidades,
  documentacao,
  resumir,
  temOrcamento,
  publicar,
  avisar,
  logger,
  daCapi = lerNovidadesDaCapi,
  agora = () => new Date(),
}: Dependencias) {
  const limite = (dias: number) => diaLocal(new Date(agora().getTime() - dias * 86_400_000));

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

  /** Each source fails alone: what it has stays for the next day. */
  async function lerFonte(fonte: FonteDeNovidades): Promise<Nova[]> {
    try {
      const recentes = await novidades.recentes(fonte, limite(DIAS_DO_CLAUDE));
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
    } catch (err) {
      logger.warn({ err, fonte }, 'Falha ao ler novidades para o resumo');
      return [];
    }
  }

  async function doClaude() {
    if (!ativo) return;
    if (!temOrcamento()) {
      logger.warn('Resumo de novidades adiado: teto diário atingido');
      return;
    }
    const lidas: Nova[] = [];
    for (const fonte of ['geral', 'claude_code', 'api'] as const)
      lidas.push(...(await lerFonte(fonte)));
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
            titulo: `Novidades do Claude · ${diaLocal(agora()).split('-').reverse().join('/')}`,
            texto: destaques
              .map((d) => `**[${d.titulo}](${novas[d.indice]!.link})**\n${d.resumo}`)
              .join('\n\n'),
            rodape: 'Resumo feito por IA a partir das notas oficiais. Confira os detalhes no link.',
          }
        : null,
    );
    logger.info({ novas: novas.length, destaques: destaques.length }, 'Resumo de novidades');
  }

  async function daPropriaCapi() {
    if (!ativo) return;
    const recentes = daCapi().filter((n) => n.data >= limite(DIAS_DA_CAPI));
    // The file has the newest first, and the channel reads from top to bottom.
    for (const { id, titulo, texto } of naoVistas(recentes, (n) => `capi:${n.id}`).reverse()) {
      await publicarUmaVez([`capi:${id}`], { titulo: `Novidade na Capi · ${titulo}`, texto });
    }
  }

  /** Runs on a schedule, with no caller to catch the error. */
  const seguro = (nome: string, tarefa: () => Promise<void>) => async () => {
    try {
      await tarefa();
    } catch (err) {
      logger.error({ err }, `Falha ao publicar ${nome}`);
      avisar(`⚠️ Não consegui publicar ${nome} em #atualizações. Tento de novo na próxima vez.`);
    }
  };

  return {
    doClaude: seguro('o resumo de novidades do Claude', doClaude),
    daCapi: seguro('as novidades da Capi', daPropriaCapi),
  };
}

export type Atualizacoes = ReturnType<typeof criarAtualizacoes>;
