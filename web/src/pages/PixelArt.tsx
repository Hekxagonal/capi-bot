import { presetSchema, type AjustesPixelArt, type Preset } from '@cbb/shared';
import {
  App,
  Button,
  Card,
  Col,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Row,
  Segmented,
  Slider,
  Typography,
  Upload,
} from 'antd';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { LuDownload, LuImageUp, LuSave, LuTrash2 } from 'react-icons/lu';
import { useExcluirPreset, usePresets, useSalvarPreset } from '../api/presets';
import { usePodeEditar } from '../api/sessao';
import { pixelizar, temPaletaDaComunidade } from '../pixel-art';
import { regra } from '../regra';

const ESCALA = 5; // 216 pixels become 1080, the same density as the posts
const LARGURA = 216;
const FORMATOS = [
  { value: 216, label: 'Quadrado' },
  { value: 270, label: 'Post 4:5' },
  { value: 384, label: 'Story' },
];

const BASE: AjustesPixelArt = {
  paleta: 'foto',
  cores: 16,
  pontilhado: 25,
  suavizacao: 0,
  contorno: 0,
  brilho: 0,
  contraste: 0,
  saturacao: 0,
};

const ESTILOS: { nome: string; ajustes: AjustesPixelArt }[] = [
  { nome: 'Filtro pontilhado', ajustes: BASE },
  { nome: 'Filtro chapado', ajustes: { ...BASE, pontilhado: 0, suavizacao: 1 } },
  {
    nome: 'Redesenho',
    ajustes: { ...BASE, cores: 10, pontilhado: 0, suavizacao: 4, contorno: 60 },
  },
  {
    nome: 'Cores da comunidade',
    ajustes: { ...BASE, paleta: 'comunidade' as const, suavizacao: 1, brilho: -25 },
  },
  {
    nome: 'Fundo escuro',
    ajustes: { ...BASE, cores: 8, suavizacao: 2, brilho: -50, contraste: -30, saturacao: -40 },
  },
].filter(({ ajustes }) => ajustes.paleta === 'foto' || temPaletaDaComunidade);

const CONTROLES = [
  { campo: 'cores', rotulo: 'Quantidade de cores', min: 2, max: 32 },
  { campo: 'pontilhado', rotulo: 'Pontilhado', min: 0, max: 100 },
  { campo: 'suavizacao', rotulo: 'Simplificar formas', min: 0, max: 5 },
  { campo: 'contorno', rotulo: 'Contorno', min: 0, max: 100 },
  { campo: 'brilho', rotulo: 'Brilho', min: -100, max: 100 },
  { campo: 'contraste', rotulo: 'Contraste', min: -100, max: 100 },
  { campo: 'saturacao', rotulo: 'Saturação', min: -100, max: 100 },
] as const;

function novaTela(largura: number, altura: number) {
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  return { tela, contexto: tela.getContext('2d')! };
}

/** Crops the photo to the format and reduces it to the pixel grid. */
function reduzir(foto: ImageBitmap, altura: number, posicao: number) {
  const { contexto } = novaTela(LARGURA, altura);
  const escala = Math.max(LARGURA / foto.width, altura / foto.height);
  const [w, h] = [foto.width * escala, foto.height * escala];
  const sobra = posicao / 100;
  contexto.fillStyle = '#fff';
  contexto.fillRect(0, 0, LARGURA, altura);
  contexto.imageSmoothingQuality = 'high';
  contexto.drawImage(foto, (LARGURA - w) * sobra, (altura - h) * sobra, w, h);
  return contexto.getImageData(0, 0, LARGURA, altura);
}

function baixar(imagem: ImageData) {
  const { tela, contexto } = novaTela(imagem.width, imagem.height);
  contexto.putImageData(imagem, 0, 0);
  const grande = novaTela(imagem.width * ESCALA, imagem.height * ESCALA);
  grande.contexto.imageSmoothingEnabled = false;
  grande.contexto.drawImage(tela, 0, 0, grande.tela.width, grande.tela.height);
  const link = document.createElement('a');
  link.href = grande.tela.toDataURL('image/png');
  link.download = 'pixel-art.png';
  link.click();
}

function Quadro({ imagem, descricao }: { imagem: ImageData; descricao: string }) {
  const tela = useRef<HTMLCanvasElement>(null);
  useEffect(() => tela.current?.getContext('2d')?.putImageData(imagem, 0, 0), [imagem]);
  return (
    <canvas
      ref={tela}
      role="img"
      aria-label={descricao}
      width={imagem.width}
      height={imagem.height}
      style={{ display: 'block', width: '100%', imageRendering: 'pixelated' }}
    />
  );
}

function Opcao({
  foto,
  nome,
  ajustes,
}: { foto: ImageData; nome: string } & Pick<Preset, 'ajustes'>) {
  const imagem = useMemo(() => pixelizar(foto, ajustes), [foto, ajustes]);
  return (
    <Radio value={nome}>
      <div style={{ width: 130 }}>
        <Quadro imagem={imagem} descricao="" />
        {nome}
      </div>
    </Radio>
  );
}

export default function PixelArt() {
  const { message } = App.useApp();
  const podeEditar = usePodeEditar();
  const { data: presets = [] } = usePresets();
  const salvar = useSalvarPreset();
  const excluir = useExcluirPreset();
  const [original, setOriginal] = useState<ImageBitmap | null>(null);
  const [altura, setAltura] = useState(216);
  const [posicao, setPosicao] = useState(50);
  const [escolhido, setEscolhido] = useState(ESTILOS[0]!.nome);
  const [ajustes, setAjustes] = useState(BASE);
  const [salvando, setSalvando] = useState(false);
  const [form] = Form.useForm<{ nome: string }>();

  const posicaoAdiada = useDeferredValue(posicao);
  const ajustesAdiados = useDeferredValue(ajustes);
  const foto = useMemo(
    () => original && reduzir(original, altura, posicaoAdiada),
    [original, altura, posicaoAdiada],
  );
  const resultado = useMemo(() => foto && pixelizar(foto, ajustesAdiados), [foto, ajustesAdiados]);

  const abrir = async (arquivo: File) => {
    try {
      setOriginal(await createImageBitmap(arquivo));
      setPosicao(50);
    } catch {
      void message.error('Não foi possível abrir essa imagem. Use JPG, PNG ou WebP.');
    }
  };
  // Returning false keeps the file in the browser: nothing is uploaded.
  const envio = {
    accept: 'image/*',
    showUploadList: false,
    beforeUpload: (arquivo: File) => {
      void abrir(arquivo);
      return false;
    },
  };

  if (!foto || !resultado) {
    return (
      <Upload.Dragger {...envio}>
        <LuImageUp size={40} />
        <Typography.Title level={5}>Clique ou arraste uma foto</Typography.Title>
        <Typography.Text type="secondary">
          A foto fica só no seu navegador e não é salva.
        </Typography.Text>
      </Upload.Dragger>
    );
  }

  const opcoes = [...ESTILOS, ...presets];
  const presetEscolhido = presets.find((p) => p.nome === escolhido);
  return (
    <Flex vertical gap="middle">
      <Card
        title="Escolha um estilo"
        extra={
          <Upload {...envio}>
            <Button icon={<LuImageUp />}>Trocar foto</Button>
          </Upload>
        }
      >
        <Radio.Group
          value={escolhido}
          onChange={({ target }) => {
            setEscolhido(target.value as string);
            setAjustes(opcoes.find((o) => o.nome === target.value)!.ajustes);
          }}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}
        >
          {opcoes.map((o) => (
            <Opcao key={o.nome} foto={foto} nome={o.nome} ajustes={o.ajustes} />
          ))}
        </Radio.Group>
      </Card>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card>
            <div style={{ maxWidth: 540, margin: 'auto' }}>
              <Quadro imagem={resultado} descricao="Foto em pixel art" />
            </div>
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card title="Ajustes">
            <Form layout="vertical">
              <Form.Item label="Formato">
                <Segmented options={FORMATOS} value={altura} onChange={setAltura} />
              </Form.Item>
              <Form.Item label="Posição do corte">
                <Slider value={posicao} onChange={setPosicao} />
              </Form.Item>
              {temPaletaDaComunidade && (
                <Form.Item label="Cores">
                  <Segmented<AjustesPixelArt['paleta']>
                    options={[
                      { value: 'foto', label: 'Da foto' },
                      { value: 'comunidade', label: 'Da comunidade' },
                    ]}
                    value={ajustes.paleta}
                    onChange={(paleta) => setAjustes({ ...ajustes, paleta })}
                  />
                </Form.Item>
              )}
              {CONTROLES.map(({ campo, rotulo, min, max }) => (
                <Form.Item key={campo} label={rotulo} style={{ marginBottom: 8 }}>
                  <Slider
                    min={min}
                    max={max}
                    ariaLabelForHandle={rotulo}
                    value={ajustes[campo]}
                    onChange={(valor) => setAjustes({ ...ajustes, [campo]: valor })}
                  />
                </Form.Item>
              ))}
            </Form>
            <Flex wrap gap="small">
              <Button type="primary" icon={<LuDownload />} onClick={() => baixar(resultado)}>
                Baixar PNG
              </Button>
              {podeEditar && (
                <Button icon={<LuSave />} onClick={() => setSalvando(true)}>
                  Salvar preset
                </Button>
              )}
              {podeEditar && presetEscolhido && (
                <Popconfirm
                  title={`Excluir o preset ${presetEscolhido.nome}?`}
                  okText="Excluir"
                  onConfirm={() => excluir.mutateAsync(presetEscolhido.id)}
                >
                  <Button danger icon={<LuTrash2 />}>
                    Excluir preset
                  </Button>
                </Popconfirm>
              )}
            </Flex>
          </Card>
        </Col>
      </Row>
      <Modal
        title="Salvar preset"
        open={salvando}
        okText="Salvar"
        confirmLoading={salvar.isPending}
        onCancel={() => setSalvando(false)}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          preserve={false}
          initialValues={{ nome: presetEscolhido?.nome }}
          onFinish={({ nome }) =>
            salvar.mutate(
              { nome, ajustes },
              {
                onSuccess: () => {
                  setEscolhido(nome.trim());
                  setSalvando(false);
                },
              },
            )
          }
        >
          <Form.Item
            name="nome"
            label="Nome"
            extra="Salva só os ajustes. Um nome já usado atualiza aquele preset."
            rules={[
              regra(presetSchema.shape.nome),
              {
                validator: async (_, nome?: string) => {
                  if (ESTILOS.some((e) => e.nome === nome?.trim()))
                    throw new Error('Esse nome já é de um estilo pronto.');
                },
              },
            ]}
          >
            <Input maxLength={40} />
          </Form.Item>
        </Form>
      </Modal>
    </Flex>
  );
}
