/** Grade de pixels. Cada posição guarda uma cor "#rrggbb" ou null (transparente). */
export class Grade {
  /** @param {number} largura @param {number} altura @param {string | null} [fundo] */
  constructor(largura, altura, fundo = null) {
    this.largura = largura;
    this.altura = altura;
    this.pixels = new Array(largura * altura).fill(fundo);
  }

  ler(x, y) {
    const dentro = x >= 0 && y >= 0 && x < this.largura && y < this.altura;
    return dentro ? this.pixels[y * this.largura + x] : null;
  }

  /** Com `sobre`, só pinta onde já existe uma dessas cores. Serve para sombras e detalhes. */
  ponto(x, y, cor, sobre) {
    if (x < 0 || y < 0 || x >= this.largura || y >= this.altura) return;
    if (sobre && !sobre.includes(this.ler(x, y))) return;
    this.pixels[y * this.largura + x] = cor;
  }

  retangulo(x, y, largura, altura, cor, sobre) {
    for (let j = y; j < y + altura; j++)
      for (let i = x; i < x + largura; i++) this.ponto(i, j, cor, sobre);
  }

  elipse(cx, cy, rx, ry, cor, sobre) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++)
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) this.ponto(x, y, cor, sobre);
  }

  poligono(pontos, cor, sobre) {
    const ys = pontos.map(([, y]) => y);
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const cortes = [];
      pontos.forEach(([x1, y1], i) => {
        const [x2, y2] = pontos[(i + 1) % pontos.length];
        if (y1 <= y !== y2 <= y) cortes.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      });
      cortes.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cortes.length; i += 2)
        for (let x = Math.round(cortes[i]); x <= Math.round(cortes[i + 1]); x++)
          this.ponto(x, y, cor, sobre);
    }
  }

  /** Desenho em texto: uma letra por pixel, com as cores em `cores`. Ponto é transparente. */
  texto(x, y, linhas, cores) {
    linhas.forEach((linha, j) =>
      [...linha].forEach((letra, i) => {
        if (letra !== '.') this.ponto(x + i, y + j, cores[letra]);
      }),
    );
  }

  contorno(cor) {
    const antes = new Grade(this.largura, this.altura);
    antes.pixels = [...this.pixels];
    for (let y = 0; y < this.altura; y++)
      for (let x = 0; x < this.largura; x++)
        if (
          !antes.ler(x, y) &&
          (antes.ler(x - 1, y) || antes.ler(x + 1, y) || antes.ler(x, y - 1) || antes.ler(x, y + 1))
        )
          this.ponto(x, y, cor);
  }

  colar(outra, x, y) {
    for (let j = 0; j < outra.altura; j++)
      for (let i = 0; i < outra.largura; i++)
        if (outra.ler(i, j)) this.ponto(x + i, y + j, outra.ler(i, j));
  }

  /** Degradê pontilhado de cima para baixo, em degraus, só sobre a cor `de`. */
  degrade(de, ate, altura, degraus = 8) {
    const rgb = (cor) => [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
    const [a, b] = [rgb(de), rgb(ate)];
    const tons = Array.from({ length: degraus + 1 }, (_, n) => {
      const tom = a.map((v, i) => Math.round(v + ((b[i] - v) * n) / degraus));
      return '#' + tom.map((v) => v.toString(16).padStart(2, '0')).join('');
    });
    const trama = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = 0; y < altura; y++)
      for (let x = 0; x < this.largura; x++) {
        const nivel = (y / altura) ** 1.5 * degraus;
        const sobe = nivel % 1 > (trama[(y % 4) * 4 + (x % 4)] + 0.5) / 16 ? 1 : 0;
        this.ponto(x, y, tons[Math.floor(nivel) + sobe], [de]);
      }
  }

  /** Troca cores por outras, só onde `onde(x, y)` for verdadeiro. */
  trocar(mapa, onde = () => true) {
    this.pixels = this.pixels.map((cor, i) =>
      mapa[cor] && onde(i % this.largura, Math.floor(i / this.largura)) ? mapa[cor] : cor,
    );
  }
}
