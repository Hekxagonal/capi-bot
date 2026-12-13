// Colors of the community's pixel art that this public page shows.
export const CORES = {
  contorno: '#2b1a1c',
  ceu: '#123b36',
  ceuClaro: '#184d45',
  morro: '#1f6654',
  morroEscuro: '#174f43',
  chao: '#0b2826',
  grama: '#2f8a63',
  sol: '#f7c548',
  solClaro: '#ffdf7e',
  laranja: '#d97757',
  laranjaEscuro: '#a94f37',
  creme: '#fbeecb',
};

/** Screen pixels for each pixel of the drawing. */
export const ESCALA = 4;

const TRAMA = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const CHAO = 8;

/** True where the 4x4 Bayer pattern lets a fraction between 0 and 1 show. */
const pontilha = (x: number, y: number, fracao: number) =>
  fracao > (TRAMA[(y & 3) * 4 + (x & 3)]! + 0.5) / 16;

// The same seed always gives the same stars, so they stay put when the page is redrawn.
function sorteio(semente: number) {
  let s = semente;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export interface Luz {
  x: number;
  y: number;
  raio: number;
}

export interface Area {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

interface Cena {
  largura: number;
  altura: number;
  luz: Luz | null;
  /** Where text and buttons are: no star is drawn there. */
  calmas: Area[];
}

/** Draws the night sky, the light behind the mascot, the hills and the ground. */
export function desenharCenario(tela: HTMLCanvasElement, { largura, altura, luz, calmas }: Cena) {
  tela.width = largura;
  tela.height = altura;
  const ctx = tela.getContext('2d');
  if (!ctx) return;
  const ponto = (x: number, y: number, cor: string, l = 1, a = 1) => {
    ctx.fillStyle = cor;
    ctx.fillRect(x, y, l, a);
  };

  const ceu = [CORES.ceuClaro, CORES.ceu, CORES.chao];
  for (let y = 0; y < altura; y++) {
    const posicao = (y / altura) * (ceu.length - 1);
    const faixa = Math.min(Math.floor(posicao), ceu.length - 2);
    // Eight steps per color change, so the dither shows as bands.
    const fracao = Math.floor((posicao - faixa) * 8) / 8;
    for (let x = 0; x < largura; x++) {
      ponto(x, y, ceu[pontilha(x, y, fracao) ? faixa + 1 : faixa]!);
    }
  }

  const acaso = sorteio(largura * 31 + 7);
  const estrelas = Math.round((largura * altura) / 700);
  for (let i = 0; i < estrelas; i++) {
    const x = Math.floor(acaso() * largura);
    const y = Math.floor(acaso() * altura * 0.8);
    const grande = acaso() < 0.25;
    const livre = calmas.every(
      (a) => x < a.x - 3 || x > a.x + a.largura + 2 || y < a.y - 3 || y > a.y + a.altura + 2,
    );
    if (!livre) continue;
    ponto(x, y, CORES.creme);
    if (grande) {
      ponto(x - 2, y, CORES.sol, 5, 1);
      ponto(x, y - 2, CORES.sol, 1, 5);
      ponto(x, y, CORES.creme);
    }
  }

  for (let y = -(luz?.raio ?? 0); luz && y <= luz.raio; y++) {
    for (let x = -luz.raio; x <= luz.raio; x++) {
      const distancia = Math.hypot(x, y);
      if (distancia > luz.raio) continue;
      // Green, so the yellow sparks around the mascot still show in front of it.
      const borda = (luz.raio - distancia) / 3;
      if (!pontilha(luz.x + x, luz.y + y, borda)) continue;
      ponto(luz.x + x, luz.y + y, distancia > luz.raio * 0.7 ? CORES.morro : CORES.grama);
    }
  }

  const base = altura - CHAO;
  for (let x = 0; x < largura; x++) {
    const fundo = Math.round(14 + 7 * Math.sin(x / 23) + 3 * Math.sin(x / 9 + 2));
    const frente = Math.round(7 + 4 * Math.sin(x / 15 + 4) + 2 * Math.sin(x / 6));
    ponto(x, base - fundo, CORES.morroEscuro, 1, fundo);
    for (let y = base - frente; y < base; y++) {
      // The front hill fades into the back one instead of ending in a hard line.
      const fracao = Math.min(1, (y - (base - frente) + 1) / 4);
      if (pontilha(x, y, fracao)) ponto(x, y, CORES.morro);
    }
  }
  ponto(0, base, CORES.chao, largura, CHAO);
  ponto(0, base, CORES.grama, largura, 2);
}
