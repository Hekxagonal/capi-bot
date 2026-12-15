import { MAXIMO_LADO_SPRITE, MAXIMO_SPRITE_MB, nomeSpriteSchema, type Sprite } from '@cbb/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Flex,
  Popconfirm,
  Spin,
  Tag,
  theme,
  Typography,
} from 'antd';
import { useState, type CSSProperties, type DragEvent } from 'react';
import { LuUpload } from 'react-icons/lu';
import {
  enviarSprite,
  useDefinirSpritePadrao,
  useExcluirSprite,
  useRenomearSprite,
  useSprites,
} from '../api/sprites';
import { usePodeEditar } from '../api/sessao';
import { dataHora } from '../datas';

const MAXIMO_BYTES = MAXIMO_SPRITE_MB * 1024 * 1024;

/** Checkered background, so the transparent part of the drawing shows. */
export const xadrez = (cor: string): CSSProperties => ({
  backgroundImage: `repeating-conic-gradient(${cor} 0% 25%, transparent 0% 50%)`,
  backgroundSize: '16px 16px',
});

const tamanho = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;

function CartaoDoSprite({ sprite, podeEditar }: { sprite: Sprite; podeEditar: boolean }) {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const renomear = useRenomearSprite();
  const excluir = useExcluirSprite();
  const definirPadrao = useDefinirSpritePadrao();

  function aoRenomear(texto: string) {
    const nome = nomeSpriteSchema.safeParse(texto);
    if (!nome.success) return void message.error('O nome precisa ter de 1 a 60 letras.');
    if (nome.data !== sprite.nome) renomear.mutate({ id: sprite.id, nome: nome.data });
  }

  return (
    <Card size="small" styles={{ body: { padding: token.paddingSM } }}>
      <Flex vertical gap="small">
        <Flex
          justify="center"
          align="center"
          style={{
            ...xadrez(token.colorFillSecondary),
            height: 180,
            borderRadius: token.borderRadius,
            position: 'relative',
          }}
        >
          {sprite.padrao && (
            <Tag color="green" style={{ position: 'absolute', top: 8, left: 8, margin: 0 }}>
              Padrão
            </Tag>
          )}
          <img
            src={sprite.url}
            alt={sprite.nome}
            loading="lazy"
            style={{ maxWidth: '100%', maxHeight: 180, objectFit: 'contain' }}
          />
        </Flex>
        <Typography.Text
          strong
          ellipsis
          editable={podeEditar && { onChange: aoRenomear, maxLength: 60, tooltip: 'Mudar o nome' }}
        >
          {sprite.nome}
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
          {sprite.largura} × {sprite.altura} px · {tamanho(sprite.tamanho)}
          <br />
          {sprite.posts === 0
            ? 'Nenhum artigo escolheu este sprite'
            : sprite.posts === 1
              ? 'Escolhido em 1 artigo'
              : `Escolhido em ${sprite.posts} artigos`}
          <br />
          Enviado em {dataHora(sprite.criadoEm)}
        </Typography.Text>
        {podeEditar && (
          <Flex gap="small" wrap>
            {!sprite.padrao && (
              <Button
                size="small"
                loading={definirPadrao.isPending}
                onClick={() => definirPadrao.mutate(sprite.id)}
              >
                Usar como padrão
              </Button>
            )}
            <Popconfirm
              title={`Excluir ${sprite.nome}?`}
              description={
                sprite.padrao
                  ? 'A página de links e os artigos sem sprite próprio ficam sem capivara até você escolher outro padrão.'
                  : sprite.posts
                    ? 'Os artigos que usam este sprite voltam ao sprite padrão.'
                    : 'O desenho é apagado do painel. Os selos que o usam não mudam.'
              }
              styles={{ root: { maxWidth: 320 } }}
              okText="Excluir"
              okButtonProps={{ danger: true }}
              onConfirm={() => excluir.mutateAsync(sprite.id).catch(() => {})}
            >
              <Button size="small" danger>
                Excluir
              </Button>
            </Popconfirm>
          </Flex>
        )}
      </Flex>
    </Card>
  );
}

export default function Sprites() {
  const { data, isLoading } = useSprites();
  const podeEditar = usePodeEditar();
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const consultas = useQueryClient();
  const [enviando, setEnviando] = useState(false);
  const [sobre, setSobre] = useState(false);

  async function enviar(arquivos: File[]) {
    if (!arquivos.length) return;
    setEnviando(true);
    let enviados = 0;
    for (const arquivo of arquivos) {
      if (arquivo.type !== 'image/png') {
        void message.error(`${arquivo.name}: envie em PNG, com fundo transparente.`);
      } else if (arquivo.size > MAXIMO_BYTES) {
        void message.error(`${arquivo.name}: o arquivo passa de ${MAXIMO_SPRITE_MB} MB.`);
      } else {
        try {
          await enviarSprite(arquivo);
          enviados++;
        } catch (erro) {
          const motivo = erro instanceof Error ? erro.message : 'falha no envio.';
          void message.error(`${arquivo.name}: ${motivo}`);
        }
      }
    }
    setEnviando(false);
    if (enviados) {
      void message.success(enviados === 1 ? 'Sprite enviado.' : `${enviados} sprites enviados.`);
      await consultas.invalidateQueries();
    }
  }

  function escolher() {
    const entrada = document.createElement('input');
    entrada.type = 'file';
    entrada.accept = 'image/png';
    entrada.multiple = true;
    entrada.onchange = () => void enviar([...(entrada.files ?? [])]);
    entrada.click();
  }

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setSobre(false);
    if (podeEditar) void enviar([...e.dataTransfer.files]);
  };

  return (
    <Card
      title="Sprites"
      extra={
        podeEditar && (
          <Button type="primary" icon={<LuUpload />} loading={enviando} onClick={escolher}>
            Enviar sprites
          </Button>
        )
      }
      onDragOver={(e) => {
        e.preventDefault();
        if (podeEditar) setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={soltar}
      style={sobre ? { outline: `2px dashed ${token.colorPrimary}` } : undefined}
    >
      <Flex vertical gap="middle">
        <Typography.Text type="secondary">
          Desenhos da capivara para os artigos do blog, a página de links e os selos. Envie em PNG
          com fundo transparente, até {MAXIMO_SPRITE_MB} MB e {MAXIMO_LADO_SPRITE} px de lado.
          {podeEditar && ' Você também pode arrastar os arquivos para cá.'} O sprite padrão aparece
          na página de links e nos artigos que não escolheram outro.
        </Typography.Text>
        {!!data?.length && !data.some((sprite) => sprite.padrao) && (
          <Alert
            type="warning"
            showIcon
            title="Nenhum sprite padrão"
            description="A página de links e os artigos sem sprite próprio estão sem capivara. Clique em Usar como padrão no desenho que deve aparecer neles."
          />
        )}
        {isLoading ? (
          <Flex justify="center" style={{ padding: 48 }}>
            <Spin />
          </Flex>
        ) : data?.length ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
              gap: token.margin,
            }}
          >
            {data.map((sprite) => (
              <CartaoDoSprite key={sprite.id} sprite={sprite} podeEditar={podeEditar} />
            ))}
          </div>
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Nenhum sprite enviado. Os artigos e a página de links estão sem capivara."
          />
        )}
      </Flex>
    </Card>
  );
}
