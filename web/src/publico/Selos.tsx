import './blog.css';
import './links.css';
import './selo.css';
import { FRASES_SELO, type PaginaSelos } from '@cbb/shared';
import { useEffect } from 'react';
import { useDados } from './dados';
import { Fundo } from './Fundo';
import { Icone } from './Icone';

const caminho = (url: string) => new URL(url).pathname;

const endereco = (busca: string, pagina: number) => {
  const parametros = new URLSearchParams();
  if (busca) parametros.set('busca', busca);
  if (pagina > 1) parametros.set('pagina', String(pagina));
  return parametros.size ? `/selos?${parametros}` : '/selos';
};

function Lista({ busca, pagina }: { busca: string; pagina: number }) {
  const { dados, erro } = useDados<PaginaSelos>(
    `/api/publico/selos?${new URLSearchParams({ busca, pagina: String(pagina) })}`,
  );
  if (!dados) {
    return (
      <p className="selos-resultado" role="status" data-calma>
        {erro ? 'Não foi possível carregar os selos. Atualize a página.' : 'Carregando…'}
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
            <strong>Nenhum selo oficial corresponde a “{busca}”.</strong> Se você viu esse selo em
            algum lugar, ele pode ser falso, ter sido alterado ou excluído. Confira também se o
            texto está certo.
          </>
        ) : (
          'Ainda não há selos registrados.'
        )}
      </div>
    );
  }
  return (
    <>
      <p className="selos-resultado" role="status" data-calma>
        {total === 1 ? '1 selo oficial' : `${total} selos oficiais`}
        {busca && '. Compare o nome e os links com os de onde você viu o selo.'}
      </p>
      <ul className="selos-lista" data-calma>
        {itens.map(({ tipo, nome, pagina: link, imagem, atualizadoEm }) => (
          <li key={link}>
            <a href={caminho(link)}>
              <img
                src={`${caminho(imagem)}?v=${Date.parse(atualizadoEm)}`}
                alt={`${nome} ${FRASES_SELO[tipo]}`}
              />
            </a>
          </li>
        ))}
      </ul>
      {(paginas > 1 || pagina > 1) && (
        <nav className="selos-paginas" aria-label="Páginas" data-calma>
          {pagina > 1 && (
            <a className="pixel-caixa" href={endereco(busca, Math.min(pagina - 1, paginas))}>
              Anterior
            </a>
          )}
          <span>
            Página {pagina} de {paginas}
          </span>
          {pagina < paginas && (
            <a className="pixel-caixa" href={endereco(busca, pagina + 1)}>
              Próxima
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
    document.title = 'Selos oficiais · Claude Builders Brasil';
  }, []);

  return (
    <Fundo className="links">
      <main className="links-conteudo selos-conteudo">
        <h1 className="selo-titulo" data-calma>
          Selos oficiais
        </h1>
        <p className="links-descricao" data-calma>
          Confira se um selo é verdadeiro: procure pelo nome, pelo usuário ou cole o link.
        </p>
        <form className="blog-busca selos-busca" action="/selos" role="search" data-calma>
          <input
            className="pixel-caixa"
            type="search"
            name="busca"
            defaultValue={busca}
            maxLength={200}
            placeholder="Nome, @ ou link"
            aria-label="Nome, usuário do GitHub, Discord ou LinkedIn, ou link"
          />
          <button className="pixel-caixa">Buscar</button>
        </form>
        <Lista busca={busca} pagina={pagina} />
        <nav className="links-grupos selo-saidas" aria-label="Outras páginas" data-calma>
          {busca && (
            <a className="links-atalho pixel-caixa" href="/selos">
              <Icone nome="selo" cor="#2f8a63" />
              <span>
                Todos os selos
                <small>Limpar a busca</small>
              </span>
            </a>
          )}
          <a className="links-atalho pixel-caixa" href="/">
            <Icone nome="voltar" cor="#2b1a1c" />
            <span>
              Voltar
              <small>Para a página inicial</small>
            </span>
          </a>
        </nav>
      </main>
    </Fundo>
  );
}
