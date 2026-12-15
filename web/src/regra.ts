import type { Rule } from 'antd/es/form';
import type { ZodType } from 'zod';

/** Form rule that uses the same schema as the API. */
export const regra = (schema: ZodType, { opcional = false } = {}): Rule => ({
  validator: async (_, valor: unknown) => {
    if (valor === undefined || valor === null || valor === '') {
      if (opcional) return;
      throw new Error('Campo obrigatório');
    }
    const resultado = schema.safeParse(valor);
    if (!resultado.success) throw new Error(resultado.error.issues[0]?.message);
  },
});
