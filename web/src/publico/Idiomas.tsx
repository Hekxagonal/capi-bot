import { IDIOMAS_SELO, type IdiomaSelo } from '@cbb/shared';
import { useEffect } from 'react';
import { comIdioma } from './idioma';

const IDIOMAS = Object.entries(IDIOMAS_SELO) as [IdiomaSelo, string][];

/** Links to the same page in each language. */
export function Idiomas({ atual }: { atual: IdiomaSelo }) {
  useEffect(() => {
    document.documentElement.lang = atual === 'pt' ? 'pt-BR' : 'en';
  }, [atual]);

  return (
    <nav className="selo-opcoes selo-idiomas" aria-label="Idioma / Language" data-calma>
      {IDIOMAS.map(([idioma, nome]) => (
        <a
          key={idioma}
          className="pixel-caixa"
          href={comIdioma(window.location.href, idioma)}
          hrefLang={idioma}
          lang={idioma}
          aria-current={idioma === atual || undefined}
        >
          {nome}
        </a>
      ))}
    </nav>
  );
}
