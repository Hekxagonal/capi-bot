import type { PaginaAuditoria } from '@cbb/shared';
import { count, desc } from 'drizzle-orm';
import type { Banco } from '../db';
import { auditoria } from '../db/schema';

export interface Autor {
  id: string;
  nome: string;
  origem: 'discord' | 'painel' | 'script' | 'mcp';
}

export interface RegistroAuditoria {
  acao: string;
  alvo: string;
  antes?: unknown;
  depois?: unknown;
}

const POR_PAGINA = 50;

export function criarAuditoria(
  db: Banco,
  avisar: (texto: string) => void,
  agora = () => new Date(),
) {
  return {
    registrar(autor: Autor, { acao, alvo, antes = null, depois = null }: RegistroAuditoria) {
      db.insert(auditoria)
        .values({
          criadoEm: agora(),
          autorId: autor.id,
          autorNome: autor.nome,
          origem: autor.origem,
          acao,
          alvo,
          antes,
          depois,
        })
        .run();
      avisar(`**${autor.nome}** (${autor.origem}): ${acao}: ${alvo}`);
    },

    listar(pagina: number): PaginaAuditoria {
      const total = db.select({ n: count() }).from(auditoria).get()?.n ?? 0;
      const itens = db
        .select()
        .from(auditoria)
        .orderBy(desc(auditoria.id))
        .limit(POR_PAGINA)
        .offset((pagina - 1) * POR_PAGINA)
        .all()
        .map((r) => ({ ...r, criadoEm: r.criadoEm.toISOString() }));
      return { total, porPagina: POR_PAGINA, itens };
    },
  };
}

export type Auditoria = ReturnType<typeof criarAuditoria>;
