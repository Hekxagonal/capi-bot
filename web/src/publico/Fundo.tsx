import '@fontsource/press-start-2p/latin-400.css';
import './fundo.css';
import { useEffect, useRef, type PropsWithChildren, type RefObject } from 'react';
import { desenharCenario, ESCALA } from './cenario';

interface Props {
  className: string;
  /** Element that gets the light behind it. Without it, the sky has no light. */
  luz?: RefObject<HTMLElement | null>;
}

/** A page over the pixel art sky. Elements marked with data-calma get no stars behind them. */
export function Fundo({ className, luz, children }: PropsWithChildren<Props>) {
  const pagina = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const desenhar = () => {
      if (!pagina.current || !tela.current) return;
      const origem = pagina.current.getBoundingClientRect();
      const area = (elemento: Element) => {
        const r = elemento.getBoundingClientRect();
        return {
          x: Math.floor((r.left - origem.left) / ESCALA),
          y: Math.floor((r.top - origem.top) / ESCALA),
          largura: Math.ceil(r.width / ESCALA),
          altura: Math.ceil(r.height / ESCALA),
        };
      };
      const iluminado = luz?.current && area(luz.current);
      const largura = Math.ceil(origem.width / ESCALA);
      const altura = Math.ceil(origem.height / ESCALA);
      tela.current.style.width = `${largura * ESCALA}px`;
      tela.current.style.height = `${altura * ESCALA}px`;
      desenharCenario(tela.current, {
        largura,
        altura,
        luz: iluminado
          ? {
              x: iluminado.x + Math.round(iluminado.largura / 2),
              y: iluminado.y + Math.round(iluminado.altura * 0.52),
              raio: Math.round(iluminado.largura * 0.56),
            }
          : null,
        calmas: [...pagina.current.querySelectorAll('[data-calma]')].map(area),
      });
    };
    const observador = new ResizeObserver(desenhar);
    // The content changes height when the font or the data arrives, and everything moves.
    for (const elemento of [pagina.current!, ...pagina.current!.children]) {
      observador.observe(elemento);
    }
    return () => observador.disconnect();
  }, [luz]);

  return (
    <div className={`cenario ${className}`} ref={pagina}>
      <canvas className="cenario-tela" ref={tela} aria-hidden />
      {children}
    </div>
  );
}
