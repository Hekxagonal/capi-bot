import './terminal.css';
import type { PromptPublico } from '@cbb/shared';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CopiarPrompt } from './CopiarPrompt';
import { useDados } from './dados';
import { Icone } from './Icone';

const MAXIMO_LINHAS = 6;
const MAXIMO_LETRAS = 320;

/** The beginning of a prompt, cut at the end of a word. */
export function comecoDoPrompt(texto: string) {
  const linhas = texto.trim().split('\n').slice(0, MAXIMO_LINHAS).join('\n');
  if (linhas.length <= MAXIMO_LETRAS) return linhas.trimEnd();
  return linhas.slice(0, MAXIMO_LETRAS).replace(/\s+\S*$/, '');
}

function Popup({ prompt, aoFechar }: { prompt: PromptPublico; aoFechar: () => void }) {
  const janela = useRef<HTMLDialogElement>(null);
  const texto = useRef<HTMLPreElement>(null);

  useEffect(() => janela.current?.showModal(), []);

  // Outside the post, so that the styles of its text do not reach the popup.
  return createPortal(
    <dialog
      ref={janela}
      className="terminal-popup"
      aria-label={prompt.titulo}
      onClose={aoFechar}
      // The dialog itself is only hit outside the window, which covers all of it.
      onClick={(e) => e.target === e.currentTarget && janela.current?.close()}
    >
      <div className="terminal-janela">
        <div className="terminal-barra">
          <span className="terminal-titulo">{prompt.titulo}</span>
          <button
            type="button"
            className="terminal-fechar"
            aria-label="Fechar"
            onClick={() => janela.current?.close()}
          >
            <Icone nome="fechar" cor="currentColor" />
          </button>
        </div>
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
      </div>
    </dialog>,
    document.body,
  );
}

/** A prompt inside a post: a terminal with part of it, that opens the whole prompt. */
export function CitacaoDePrompt({ slug, trecho }: { slug: string; trecho: string }) {
  const { dados: prompt, erro } = useDados<PromptPublico>(`/api/publico/prompts/${slug}`);
  const [aberto, setAberto] = useState(false);
  const mostrado = trecho.trim() || (prompt ? comecoDoPrompt(prompt.texto) : '');
  const cortado = !!prompt && mostrado !== prompt.texto.trim();
  const aviso = erro
    ? 'Não foi possível carregar este prompt.'
    : prompt === null
      ? 'Este prompt não está publicado.'
      : 'Carregando…';

  return (
    <div className="terminal">
      <button
        type="button"
        className="terminal-janela"
        disabled={!prompt}
        aria-haspopup="dialog"
        aria-label={prompt ? `Abrir o prompt ${prompt.titulo}` : undefined}
        onClick={() => setAberto(true)}
      >
        <span className="terminal-barra">
          <span className="terminal-luzes" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span className="terminal-titulo">{prompt?.titulo ?? 'Prompt'}</span>
        </span>
        <span className={`terminal-tela${cortado ? ' terminal-cortado' : ''}`}>
          <span className="terminal-sinal" aria-hidden>
            {'>'}
          </span>
          <span className="terminal-texto">
            {mostrado || aviso}
            {prompt && <i className="terminal-cursor" aria-hidden />}
          </span>
        </span>
        {prompt && <span className="terminal-rodape">Abrir o prompt</span>}
      </button>
      {aberto && prompt && <Popup prompt={prompt} aoFechar={() => setAberto(false)} />}
    </div>
  );
}
