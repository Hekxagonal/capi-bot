import type { AjustesArteSelo, DadosSelo, TamanhoSelo, TipoSelo } from '@cbb/shared';
import { CORES } from './cores';
import { Grade } from './grade';
import { escrever, letraMicro, letraMini } from './letras';

const SITE = 'claudebuildersbrasil.com';
const AVISO = 'Sem vínculo oficial com a Anthropic';
const LETRA = 8;
/** Extra height of the small seal when it has links. */
const LINHA_DOS_LINKS = 14;

/** Icons of the links page, one character per pixel. */
const ICONES = {
  discord: [
    '..##....##..',
    '.##########.',
    '############',
    '###..##..###',
    '###..##..###',
    '############',
    '############',
    '.###....###.',
    '..#......#..',
  ],
  github: [
    '...######...',
    '.##########.',
    '.##.####.##.',
    '###......###',
    '##........##',
    '##........##',
    '###......###',
    '####....####',
    '##.##..#####',
    '.##....####.',
    '.####..####.',
    '...##..##...',
  ],
};

interface Tema {
  frase: string;
  ceu: string;
  /** Color that the sky reaches near the ground, in each size. */
  horizonte: Record<TamanhoSelo, string>;
  morro: string;
  morroFundo: string;
  chao: string;
  borda: string;
  /** Light, base and dark tones. */
  moldura: [string, string, string];
  /** Where the middle of the capybara goes, in the large seal and in the close-up. */
  centro: Record<TamanhoSelo, number>;
  /** Background of the close-up of the small seal. */
  retrato: (altura: number) => Grade;
}

const TEMAS: Record<TipoSelo, Tema> = {
  projeto: {
    frase: 'é um Projeto da comunidade',
    ceu: CORES.ceu,
    horizonte: { pequeno: CORES.morroEscuro, grande: CORES.ceuClaro },
    morro: CORES.morro,
    morroFundo: CORES.morroEscuro,
    chao: CORES.chao,
    borda: CORES.grama,
    moldura: [CORES.laranjaClaro, CORES.laranja, CORES.laranjaEscuro],
    centro: { pequeno: 19, grande: 61 },
    retrato(altura) {
      const g = new Grade(48, altura, CORES.sol);
      g.degrade(CORES.sol, CORES.ocre, altura);
      g.elipse(23, 23, 22, 22, CORES.solClaro);
      return g;
    },
  },
  expert: {
    frase: 'é um expert da comunidade',
    ceu: CORES.azulEscuro,
    horizonte: { pequeno: CORES.azul, grande: CORES.azul },
    morro: CORES.azulEscuro,
    morroFundo: CORES.azul,
    chao: CORES.noiteEscura,
    borda: CORES.azulClaro,
    moldura: [CORES.solClaro, CORES.sol, CORES.ocre],
    centro: { pequeno: 29.5, grande: 62.5 },
    retrato(altura) {
      const g = new Grade(70, altura, CORES.azulEscuro);
      g.degrade(CORES.azulEscuro, CORES.azul, altura);
      g.elipse(24, 24, 25, 25, CORES.sol);
      g.elipse(24, 24, 21, 21, CORES.solClaro);
      return g;
    },
  },
};

/** The capybara of a type of seal. It is sent in the dashboard: none comes with the code. */
export interface Arte {
  capivara: Grade;
  ajustes: AjustesArteSelo;
}

const centralizar = ({ largura }: Grade, centro: number) => Math.round(centro - largura / 2);

interface Link {
  icone: keyof typeof ICONES;
  texto: string;
}

function linksDe({ github, discord }: DadosSelo): Link[] {
  const links: Link[] = [];
  if (github) links.push({ icone: 'github', texto: `github.com/${github}` });
  if (discord) {
    links.push({ icone: 'discord', texto: discord.includes('/') ? discord : `@${discord}` });
  }
  return links;
}

const larguraDosLinks = (links: Link[]) =>
  links.reduce((soma, { texto }) => soma + 16 + letraMini.medir(texto) + 12, -12);

function escreverLinks(g: Grade, x: number, y: number, links: Link[]) {
  let coluna = x;
  for (const { icone, texto } of links) {
    const desenho = ICONES[icone];
    g.texto(coluna, y + Math.floor((12 - desenho.length) / 2), desenho, { '#': CORES.creme });
    letraMini.escrever(g, coluna + 16, y + 3, texto, CORES.metal);
    coluna += 16 + letraMini.medir(texto) + 12;
  }
}

function estrela(g: Grade, x: number, y: number) {
  g.retangulo(x - 2, y, 5, 1, CORES.creme);
  g.retangulo(x, y - 2, 1, 5, CORES.creme);
}

/** Two pixels of color between two outlines, lit from above, with the corners cut. */
function moldura(g: Grade, [claro, base, escuro]: Tema['moldura']) {
  const { largura, altura } = g;
  const aro = (n: number, cor: string) => {
    g.retangulo(n, n, largura - 2 * n, 1, cor);
    g.retangulo(n, altura - 1 - n, largura - 2 * n, 1, cor);
    g.retangulo(n, n, 1, altura - 2 * n, cor);
    g.retangulo(largura - 1 - n, n, 1, altura - 2 * n, cor);
  };
  aro(0, CORES.contorno);
  aro(1, base);
  aro(2, base);
  aro(3, CORES.contorno);
  g.retangulo(1, 1, largura - 2, 1, claro);
  g.retangulo(1, altura - 2, largura - 2, 1, escuro);
  for (const direita of [false, true]) {
    for (const embaixo of [false, true]) {
      const ponto = (i: number, j: number, cor: string | null) =>
        g.ponto(direita ? largura - 1 - i : i, embaixo ? altura - 1 - j : j, cor);
      ponto(0, 0, null);
      ponto(1, 0, null);
      ponto(0, 1, null);
      ponto(1, 1, CORES.contorno);
      ponto(3, 3, base);
      ponto(4, 3, CORES.contorno);
      ponto(3, 4, CORES.contorno);
      ponto(4, 4, CORES.contorno);
    }
  }
}

function chao(g: Grade, y: number, tema: Tema) {
  g.retangulo(0, y, g.largura, g.altura - y, tema.chao);
  g.retangulo(0, y, g.largura, 2, tema.borda);
  for (let i = 5; i < g.largura; i += 11) g.retangulo(i, y - 2, 1 + (i % 2), 2, tema.borda);
}

/** The site at the left and the notice at the right, the same in both sizes. */
function rodape(g: Grade, x: number, y: number) {
  letraMini.escrever(g, x, y, SITE, CORES.laranjaClaro);
  const inicio = g.largura - 10 - letraMicro.medir(AVISO);
  letraMicro.escrever(g, inicio, y + 1, AVISO, CORES.metalEscuro);
}

function desenharPequeno(nome: string, tema: Tema, links: Link[], { capivara, ajustes }: Arte) {
  const extra = links.length ? LINHA_DOS_LINKS : 0;
  const retrato = tema.retrato(48 + extra);
  retrato.colar(
    capivara,
    centralizar(capivara, tema.centro.pequeno) + ajustes.rostoX,
    4 + ajustes.rostoY,
  );
  const divisa = retrato.largura + 4;
  const x = divisa + 12;
  const largura = x + Math.max(236, nome.length * LETRA, larguraDosLinks(links)) + 28;
  const base = 38 + extra;
  const g = new Grade(largura, 56 + extra, tema.ceu);
  g.degrade(tema.ceu, tema.horizonte.pequeno, base);
  g.elipse(largura - 44, base + 6, 40, 14, tema.morroFundo);
  g.elipse(largura - 8, base + 6, 32, 20, tema.morro);
  estrela(g, largura - 14, 13);
  chao(g, base, tema);
  g.colar(retrato, 4, 4);
  escrever(g, x, 10, nome, CORES.sol);
  letraMini.escrever(g, x, 24, tema.frase, CORES.creme);
  escreverLinks(g, x, 35, links);
  rodape(g, x, base + 5);
  moldura(g, tema.moldura);
  // Between the portrait and the texts, in the color of the frame.
  g.retangulo(divisa, 3, 4, 50 + extra, CORES.contorno);
  g.retangulo(divisa + 1, 2, 2, 52 + extra, tema.moldura[1]);
  return g;
}

/** A long name goes in two lines, broken where they get closest to the same length. */
function quebrar(nome: string) {
  if (nome.length <= 16) return [nome];
  const palavras = nome.split(' ');
  const opcoes = palavras
    .slice(1)
    .map((_, i) => [palavras.slice(0, i + 1).join(' '), palavras.slice(i + 1).join(' ')]);
  const maior = (linhas: string[]) => Math.max(...linhas.map((l) => l.length));
  return [[nome], ...opcoes].sort((a, b) => maior(a) - maior(b))[0]!;
}

function desenharGrande(nome: string, tema: Tema, links: Link[], { capivara, ajustes }: Arte) {
  const linhas = quebrar(nome);
  const textos = Math.max(...linhas.map((l) => l.length * LETRA * 2), larguraDosLinks(links));
  const largura = Math.max(256, textos) + 144;
  const base = 126;
  const x = 124;
  const g = new Grade(largura, 150, tema.ceu);
  g.degrade(tema.ceu, tema.horizonte.grande, base);
  g.elipse(62, 72, 48, 48, CORES.sol);
  g.elipse(62, 72, 42, 42, CORES.solClaro);
  g.elipse(largura - 60, base + 8, 92, 24, tema.morroFundo);
  g.elipse(largura - 6, base + 8, 60, 34, tema.morro);
  g.elipse(0, base + 8, 46, 26, tema.morro);
  estrela(g, largura - 18, 18);
  estrela(g, 132, 16);
  g.ponto(largura - 34, 28, CORES.creme);
  g.ponto(largura - 76, 14, CORES.creme);
  g.ponto(176, 20, CORES.creme);
  g.ponto(14, 16, CORES.creme);
  chao(g, base, tema);
  g.colar(
    capivara,
    centralizar(capivara, tema.centro.grande) + ajustes.grandeX,
    base + 4 - capivara.altura,
  );

  const alturaDosTextos = linhas.length * 22 + 14 + (links.length ? 22 : 0);
  let y = Math.round((base + 2 - alturaDosTextos) / 2);
  for (const linha of linhas) {
    escrever(g, x, y, linha, CORES.sol, 2);
    y += 22;
  }
  escrever(g, x, y + 4, tema.frase, CORES.creme);
  escreverLinks(g, x, y + 22, links);
  rodape(g, 12, base + 8);
  moldura(g, tema.moldura);
  return g;
}

/**
 * Draws a seal. The same texts and the same capybara must always give the same pixels: they are what tells an
 * authentic seal from a fake one, so a change here leaves the images already issued apart from
 * the ones drawn again. The tests keep the signature of a seal of each type to catch that.
 */
export function desenharSelo(dados: DadosSelo, tamanho: TamanhoSelo, arte: Arte): Grade {
  const desenhar = tamanho === 'pequeno' ? desenharPequeno : desenharGrande;
  return desenhar(dados.nome, TEMAS[dados.tipo], linksDe(dados), arte);
}
