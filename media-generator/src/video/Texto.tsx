import { loadFont } from '@remotion/google-fonts/PressStart2P';
import type { CSSProperties } from 'react';
import { useCurrentFrame } from 'remotion';

const { fontFamily } = loadFont('normal', { weights: ['400'], subsets: ['latin'] });

type Props = {
  children: string;
  /** Múltiplo de 8, para a letra cair na grade de pixels. */
  tamanho: number;
  linha: number;
  cor: string;
  /** Quadro em que o texto começa a ser digitado. */
  inicio?: number;
  letrasPorQuadro?: number;
  style?: CSSProperties;
};

export const Texto = ({
  children,
  tamanho,
  linha,
  cor,
  inicio = 0,
  letrasPorQuadro = 1,
  style,
}: Props) => {
  const letras = Math.max(0, Math.floor((useCurrentFrame() - inicio) * letrasPorQuadro));
  return (
    <div
      style={{
        fontFamily,
        fontSize: tamanho,
        lineHeight: `${linha}px`,
        color: cor,
        whiteSpace: 'pre',
        fontVariantLigatures: 'none',
        ...style,
      }}
    >
      {children.slice(0, letras)}
      <span style={{ opacity: 0 }}>{children.slice(letras)}</span>
    </div>
  );
};
