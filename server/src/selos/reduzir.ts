import { LADO_RETRATO_SELO } from '@cbb/shared';
import { PNG } from 'pngjs';
import { Grade } from './grade';

/** Largest drawing that fits in a seal, and the size a larger sprite is reduced to. */
const MAXIMO = { largura: 112, altura: 122 };
const REDUZIDO = { largura: 112, altura: 96 };

/** From here on, a pixel belongs to the drawing. The seal has no half transparent pixels. */
const OPACO = 128;
const ESCURO = 60;
/** Share of dark pixels that makes the whole pixel dark, so the outline does not get holes. */
const PARTE_DO_CONTORNO = 0.3;
/** Colors closer than this become the same one, as in a drawing made with a short palette. */
const CORES_IGUAIS = 28;

type Cor = [number, number, number];
const luz = ([r, g, b]: Cor) => 0.299 * r + 0.587 * g + 0.114 * b;
const paraHex = (cor: Cor) => `#${cor.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** The part of the image that has something drawn. Null when there is none. */
function medir({ width, height, data }: PNG) {
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! < OPACO) continue;
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, largura: x1 - x0 + 1, altura: y1 - y0 + 1 };
}

/** The color that most pixels of the group have, or the dark one when the outline goes there. */
function corDoGrupo(pixels: Cor[]): Cor {
  const grupos = new Map<number, Cor[]>();
  const escuros: Cor[] = [];
  for (const cor of pixels) {
    const chave = ((cor[0] >> 4) << 8) | ((cor[1] >> 4) << 4) | (cor[2] >> 4);
    const grupo = grupos.get(chave);
    if (grupo) grupo.push(cor);
    else grupos.set(chave, [cor]);
    if (luz(cor) < ESCURO) escuros.push(cor);
  }
  let maior: Cor[] = [];
  if (escuros.length >= pixels.length * PARTE_DO_CONTORNO) maior = escuros;
  else for (const grupo of grupos.values()) if (grupo.length > maior.length) maior = grupo;
  const media = (canal: 0 | 1 | 2) =>
    Math.round(maior.reduce((soma, cor) => soma + cor[canal], 0) / maior.length);
  return [media(0), media(1), media(2)];
}

/** Each color takes the place of the rarer ones that look like it. */
function juntarCores(pixels: (Cor | null)[]): (string | null)[] {
  const vezes = new Map<string, { cor: Cor; n: number }>();
  for (const cor of pixels) {
    if (!cor) continue;
    const visto = vezes.get(paraHex(cor));
    if (visto) visto.n++;
    else vezes.set(paraHex(cor), { cor, n: 1 });
  }
  const paleta: Cor[] = [];
  const troca = new Map<string, string>();
  for (const [hex, { cor }] of [...vezes].sort((a, b) => b[1].n - a[1].n)) {
    const igual = paleta.find(
      (outra) => Math.hypot(...cor.map((v, i) => v - outra[i]!)) < CORES_IGUAIS,
    );
    if (!igual) paleta.push(cor);
    troca.set(hex, paraHex(igual ?? cor));
  }
  return pixels.map((cor) => cor && troca.get(paraHex(cor))!);
}

interface Area {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

/**
 * Draws a part of the image in a grid, which may be smaller than it. What is out of the image is
 * empty.
 */
function redesenhar(png: PNG, area: Area, largura: number, altura: number): Grade {
  const pixels: (Cor | null)[] = [];
  for (let y = 0; y < altura; y++) {
    const topo = Math.floor(area.y + (y * area.altura) / altura);
    const base = Math.max(topo + 1, Math.floor(area.y + ((y + 1) * area.altura) / altura));
    for (let x = 0; x < largura; x++) {
      const esquerda = Math.floor(area.x + (x * area.largura) / largura);
      const direita = Math.max(
        esquerda + 1,
        Math.floor(area.x + ((x + 1) * area.largura) / largura),
      );
      const grupo: Cor[] = [];
      for (let j = Math.max(topo, 0); j < Math.min(base, png.height); j++) {
        for (let i = Math.max(esquerda, 0); i < Math.min(direita, png.width); i++) {
          const n = (j * png.width + i) * 4;
          if (png.data[n + 3]! < OPACO) continue;
          grupo.push([png.data[n]!, png.data[n + 1]!, png.data[n + 2]!]);
        }
      }
      const cheio = grupo.length * 2 >= (base - topo) * (direita - esquerda);
      pixels.push(cheio && grupo.length ? corDoGrupo(grupo) : null);
    }
  }
  const reduziu = area.largura > largura || area.altura > altura;
  const cores = reduziu ? juntarCores(pixels) : pixels.map((cor) => cor && paraHex(cor));
  const grade = new Grade(largura, altura);
  for (const [i, cor] of cores.entries()) grade.ponto(i % largura, Math.floor(i / largura), cor);
  return grade;
}

export interface SpriteDoSelo {
  /**
   * The whole drawing, without the empty border: one pixel of the image for each pixel of it. A
   * sprite that fits in the seal is not changed; a larger one is reduced.
   */
  desenho: Grade;
  /**
   * A square of the drawing in the size of the close-up. It is drawn from the sprite itself, so
   * it stays sharp whatever the side of the square is.
   */
  retrato: (x: number, y: number, lado: number) => Grade;
}

/** Null when the image is empty. */
export function abrirSprite(sprite: Buffer): SpriteDoSelo | null {
  const png = PNG.sync.read(sprite);
  const area = medir(png);
  if (!area) return null;
  const cabe = area.largura <= MAXIMO.largura && area.altura <= MAXIMO.altura;
  const escala = cabe
    ? 1
    : Math.min(REDUZIDO.largura / area.largura, REDUZIDO.altura / area.altura);
  const largura = Math.max(1, Math.round(area.largura * escala));
  const altura = Math.max(1, Math.round(area.altura * escala));
  return {
    desenho: redesenhar(png, area, largura, altura),
    retrato: (x, y, lado) =>
      redesenhar(
        png,
        {
          x: area.x + x / escala,
          y: area.y + y / escala,
          largura: lado / escala,
          altura: lado / escala,
        },
        LADO_RETRATO_SELO,
        LADO_RETRATO_SELO,
      ),
  };
}
