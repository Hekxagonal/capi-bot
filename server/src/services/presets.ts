import type { DadosPreset, Preset } from '@cbb/shared';
import { eq } from 'drizzle-orm';
import type { Banco } from '../db';
import { presets } from '../db/schema';
import type { Auditoria, Autor } from './auditoria';
import { ErroDeUso } from './erro';

export function criarPresets(db: Banco, auditoria: Auditoria) {
  return {
    listar: (): Preset[] => db.select().from(presets).orderBy(presets.nome).all(),

    /** Saving with a name that already exists updates that preset. */
    salvar({ nome, ajustes }: DadosPreset, autor: Autor): Preset {
      const antes = db.select().from(presets).where(eq(presets.nome, nome)).get();
      const salvo = db
        .insert(presets)
        .values({ nome, ajustes })
        .onConflictDoUpdate({ target: presets.nome, set: { ajustes } })
        .returning()
        .get();
      auditoria.registrar(autor, {
        acao: 'Salvou preset de pixel art',
        alvo: nome,
        antes: antes?.ajustes,
        depois: ajustes,
      });
      return salvo;
    },

    excluir(id: number, autor: Autor) {
      const preset = db.delete(presets).where(eq(presets.id, id)).returning().get();
      if (!preset) throw new ErroDeUso('Esse preset não existe.');
      auditoria.registrar(autor, {
        acao: 'Excluiu preset de pixel art',
        alvo: preset.nome,
        antes: preset.ajustes,
      });
    },
  };
}
