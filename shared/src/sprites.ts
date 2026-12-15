import { z } from 'zod';

/** Sprites are PNG only: they need a transparent background. */
export const MAXIMO_SPRITE_MB = 5;
/** Larger sides would cost too much memory to draw. */
export const MAXIMO_LADO_SPRITE = 2048;

export const nomeSpriteSchema = z.string().trim().min(1).max(60);
export const renomearSpriteSchema = z.object({ nome: nomeSpriteSchema });

/** A drawing of the capybara, for the share images, the links page and the seals. */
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
  /** Used by the links page and by everything that did not choose a sprite. At most one. */
  padrao: boolean;
}
