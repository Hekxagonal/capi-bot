import {
  discordSeloSchema,
  ESCALAS_SELO,
  FALTA_LINK_SELO,
  GITHUB_DE_PESSOA,
  LADO_RECORTE_SELO,
  githubSeloSchema,
  linkedinSeloSchema,
  linksDoSelo,
  nomeSeloSchema,
  previaSeloSchema,
  seloSchema,
  semAcento,
  TAMANHOS_SELO,
  TIPOS_SELO,
  type ArteSelo,
  type CargoDoSelo,
  type DadosArteSelo,
  type DadosSelo,
  type Selo,
  type TamanhoSelo,
  type TipoSelo,
  type VerificacaoSelo,
} from '@cbb/shared';
import {
  Alert,
  App,
  Button,
  Card,
  Dropdown,
  Flex,
  Form,
  Input,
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
import { LuBadgeCheck, LuDownload, LuExternalLink, LuPaintbrush, LuPlus } from 'react-icons/lu';
import {
  desenhoDoSelo,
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
import { Recorte, type Quadrado } from './Recorte';

const TAMANHOS = Object.entries(TAMANHOS_SELO) as [TamanhoSelo, string][];
const TIPOS = Object.entries(TIPOS_SELO) as [TipoSelo, string][];
const CORES_DO_TIPO: Record<TipoSelo, string> = { projeto: 'green', expert: 'blue' };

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

/** Picks the capybara of one type. The scenery, the frame and the letters stay the same. */
function Capivara({ tipo, arte, aoSalvar }: PropsCapivara) {
  const { token } = theme.useToken();
  const salvar = useDefinirArte(tipo);
  const [spriteId, setSpriteId] = useState(arte?.spriteId ?? null);
  const [recorte, setRecorte] = useState<Quadrado | null>(
    arte?.ajustes.recorteLado
      ? { x: arte.ajustes.recorteX, y: arte.ajustes.recorteY, lado: arte.ajustes.recorteLado }
      : null,
  );
  // Only agents change this one. It stays as it is while the sprite is the same.
  const grandeX = arte && arte.spriteId === spriteId ? arte.ajustes.grandeX : 0;
  const ajustes = {
    grandeX,
    recorteLado: recorte?.lado ?? LADO_RECORTE_SELO.padrao,
    ...(recorte && { recorteX: recorte.x, recorteY: recorte.y }),
  };
  const previa = JSON.parse(useAtrasado(JSON.stringify(ajustes), 150)) as typeof ajustes;

  return (
    <Flex vertical gap="middle">
      {arte && !arte.spriteId && (
        <Alert
          type="info"
          showIcon
          title="O sprite em uso foi excluído da página Sprites"
          description="Os selos continuam com a cópia dele. Só escolha outro se quiser trocar."
        />
      )}
      {spriteId === null ? (
        <EscolhaDoSprite
          atual={null}
          aoEscolher={(id) => {
            setSpriteId(id);
            setRecorte(null);
          }}
        />
      ) : (
        <>
          <Flex gap="large" wrap align="flex-start">
            <Flex vertical gap="small" style={{ flex: '1 1 240px', maxWidth: 340 }}>
              <Typography.Text>
                Arraste o quadrado até o rosto e puxe os cantos para mudar o tamanho
              </Typography.Text>
              <Recorte
                key={spriteId}
                src={desenhoDoSelo(spriteId)}
                valor={recorte}
                aoMudar={setRecorte}
              />
              <Button onClick={() => setSpriteId(null)} style={{ alignSelf: 'flex-start' }}>
                Trocar sprite
              </Button>
            </Flex>
            <Flex vertical gap="middle" style={{ flex: '2 1 320px', minWidth: 0 }}>
              <Typography.Text strong>Prévia</Typography.Text>
              {TAMANHOS.map(([tamanho]) => (
                <PreviaDaArte
                  key={tamanho}
                  tipo={tipo}
                  tamanho={tamanho}
                  dados={{ spriteId, ajustes: previa }}
                />
              ))}
              <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                O recorte aparece no selo pequeno. No grande, a capivara aparece inteira.
              </Typography.Text>
            </Flex>
          </Flex>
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

type Campos = {
  tipo: TipoSelo;
  nome?: string;
  github?: string;
  discord?: string;
  linkedin?: string;
};

/** What can already be drawn: a field still being typed, or wrong, waits until it is valid. */
function paraPrevia({ tipo, nome, github, discord, linkedin }: Campos): DadosSelo {
  const exemplo = tipo === 'expert' ? 'Nome da pessoa' : 'Nome do projeto';
  return previaSeloSchema.parse({
    tipo,
    nome: nomeSeloSchema.safeParse(nome).data ?? exemplo,
    github: githubSeloSchema.safeParse(github).data ?? '',
    discord: discordSeloSchema.safeParse(discord).data ?? '',
    linkedin: linkedinSeloSchema.safeParse(linkedin).data ?? '',
  });
}

const CARGO = 'Expert da comunidade';
/** Why the person did not get the role, and what to do about it. */
const SEM_CARGO: Record<Exclude<CargoDoSelo, 'dado'>, (discord: string) => string> = {
  fora: (discord) =>
    `@${discord} não está no servidor do Discord. Confira o nome de usuário ou, quando a pessoa entrar, edite o selo e salve de novo.`,
  pendente: (discord) =>
    `@${discord} ainda não aceitou as regras do servidor. Depois que aceitar, edite o selo e salve de novo.`,
  sem_usuario: () =>
    'O selo não tem o nome de usuário do Discord. Edite o selo, preencha esse campo e salve.',
  falha: () =>
    'O Discord recusou ou não respondeu. O motivo está em #logs-do-bot. Depois de resolver, edite o selo e salve de novo.',
};

interface PropsFormulario {
  selo: Selo | null;
  /** Types that already have a capybara. */
  prontos: TipoSelo[];
  aoFechar: () => void;
}

/** The art of each type is fixed. Only the texts can be changed. */
function Formulario({ selo, prontos, aoFechar }: PropsFormulario) {
  const [form] = Form.useForm<Campos>();
  const { message, modal } = App.useApp();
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
            onSuccess: ({ cargo, discord }) => {
              if (cargo === 'dado') void message.success(`@${discord} tem o cargo ${CARGO}.`);
              else if (cargo) {
                modal.warning({
                  title: 'O selo foi salvo, mas o cargo não foi dado',
                  content: SEM_CARGO[cargo](discord),
                });
              }
              aoFechar();
            },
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
            label={campos.tipo === 'expert' ? 'GitHub' : 'GitHub do projeto'}
            dependencies={['discord', 'linkedin']}
            rules={[
              regra(githubSeloSchema, { opcional: true }),
              ({ getFieldValue }) => ({
                validator: async (_, github?: string) => {
                  const expert = campos.tipo === 'expert';
                  const outro = expert && (getFieldValue('discord') || getFieldValue('linkedin'));
                  if (!github?.trim() && !outro) throw new Error(FALTA_LINK_SELO[campos.tipo]);
                  if (expert && githubSeloSchema.safeParse(github).data?.includes('/')) {
                    throw new Error(GITHUB_DE_PESSOA);
                  }
                },
              }),
            ]}
            extra={campos.tipo === 'expert' && 'Preencha pelo menos um dos três.'}
            style={{ flex: '1 1 260px' }}
          >
            <Input
              maxLength={200}
              placeholder={campos.tipo === 'expert' ? 'usuario' : 'usuario/repositorio'}
            />
          </Form.Item>
          {campos.tipo === 'expert' && (
            <>
              <Form.Item
                name="discord"
                label="Discord"
                extra={`O nome de usuário dá o cargo ${CARGO} ao salvar.`}
                rules={[regra(discordSeloSchema, { opcional: true })]}
                style={{ flex: '1 1 260px' }}
              >
                <Input maxLength={200} placeholder="@usuario" />
              </Form.Item>
              <Form.Item
                name="linkedin"
                label="LinkedIn"
                rules={[regra(linkedinSeloSchema, { opcional: true })]}
                style={{ flex: '1 1 260px' }}
              >
                <Input maxLength={200} placeholder="linkedin.com/in/usuario" />
              </Form.Item>
            </>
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
            description="Nos READMEs que usam o link público, a imagem se atualiza sozinha."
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
  const visiveis = data?.filter((selo) =>
    semAcento([selo.nome, ...linksDoSelo(selo).map((l) => l.texto)].join(' ')).includes(procurado),
  );

  return (
    <Card>
      <Flex vertical gap="middle">
        <Typography.Text type="secondary">
          Selos dos projetos e dos experts da comunidade. O desenho de cada tipo é fixo: só os
          textos mudam. A página de cada um é pública e tem o código para colocar no README.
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
                ? 'Use qualquer desenho da página Sprites. Sem ele, não dá para registrar selos.'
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
            placeholder="Buscar por nome ou link"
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
              render: (_, selo) => (
                <>
                  <Typography.Text strong>{selo.nome}</Typography.Text>
                  {linksDoSelo(selo).map(({ rede, nome, texto }) => (
                    <div key={rede} style={{ fontSize: token.fontSizeSM }}>
                      <Typography.Text type="secondary">
                        {texto.startsWith('@') ? `${nome}: ${texto}` : texto}
                      </Typography.Text>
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
                  <Button
                    size="small"
                    icon={<LuExternalLink />}
                    href={selo.pagina}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Página
                  </Button>
                  <Baixar selo={selo} />
                  {podeEditar && (
                    <>
                      <Button size="small" onClick={() => setEdicao(selo)}>
                        Editar
                      </Button>
                      <Popconfirm
                        title={`Excluir o selo de ${selo.nome}?`}
                        description="A página dele e a imagem nos READMEs param de funcionar, e as imagens já baixadas deixam de ser autênticas. Um expert também perde o cargo no Discord."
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
