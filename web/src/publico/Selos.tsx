import './blog.css';
import './links.css';
import './selo.css';
import { FRASES_SELO, imagemNoIdioma, type PaginaSelos } from '@cbb/shared';
import { useEffect } from 'react';
import { useDados } from './dados';
import { Fundo } from './Fundo';
import { Icone } from './Icone';
import { comIdioma, idiomaDaPagina, TEXTOS } from './idioma';
import { Idiomas } from './Idiomas';

const idioma = idiomaDaPagina();
const t = TEXTOS[idioma];

const caminho = (url: string) => new URL(url).pathname;

const endereco = (busca: string, pagina: number) => {
  const parametros = new URLSearchParams();
  if (busca) parametros.set('busca', busca);
  if (pagina > 1) parametros.set('pagina', String(pagina));
  return comIdioma(parametros.size ? `/selos?${parametros}` : '/selos');
};

function Lista({ busca, pagina }: { busca: string; pagina: number }) {
  const { dados, erro } = useDados<PaginaSelos>(
    `/api/publico/selos?${new URLSearchParams({ busca, pagina: String(pagina) })}`,
  );
  if (!dados) {
    return (
      <p className="selos-resultado" role="status" data-calma>
        {erro ? t.erroNosSelos : t.carregando}
      </p>
    );
  }

  const { itens, total, porPagina } = dados;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (!total) {
    return (
      <div className="selos-aviso blog-aviso pixel-caixa" role="status" data-calma>
        {busca ? (
          <>
            <strong>{t.nenhum(busca)}</strong> {t.podeSerFalso}
          </>
        ) : (
          t.vazio
        )}
      </div>
    );
  }
  return (
    <>
      <p className="selos-resultado" role="status" data-calma>
        {t.quantos(total)}
        {busca && `. ${t.compare}`}
      </p>
      <ul className="selos-lista" data-calma>
        {itens.map(({ tipo, nome, pagina: link, imagem, atualizadoEm }) => (
          <li key={link}>
            <a href={comIdioma(caminho(link))}>
              <img
                src={`${caminho(imagemNoIdioma(imagem, idioma))}?v=${Date.parse(atualizadoEm)}`}
                alt={`${nome} ${FRASES_SELO[idioma][tipo]}`}
              />
            </a>
          </li>
        ))}
      </ul>
      {(paginas > 1 || pagina > 1) && (
        <nav className="selos-paginas" aria-label={t.paginas} data-calma>
          {pagina > 1 && (
            <a className="pixel-caixa" href={endereco(busca, Math.min(pagina - 1, paginas))}>
              {t.anterior}
            </a>
          )}
          <span>{t.pagina(pagina, paginas)}</span>
          {pagina < paginas && (
            <a className="pixel-caixa" href={endereco(busca, pagina + 1)}>
              {t.proxima}
            </a>
          )}
        </nav>
      )}
    </>
  );
}

export default function Selos() {
  const parametros = new URLSearchParams(window.location.search);
  const busca = (parametros.get('busca') ?? '').trim().slice(0, 200);
  const pagina = Math.max(1, Math.trunc(Number(parametros.get('pagina'))) || 1);

  useEffect(() => {
    document.title = `${t.oficiais} · Claude Builders Brasil`;
  }, []);

  return (
    <Fundo className="links">
      <main className="links-conteudo selos-conteudo">
        <Idiomas atual={idioma} />
        <h1 className="selo-titulo" data-calma>
          {t.oficiais}
        </h1>
        <p className="links-descricao" data-calma>
          {t.confira}
        </p>
        <form className="blog-busca selos-busca" action="/selos" role="search" data-calma>
          <input
            className="pixel-caixa"
            type="search"
            name="busca"
            defaultValue={busca}
            maxLength={200}
            placeholder={t.campo}
            aria-label={t.campoCompleto}
          />
          {parametros.has('lang') && <input type="hidden" name="lang" value={idioma} />}
          <button className="pixel-caixa">{t.buscar}</button>
        </form>
        <Lista busca={busca} pagina={pagina} />
        <nav className="links-grupos selo-saidas" aria-label={t.outrasPaginas} data-calma>
          {busca && (
            <a className="links-atalho pixel-caixa" href={comIdioma('/selos')}>
              <Icone nome="selo" cor="#2f8a63" />
              <span>
                {t.todos}
                <small>{t.limpar}</small>
              </span>
            </a>
          )}
          <a className="links-atalho pixel-caixa" href="/">
            <Icone nome="voltar" cor="#2b1a1c" />
            <span>
              {t.voltar}
              <small>{t.paraOInicio}</small>
            </span>
          </a>
        </nav>
      </main>
    </Fundo>
  );
}
