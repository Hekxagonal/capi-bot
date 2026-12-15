import { Empty, Flex, Spin, theme, Typography } from 'antd';
import { Link } from 'react-router';
import { useSprites } from '../api/sprites';
import { xadrez } from './Sprites';

interface Props {
  atual: number | null;
  aoEscolher: (id: number | null) => void;
  /** Also offers "Padrão", which is null: whatever the default sprite is. */
  comPadrao?: boolean;
}

/** The sprites sent in the Sprites page, to pick one. */
export function EscolhaDoSprite({ atual, aoEscolher, comPadrao = false }: Props) {
  const { token } = theme.useToken();
  const { data, isLoading } = useSprites();
  const padrao = data?.find((sprite) => sprite.padrao);
  const opcoes: { id: number | null; nome: string; url?: string }[] = [
    ...(comPadrao ? [{ id: null, nome: 'Padrão', url: padrao?.url }] : []),
    ...(data ?? []),
  ];

  return (
    <Flex vertical gap="middle">
      <Typography.Text type="secondary">
        Envie desenhos novos na página <Link to="/sprites">Sprites</Link>.
      </Typography.Text>
      <Spin spinning={isLoading}>
        {data && !opcoes.length && (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Nenhum sprite enviado" />
        )}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
            gap: token.marginSM,
          }}
        >
          {opcoes.map((opcao) => (
            <button
              key={opcao.id ?? 'padrao'}
              type="button"
              aria-pressed={opcao.id === atual}
              onClick={() => aoEscolher(opcao.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: token.marginXS,
                padding: token.paddingXS,
                cursor: 'pointer',
                font: 'inherit',
                color: token.colorText,
                background: token.colorBgContainer,
                border: `2px solid ${opcao.id === atual ? token.colorPrimary : token.colorBorderSecondary}`,
                borderRadius: token.borderRadiusLG,
              }}
            >
              <span
                style={{
                  ...xadrez(token.colorFillSecondary),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 110,
                  borderRadius: token.borderRadius,
                  color: token.colorTextSecondary,
                }}
              >
                {opcao.url ? (
                  <img
                    src={opcao.url}
                    alt=""
                    loading="lazy"
                    style={{ maxWidth: '100%', maxHeight: 110, objectFit: 'contain' }}
                  />
                ) : (
                  'Sem capivara'
                )}
              </span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {opcao.nome}
              </span>
            </button>
          ))}
        </div>
      </Spin>
    </Flex>
  );
}
