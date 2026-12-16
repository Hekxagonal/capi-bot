import { hashDaImagem, imagensDoTexto, type ImagemGuardada } from '@cbb/shared';
import { Button, Card, Flex, Tag, theme, Typography } from 'antd';
import { useState } from 'react';
import { LuImagePlus } from 'react-icons/lu';
import { useImagens } from '../api/blog';
import { local } from '../publico/TextoDoArtigo';
import { DetalheDaImagem } from './DetalheDaImagem';
import { xadrez } from './Sprites';

/** The pages of the site only show images of the site itself and of Discord. */
function deOutroSite(url: string) {
  if (!/^https?:\/\//i.test(url) || hashDaImagem(url)) return false;
  const host = URL.canParse(url) ? new URL(url).host : '';
  const { host: painel } = window.location;
  return !(
    host === painel ||
    (host && painel.endsWith(`.${host}`)) ||
    host === 'cdn.discordapp.com'
  );
}

interface Props {
  postId: number | null;
  /** What is in the editor, saved or not. */
  conteudo: string;
  capaUrl: string | null;
  podeEditar: boolean;
  aoAdicionar: () => void;
}

/** The images that the post uses now, the cover first. */
export function ImagensDoArtigo({ postId, conteudo, capaUrl, podeEditar, aoAdicionar }: Props) {
  const { token } = theme.useToken();
  const { data: guardadas } = useImagens();
  const [aberta, setAberta] = useState<ImagemGuardada | null>(null);

  const doTexto = imagensDoTexto(conteudo);
  const capa = capaUrl && hashDaImagem(capaUrl);
  const urls = [
    ...(capaUrl ? [capaUrl] : []),
    ...doTexto.filter((u) => hashDaImagem(u) !== capa || !capa),
  ];

  return (
    <Card
      title={urls.length ? `Imagens (${urls.length})` : 'Imagens'}
      extra={
        podeEditar && (
          <Button size="small" icon={<LuImagePlus />} onClick={aoAdicionar}>
            Adicionar
          </Button>
        )
      }
      style={{ marginTop: 16 }}
    >
      <Flex vertical gap="small">
        {urls.length === 0 && (
          <Typography.Text type="secondary">O artigo ainda não usa imagens.</Typography.Text>
        )}
        {urls.map((url) => {
          const hash = hashDaImagem(url);
          const guardada = hash ? guardadas?.find((i) => hashDaImagem(i.url) === hash) : undefined;
          const outros = guardada?.posts.filter((p) => p.id !== postId).length ?? 0;
          const problema = deOutroSite(url)
            ? 'De outro site: não aparece no artigo. Envie a imagem para cá.'
            : hash && guardadas && !guardada
              ? 'Esta imagem não existe mais.'
              : null;
          return (
            <Flex key={url} align="center" gap="small">
              <button
                type="button"
                aria-label="Abrir a imagem"
                disabled={!guardada}
                onClick={() => guardada && setAberta(guardada)}
                style={{
                  ...xadrez(token.colorFillSecondary),
                  backgroundColor: token.colorBgContainer,
                  flex: 'none',
                  width: 72,
                  height: 56,
                  padding: 0,
                  overflow: 'hidden',
                  cursor: guardada ? 'pointer' : 'default',
                  border: `1px solid ${token.colorBorderSecondary}`,
                  borderRadius: token.borderRadius,
                }}
              >
                {!problema && (
                  <img
                    src={local(url)}
                    alt=""
                    loading="lazy"
                    style={{
                      display: 'block',
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                    }}
                  />
                )}
              </button>
              <Flex vertical gap={2} style={{ minWidth: 0 }}>
                {url === capaUrl && (
                  <span>
                    <Tag style={{ margin: 0 }}>
                      {doTexto.some((u) => hashDaImagem(u) === capa) ? 'Capa e texto' : 'Capa'}
                    </Tag>
                  </span>
                )}
                {!guardada && !hash && (
                  <Typography.Text ellipsis={{ tooltip: url }}>{url}</Typography.Text>
                )}
                {problema ? (
                  <Typography.Text type="warning">{problema}</Typography.Text>
                ) : (
                  guardada && (
                    <Typography.Text type="secondary">
                      {outros === 0
                        ? 'Só neste artigo'
                        : outros === 1
                          ? 'Também em outro artigo'
                          : `Também em outros ${outros} artigos`}
                    </Typography.Text>
                  )
                )}
              </Flex>
            </Flex>
          );
        })}
      </Flex>
      <DetalheDaImagem imagem={aberta} aoFechar={() => setAberta(null)} novaAba />
    </Card>
  );
}
