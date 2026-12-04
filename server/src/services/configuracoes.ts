import { configuracoesSchema, type Configuracoes } from '@cbb/shared';
import type { Banco } from '../db';
import { configuracoes } from '../db/schema';
import type { Auditoria, Autor } from './auditoria';

export function criarConfiguracoes(db: Banco, auditoria: Auditoria, padrao: Configuracoes) {
  const obter = (): Configuracoes => {
    const salvas = Object.fromEntries(
      db
        .select()
        .from(configuracoes)
        .all()
        .map((l) => [l.chave, l.valor]),
    );
    return configuracoesSchema.parse({ ...padrao, ...salvas });
  };

  return {
    obter,
    salvar(novas: Configuracoes, autor: Autor) {
      const antes = obter();
      const mudancas = Object.entries(novas).filter(
        ([chave, valor]) => antes[chave as keyof Configuracoes] !== valor,
      );
      if (!mudancas.length) return antes;
      db.transaction((tx) => {
        for (const [chave, valor] of mudancas) {
          tx.insert(configuracoes)
            .values({ chave, valor })
            .onConflictDoUpdate({ target: configuracoes.chave, set: { valor } })
            .run();
        }
      });
      auditoria.registrar(autor, {
        acao: 'Alterou configurações',
        alvo: mudancas.map(([chave]) => chave).join(', '),
        antes: Object.fromEntries(mudancas.map(([k]) => [k, antes[k as keyof Configuracoes]])),
        depois: Object.fromEntries(mudancas),
      });
      return obter();
    },
  };
}

export type ServicoConfiguracoes = ReturnType<typeof criarConfiguracoes>;
