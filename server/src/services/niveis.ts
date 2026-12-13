import { LISTA_DE_NIVEIS, type NivelDeProgramacao, type Niveis } from '@cbb/shared';
import { desc, eq } from 'drizzle-orm';
import type { Banco } from '../db';
import { niveis } from '../db/schema';

export interface NovoNivel {
  usuarioId: string;
  nome: string;
  nivel: NivelDeProgramacao;
  pontos: number;
}

/** One row per person: answering again replaces the last answer. */
export function criarRegistroDeNiveis(db: Banco, agora = () => new Date()) {
  function salvar(dados: NovoNivel) {
    const linha = { ...dados, atualizadoEm: agora() };
    db.insert(niveis)
      .values(linha)
      .onConflictDoUpdate({ target: niveis.usuarioId, set: linha })
      .run();
  }

  /** Someone who left the server no longer counts, and their answer is not kept. */
  function remover(usuarioId: string) {
    db.delete(niveis).where(eq(niveis.usuarioId, usuarioId)).run();
  }

  function listar(): Niveis {
    const pessoas = db
      .select()
      .from(niveis)
      .orderBy(desc(niveis.atualizadoEm))
      .all()
      .map((p) => ({ ...p, atualizadoEm: p.atualizadoEm.toISOString() }));
    const porNivel = Object.fromEntries(
      LISTA_DE_NIVEIS.map((n) => [n, pessoas.filter((p) => p.nivel === n).length]),
    ) as Niveis['porNivel'];
    return { porNivel, total: pessoas.length, pessoas };
  }

  return { salvar, remover, listar };
}

export type RegistroDeNiveis = ReturnType<typeof criarRegistroDeNiveis>;
