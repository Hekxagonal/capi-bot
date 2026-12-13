import '@fontsource/press-start-2p/latin-400.css';
import './links.css';
import { useEffect, useRef } from 'react';
import capivara from '../assets/capi-energetico.png';
import { desenharCenario, ESCALA } from './cenario';

// Icons are drawn on a small grid, one character for each pixel.
const ICONES = {
  discord: [
    '..##....##..',
    '.##########.',
    '############',
    '###..##..###',
    '###..##..###',
    '############',
    '############',
    '.###....###.',
    '..#......#..',
  ],
  blog: [
    '.#######....',
    '.########...',
    '.#########..',
    '.##########.',
    '.##########.',
    '.#......###.',
    '.##########.',
    '.#......###.',
    '.##########.',
    '.#....#####.',
    '.##########.',
    '.##########.',
  ],
  github: [
    '...######...',
    '.##########.',
    '.##.####.##.',
    '###......###',
    '##........##',
    '##........##',
    '###......###',
    '####....####',
    '##.##..#####',
    '.##....####.',
    '.####..####.',
    '...##..##...',
  ],
};

interface Atalho {
  nome: string;
  descricao: string;
  url: string;
  /** Color of the icon: the brand's own, when the link goes to another site. */
  cor: string;
  icone: keyof typeof ICONES;
}

/** The buttons of the page, in order. One without an address is left out. */
const ATALHOS: Atalho[] = [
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
    nome: 'Código da Capi',
    descricao: 'O código-fonte do bot',
    url: 'https://github.com/Hekxagonal/capi-bot',
    cor: '#181717',
    icone: 'github',
  },
];

function Icone({ nome, cor }: { nome: keyof typeof ICONES; cor: string }) {
  const linhas = ICONES[nome];
  return (
    <svg
      className="links-icone"
      viewBox={`0 0 12 ${linhas.length}`}
      shapeRendering="crispEdges"
      fill={cor}
      aria-hidden
    >
      {linhas.flatMap((linha, y) =>
        [...linha].map((c, x) =>
          c === '#' ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} /> : null,
        ),
      )}
    </svg>
  );
}

export function Links() {
  const pagina = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const mascote = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const desenhar = () => {
      if (!pagina.current || !tela.current || !mascote.current) return;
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
      const capi = area(mascote.current);
      const largura = Math.ceil(origem.width / ESCALA);
      const altura = Math.ceil(origem.height / ESCALA);
      tela.current.style.width = `${largura * ESCALA}px`;
      tela.current.style.height = `${altura * ESCALA}px`;
      desenharCenario(tela.current, {
        largura,
        altura,
        luz: {
          x: capi.x + Math.round(capi.largura / 2),
          y: capi.y + Math.round(capi.altura * 0.52),
          raio: Math.round(capi.largura * 0.56),
        },
        calmas: [...pagina.current.querySelectorAll('[data-calma]')].map(area),
      });
    };
    const observador = new ResizeObserver(desenhar);
    observador.observe(pagina.current!);
    // The mascot moves down when the font arrives and the text above it changes height.
    observador.observe(mascote.current!.parentElement!);
    return () => observador.disconnect();
  }, []);

  return (
    <div className="links" ref={pagina}>
      <canvas className="links-cenario" ref={tela} aria-hidden />
      <main className="links-conteudo">
        <h1 className="links-titulo" data-calma>
          Capi
        </h1>
        <p className="links-descricao" data-calma>
          O bot da Claude Builders Brasil
        </p>
        <div className="links-mascote" ref={mascote} data-calma>
          <img
            src={capivara}
            width={896}
            height={1038}
            alt="Capivara de boné laranja pulando com uma lata de energético"
          />
        </div>
        <nav className="links-atalhos" aria-label="Links" data-calma>
          {ATALHOS.filter((a) => a.url).map((a) => (
            <a
              key={a.nome}
              className="links-atalho"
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
      </main>
    </div>
  );
}
