import { STATUS_POST, TIPOS_IMAGEM, type ImagemGuardada, type PostDaImagem } from '@cbb/shared';
import { Flex, Modal, Tag, theme, Typography } from 'antd';
import { Link } from 'react-router';
import { dataHora } from '../datas';
import { tamanhoDoArquivo } from '../formatos';
import { local } from '../publico/TextoDoArtigo';
import { corDoStatus } from '../status';
import { xadrez } from './Sprites';

const onde = ({ naCapa, noTexto }: PostDaImagem) =>
  naCapa && noTexto ? 'Na capa e no texto' : naCapa ? 'Na capa' : 'No texto';

interface Props {
  /** Null: closed. */
  imagem: ImagemGuardada | null;
  aoFechar: () => void;
  /** In the editor, leaving the page would lose what was not saved. */
  novaAba?: boolean;
}

/** An image in full size and the posts that use it. */
export function DetalheDaImagem({ imagem, aoFechar, novaAba = false }: Props) {
  const { token } = theme.useToken();
  return (
    <Modal
      title="Imagem"
      open={!!imagem}
      onCancel={aoFechar}
      footer={null}
      width={800}
      destroyOnHidden
    >
      {imagem && (
        <Flex vertical gap="middle">
          <Flex
            justify="center"
            style={{ ...xadrez(token.colorFillSecondary), borderRadius: token.borderRadius }}
          >
            <a href={local(imagem.url)} target="_blank" rel="noreferrer" title="Abrir em outra aba">
              <img
                src={local(imagem.url)}
                alt="Imagem em tamanho maior"
                style={{ display: 'block', maxWidth: '100%', maxHeight: '55vh' }}
              />
            </a>
          </Flex>
          <Typography.Text type="secondary">
            {TIPOS_IMAGEM[imagem.tipo].toUpperCase()} · {tamanhoDoArquivo(imagem.tamanho)} · Enviada
            em {dataHora(imagem.criadoEm)}
          </Typography.Text>
          <Flex vertical gap="small">
            <Typography.Text strong>Artigos que usam esta imagem</Typography.Text>
            {imagem.posts.length === 0 && (
              <Typography.Text type="secondary">
                Nenhum artigo salvo usa esta imagem.
              </Typography.Text>
            )}
            {imagem.posts.map((post) => (
              <Flex key={post.id} align="center" gap="small" wrap>
                <Link to={`/blog/${post.id}`} {...(novaAba && { target: '_blank' })}>
                  {post.titulo}
                </Link>
                <Tag color={corDoStatus(post.status)} style={{ margin: 0 }}>
                  {STATUS_POST[post.status]}
                </Tag>
                <Typography.Text type="secondary">{onde(post)}</Typography.Text>
              </Flex>
            ))}
          </Flex>
        </Flex>
      )}
    </Modal>
  );
}
