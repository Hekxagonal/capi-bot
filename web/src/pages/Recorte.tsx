import { LADO_RECORTE_SELO } from '@cbb/shared';
import { Flex, Slider, theme, Typography } from 'antd';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { xadrez } from './Sprites';

/** A square over the drawing, in pixels of it. */
export interface Quadrado {
  x: number;
  y: number;
  lado: number;
}

interface Props {
  /** Address of the drawing, with one image pixel for each pixel of it. */
  src: string;
  /** Null: centered, a little above the head. */
  valor: Quadrado | null;
  aoMudar: (quadrado: Quadrado) => void;
}

const { minimo: MINIMO, padrao: PADRAO, maximo: MAXIMO } = LADO_RECORTE_SELO;
/** Room around the drawing, so the square can take some sky. */
const FOLGA = 12;
const PASSOS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
/** Each corner, as the side of the square where it is: 0 is left or top, 1 is right or bottom. */
const CANTOS = [
  { cx: 0, cy: 0, cursor: 'nwse-resize' },
  { cx: 1, cy: 0, cursor: 'nesw-resize' },
  { cx: 0, cy: 1, cursor: 'nesw-resize' },
  { cx: 1, cy: 1, cursor: 'nwse-resize' },
] as const;

type Gesto =
  /** Where the square was grabbed, from its corner. */
  | { tipo: 'mover'; dx: number; dy: number }
  /** The opposite corner, which stays where it is, and the way the square grows from it. */
  | { tipo: 'esticar'; ancora: { x: number; y: number }; cx: 0 | 1; cy: 0 | 1 };

const limitar = (valor: number, minimo: number, maximo: number) =>
  Math.round(Math.min(Math.max(valor, minimo), maximo));

/** A square to drag and resize over the drawing: what is inside it goes in the small seal. */
export function Recorte({ src, valor, aoMudar }: Props) {
  const { token } = theme.useToken();
  const area = useRef<HTMLDivElement>(null);
  const [tamanho, setTamanho] = useState<{ largura: number; altura: number } | null>(null);
  const gesto = useRef<Gesto | null>(null);

  const { largura, altura } = tamanho ?? { largura: PADRAO, altura: PADRAO };
  // The area is a square too, so the crop can take the whole drawing, whatever its shape is.
  const total = Math.min(Math.max(largura, altura) + 2 * FOLGA, MAXIMO);
  const margem = {
    x: Math.floor((total - largura) / 2),
    y: Math.floor((total - altura) / 2),
  };
  const atual = valor ?? { x: Math.round((largura - PADRAO) / 2), y: -4, lado: PADRAO };
  const fim = { x: total - margem.x, y: total - margem.y };

  const mudar = ({ x, y, lado }: Quadrado) => {
    const novo = {
      lado,
      x: limitar(x, -margem.x, fim.x - lado),
      y: limitar(y, -margem.y, fim.y - lado),
    };
    if (novo.x !== atual.x || novo.y !== atual.y || lado !== atual.lado) aoMudar(novo);
  };
  /** Grows or shrinks around the middle. */
  const mudarLado = (lado: number) =>
    mudar({
      lado,
      x: atual.x + (atual.lado - lado) / 2,
      y: atual.y + (atual.lado - lado) / 2,
    });

  const pontoDe = (e: PointerEvent) => {
    const caixa = area.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - caixa.left) / caixa.width) * total - margem.x,
      y: ((e.clientY - caixa.top) / caixa.height) * total - margem.y,
    };
  };

  function aoPegar(e: PointerEvent<HTMLDivElement>) {
    if (!tamanho || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const canto = CANTOS[Number((e.target as HTMLElement).dataset.canto ?? -1)];
    if (canto) {
      const { cx, cy } = canto;
      const ancora = {
        x: atual.x + (cx ? 0 : atual.lado),
        y: atual.y + (cy ? 0 : atual.lado),
      };
      gesto.current = { tipo: 'esticar', ancora, cx, cy };
      return;
    }
    const { x, y } = pontoDe(e);
    const [dx, dy] = [x - atual.x, y - atual.y];
    const dentro = dx >= 0 && dy >= 0 && dx < atual.lado && dy < atual.lado;
    const meio = atual.lado / 2;
    gesto.current = { tipo: 'mover', dx: dentro ? dx : meio, dy: dentro ? dy : meio };
    // A click outside brings the square there.
    if (!dentro) mudar({ ...atual, x: x - meio, y: y - meio });
  }

  function aoArrastar(e: PointerEvent) {
    const feito = gesto.current;
    if (!feito) return;
    const { x, y } = pontoDe(e);
    if (feito.tipo === 'mover') return mudar({ ...atual, x: x - feito.dx, y: y - feito.dy });
    const { ancora, cx, cy } = feito;
    const cabe = Math.min(
      cx ? fim.x - ancora.x : ancora.x + margem.x,
      cy ? fim.y - ancora.y : ancora.y + margem.y,
    );
    const puxado = Math.max(cx ? x - ancora.x : ancora.x - x, cy ? y - ancora.y : ancora.y - y);
    const lado = limitar(puxado, MINIMO, cabe);
    mudar({ lado, x: cx ? ancora.x : ancora.x - lado, y: cy ? ancora.y : ancora.y - lado });
  }

  function aoTeclar(e: KeyboardEvent) {
    const passo = PASSOS[e.key];
    if (!passo) return;
    e.preventDefault();
    const vezes = e.shiftKey ? 8 : 1;
    mudar({ ...atual, x: atual.x + passo[0] * vezes, y: atual.y + passo[1] * vezes });
  }

  const soltar = () => {
    gesto.current = null;
  };
  const porcento = (pixels: number) => `${(pixels / total) * 100}%`;

  return (
    <Flex vertical gap="small">
      <div
        ref={area}
        onPointerDown={aoPegar}
        onPointerMove={aoArrastar}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        style={{
          ...xadrez(token.colorFillSecondary),
          position: 'relative',
          overflow: 'hidden',
          width: '100%',
          aspectRatio: '1',
          borderRadius: token.borderRadius,
          // The finger moves the square instead of scrolling the page.
          touchAction: 'none',
          userSelect: 'none',
          cursor: 'pointer',
        }}
      >
        <img
          src={src}
          alt=""
          draggable={false}
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) =>
            setTamanho({ largura: naturalWidth, altura: naturalHeight })
          }
          style={{
            position: 'absolute',
            left: porcento(margem.x),
            top: porcento(margem.y),
            width: porcento(largura),
            height: porcento(altura),
            imageRendering: 'pixelated',
            visibility: tamanho ? 'visible' : 'hidden',
          }}
        />
        {tamanho && (
          <div
            role="group"
            tabIndex={0}
            aria-label="Recorte do rosto. Arraste, ou use as setas do teclado para mover."
            onKeyDown={aoTeclar}
            style={{
              position: 'absolute',
              left: porcento(atual.x + margem.x),
              top: porcento(atual.y + margem.y),
              width: porcento(atual.lado),
              height: porcento(atual.lado),
              boxSizing: 'border-box',
              border: `2px solid ${token.colorPrimary}`,
              // Darkens everything that stays out of the seal.
              boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.6)',
              cursor: 'move',
            }}
          >
            {CANTOS.map(({ cx, cy, cursor }, i) => (
              // Larger than it looks, so a finger can grab it.
              <span
                key={cursor + cx}
                data-canto={i}
                style={{
                  position: 'absolute',
                  left: `${cx * 100}%`,
                  top: `${cy * 100}%`,
                  width: 28,
                  height: 28,
                  transform: 'translate(-50%, -50%)',
                  cursor,
                  background: `linear-gradient(${token.colorPrimary}, ${token.colorPrimary}) center / 12px 12px no-repeat`,
                }}
              />
            ))}
          </div>
        )}
      </div>
      <label>
        <Typography.Text type="secondary">Tamanho do recorte</Typography.Text>
        <Slider
          min={MINIMO}
          max={total}
          value={atual.lado}
          disabled={!tamanho}
          onChange={mudarLado}
          tooltip={{ open: false }}
          ariaLabelForHandle="Tamanho do recorte"
        />
      </label>
    </Flex>
  );
}
