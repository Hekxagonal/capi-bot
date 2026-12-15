import './links.css';
import './selo.css';
import {
  FRASES_SELO,
  htmlDoSelo,
  linksDoSelo,
  TAMANHOS_SELO,
  type RedeSelo,
  type SeloPublico,
  type TamanhoSelo,
} from '@cbb/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useDados } from './dados';
import { Fundo } from './Fundo';
import { Icone, type NomeDoIcone } from './Icone';

const TAMANHOS = Object.entries(TAMANHOS_SELO) as [TamanhoSelo, string][];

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
  const [copiado, setCopiado] = useState(false);
  const espera = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(espera.current), []);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      // Without permission, the person copies it by hand.
      window.prompt('Copie o texto abaixo:', texto);
      return;
    }
    setCopiado(true);
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => setCopiado(false), 2000);
  }

  return (
    <button type="button" className="links-atalho pixel-caixa" onClick={() => void copiar()}>
      <Conteudo {...conteudo} nome={copiado ? 'Copiado!' : conteudo.nome} />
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

function Oficial({ selo }: { selo: SeloPublico }) {
  const [tamanho, setTamanho] = useState<TamanhoSelo>('pequeno');
  const { tipo, nome, imagens, atualizadoEm } = selo;
  const { url, largura } = imagens[tamanho];
  const frase = `${nome} ${FRASES_SELO[tipo]}`;

  return (
    <>
      <h1 className="selo-titulo" data-calma>
        Este selo é oficial!
      </h1>
      <p className="links-descricao" data-calma>
        {frase}.
      </p>
      <img
        className="selo-imagem"
        // The address is the same after an edit. The date skips the copy that the browser kept.
        src={`${new URL(url).pathname}?v=${Date.parse(atualizadoEm)}`}
        alt={`Selo: ${frase}`}
        width={largura}
        data-calma
      />
      <div className="selo-tamanhos" role="group" aria-label="Tamanho do selo" data-calma>
        {TAMANHOS.map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            className="pixel-caixa"
            aria-pressed={valor === tamanho}
            onClick={() => setTamanho(valor)}
          >
            {rotulo}
          </button>
        ))}
      </div>
      <div className="links-grupos">
        <Grupo titulo="Links">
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
                descricao={`Copiar ${texto}`}
                texto={texto.slice(1)}
              />
            ),
          )}
        </Grupo>
        <Grupo titulo="Usar este selo">
          <Copiar
            icone="html"
            cor="#a94f37"
            nome="Copiar HTML"
            descricao="Para o README do GitHub"
            texto={htmlDoSelo(selo, tamanho)}
          />
          <Copiar
            icone="imagem"
            cor="#2f8a63"
            nome="Copiar link"
            descricao="Endereço público da imagem"
            texto={url}
          />
        </Grupo>
      </div>
    </>
  );
}

export default function Selo() {
  const codigo = window.location.pathname.split('/')[2]!;
  const { dados: selo, erro } = useDados<SeloPublico>(`/api/publico/selos/${codigo}`);

  useEffect(() => {
    const titulo = selo === null ? 'Selo não encontrado' : 'Este selo é oficial!';
    if (selo !== undefined) document.title = `${titulo} · Claude Builders Brasil`;
  }, [selo]);

  return (
    <Fundo className="links">
      <main className="links-conteudo selo-conteudo">
        {selo && <Oficial selo={selo} />}
        {selo === null && (
          <>
            <h1 className="selo-titulo" data-calma>
              Selo não encontrado
            </h1>
            <p className="links-descricao" data-calma>
              Este endereço não é de um selo oficial da comunidade, ou o selo foi excluído.
            </p>
          </>
        )}
        {selo === undefined && (
          <p className="links-descricao" data-calma>
            {erro ? 'Não foi possível carregar o selo. Atualize a página.' : 'Carregando…'}
          </p>
        )}
        <nav className="links-grupos selo-saidas" aria-label="Outras páginas" data-calma>
          <a className="links-atalho pixel-caixa" href="/selos">
            <Conteudo
              icone="selo"
              cor="#2f8a63"
              nome="Todos os selos"
              descricao="Procure ou confira outro"
            />
          </a>
          <a className="links-atalho pixel-caixa" href="/">
            <Conteudo
              icone="voltar"
              cor="#2b1a1c"
              nome="Voltar"
              descricao="Para a página inicial"
            />
          </a>
        </nav>
      </main>
    </Fundo>
  );
}
