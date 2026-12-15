import '@fontsource/press-start-2p/latin-400.css';
import './fundo.css';
import './prompts.css';
import type { RefObject } from 'react';
import { useCopiar } from './copiar';

interface Props {
  texto: string;
  /** Where the text is on the screen: it gets selected when the browser refuses to copy. */
  bloco: RefObject<HTMLElement | null>;
}

export function CopiarPrompt({ texto, bloco }: Props) {
  const { copiado, copiar } = useCopiar(() => {
    if (bloco.current) window.getSelection()?.selectAllChildren(bloco.current);
  });
  return (
    <button type="button" className="prompts-botao pixel-caixa" onClick={() => void copiar(texto)}>
      <span aria-live="polite">{copiado ? 'Copiado!' : 'Copiar prompt'}</span>
    </button>
  );
}
