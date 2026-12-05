import type { AjustesPixelArt } from '@cbb/shared';

type Cor = [number, number, number];

// The community palette is private and only exists on the organizers' machines.
const [arquivo] = Object.values(
  import.meta.glob<{ cores: Record<string, string> }>(
    '../../media-generator/privado/desenhos/paleta.mjs',
    { eager: true },
  ),
);
const COMUNIDADE = Object.values(arquivo?.cores ?? {}).map((hex) =>
  paraLab([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Cor),
);
export const temPaletaDaComunidade = COMUNIDADE.length > 0;

const TRAMA = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// OKLab: distances match how different two colors look.
function paraLab(rgb: Cor): Cor {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Cor;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function paraRgb([L, a, b]: Cor): Cor {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)) as Cor;
}

// Hue weighs more than lightness, so brown fur never turns into green or yellow.
const distancia = (p: Cor, q: Cor) =>
  (p[0] - q[0]) ** 2 + 6 * ((p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2);

function maisProxima(cor: Cor, paleta: Cor[]) {
  let melhor = 0;
  let menor = Infinity;
  paleta.forEach((opcao, i) => {
    const d = distancia(cor, opcao);
    if (d < menor) [menor, melhor] = [d, i];
  });
  return melhor;
}

function agrupar(pixels: Cor[], paleta: Cor[]) {
  const grupos = paleta.map(() => ({ n: 0, soma: [0, 0, 0] as Cor }));
  for (const cor of pixels) {
    const grupo = grupos[maisProxima(cor, paleta)]!;
    grupo.n++;
    cor.forEach((v, i) => (grupo.soma[i]! += v));
  }
  return grupos;
}

/** The colors that best represent the photo (k-means over a sample). */
function coresDaFoto(pixels: Cor[], quantas: number): Cor[] {
  const amostra = pixels.filter((_, i) => i % 7 === 0);
  let paleta: Cor[] = [amostra[0]!];
  while (paleta.length < quantas) {
    const distancias = amostra.map((cor) => distancia(cor, paleta[maisProxima(cor, paleta)]!));
    paleta.push(amostra[distancias.indexOf(distancias.reduce((a, b) => Math.max(a, b)))]!);
  }
  for (let volta = 0; volta < 8; volta++) {
    paleta = agrupar(amostra, paleta).map(({ n, soma }, i) =>
      n ? (soma.map((v) => v / n) as Cor) : paleta[i]!,
    );
  }
  return paleta;
}

/** The community colors that the photo uses the most. */
function coresDaComunidade(pixels: Cor[], quantas: number): Cor[] {
  return agrupar(pixels, COMUNIDADE)
    .map(({ n }, i) => ({ n, cor: COMUNIDADE[i]! }))
    .sort((a, b) => b.n - a.n)
    .slice(0, quantas)
    .map(({ cor }) => cor);
}

/** Kuwahara filter: flattens fur and grass into areas of color, but keeps the edges. */
function suavizar(pixels: Cor[], largura: number, altura: number): Cor[] {
  const raio = 2;
  return pixels.map((original, i) => {
    const x = i % largura;
    const y = Math.floor(i / largura);
    let melhor = original;
    let menor = Infinity;
    for (const [x0, y0] of [
      [x - raio, y - raio],
      [x, y - raio],
      [x - raio, y],
      [x, y],
    ] as const) {
      let n = 0;
      let quadrados = 0;
      const soma: Cor = [0, 0, 0];
      for (let j = Math.max(0, y0); j <= Math.min(altura - 1, y0 + raio); j++)
        for (let k = Math.max(0, x0); k <= Math.min(largura - 1, x0 + raio); k++) {
          const cor = pixels[j * largura + k]!;
          n++;
          quadrados += cor[0] ** 2;
          soma[0] += cor[0];
          soma[1] += cor[1];
          soma[2] += cor[2];
        }
      const variacao = quadrados / n - (soma[0] / n) ** 2;
      if (variacao < menor) {
        menor = variacao;
        melhor = [soma[0] / n, soma[1] / n, soma[2] / n];
      }
    }
    return melhor;
  });
}

/** Turns a photo, already reduced to the pixel grid, into pixel art. */
export function pixelizar(foto: ImageData, ajustes: AjustesPixelArt): ImageData {
  const { width: largura, height: altura, data } = foto;
  const contraste = 1 + ajustes.contraste / 100;
  const saturacao = 1 + ajustes.saturacao / 100;
  const ajustados = Array.from({ length: largura * altura }, (_, i): Cor => {
    const [L, a, b] = paraLab([data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!]);
    return [(L - 0.5) * contraste + 0.5 + ajustes.brilho / 200, a * saturacao, b * saturacao];
  });
  let pixels = ajustados;
  for (let n = 0; n < ajustes.suavizacao; n++) pixels = suavizar(pixels, largura, altura);
  const paleta =
    ajustes.paleta === 'comunidade' && temPaletaDaComunidade
      ? coresDaComunidade(pixels, ajustes.cores)
      : coresDaFoto(pixels, ajustes.cores);
  const rgb = paleta.map(paraRgb);
  const escura = paleta.reduce((menor, cor, i) => (cor[0] < paleta[menor]![0] ? i : menor), 0);
  const limite = (0.4 - ajustes.contorno * 0.0035) ** 2;

  const saida = new ImageData(largura, altura);
  pixels.forEach((cor, i) => {
    const x = i % largura;
    const y = Math.floor(i / largura);
    const vizinhos = [x + 1 < largura && pixels[i + 1], pixels[i + largura]];
    const borda =
      ajustes.contorno > 0 && vizinhos.some((outra) => outra && distancia(cor, outra) > limite);
    const ponto = (TRAMA[(y % 4) * 4 + (x % 4)]! + 0.5) / 16 - 0.5;
    const L = cor[0] + (ponto * ajustes.pontilhado) / 500;
    const escolhida = borda ? escura : maisProxima([L, cor[1], cor[2]], paleta);
    saida.data.set([...rgb[escolhida]!, 255], i * 4);
  });
  return saida;
}
