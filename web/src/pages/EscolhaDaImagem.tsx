import { MAXIMO_IMAGEM_MB } from '@cbb/shared';
import { Button, Empty, Flex, Modal, Spin, Typography } from 'antd';
import { useRef } from 'react';
import { LuUpload } from 'react-icons/lu';
import { useImagens } from '../api/blog';
import {
  escolherArquivos,
  IMAGENS_ACEITAS,
  useEnvioDeImagens,
  type ImagemEscolhida,
} from '../imagens';
import { GradeDeImagens } from './GradeDeImagens';

interface Props {
  titulo: string;
  aberto: boolean;
  /** More than one file at a time. */
  multiplas?: boolean;
  aoFechar: () => void;
  aoEscolher: (imagens: ImagemEscolhida[]) => void;
}

/** Sends new images or picks one that is already stored. */
export function EscolhaDaImagem({
  titulo,
  aberto,
  multiplas = false,
  aoFechar,
  aoEscolher,
}: Props) {
  const { data, isLoading } = useImagens(aberto);
  const { enviar, enviando } = useEnvioDeImagens();
  const escolhidas = useRef<ImagemEscolhida[]>([]);

  const fechar = (imagens: ImagemEscolhida[]) => {
    escolhidas.current = imagens;
    aoFechar();
  };
  async function enviarNovas() {
    const enviadas = await enviar(await escolherArquivos(IMAGENS_ACEITAS, multiplas));
    if (enviadas.length) fechar(enviadas);
  }

  return (
    <Modal
      title={titulo}
      open={aberto}
      onCancel={() => fechar([])}
      // Only now the focus is free to go back to the text, where the images go in.
      afterClose={() => {
        if (escolhidas.current.length) aoEscolher(escolhidas.current);
        escolhidas.current = [];
      }}
      footer={null}
      width={760}
    >
      <Flex vertical gap="middle">
        <Flex align="center" gap="small" wrap>
          <Button
            type="primary"
            icon={<LuUpload />}
            loading={enviando}
            onClick={() => void enviarNovas()}
          >
            Enviar do computador
          </Button>
          <Typography.Text type="secondary">
            PNG, JPEG, GIF ou WebP até {MAXIMO_IMAGEM_MB} MB.
          </Typography.Text>
        </Flex>
        <Typography.Text strong>Ou use uma já enviada</Typography.Text>
        <Spin spinning={isLoading}>
          {data?.length === 0 && (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Nenhuma imagem enviada" />
          )}
          <div style={{ maxHeight: '50vh', overflowY: 'auto' }}>
            <GradeDeImagens
              imagens={data ?? []}
              acao="Usar"
              aoEscolher={({ id, url }) => fechar([{ id, url, alt: 'imagem' }])}
            />
          </div>
        </Spin>
      </Flex>
    </Modal>
  );
}
