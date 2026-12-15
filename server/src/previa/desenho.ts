import { NOME_DO_SITE } from '@cbb/shared';
import { PNG } from 'pngjs';
import { LARGURA_DA_LETRA, LETRAS, LINHAS_DA_LETRA } from './fonte';

/** Size that chat apps and social networks ask for a share image. */
export const LARGURA = 1200;
export const ALTURA = 630;

/** Image pixels for each pixel of the background drawing. */
const PONTO = 6;
const MARGEM = 60;
const CHAO = 30;
/** Where the sprite goes, standing on the ground at the right. */
const CAIXA_DO_SPRITE = { x: 760, y: 90, largura: 400, altura: ALTURA - CHAO - 90 };
const TRAMA = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const ROTULO = '-> Artigo do Capi Blog';

type Cor = [number, number, number];
// Stars and text keep these colors, whatever the background.
const CREME: Cor = [251, 238, 203];
const SOL: Cor = [247, 197, 72];
const CINZA: Cor = [176, 186, 182];
const SOMBRA: Cor = [22, 30, 28];

const deHex = (hex: string): Cor => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const limitar = (v: number, minimo = 0, maximo = 1) => Math.min(maximo, Math.max(minimo, v));

/** Hue in turns, saturation and lightness from 0 to 1. */
function paraHsl([r, g, b]: Cor): Cor {
  const [vr, vg, vb] = [r / 255, g / 255, b / 255];
  const [maior, menor] = [Math.max(vr, vg, vb), Math.min(vr, vg, vb)];
  const l = (maior + menor) / 2;
  const d = maior - menor;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h =
    maior === vr ? ((vg - vb) / d + 6) % 6 : maior === vg ? (vb - vr) / d + 2 : (vr - vg) / d + 4;
  return [h / 6, s, l];
}
function deHsl([h, s, l]: Cor): Cor {
  const canal = (n: number) => {
    const k = (n + h * 12) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [canal(0), canal(8), canal(4)];
}

/** The scenery of the site: the sky is the reference, the other tones are told from it. */
const CENARIO = {
  ceu: deHex('#123b36'),
  ceuClaro: deHex('#184d45'),
  morro: deHex('#1f6654'),
  morroEscuro: deHex('#174f43'),
  chao: deHex('#0b2826'),
  grama: deHex('#2f8a63'),
};
type Tons = typeof CENARIO;

/** The same scenery in tones of another color: each tone keeps its distance from the sky. */
export function tonsDe(cor: Cor): Tons {
  const [h, s, l] = paraHsl(cor);
  const [h0, s0, l0] = paraHsl(CENARIO.ceu);
  const tom = (original: Cor): Cor => {
    const [ht, st, lt] = paraHsl(original);
    // On a light color there is no room to go lighter: hills and light go darker instead.
    const passo = lt > l0 && l > 0.6 ? l0 - lt : lt - l0;
    return deHsl([(h + ht - h0 + 1) % 1, limitar(s * (st / s0)), limitar(l + passo, 0.03, 0.97)]);
  };
  return {
    ceu: cor,
    ceuClaro: tom(CENARIO.ceuClaro),
    morro: tom(CENARIO.morro),
    morroEscuro: tom(CENARIO.morroEscuro),
    chao: tom(CENARIO.chao),
    grama: tom(CENARIO.grama),
  };
}

// The same seed always gives the same stars.
function sorteio(semente: number) {
  let s = semente;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** True where the 4x4 Bayer pattern lets a fraction between 0 and 1 show. */
const pontilha = (x: number, y: number, fracao: number) =>
  fracao > (TRAMA[(y & 3) * 4 + (x & 3)]! + 0.5) / 16;

const TROCAS: Record<string, string> = {
  '“': '"',
  '”': '"',
  '„': '"',
  '‘': "'",
  '’': "'",
  '→': '->',
  '←': '<-',
  '−': '-',
};

/** Keeps only what the pixel font can draw: an unknown letter loses its accent or becomes "?". */
export function limparTexto(texto: string) {
  let saida = '';
  for (const original of texto.normalize('NFC').replace(/\s+/g, ' ')) {
    for (const letra of TROCAS[original] ?? original) {
      if (letra === ' ' || LETRAS[letra]) saida += letra;
      else {
        const semAcento = letra.normalize('NFD')[0];
        if (semAcento && LETRAS[semAcento]) saida += semAcento;
        else if (/[\p{L}\p{N}]/u.test(letra)) saida += '?';
      }
    }
  }
  return saida.replace(/ +/g, ' ').trim();
}

/** Breaks the text at the spaces. A word wider than the line is cut. */
export function quebrar(texto: string, colunas: number): string[] {
  const linhas: string[] = [];
  let atual = '';
  for (let palavra of texto.split(' ')) {
    while (palavra.length > colunas) {
      if (atual) linhas.push(atual);
      atual = '';
      linhas.push(palavra.slice(0, colunas));
      palavra = palavra.slice(colunas);
    }
    if (!palavra) continue;
    if (!atual) atual = palavra;
    else if (atual.length + 1 + palavra.length <= colunas) atual += ` ${palavra}`;
    else {
      linhas.push(atual);
      atual = palavra;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

/** At most `maximo` lines. What does not fit ends in "...". */
export function cortar(linhas: string[], colunas: number, maximo: number): string[] {
  if (linhas.length <= maximo) return linhas;
  const ficam = linhas.slice(0, maximo);
  const ultima = ficam[maximo - 1]!.slice(0, colunas - 3).replace(/[ .,;:!?-]+$/, '');
  ficam[maximo - 1] = `${ultima}...`;
  return ficam;
}

interface Bloco {
  linhas: string[];
  escala: number;
  /** Space between lines, in image pixels. */
  entre: number;
}

/** The largest size in which the text fits. In the last one, the text is cut. */
function ajustar(
  texto: string,
  largura: number,
  opcoes: { escala: number; linhas: number }[],
): Bloco {
  let bloco: Bloco = { linhas: [], escala: 1, entre: 0 };
  for (const [i, { escala, linhas: maximo }] of opcoes.entries()) {
    const colunas = Math.floor(largura / (LARGURA_DA_LETRA * escala));
    const linhas = quebrar(texto, colunas);
    bloco = { linhas: cortar(linhas, colunas, maximo), escala, entre: Math.round(escala * 3.5) };
    if (linhas.length <= maximo || i === opcoes.length - 1) break;
  }
  return bloco;
}
const alturaDo = ({ linhas, escala, entre }: Bloco) =>
  linhas.length ? linhas.length * 8 * escala + (linhas.length - 1) * entre : 0;

function criarTela() {
  const dados = Buffer.alloc(LARGURA * ALTURA * 4, 255);

  function retangulo(x: number, y: number, largura: number, altura: number, cor: Cor) {
    const ate = { x: Math.min(LARGURA, x + largura), y: Math.min(ALTURA, y + altura) };
    for (let py = Math.max(0, y); py < ate.y; py++) {
      for (let px = Math.max(0, x); px < ate.x; px++) {
        const i = (py * LARGURA + px) * 4;
        dados[i] = cor[0];
        dados[i + 1] = cor[1];
        dados[i + 2] = cor[2];
      }
    }
  }

  /** `y` is the top of the capital letters; accents go one row above it. */
  function texto(x: number, y: number, frase: string, escala: number, cor: Cor) {
    let coluna = x;
    for (const letra of frase) {
      const desenho = LETRAS[letra];
      if (desenho) {
        for (let linha = 0; linha < LINHAS_DA_LETRA; linha++) {
          const bits = parseInt(desenho.slice(linha * 2, linha * 2 + 2), 16);
          for (let bit = 0; bit < LARGURA_DA_LETRA; bit++) {
            if (bits & (0x80 >> bit)) {
              retangulo(coluna + bit * escala, y + (linha - 1) * escala, escala, escala, cor);
            }
          }
        }
      }
      coluna += LARGURA_DA_LETRA * escala;
    }
  }

  function bloco(x: number, y: number, { linhas, escala, entre }: Bloco, cor: Cor, sombra?: Cor) {
    for (const [i, linha] of linhas.entries()) {
      const topo = y + i * (8 * escala + entre);
      if (sombra) texto(x + escala, topo + escala, linha, escala, sombra);
      texto(x, topo, linha, escala, cor);
    }
  }

  return { dados, retangulo, texto, bloco };
}
type Tela = ReturnType<typeof criarTela>;

/** Reads the PNG and drops the transparent border around the drawing. */
function recortar(sprite: Buffer) {
  const { width, height, data } = PNG.sync.read(sprite);
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  return { dados: data, passo: width, x: x0, y: y0, largura: x1 - x0 + 1, altura: y1 - y0 + 1 };
}

/** Draws the sprite as large as the box allows, centered and standing on its bottom. */
function desenharSprite(tela: Tela, sprite: Buffer) {
  const origem = recortar(sprite);
  if (!origem) return;
  const caixa = CAIXA_DO_SPRITE;
  const escala = Math.min(caixa.largura / origem.largura, caixa.altura / origem.altura);
  const largura = Math.max(1, Math.round(origem.largura * escala));
  const altura = Math.max(1, Math.round(origem.altura * escala));
  const esquerda = caixa.x + Math.floor((caixa.largura - largura) / 2);
  const topo = caixa.y + caixa.altura - altura;

  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      // Each pixel of the image is the average of the sprite pixels it covers.
      const de = { x: Math.floor(x / escala), y: Math.floor(y / escala) };
      const ate = {
        x: Math.min(origem.largura, Math.max(de.x + 1, Math.ceil((x + 1) / escala))),
        y: Math.min(origem.altura, Math.max(de.y + 1, Math.ceil((y + 1) / escala))),
      };
      let [r, g, b, a, n] = [0, 0, 0, 0, 0];
      for (let sy = de.y; sy < ate.y; sy++) {
        for (let sx = de.x; sx < ate.x; sx++) {
          const i = ((origem.y + sy) * origem.passo + origem.x + sx) * 4;
          const alfa = origem.dados[i + 3]!;
          r += origem.dados[i]! * alfa;
          g += origem.dados[i + 1]! * alfa;
          b += origem.dados[i + 2]! * alfa;
          a += alfa;
          n++;
        }
      }
      if (!a) continue;
      const cobre = a / n / 255;
      const i = ((topo + y) * LARGURA + esquerda + x) * 4;
      tela.dados[i] = Math.round((r / a) * cobre + tela.dados[i]! * (1 - cobre));
      tela.dados[i + 1] = Math.round((g / a) * cobre + tela.dados[i + 1]! * (1 - cobre));
      tela.dados[i + 2] = Math.round((b / a) * cobre + tela.dados[i + 2]! * (1 - cobre));
    }
  }
}

interface Area {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

/** Night sky, stars, the light behind the sprite, hills and ground, as on the site. */
function desenharFundo(tela: Tela, tons: Tons, comLuz: boolean, calmas: Area[]) {
  const colunas = LARGURA / PONTO;
  const linhas = ALTURA / PONTO;
  const chao = CHAO / PONTO;
  const ponto = (x: number, y: number, cor: Cor, l = 1, a = 1) =>
    tela.retangulo(x * PONTO, y * PONTO, l * PONTO, a * PONTO, cor);

  const ceu = [tons.ceuClaro, tons.ceu, tons.chao];
  for (let y = 0; y < linhas; y++) {
    const posicao = (y / linhas) * (ceu.length - 1);
    const faixa = Math.min(Math.floor(posicao), ceu.length - 2);
    // Eight steps per color change, so the dither shows as bands.
    const fracao = Math.floor((posicao - faixa) * 8) / 8;
    for (let x = 0; x < colunas; x++) {
      ponto(x, y, ceu[pontilha(x, y, fracao) ? faixa + 1 : faixa]!);
    }
  }

  const acaso = sorteio(colunas * 31 + 7);
  for (let i = 0; i < 70; i++) {
    // Away from the sides, so no star is cut in half.
    const x = 4 + Math.floor(acaso() * (colunas - 8));
    const y = 4 + Math.floor(acaso() * linhas * 0.7);
    const grande = acaso() < 0.4;
    // No star behind the text or the sprite.
    const livre = calmas.every(
      (a) =>
        (x + 3) * PONTO < a.x ||
        (x - 2) * PONTO > a.x + a.largura ||
        (y + 3) * PONTO < a.y ||
        (y - 2) * PONTO > a.y + a.altura,
    );
    if (!livre) continue;
    if (grande) {
      ponto(x - 2, y, SOL, 5, 1);
      ponto(x, y - 2, SOL, 1, 5);
    }
    ponto(x, y, CREME);
  }

  if (comLuz) {
    const centro = {
      x: Math.round((CAIXA_DO_SPRITE.x + CAIXA_DO_SPRITE.largura / 2) / PONTO),
      y: Math.round((CAIXA_DO_SPRITE.y + CAIXA_DO_SPRITE.altura * 0.52) / PONTO),
    };
    const raio = 38;
    for (let y = -raio; y <= raio; y++) {
      for (let x = -raio; x <= raio; x++) {
        const distancia = Math.hypot(x, y);
        if (distancia > raio || !pontilha(centro.x + x, centro.y + y, (raio - distancia) / 3)) {
          continue;
        }
        ponto(centro.x + x, centro.y + y, distancia > raio * 0.7 ? tons.morro : tons.grama);
      }
    }
  }

  const base = linhas - chao;
  for (let x = 0; x < colunas; x++) {
    const fundo = Math.round(14 + 7 * Math.sin(x / 23) + 3 * Math.sin(x / 9 + 2));
    const frente = Math.round(7 + 4 * Math.sin(x / 15 + 4) + 2 * Math.sin(x / 6));
    ponto(x, base - fundo, tons.morroEscuro, 1, fundo);
    for (let y = base - frente; y < base; y++) {
      // The front hill fades into the back one instead of ending in a hard line.
      if (pontilha(x, y, Math.min(1, (y - (base - frente) + 1) / 4))) ponto(x, y, tons.morro);
    }
  }
  tela.retangulo(0, ALTURA - CHAO, LARGURA, CHAO, tons.chao);
  tela.retangulo(0, ALTURA - CHAO, LARGURA, PONTO, tons.grama);
}

export interface DadosDoDesenho {
  titulo: string;
  resumo: string;
  /** #rrggbb */
  corFundo: string;
  /** PNG of the sprite. Null: no sprite, and the text takes the whole width. */
  sprite: Buffer | null;
  /** False for the general image of the site: only a large title, with no header or label. */
  ehArtigo?: boolean;
}

/** The share image of a blog post, or of the whole site, as a PNG. */
export function desenharPrevia({
  titulo,
  resumo,
  corFundo,
  sprite,
  ehArtigo = true,
}: DadosDoDesenho): Buffer {
  const tela = criarTela();
  const largura = (sprite ? CAIXA_DO_SPRITE.x - 30 : LARGURA - MARGEM) - MARGEM;
  const rotulo: Bloco = { linhas: ehArtigo ? [ROTULO] : [], escala: 2, entre: 0 };
  const blocoTitulo = ajustar(limparTexto(titulo), largura, [
    ...(ehArtigo ? [] : [{ escala: 15, linhas: 1 }]),
    { escala: 5, linhas: 3 },
    { escala: 4, linhas: 4 },
    { escala: 3, linhas: 5 },
  ]);
  const blocoResumo = ajustar(limparTexto(resumo), largura, [
    { escala: 3, linhas: 3 },
    { escala: 2, linhas: 4 },
  ]);
  blocoResumo.entre = blocoResumo.escala * 5;

  const partes = [
    { bloco: rotulo, cor: CINZA, depois: 24 },
    { bloco: blocoTitulo, cor: ehArtigo ? CREME : SOL, depois: ehArtigo ? 30 : 48 },
    { bloco: blocoResumo, cor: CREME, depois: 0 },
  ].filter((p) => p.bloco.linhas.length);
  const total = partes.reduce(
    (soma, p, i) => soma + alturaDo(p.bloco) + (i < partes.length - 1 ? p.depois : 0),
    0,
  );
  // Centered between the header and the ground.
  const topo = Math.round(((ehArtigo ? 120 : 20) + ALTURA - CHAO - 20 - total) / 2);

  desenharFundo(tela, tonsDe(deHex(corFundo)), !!sprite, [
    { x: 0, y: 20, largura: 560, altura: 80 },
    { x: 0, y: topo - 30, largura: MARGEM + largura + 20, altura: total + 60 },
    ...(sprite ? [CAIXA_DO_SPRITE] : []),
  ]);
  if (sprite) desenharSprite(tela, sprite);

  if (ehArtigo) {
    tela.bloco(MARGEM, 48, { linhas: ['CAPI'], escala: 3, entre: 0 }, SOL, SOMBRA);
    const nome: Bloco = { linhas: [limparTexto(NOME_DO_SITE)], escala: 2, entre: 0 };
    tela.bloco(MARGEM + 4 * 24 + 20, 56, nome, CREME, SOMBRA);
  }
  let y = topo;
  for (const parte of partes) {
    tela.bloco(MARGEM, y, parte.bloco, parte.cor, SOMBRA);
    y += alturaDo(parte.bloco) + parte.depois;
  }

  const png = new PNG({ width: LARGURA, height: ALTURA });
  png.data = tela.dados;
  return PNG.sync.write(png, { colorType: 2 });
}
