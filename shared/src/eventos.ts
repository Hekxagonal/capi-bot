import { z } from 'zod';

export const CANAIS_EVENTO = { palco: 'Palco', sala: 'Sala de código' } as const;
export type CanalEvento = keyof typeof CANAIS_EVENTO;

export const eventoSchema = z.object({
  titulo: z.string().trim().min(3).max(100),
  descricao: z.string().trim().min(3).max(1000),
  inicio: z.iso.datetime({ offset: true }),
  duracaoMinutos: z.number().int().min(15).max(720),
  canal: z.enum(['palco', 'sala']),
});

export type DadosEvento = z.infer<typeof eventoSchema>;

export interface Evento extends DadosEvento {
  id: number;
  situacao: 'agendado' | 'encerrado' | 'cancelado';
}
