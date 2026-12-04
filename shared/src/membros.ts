import { z } from 'zod';

export const bloqueioSchema = z.object({ motivo: z.string().trim().min(3).max(500) });

export interface Membro {
  usuarioId: string;
  nome: string;
  perguntas: number;
  custoUsd: number;
  ultimaPergunta: string;
  bloqueio: { motivo: string; autorNome: string; criadoEm: string } | null;
}
