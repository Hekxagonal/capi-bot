import { z } from 'zod';

const porcentagem = z.number().int().min(0).max(100);
const desvio = z.number().int().min(-100).max(100);

/** Filter settings only. Strict, so a preset can never carry the image itself. */
export const ajustesPixelArtSchema = z.strictObject({
  paleta: z.enum(['comunidade', 'foto']),
  cores: z.number().int().min(2).max(32),
  pontilhado: porcentagem,
  suavizacao: z.number().int().min(0).max(5),
  contorno: porcentagem,
  brilho: desvio,
  contraste: desvio,
  saturacao: desvio,
});

export type AjustesPixelArt = z.infer<typeof ajustesPixelArtSchema>;

export const presetSchema = z.strictObject({
  nome: z.string().trim().min(2).max(40),
  ajustes: ajustesPixelArtSchema,
});

export type DadosPreset = z.infer<typeof presetSchema>;

export interface Preset extends DadosPreset {
  id: number;
}
