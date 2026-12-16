import { MAXIMO_IMAGEM_MB } from '@cbb/shared';
import { App, Button, Card, Empty, Flex, Spin, Typography } from 'antd';
import { useState } from 'react';
import { LuUpload } from 'react-icons/lu';
import { useImagens } from '../api/blog';
import { usePodeEditar } from '../api/sessao';
import { escolherArquivos, IMAGENS_ACEITAS, useEnvioDeImagens } from '../imagens';
import { DetalheDaImagem } from './DetalheDaImagem';
import { GradeDeImagens } from './GradeDeImagens';

export default function Imagens() {
  const { data, isLoading } = useImagens();
  const podeEditar = usePodeEditar();
  const { message } = App.useApp();
  const { enviar, enviando } = useEnvioDeImagens();
  const [aberta, setAberta] = useState<number | null>(null);

  async function enviarNovas() {
    const { length } = await enviar(await escolherArquivos(IMAGENS_ACEITAS, true));
    if (length) {
      void message.success(length === 1 ? 'Imagem enviada.' : `${length} imagens enviadas.`);
    }
  }

  return (
    <Card
      title="Imagens"
      extra={
        podeEditar && (
          <Button
            type="primary"
            icon={<LuUpload />}
            loading={enviando}
            onClick={() => void enviarNovas()}
          >
            Enviar imagens
          </Button>
        )
      }
    >
      <Flex vertical gap="middle">
        <Typography.Text type="secondary">
          Imagens enviadas para os artigos do blog, da mais nova para a mais antiga. Clique em uma
          para ver maior e saber quais artigos a usam. PNG, JPEG, GIF ou WebP até {MAXIMO_IMAGEM_MB}{' '}
          MB.
        </Typography.Text>
        {isLoading ? (
          <Flex justify="center" style={{ padding: 48 }}>
            <Spin />
          </Flex>
        ) : data?.length ? (
          <GradeDeImagens imagens={data} acao="Abrir" aoEscolher={({ id }) => setAberta(id)} />
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Nenhuma imagem enviada" />
        )}
      </Flex>
      <DetalheDaImagem
        imagem={data?.find(({ id }) => id === aberta) ?? null}
        aoFechar={() => setAberta(null)}
      />
    </Card>
  );
}
