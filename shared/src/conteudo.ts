import { z } from 'zod';

const chave = z.string().min(1).max(100);

export const salvarConteudoSchema = z.object({
  chave,
  texto: z.string().trim().min(1).max(50_000),
});

export const restaurarConteudoSchema = z.object({ chave, versaoId: z.number().int().positive() });
