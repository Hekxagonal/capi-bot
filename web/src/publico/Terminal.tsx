import '@fontsource/press-start-2p/latin-400.css';
import './terminal.css';
import type { ReactNode } from 'react';
import { Icone } from './Icone';

interface Props {
  titulo: ReactNode;
  /** Below the line while it is closed. What opens takes its place. */
  previa?: string;
  className?: string;
  /** What opens. Without it, the terminal is only the line. */
  children?: ReactNode;
}

/** A dark terminal of one line, that opens on a click. */
export function Terminal({ titulo, previa, className = '', children }: Props) {
  const classe = `terminal ${className}`.trim();
  const linha = (
    <>
      <span className="terminal-linha">
        <span className="terminal-sinal" aria-hidden>
          &gt;
        </span>
        <span className="terminal-titulo">{titulo}</span>
        <i className="terminal-cursor" aria-hidden />
        {children && <Icone nome="abrir" cor="#8b93a7" />}
      </span>
      {previa && <span className="terminal-previa">{previa}</span>}
    </>
  );

  if (!children) {
    return (
      <div className={classe} data-calma>
        {linha}
      </div>
    );
  }
  return (
    <details className={classe} data-calma>
      <summary>{linha}</summary>
      {children}
    </details>
  );
}
