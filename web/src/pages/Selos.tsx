import {
  discordSeloSchema,
  ESCALAS_SELO,
  MAXIMO_SPRITE_SELO,
  githubSeloSchema,
  nomeSeloSchema,
  seloSchema,
  TAMANHOS_SELO,
  TIPOS_SELO,
  type ArteSelo,
  type DadosArteSelo,
  type DadosSelo,
  type Selo,
  type TamanhoSelo,
  type TipoSelo,
  type VerificacaoSelo,
} from '@cbb/shared';
import {
  Alert,
  Button,
  Card,
  Dropdown,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Segmented,
  Space,
  Spin,
  Table,
  Tag,
  theme,
  Typography,
  Upload,
} from 'antd';
import { useState } from 'react';
import { LuBadgeCheck, LuDownload, LuPaintbrush, LuPlus } from 'react-icons/lu';
import {
  imagemDoSelo,
  useArtesDosSelos,
  useDefinirArte,
  useExcluirSelo,
  usePreviaDaArte,
  usePreviaSelo,
  useSalvarSelo,
  useSelos,
  verificarSelo,
} from '../api/selos';
import { usePodeEditar } from '../api/sessao';
import { useAtrasado } from '../atrasado';
import { dataHora } from '../datas';
import { regra } from '../regra';
import { EscolhaDoSprite } from './EscolhaDoSprite';

const TAMANHOS = Object.entries(TAMANHOS_SELO) as [TamanhoSelo, string][];
const TIPOS = Object.entries(TIPOS_SELO) as [TipoSelo, string][];
const CORES_DO_TIPO: Record<TipoSelo, string> = { projeto: 'green', expert: 'blue' };

const semAcento = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const discordComArroba = (discord: string) =>
  discord && !discord.includes('/') ? `@${discord}` : discord;

/** "Automação Já" becomes "selo-projeto-automacao-ja-pequeno.png". */
const nomeDoArquivo = ({ tipo, nome, id }: Selo, tamanho: TamanhoSelo, escala: number) => {
  const parte = semAcento(nome)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `selo-${tipo}-${parte || id}-${tamanho}${escala > 2 ? '@2x' : ''}.png`;
};

function Baixar({ selo }: { selo: Selo }) {
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: TAMANHOS.flatMap(([tamanho, nome]) =>
          ESCALAS_SELO.map((escala) => ({
            key: `${tamanho}${escala}`,
            label: (
              <a
                href={imagemDoSelo(selo, tamanho, escala)}
                download={nomeDoArquivo(selo, tamanho, escala)}
              >
                {nome}
                {escala > 2 && ' @2x'}
              </a>
            ),
          })),
        ),
      }}
    >
      <Button size="small" icon={<LuDownload />}>
        Baixar
      </Button>
    </Dropdown>
  );
}

interface PropsPrevia {
  tamanho: TamanhoSelo;
  nome: string;
  imagem: { data?: string; error: Error | null; isFetching: boolean };
}

function Previa({ tamanho, nome, imagem }: PropsPrevia) {
  const { token } = theme.useToken();
  return (
    <Flex vertical gap={token.marginXXS}>
      <Typography.Text type="secondary">{TAMANHOS_SELO[tamanho]}</Typography.Text>
      <Spin spinning={imagem.isFetching} delay={300}>
        {imagem.data && !imagem.error ? (
          <img
            src={imagem.data}
            alt={`Selo ${TAMANHOS_SELO[tamanho].toLowerCase()} de ${nome}`}
            style={{ display: 'block', maxWidth: '100%' }}
          />
        ) : (
          <div style={{ minHeight: tamanho === 'pequeno' ? 112 : 300 }}>
            {imagem.error && (
              <Typography.Text type="danger">{imagem.error.message}</Typography.Text>
            )}
          </div>
        )}
      </Spin>
    </Flex>
  );
}

function PreviaDoSelo({ dados, tamanho }: { dados: DadosSelo; tamanho: TamanhoSelo }) {
  return <Previa tamanho={tamanho} nome={dados.nome} imagem={usePreviaSelo(dados, tamanho)} />;
}

interface PropsPreviaDaArte {
  tipo: TipoSelo;
  dados: DadosArteSelo;
  tamanho: TamanhoSelo;
}

function PreviaDaArte({ tipo, dados, tamanho }: PropsPreviaDaArte) {
  const imagem = usePreviaDaArte(tipo, dados, tamanho);
  return <Previa tamanho={tamanho} nome="exemplo" imagem={imagem} />;
}

const AJUSTES = [
  ['grandeX', 'Selo grande: esquerda ou direita'],
  ['rostoX', 'Selo pequeno: esquerda ou direita'],
  ['rostoY', 'Selo pequeno: cima ou baixo'],
] as const;

/** Picks the capybara of one type. The scenery, the frame and the letters stay the same. */
function Capivara({ tipo, arte, aoSalvar }: PropsCapivara) {
  const salvar = useDefinirArte(tipo);
  const [spriteId, setSpriteId] = useState(arte?.spriteId ?? null);
  const [ajustes, setAjustes] = useState(arte?.ajustes ?? { grandeX: 0, rostoX: 0, rostoY: 0 });
  const previa = JSON.parse(useAtrasado(JSON.stringify(ajustes), 300)) as typeof ajustes;

  return (
    <Flex vertical gap="middle">
      <Typography.Text type="secondary">
        O selo não amplia nem reduz o sprite: use um de até {MAXIMO_SPRITE_SELO.largura} ×{' '}
        {MAXIMO_SPRITE_SELO.altura} px, sem pixels semitransparentes.
      </Typography.Text>
      {arte && !arte.spriteId && (
        <Alert
          type="info"
          showIcon
          title="O sprite em uso foi excluído da página Sprites"
          description="Os selos continuam com a cópia dele. Só escolha outro se quiser trocar."
        />
      )}
      <EscolhaDoSprite atual={spriteId} aoEscolher={setSpriteId} />
      {spriteId !== null && (
        <>
          <Flex gap="middle" wrap>
            {AJUSTES.map(([campo, nome]) => (
              <label key={campo}>
                <Typography.Text style={{ display: 'block' }}>{nome}</Typography.Text>
                <InputNumber
                  min={-60}
                  max={60}
                  precision={0}
                  value={ajustes[campo]}
                  onChange={(valor) => setAjustes({ ...ajustes, [campo]: valor ?? 0 })}
                  suffix="px"
                />
              </label>
            ))}
          </Flex>
          {TAMANHOS.map(([tamanho]) => (
            <PreviaDaArte
              key={tamanho}
              tipo={tipo}
              tamanho={tamanho}
              dados={{ spriteId, ajustes: previa }}
            />
          ))}
          {arte && (
            <Alert
              type="info"
              showIcon
              title="A mudança vale para os próximos selos. Os já registrados continuam com a capivara antiga e autênticos, até serem editados."
            />
          )}
          <Button
            type="primary"
            loading={salvar.isPending}
            onClick={() => salvar.mutate({ spriteId, ajustes }, { onSuccess: aoSalvar })}
            style={{ alignSelf: 'flex-end' }}
          >
            Salvar capivara do selo {TIPOS_SELO[tipo]}
          </Button>
        </>
      )}
    </Flex>
  );
}

interface PropsCapivara {
  tipo: TipoSelo;
  arte: ArteSelo | null;
  aoSalvar: () => void;
}

function Capivaras({ inicial, aoFechar }: { inicial: TipoSelo; aoFechar: () => void }) {
  const [tipo, setTipo] = useState(inicial);
  const artes = useArtesDosSelos().data;
  return (
    <Modal
      title="Capivara dos selos"
      open
      width={880}
      footer={null}
      onCancel={aoFechar}
      mask={{ closable: false }}
    >
      <Flex vertical gap="middle">
        <Segmented
          value={tipo}
          onChange={setTipo}
          options={TIPOS.map(([value, label]) => ({ value, label }))}
          style={{ alignSelf: 'flex-start' }}
        />
        {artes ? (
          <Capivara key={tipo} tipo={tipo} arte={artes[tipo]} aoSalvar={aoFechar} />
        ) : (
          <Spin />
        )}
      </Flex>
    </Modal>
  );
}

type Campos = { tipo: TipoSelo; nome?: string; github?: string; discord?: string };

/** What can already be drawn: a field still being typed, or wrong, waits until it is valid. */
function paraPrevia({ tipo, nome, github, discord }: Campos): DadosSelo {
  const exemplo = tipo === 'expert' ? 'Nome da pessoa' : 'Nome do projeto';
  return seloSchema.parse({
    tipo,
    nome: nomeSeloSchema.safeParse(nome).data ?? exemplo,
    github: githubSeloSchema.safeParse(github).data ?? '',
    discord: discordSeloSchema.safeParse(discord).data ?? '',
  });
}

interface PropsFormulario {
  selo: Selo | null;
  /** Types that already have a capybara. */
  prontos: TipoSelo[];
  aoFechar: () => void;
}

/** The art of each type is fixed. Only the texts can be changed. */
function Formulario({ selo, prontos, aoFechar }: PropsFormulario) {
  const [form] = Form.useForm<Campos>();
  const salvar = useSalvarSelo(selo?.id ?? null);
  const [campos, setCampos] = useState<Campos>(
    selo ? { ...selo, discord: discordComArroba(selo.discord) } : { tipo: prontos[0] ?? 'projeto' },
  );
  // Typing does not ask the server for new images at every letter.
  const previa = JSON.parse(useAtrasado(JSON.stringify(paraPrevia(campos)), 400)) as DadosSelo;

  return (
    <Modal
      title={selo ? 'Editar selo' : 'Novo selo'}
      open
      width={880}
      okText={selo ? 'Salvar' : 'Registrar selo'}
      confirmLoading={salvar.isPending}
      onCancel={aoFechar}
      onOk={() => form.submit()}
      mask={{ closable: false }}
    >
      <Form<Campos>
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={campos}
        onValuesChange={(_, todos) => setCampos({ ...todos, tipo: todos.tipo ?? campos.tipo })}
        onFinish={(valores) =>
          salvar.mutate(seloSchema.parse({ ...valores, tipo: campos.tipo }), {
            onSuccess: aoFechar,
          })
        }
      >
        <Form.Item name="tipo" label="Tipo">
          <Segmented
            disabled={!!selo}
            options={TIPOS.map(([value, label]) => ({
              value,
              label,
              disabled: !prontos.includes(value),
            }))}
          />
        </Form.Item>
        <Form.Item
          name="nome"
          label={campos.tipo === 'expert' ? 'Nome da pessoa' : 'Nome do projeto'}
          rules={[regra(nomeSeloSchema)]}
        >
          <Input maxLength={40} showCount autoFocus />
        </Form.Item>
        <Flex gap="middle" wrap>
          <Form.Item
            name="github"
            label="GitHub (opcional)"
            rules={[regra(githubSeloSchema, { opcional: true })]}
            style={{ flex: '1 1 260px' }}
          >
            <Input
              maxLength={200}
              placeholder={campos.tipo === 'expert' ? 'usuario' : 'usuario/repositorio'}
            />
          </Form.Item>
          {campos.tipo === 'expert' && (
            <Form.Item
              name="discord"
              label="Discord (opcional)"
              rules={[regra(discordSeloSchema, { opcional: true })]}
              style={{ flex: '1 1 260px' }}
            >
              <Input maxLength={200} placeholder="@usuario" />
            </Form.Item>
          )}
        </Flex>
      </Form>
      <Flex vertical gap="middle">
        {selo && (
          <Alert
            type="warning"
            showIcon
            title={
              selo.arteAtual
                ? 'Se os textos mudarem, as imagens já baixadas deste selo deixam de ser autênticas.'
                : 'Ao salvar, este selo passa a usar a capivara atual, e as imagens já baixadas dele deixam de ser autênticas.'
            }
          />
        )}
        {TAMANHOS.map(([tamanho]) => (
          <PreviaDoSelo key={tamanho} dados={previa} tamanho={tamanho} />
        ))}
      </Flex>
    </Modal>
  );
}

type Resultado = { arquivo: string } & (VerificacaoSelo | { erro: string });

function Verificar({ aoFechar }: { aoFechar: () => void }) {
  const [verificando, setVerificando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  async function verificar(arquivo: File) {
    setVerificando(true);
    try {
      setResultado({ arquivo: arquivo.name, ...(await verificarSelo(arquivo)) });
    } catch (erro) {
      const motivo = erro instanceof Error ? erro.message : 'Não foi possível verificar a imagem.';
      setResultado({ arquivo: arquivo.name, erro: motivo });
    } finally {
      setVerificando(false);
    }
  }

  return (
    <Modal title="Verificar selo" open width={640} footer={null} onCancel={aoFechar}>
      <Flex vertical gap="middle">
        <Upload.Dragger
          accept="image/png"
          showUploadList={false}
          disabled={verificando}
          beforeUpload={(arquivo: File) => {
            void verificar(arquivo);
            return false;
          }}
        >
          <Typography.Paragraph style={{ marginBottom: 4 }}>
            Clique ou arraste o PNG do selo para cá
          </Typography.Paragraph>
          <Typography.Text type="secondary">
            A imagem é comparada, pixel a pixel, com os selos registrados. Ela não fica guardada.
          </Typography.Text>
        </Upload.Dragger>
        {resultado && 'erro' in resultado && (
          <Alert type="error" showIcon title={resultado.arquivo} description={resultado.erro} />
        )}
        {resultado && 'selo' in resultado && !resultado.selo && (
          <Alert
            type="warning"
            showIcon
            title="Nenhum selo registrado é igual a esta imagem"
            description={`${resultado.arquivo} pode ser falso, ter sido alterado ou ser de um selo editado ou excluído. Um print ou uma cópia redimensionada também não passa: nesse caso, peça o PNG original ou procure o nome na lista.`}
          />
        )}
        {resultado && 'selo' in resultado && resultado.selo && (
          <>
            <Alert
              type="success"
              showIcon
              title="Selo autêntico"
              description={`${TIPOS_SELO[resultado.selo.tipo]} ${resultado.selo.nome}, registrado por ${resultado.selo.autorNome} em ${dataHora(resultado.selo.criadoEm)}.`}
            />
            <img
              src={imagemDoSelo(resultado.selo, 'pequeno')}
              alt={`Selo de ${resultado.selo.nome}`}
              style={{ maxWidth: '100%', alignSelf: 'flex-start' }}
            />
          </>
        )}
      </Flex>
    </Modal>
  );
}

export default function Selos() {
  const { data, isLoading } = useSelos();
  const podeEditar = usePodeEditar();
  const excluir = useExcluirSelo();
  const { token } = theme.useToken();
  const [edicao, setEdicao] = useState<Selo | 'novo' | null>(null);
  const [verificando, setVerificando] = useState(false);
  const [capivaras, setCapivaras] = useState<TipoSelo | null>(null);
  const artes = useArtesDosSelos().data;
  const prontos = TIPOS.map(([tipo]) => tipo).filter((tipo) => artes?.[tipo]);
  const faltam = artes ? TIPOS.filter(([tipo]) => !artes[tipo]) : [];
  const [busca, setBusca] = useState('');
  const procurado = semAcento(busca.trim());
  const visiveis = data?.filter(({ nome, github, discord }) =>
    semAcento(`${nome} ${github} ${discord}`).includes(procurado),
  );

  return (
    <Card>
      <Flex vertical gap="middle">
        <Typography.Text type="secondary">
          Selos dos projetos e dos experts da comunidade. O desenho de cada tipo é fixo: só os
          textos mudam. As imagens são geradas de novo a partir dos textos registrados aqui.
        </Typography.Text>
        {faltam.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title={
              faltam.length > 1
                ? 'Falta escolher a capivara dos selos'
                : `Falta escolher a capivara do selo ${faltam[0]![1]}`
            }
            description={
              podeEditar
                ? 'Envie o sprite na página Sprites e escolha aqui. Sem ele, não dá para registrar selos.'
                : 'A Organização precisa escolher antes de registrar selos.'
            }
            action={
              podeEditar && (
                <Button size="small" onClick={() => setCapivaras(faltam[0]![0])}>
                  Escolher capivara
                </Button>
              )
            }
          />
        )}
        <Flex justify="space-between" gap="small" wrap>
          <Input.Search
            allowClear
            placeholder="Buscar por nome, GitHub ou Discord"
            aria-label="Buscar selo"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            style={{ flex: '1 1 160px', maxWidth: 360 }}
          />
          <Flex gap="small" wrap>
            <Button icon={<LuBadgeCheck />} onClick={() => setVerificando(true)}>
              Verificar selo
            </Button>
            {podeEditar && (
              <>
                <Button icon={<LuPaintbrush />} onClick={() => setCapivaras('projeto')}>
                  Capivara dos selos
                </Button>
                <Button
                  type="primary"
                  icon={<LuPlus />}
                  disabled={!prontos.length}
                  onClick={() => setEdicao('novo')}
                >
                  Novo selo
                </Button>
              </>
            )}
          </Flex>
        </Flex>
        <Table<Selo>
          rowKey="id"
          size="middle"
          loading={isLoading}
          dataSource={visiveis}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: data?.length ? 'Nenhum selo encontrado' : 'Nenhum selo registrado' }}
          columns={[
            {
              title: 'Selo',
              render: (_, selo) => (
                <img
                  src={imagemDoSelo(selo, 'pequeno')}
                  alt={`Selo de ${selo.nome}`}
                  loading="lazy"
                  style={{ display: 'block', height: 56 }}
                />
              ),
            },
            {
              title: 'Nome',
              render: (_, { nome, github, discord }) => (
                <>
                  <Typography.Text strong>{nome}</Typography.Text>
                  {[github && `github.com/${github}`, discordComArroba(discord)]
                    .filter(Boolean)
                    .map((link) => (
                      <div key={link} style={{ fontSize: token.fontSizeSM }}>
                        <Typography.Text type="secondary">{link}</Typography.Text>
                      </div>
                    ))}
                </>
              ),
            },
            {
              title: 'Tipo',
              dataIndex: 'tipo',
              filters: TIPOS.map(([value, text]) => ({ value, text })),
              onFilter: (valor, selo) => selo.tipo === valor,
              render: (tipo: TipoSelo, { arteAtual }) => (
                <>
                  <Tag color={CORES_DO_TIPO[tipo]}>{TIPOS_SELO[tipo]}</Tag>
                  {!arteAtual && (
                    <div style={{ fontSize: token.fontSizeSM }}>
                      <Typography.Text type="secondary">capivara anterior</Typography.Text>
                    </div>
                  )}
                </>
              ),
            },
            {
              title: 'Registrado',
              render: (_, { criadoEm, autorNome }) => (
                <>
                  {dataHora(criadoEm)}
                  <div style={{ fontSize: token.fontSizeSM }}>
                    <Typography.Text type="secondary">por {autorNome}</Typography.Text>
                  </div>
                </>
              ),
            },
            {
              title: 'Ações',
              render: (_, selo) => (
                <Space>
                  <Baixar selo={selo} />
                  {podeEditar && (
                    <>
                      <Button size="small" onClick={() => setEdicao(selo)}>
                        Editar
                      </Button>
                      <Popconfirm
                        title={`Excluir o selo de ${selo.nome}?`}
                        description="As imagens já baixadas deixam de ser autênticas."
                        okText="Excluir"
                        okButtonProps={{ danger: true }}
                        onConfirm={() => excluir.mutateAsync(selo.id).catch(() => {})}
                      >
                        <Button size="small" danger>
                          Excluir
                        </Button>
                      </Popconfirm>
                    </>
                  )}
                </Space>
              ),
            },
          ]}
        />
      </Flex>
      {edicao && (
        <Formulario
          selo={edicao === 'novo' ? null : edicao}
          prontos={prontos}
          aoFechar={() => setEdicao(null)}
        />
      )}
      {capivaras && <Capivaras inicial={capivaras} aoFechar={() => setCapivaras(null)} />}
      {verificando && <Verificar aoFechar={() => setVerificando(false)} />}
    </Card>
  );
}
