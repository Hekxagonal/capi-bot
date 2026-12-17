import './links.css';
import './selo.css';
import {
  FRASES_SELO,
  htmlDoSelo,
  imagemNoIdioma,
  linksDoSelo,
  TAMANHOS_SELO,
  type ContribuicoesDoSelo,
  type RedeSelo,
  type SeloPublico,
  type TamanhoSelo,
  type TipoSelo,
} from '@cbb/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { useCopiar } from './copiar';
import { useDados } from './dados';
import { Fundo } from './Fundo';
import { Icone, type NomeDoIcone } from './Icone';
import { comIdioma, idiomaDaPagina, TEXTOS } from './idioma';
import { Idiomas } from './Idiomas';
import { Terminal } from './Terminal';

const TAMANHOS = Object.keys(TAMANHOS_SELO) as TamanhoSelo[];
const idioma = idiomaDaPagina();
const t = TEXTOS[idioma];

const CORES_DAS_REDES: Record<RedeSelo, string> = {
  github: '#2b1a1c',
  discord: '#5865f2',
  linkedin: '#0a66c2',
};

interface PropsBotao {
  icone: NomeDoIcone;
  cor: string;
  nome: string;
  descricao: string;
}

function Conteudo({ icone, cor, nome, descricao }: PropsBotao) {
  return (
    <>
      <Icone nome={icone} cor={cor} />
      <span>
        {nome}
        <small>{descricao}</small>
      </span>
    </>
  );
}

function Ir({ url, ...conteudo }: PropsBotao & { url: string }) {
  return (
    <a className="links-atalho pixel-caixa" href={url} target="_blank" rel="noreferrer">
      <Conteudo {...conteudo} />
    </a>
  );
}

function Copiar({ texto, ...conteudo }: PropsBotao & { texto: string }) {
  const { copiado, copiar } = useCopiar(() => window.prompt(t.copieAbaixo, texto));

  return (
    <button type="button" className="links-atalho pixel-caixa" onClick={() => void copiar(texto)}>
      <Conteudo {...conteudo} nome={copiado ? t.copiado : conteudo.nome} />
    </button>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="links-atalhos" data-calma>
      <h2 className="links-grupo">{titulo}</h2>
      {children}
    </section>
  );
}

/** The total is always there. The list can get long, so it opens on a click and scrolls. */
function Commits({ tipo, total, itens }: ContribuicoesDoSelo & { tipo: TipoSelo }) {
  const titulo = (
    <>
      {t.commits(total)}
      <span className="selo-commits-onde"> {t.noGithub}</span>
    </>
  );

  return (
    <Terminal className="selo-commits" titulo={titulo}>
      <ul>
        {itens.map(({ nome, github, pagina, commits }) => (
          <li key={pagina}>
            <a href={comIdioma(new URL(pagina).pathname)}>
              <span>
                {nome}
                <small>{tipo === 'expert' ? github : `@${github}`}</small>
              </span>
              <span className="selo-commits-total">{t.commits(commits)}</span>
            </a>
          </li>
        ))}
      </ul>
    </Terminal>
  );
}

function Oficial({ selo }: { selo: SeloPublico }) {
  const [tamanho, setTamanho] = useState<TamanhoSelo>('pequeno');
  const { tipo, nome, imagens, atualizadoEm, contribuicoes } = selo;
  const { largura } = imagens[tamanho];
  const url = imagemNoIdioma(imagens[tamanho].url, idioma);
  const frase = `${nome} ${FRASES_SELO[idioma][tipo]}`;

  return (
    <>
      <h1 className="selo-titulo" data-calma>
        {t.oficial}
      </h1>
      <p className="links-descricao" data-calma>
        {frase}.
      </p>
      {t.origem && (
        <p className="links-descricao" data-calma>
          {t.origem}
        </p>
      )}
      <img
        className="selo-imagem"
        // The address is the same after an edit. The date skips the copy that the browser kept.
        src={`${new URL(url).pathname}?v=${Date.parse(atualizadoEm)}`}
        alt={`${t.selo}: ${frase}`}
        width={largura}
        data-calma
      />
      <div className="selo-opcoes selo-tamanhos" role="group" aria-label={t.tamanho} data-calma>
        {TAMANHOS.map((valor) => (
          <button
            key={valor}
            type="button"
            className="pixel-caixa"
            aria-pressed={valor === tamanho}
            onClick={() => setTamanho(valor)}
          >
            {t[valor]}
          </button>
        ))}
      </div>
      <div className="links-grupos">
        <Grupo titulo={t.links}>
          {linksDoSelo(selo).map(({ rede, nome: site, texto, url: link }) =>
            link ? (
              <Ir
                key={rede}
                icone={rede}
                cor={CORES_DAS_REDES[rede]}
                nome={site}
                descricao={texto.replace('github.com/', '')}
                url={link}
              />
            ) : (
              // Discord has no address for a user name, so it is copied.
              <Copiar
                key={rede}
                icone={rede}
                cor={CORES_DAS_REDES[rede]}
                nome={site}
                descricao={`${t.copiar} ${texto}`}
                texto={texto}
              />
            ),
          )}
        </Grupo>
        <Grupo titulo={t.usar}>
          <Copiar
            icone="html"
            cor="#a94f37"
            nome={t.copiarHtml}
            descricao={t.paraReadme}
            texto={htmlDoSelo(selo, tamanho, idioma)}
          />
          <Copiar
            icone="imagem"
            cor="#2f8a63"
            nome={t.copiarLink}
            descricao={t.enderecoDaImagem}
            texto={url}
          />
        </Grupo>
      </div>
      {contribuicoes && <Commits tipo={tipo} {...contribuicoes} />}
    </>
  );
}

export default function Selo() {
  const codigo = window.location.pathname.split('/')[2]!;
  const { dados: selo, erro } = useDados<SeloPublico>(`/api/publico/selos/${codigo}`);

  useEffect(() => {
    const titulo = selo === null ? t.naoEncontrado : t.oficial;
    if (selo !== undefined) document.title = `${titulo} · Claude Builders Brasil`;
  }, [selo]);

  return (
    <Fundo className="links">
      <main className="links-conteudo selo-conteudo">
        <Idiomas atual={idioma} />
        {selo && <Oficial selo={selo} />}
        {selo === null && (
          <>
            <h1 className="selo-titulo" data-calma>
              {t.naoEncontrado}
            </h1>
            <p className="links-descricao" data-calma>
              {t.naoEOficial}
            </p>
          </>
        )}
        {selo === undefined && (
          <p className="links-descricao" data-calma>
            {erro ? t.erroNoSelo : t.carregando}
          </p>
        )}
        <nav className="links-grupos selo-saidas" aria-label={t.outrasPaginas} data-calma>
          <a className="links-atalho pixel-caixa" href={comIdioma('/selos')}>
            <Conteudo icone="selo" cor="#2f8a63" nome={t.todos} descricao={t.procureOutro} />
          </a>
          <a className="links-atalho pixel-caixa" href="/">
            <Conteudo icone="voltar" cor="#2b1a1c" nome={t.voltar} descricao={t.paraOInicio} />
          </a>
        </nav>
      </main>
    </Fundo>
  );
}
