import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';

/** A color as "#rrggbb", or null for a transparent pixel. */
export type Pixel = string | null;

const TRAMA = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A small drawing, one color per pixel. Whatever falls outside of it is ignored. */
export class Grade {
  private readonly pixels: Pixel[];

  constructor(
    readonly largura: number,
    readonly altura: number,
    fundo: Pixel = null,
  ) {
    this.pixels = new Array<Pixel>(largura * altura).fill(fundo);
  }

  ler(x: number, y: number): Pixel {
    const dentro = x >= 0 && y >= 0 && x < this.largura && y < this.altura;
    return dentro ? this.pixels[y * this.largura + x]! : null;
  }

  ponto(x: number, y: number, cor: Pixel) {
    if (x < 0 || y < 0 || x >= this.largura || y >= this.altura) return;
    this.pixels[y * this.largura + x] = cor;
  }

  retangulo(x: number, y: number, largura: number, altura: number, cor: Pixel) {
    for (let j = y; j < y + altura; j++) {
      for (let i = x; i < x + largura; i++) this.ponto(i, j, cor);
    }
  }

  elipse(cx: number, cy: number, rx: number, ry: number, cor: Pixel) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) this.ponto(x, y, cor);
      }
    }
  }

  /** A drawing written as text: one letter per pixel, with its color in `cores`. A dot is empty. */
  texto(x: number, y: number, linhas: string[], cores: Record<string, string>) {
    for (const [j, linha] of linhas.entries()) {
      for (const [i, letra] of [...linha].entries()) {
        if (letra !== '.') this.ponto(x + i, y + j, cores[letra] ?? null);
      }
    }
  }

  colar(outra: Grade, x: number, y: number) {
    for (let j = 0; j < outra.altura; j++) {
      for (let i = 0; i < outra.largura; i++) {
        const cor = outra.ler(i, j);
        if (cor) this.ponto(x + i, y + j, cor);
      }
    }
  }

  /** Dithered gradient from the top, in steps. Paints only over the color `de`. */
  degrade(de: string, ate: string, altura: number) {
    const degraus = 8;
    const canais = (cor: string) => [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
    const [a, b] = [canais(de), canais(ate)];
    const tons = Array.from({ length: degraus + 1 }, (_, n) => {
      const tom = a.map((v, i) => Math.round(v + ((b[i]! - v) * n) / degraus));
      return `#${tom.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    });
    for (let y = 0; y < altura; y++) {
      const nivel = (y / altura) ** 1.5 * degraus;
      for (let x = 0; x < this.largura; x++) {
        if (this.ler(x, y) !== de) continue;
        const sobe = nivel % 1 > (TRAMA[(y % 4) * 4 + (x % 4)]! + 0.5) / 16 ? 1 : 0;
        this.ponto(x, y, tons[Math.floor(nivel) + sobe]!);
      }
    }
  }

  /** Without the empty border around the drawing. Null when there is nothing drawn. */
  semBorda(): Grade | null {
    let [x0, y0, x1, y1] = [this.largura, this.altura, -1, -1];
    for (let y = 0; y < this.altura; y++) {
      for (let x = 0; x < this.largura; x++) {
        if (!this.ler(x, y)) continue;
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      }
    }
    if (x1 < 0) return null;
    const recorte = new Grade(x1 - x0 + 1, y1 - y0 + 1);
    recorte.colar(this, -x0, -y0);
    return recorte;
  }

  /** The same drawing always gives the same value, whatever the size of the exported image. */
  assinatura(): string {
    return createHash('sha256')
      .update(`${this.largura}x${this.altura}:`)
      .update(this.pixels.map((cor) => cor ?? '-').join(''))
      .digest('hex');
  }

  /** Each pixel becomes a square of `escala` pixels, without smoothing. */
  paraPng(escala: number): Buffer {
    const png = new PNG({ width: this.largura * escala, height: this.altura * escala });
    for (let y = 0; y < png.height; y++) {
      for (let x = 0; x < png.width; x++) {
        const cor = this.ler(Math.floor(x / escala), Math.floor(y / escala));
        const valor = cor ? parseInt(cor.slice(1), 16) * 256 + 255 : 0;
        png.data.writeUInt32BE(valor, (y * png.width + x) * 4);
      }
    }
    return PNG.sync.write(png);
  }

  /**
   * The drawing inside an image that was enlarged `escala` times. Null when the image is not an
   * exact enlargement, such as one that was resized, compressed or edited.
   */
  static dePng({ width, height, data }: PNG, escala: number): Grade | null {
    if (width % escala || height % escala) return null;
    const grade = new Grade(width / escala, height / escala);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const valor = data.readUInt32BE((y * width + x) * 4);
        const alfa = valor & 255;
        if (alfa !== 0 && alfa !== 255) return null;
        const cor = alfa ? `#${(valor >>> 8).toString(16).padStart(6, '0')}` : null;
        const [i, j] = [Math.floor(x / escala), Math.floor(y / escala)];
        if (x % escala === 0 && y % escala === 0) grade.ponto(i, j, cor);
        else if (grade.ler(i, j) !== cor) return null;
      }
    }
    return grade;
  }
}
