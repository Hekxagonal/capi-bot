import type { ImagemGuardada } from '@cbb/shared';
import { theme } from 'antd';
import { local } from '../publico/TextoDoArtigo';
import { xadrez } from './Sprites';

export const emQuantosArtigos = (n: number) =>
  n === 0 ? 'Sem uso' : n === 1 ? 'Em 1 artigo' : `Em ${n} artigos`;

interface Props {
  imagens: ImagemGuardada[];
  aoEscolher: (imagem: ImagemGuardada) => void;
  /** What a click does, for screen readers. */
  acao: string;
}

export function GradeDeImagens({ imagens, aoEscolher, acao }: Props) {
  const { token } = theme.useToken();
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
        gap: token.marginSM,
      }}
    >
      {imagens.map((imagem) => {
        const uso = emQuantosArtigos(imagem.posts.length);
        return (
          <button
            key={imagem.id}
            type="button"
            aria-label={`${acao}: imagem ${imagem.id}. ${uso}`}
            onClick={() => aoEscolher(imagem)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: token.marginXS,
              padding: token.paddingXS,
              cursor: 'pointer',
              font: 'inherit',
              color: token.colorTextSecondary,
              background: token.colorBgContainer,
              border: `1px solid ${token.colorBorderSecondary}`,
              borderRadius: token.borderRadiusLG,
            }}
          >
            <img
              src={local(imagem.url)}
              alt=""
              loading="lazy"
              style={{
                ...xadrez(token.colorFillSecondary),
                width: '100%',
                height: 120,
                objectFit: 'contain',
                borderRadius: token.borderRadius,
              }}
            />
            {uso}
          </button>
        );
      })}
    </div>
  );
}
