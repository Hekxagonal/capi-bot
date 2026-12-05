import { useLayoutEffect, useRef } from 'react';
import { useCurrentFrame } from 'remotion';
import type { Grade } from '../pixel.mjs';

const ESCALA = 5;
const QUADROS_POR_PASSO = 3; // 10 desenhos por segundo em vídeo de 30

/** Desenha a cena em pixels e amplia 5 vezes, sem suavização. */
export const Pixels = ({ desenhar }: { desenhar: (passo: number) => Grade }) => {
  const passo = Math.floor(useCurrentFrame() / QUADROS_POR_PASSO);
  const tela = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const contexto = tela.current?.getContext('2d');
    if (!contexto) return;
    const grade = desenhar(passo);
    contexto.canvas.width = grade.largura;
    contexto.canvas.height = grade.altura;
    contexto.canvas.style.width = `${grade.largura * ESCALA}px`;
    const imagem = contexto.createImageData(grade.largura, grade.altura);
    const cores = new DataView(imagem.data.buffer);
    grade.pixels.forEach((cor: string | null, i: number) => {
      if (cor) cores.setUint32(i * 4, parseInt(cor.slice(1), 16) * 256 + 255);
    });
    contexto.putImageData(imagem, 0, 0);
  }, [desenhar, passo]);

  return <canvas ref={tela} style={{ position: 'absolute', imageRendering: 'pixelated' }} />;
};
