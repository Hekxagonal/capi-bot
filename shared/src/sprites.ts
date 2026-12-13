import { z } from 'zod';

/** Sprites are PNG only: they need a transparent background. */
export const MAXIMO_SPRITE_MB = 5;
/** Larger sides would cost too much memory to draw. */
export const MAXIMO_LADO_SPRITE = 2048;

export const nomeSpriteSchema = z.string().trim().min(1).max(60);
export const renomearSpriteSchema = z.object({ nome: nomeSpriteSchema });

/** A drawing of the capybara that the share image of a blog post can use. */
export interface Sprite {
  id: number;
  nome: string;
  /** Address of the PNG, for the dashboard. */
  url: string;
  largura: number;
  altura: number;
  tamanho: number;
  criadoEm: string;
  /** How many blog posts use it. */
  posts: number;
}
