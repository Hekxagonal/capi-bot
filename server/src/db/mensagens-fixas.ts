import { eq } from 'drizzle-orm';
import type { Banco } from '.';
import { mensagensFixas } from './schema';

/** Remembers which message the bot posted once in a channel, so it is never posted twice. */
export const mensagensFixasNoBanco = (db: Banco) => ({
  obter: (chave: string) =>
    db.select().from(mensagensFixas).where(eq(mensagensFixas.canal, chave)).get()?.mensagemId,
  salvar: (chave: string, mensagemId: string) => {
    db.insert(mensagensFixas)
      .values({ canal: chave, mensagemId })
      .onConflictDoUpdate({ target: mensagensFixas.canal, set: { mensagemId } })
      .run();
  },
});
