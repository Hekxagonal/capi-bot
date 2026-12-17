import type { PromptPublico } from '@cbb/shared';
import { useRef } from 'react';
import { CopiarPrompt } from './CopiarPrompt';
import { useDados } from './dados';
import { Terminal } from './Terminal';

/** A prompt inside a post: a terminal with its title, that opens the whole prompt. */
export function CitacaoDePrompt({ slug, trecho }: { slug: string; trecho: string }) {
  const { dados: prompt, erro } = useDados<PromptPublico>(`/api/publico/prompts/${slug}`);
  const texto = useRef<HTMLPreElement>(null);
  const aviso = erro
    ? 'Não foi possível carregar este prompt.'
    : prompt === null
      ? 'Este prompt não está publicado.'
      : 'Carregando…';

  return (
    <Terminal titulo={prompt?.titulo ?? aviso} previa={trecho.trim()}>
      {prompt && (
        <>
          {/* With the focus here, the keyboard scrolls a long text. */}
          <pre className="terminal-tela" ref={texto} tabIndex={0}>
            {prompt.texto}
          </pre>
          <div className="terminal-acoes">
            <CopiarPrompt texto={prompt.texto} bloco={texto} />
            {/* In a new tab, so the reader does not lose the place in the post. */}
            <a
              className="prompts-botao pixel-caixa"
              href={`/prompts/${prompt.slug}`}
              target="_blank"
              rel="noreferrer"
            >
              Ver página
            </a>
          </div>
        </>
      )}
    </Terminal>
  );
}
