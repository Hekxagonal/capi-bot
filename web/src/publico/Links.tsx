import './links.css';
import { useRef, useState } from 'react';
import { Fundo } from './Fundo';
import { Icone, type NomeDoIcone } from './Icone';

interface Atalho {
  nome: string;
  descricao: string;
  url: string;
  /** Color of the icon: the brand's own, when the link goes to another site. */
  cor: string;
  icone: NomeDoIcone;
}

/** The buttons of the page, in order, one group for each column. */
const GRUPOS: { titulo: string; icone: NomeDoIcone; atalhos: Atalho[] }[] = [
  {
    titulo: 'Links',
    icone: 'link',
    atalhos: [
      {
        nome: 'Discord',
        descricao: 'Entre na comunidade',
        url: 'https://discord.gg/e9jUpwSrx4',
        cor: '#5865f2',
        icone: 'discord',
      },
      {
        nome: 'Blog',
        descricao: 'Posts da comunidade',
        url: '/blog',
        cor: '#a94f37',
        icone: 'blog',
      },
      {
        nome: 'Prompts',
        descricao: 'Prontos para copiar',
        url: '/prompts',
        cor: '#2b1a1c',
        icone: 'prompts',
      },
      {
        nome: 'Selos',
        descricao: 'Confira se um selo é oficial',
        url: '/selos',
        cor: '#2f8a63',
        icone: 'selo',
      },
    ],
  },
  {
    titulo: 'Projetos da Comunidade',
    icone: 'github',
    atalhos: [
      {
        nome: 'Capi',
        descricao: 'O bot da comunidade',
        url: 'https://github.com/Hekxagonal/capi-bot',
        cor: '#8a5230',
        icone: 'capi',
      },
      {
        nome: 'Barro',
        descricao: 'MCP para agentes modelarem em 3D',
        url: 'https://github.com/Hekxagonal/barro',
        cor: '#c2683f',
        icone: 'barro',
      },
    ],
  },
];

export function Links() {
  const mascote = useRef<HTMLDivElement>(null);
  // The default sprite of the dashboard. Without one, the page goes without the capybara.
  const [semCapivara, setSemCapivara] = useState(false);
  return (
    <Fundo className="links" luz={semCapivara ? undefined : mascote}>
      <main className="links-conteudo">
        <h1 className="links-titulo" data-calma>
          Capi
        </h1>
        <p className="links-descricao" data-calma>
          O bot da Claude Builders Brasil
        </p>
        {!semCapivara && (
          <div className="links-mascote" ref={mascote} data-calma>
            <img
              src="/api/publico/capivara.png"
              alt="Capi, a capivara da comunidade"
              onError={() => setSemCapivara(true)}
            />
          </div>
        )}
        <div className="links-grupos">
          {GRUPOS.map((grupo) => (
            <nav key={grupo.titulo} className="links-atalhos" aria-label={grupo.titulo} data-calma>
              <h2 className="links-grupo">
                <Icone nome={grupo.icone} cor="currentColor" />
                {grupo.titulo}
              </h2>
              {grupo.atalhos.map((a) => (
                <a
                  key={a.nome}
                  className="links-atalho pixel-caixa"
                  href={a.url}
                  // Only links to other sites open in a new tab.
                  {...(a.url.startsWith('/') ? {} : { target: '_blank', rel: 'noreferrer' })}
                >
                  <Icone nome={a.icone} cor={a.cor} />
                  <span>
                    {a.nome}
                    <small>{a.descricao}</small>
                  </span>
                </a>
              ))}
            </nav>
          ))}
        </div>
      </main>
    </Fundo>
  );
}
