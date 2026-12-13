import {
  COR_DE_FUNDO_PADRAO,
  CORES_DE_FUNDO,
  DESCRICAO_DO_BLOG,
  MAXIMO_IMAGEM_MB,
  MAXIMO_TAGS,
  NOME_DO_SITE,
  postSchema,
  slugificar,
  slugSchema,
  STATUS_POST,
  TIPOS_IMAGEM,
  tituloDaPrevia,
  type DadosPost,
  type Post,
  type StatusPost,
} from '@cbb/shared';
import MDEditor, { commands, insertTextAtPosition, type ICommand } from '@uiw/react-md-editor';
import {
  App,
  Button,
  Card,
  Col,
  ColorPicker,
  Flex,
  Form,
  Image,
  Input,
  Modal,
  Popconfirm,
  Result,
  Row,
  Select,
  Space,
  Spin,
  Tag,
  theme,
  Typography,
} from 'antd';
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { LuArrowLeft, LuFileUp, LuImagePlus } from 'react-icons/lu';
import { Link, useNavigate, useParams } from 'react-router';
import {
  enviarImagem,
  useExcluirPost,
  usePost,
  usePreviaPost,
  usePublicar,
  useSalvarPost,
  useTagsBlog,
} from '../api/blog';
import { usePodeEditar } from '../api/sessao';
import { useSprites } from '../api/sprites';
import { dataHora } from '../datas';
import { lerMarkdown } from '../markdown';
import { regra } from '../regra';
import { useTema } from '../tema';
import { xadrez } from './Sprites';

export const corDoStatus = (status: StatusPost) => (status === 'publicado' ? 'green' : 'default');

const ACEITAS = Object.keys(TIPOS_IMAGEM).join(',');
const MAXIMO_BYTES = MAXIMO_IMAGEM_MB * 1024 * 1024;

type Campos = Omit<DadosPost, 'capaId' | 'spriteId' | 'corFundo'>;

function escolherArquivos(aceitar: string, multiplos: boolean): Promise<File[]> {
  return new Promise((resolver) => {
    const entrada = document.createElement('input');
    entrada.type = 'file';
    entrada.accept = aceitar;
    entrada.multiple = multiplos;
    entrada.onchange = () => resolver([...(entrada.files ?? [])]);
    entrada.click();
  });
}

function useEnvioDeImagens() {
  const { message } = App.useApp();
  const [enviando, setEnviando] = useState(0);

  /** Uploads the images and returns the markdown for them, one per line. */
  async function enviar(arquivos: File[]): Promise<string> {
    const linhas: string[] = [];
    for (const arquivo of arquivos) {
      if (!(arquivo.type in TIPOS_IMAGEM)) {
        void message.error(`${arquivo.name}: envie PNG, JPEG, GIF ou WebP.`);
        continue;
      }
      if (arquivo.size > MAXIMO_BYTES) {
        void message.error(`${arquivo.name}: a imagem passa de ${MAXIMO_IMAGEM_MB} MB.`);
        continue;
      }
      setEnviando((n) => n + 1);
      try {
        const { url } = await enviarImagem(arquivo);
        const alt = arquivo.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '') || 'imagem';
        linhas.push(`![${alt}](${url})`);
      } catch (erro) {
        void message.error(erro instanceof Error ? erro.message : 'Falha no envio da imagem.');
      } finally {
        setEnviando((n) => n - 1);
      }
    }
    // Blank lines around, so the image never sticks to the paragraph at the cursor.
    return linhas.length ? `\n\n${linhas.join('\n\n')}\n\n` : '';
  }
  return { enviar, enviando: enviando > 0 };
}

interface PropsEditor {
  value?: string;
  onChange?: (valor: string) => void;
  podeEditar: boolean;
}

/** Markdown with preview. Images can be pasted, dropped or picked in the toolbar. */
function EditorMarkdown({ value, onChange, podeEditar }: PropsEditor) {
  const { escuro } = useTema();
  const { enviar, enviando } = useEnvioDeImagens();

  const comandoImagem: ICommand = {
    name: 'image',
    keyCommand: 'image',
    icon: <LuImagePlus size={12} />,
    buttonProps: { 'aria-label': 'Enviar imagem', title: 'Enviar imagem' },
    execute: (_estado, api) => {
      void escolherArquivos(ACEITAS, true)
        .then(enviar)
        .then((md) => md && api.replaceSelection(md));
    },
  };
  const barra = commands
    .getCommands()
    .map((c) => (c.name === 'image' ? comandoImagem : c))
    .filter((c) => c.name !== 'comment');

  async function colar(arquivos: File[], area: HTMLTextAreaElement) {
    const md = await enviar(arquivos);
    if (md) insertTextAtPosition(area, md);
  }
  const imagensDe = (lista: DataTransfer) =>
    [...lista.files].filter((f) => f.type.startsWith('image/'));

  return (
    <Flex vertical gap={4} data-color-mode={escuro ? 'dark' : 'light'}>
      <MDEditor
        value={value}
        onChange={(v) => onChange?.(v ?? '')}
        height={600}
        commands={barra}
        preview={podeEditar ? 'live' : 'preview'}
        hideToolbar={!podeEditar}
        previewOptions={{ skipHtml: true }}
        textareaProps={{
          'aria-label': 'Conteúdo do artigo',
          placeholder: 'Escreva em markdown. Cole ou arraste imagens aqui.',
          onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => {
            const imagens = imagensDe(e.clipboardData);
            if (!imagens.length) return;
            e.preventDefault();
            void colar(imagens, e.currentTarget);
          },
          onDrop: (e: DragEvent<HTMLTextAreaElement>) => {
            const imagens = imagensDe(e.dataTransfer);
            if (!imagens.length) return;
            e.preventDefault();
            void colar(imagens, e.currentTarget);
          },
        }}
      />
      <Typography.Text type="secondary">
        {enviando
          ? 'Enviando imagem…'
          : `Imagens PNG, JPEG, GIF ou WebP até ${MAXIMO_IMAGEM_MB} MB. HTML no texto não é exibido.`}
      </Typography.Text>
    </Flex>
  );
}

interface PropsCapa {
  url: string | null;
  podeEditar: boolean;
  aoMudar: (capa: { id: number; url: string } | null) => void;
}

function Capa({ url, podeEditar, aoMudar }: PropsCapa) {
  const { enviar, enviando } = useEnvioDeImagens();
  const { message } = App.useApp();

  async function escolher() {
    const [arquivo] = await escolherArquivos(ACEITAS, false);
    if (!arquivo) return;
    if (!(arquivo.type in TIPOS_IMAGEM) || arquivo.size > MAXIMO_BYTES) {
      await enviar([arquivo]); // shows the reason
      return;
    }
    try {
      aoMudar(await enviarImagem(arquivo));
    } catch (erro) {
      void message.error(erro instanceof Error ? erro.message : 'Falha no envio da imagem.');
    }
  }

  return (
    <Flex vertical gap="small">
      {url ? (
        <Image src={url} alt="Capa do artigo" style={{ borderRadius: 8 }} />
      ) : (
        <Typography.Text type="secondary">Sem capa.</Typography.Text>
      )}
      {podeEditar && (
        <Space>
          <Button size="small" loading={enviando} onClick={() => void escolher()}>
            {url ? 'Trocar capa' : 'Enviar capa'}
          </Button>
          {url && (
            <Button size="small" onClick={() => aoMudar(null)}>
              Remover
            </Button>
          )}
        </Space>
      )}
    </Flex>
  );
}

/** The value, but only after it stops changing for a moment. */
function useAtrasado<T>(valor: T, espera: number): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const relogio = setTimeout(() => setAtrasado(valor), espera);
    return () => clearTimeout(relogio);
  }, [valor, espera]);
  return atrasado;
}

interface PropsPrevia {
  titulo: string;
  resumo: string;
  slug: string;
  spriteId: number | null;
  corFundo: string;
  publicado: boolean;
}

/** The card that chat apps and social networks show when someone shares the post's link. */
function PreviaDoCompartilhamento(props: PropsPrevia) {
  const { titulo, resumo, slug, spriteId, corFundo, publicado } = props;
  const { token } = theme.useToken();
  // Typing does not ask the server for a new image at every letter.
  const texto = useAtrasado(`${titulo}\n${resumo}`, 500);
  const [tituloDaImagem = '', resumoDaImagem = ''] = texto.split('\n');
  const imagem = usePreviaPost({
    titulo: tituloDaImagem || 'Título do artigo',
    resumo: resumoDaImagem,
    spriteId,
    corFundo,
  });
  return (
    <Flex vertical gap="small">
      <div
        style={{
          overflow: 'hidden',
          border: `1px solid ${token.colorBorderSecondary}`,
          borderRadius: token.borderRadiusLG,
          background: token.colorFillQuaternary,
        }}
      >
        <Spin spinning={imagem.isFetching} delay={300}>
          {imagem.data ? (
            <img
              src={imagem.data}
              alt="Imagem de compartilhamento do artigo"
              style={{ display: 'block', width: '100%', aspectRatio: '1200 / 630' }}
            />
          ) : (
            <Flex
              justify="center"
              align="center"
              style={{ aspectRatio: '1200 / 630', background: corFundo, padding: token.padding }}
            >
              {imagem.error && (
                <Typography.Text type="danger">{imagem.error.message}</Typography.Text>
              )}
            </Flex>
          )}
        </Spin>
        <Flex vertical gap={2} style={{ padding: token.paddingSM }}>
          <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
            {NOME_DO_SITE} · /blog/{slug || 'meu-artigo'}
          </Typography.Text>
          <Typography.Text strong>{tituloDaPrevia(titulo || 'Título do artigo')}</Typography.Text>
          <Typography.Paragraph type="secondary" ellipsis={{ rows: 3 }} style={{ marginBottom: 0 }}>
            {resumo || DESCRICAO_DO_BLOG}
          </Typography.Paragraph>
        </Flex>
      </div>
      <Typography.Text type="secondary">
        {publicado
          ? 'Vale depois de salvar. Cada aplicativo desenha o cartão do seu jeito e guarda a prévia por um tempo.'
          : 'Só vale depois de publicar: o link de um rascunho mostra a prévia geral do blog.'}
      </Typography.Text>
    </Flex>
  );
}

interface PropsEscolha {
  aberto: boolean;
  atual: number | null;
  aoEscolher: (id: number | null) => void;
  aoFechar: () => void;
}

/** Picks the sprite of the share image among the ones sent in the Sprites page. */
function EscolhaDoSprite({ aberto, atual, aoEscolher, aoFechar }: PropsEscolha) {
  const { token } = theme.useToken();
  const { data, isLoading } = useSprites();
  const opcoes = [{ id: null, nome: 'Padrão', url: null }, ...(data ?? [])];

  return (
    <Modal title="Alterar Sprite" open={aberto} onCancel={aoFechar} footer={null} width={640}>
      <Flex vertical gap="middle">
        <Typography.Text type="secondary">
          Envie desenhos novos na página <Link to="/sprites">Sprites</Link>.
        </Typography.Text>
        <Spin spinning={isLoading}>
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
                onClick={() => {
                  aoEscolher(opcao.id);
                  aoFechar();
                }}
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
                    'Capivara padrão'
                  )}
                </span>
                <span
                  style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {opcao.nome}
                </span>
              </button>
            ))}
          </div>
        </Spin>
      </Flex>
    </Modal>
  );
}

function Formulario({ post }: { post: Post | null }) {
  const podeEditar = usePodeEditar();
  const navegar = useNavigate();
  const { modal } = App.useApp();
  const [form] = Form.useForm<Campos>();
  const titulo = Form.useWatch('titulo', form) ?? '';
  const resumo = Form.useWatch('resumo', form) ?? '';
  const slug = Form.useWatch('slug', form) ?? '';
  const [capa, setCapa] = useState(
    post?.capaId && post.capaUrl ? { id: post.capaId, url: post.capaUrl } : null,
  );
  const [spriteId, setSpriteId] = useState(post?.spriteId ?? null);
  const [corFundo, setCorFundo] = useState(post?.corFundo ?? COR_DE_FUNDO_PADRAO);
  const [escolhendoSprite, setEscolhendoSprite] = useState(false);
  const [alterado, setAlterado] = useState(false);
  const salvar = useSalvarPost();
  const publicar = usePublicar(true);
  const despublicar = usePublicar(false);
  const excluir = useExcluirPost();
  const tags = useTagsBlog().data ?? [];
  const salvando = useRef(false);

  const mudar = (novo: typeof capa) => {
    setCapa(novo);
    setAlterado(true);
  };

  /** Saves and returns the saved post, or null when the form or the server refused it. */
  async function gravar(): Promise<Post | null> {
    if (salvando.current) return null;
    salvando.current = true;
    try {
      const campos = await form.validateFields();
      const dados: DadosPost = {
        titulo: campos.titulo,
        slug: campos.slug ?? '',
        resumo: campos.resumo ?? '',
        conteudo: campos.conteudo ?? '',
        tags: campos.tags ?? [],
        capaId: capa?.id ?? null,
        spriteId,
        corFundo,
      };
      const salvo = await salvar.mutateAsync({ id: post?.id ?? null, dados });
      setAlterado(false);
      if (!post) void navegar(`/blog/${salvo.id}`, { replace: true });
      return salvo;
    } catch {
      return null;
    } finally {
      salvando.current = false;
    }
  }

  async function aoPublicar() {
    const salvo = alterado || !post ? await gravar() : post;
    if (salvo) await publicar.mutateAsync(salvo.id).catch(() => {});
  }

  async function importar() {
    const [arquivo] = await escolherArquivos('.md,.markdown,text/markdown', false);
    if (!arquivo) return;
    const lido = lerMarkdown(await arquivo.text());
    const aplicar = () => {
      form.setFieldsValue(lido);
      setAlterado(true);
    };
    if (form.getFieldValue('conteudo')?.trim()) {
      modal.confirm({
        title: 'Substituir o conteúdo?',
        content: `O texto atual será trocado pelo de ${arquivo.name}. Campos que o arquivo não traz ficam como estão.`,
        okText: 'Substituir',
        onOk: aplicar,
      });
    } else aplicar();
  }

  const status = post?.status ?? 'rascunho';
  const ocupado = salvar.isPending || publicar.isPending || despublicar.isPending;

  return (
    <Form<Campos>
      form={form}
      layout="vertical"
      disabled={!podeEditar}
      requiredMark={false}
      initialValues={{
        titulo: post?.titulo ?? '',
        slug: post?.slug ?? '',
        resumo: post?.resumo ?? '',
        conteudo: post?.conteudo ?? '',
        tags: post?.tags.map((t) => t.nome) ?? [],
      }}
      onValuesChange={() => setAlterado(true)}
    >
      <Flex justify="space-between" align="center" gap="small" wrap style={{ marginBottom: 16 }}>
        <Space>
          <Link to="/blog">
            <Button type="text" icon={<LuArrowLeft />} disabled={false}>
              Artigos
            </Button>
          </Link>
          <Tag color={corDoStatus(status)}>{STATUS_POST[status]}</Tag>
          {alterado && <Typography.Text type="warning">Alterações não salvas</Typography.Text>}
        </Space>
        {podeEditar && (
          <Space wrap>
            <Button icon={<LuFileUp />} onClick={() => void importar()}>
              Importar .md
            </Button>
            {post && (
              <Popconfirm
                title="Excluir este artigo?"
                description="Ele sai do blog na hora. Uma cópia fica na auditoria."
                okText="Excluir"
                okButtonProps={{ danger: true }}
                onConfirm={() =>
                  excluir.mutateAsync(post.id).then(
                    () => void navegar('/blog'),
                    () => {},
                  )
                }
              >
                <Button danger>Excluir</Button>
              </Popconfirm>
            )}
            {status === 'publicado' && post ? (
              <Button
                loading={despublicar.isPending}
                disabled={ocupado}
                onClick={() => void despublicar.mutateAsync(post.id).catch(() => {})}
              >
                Voltar para rascunho
              </Button>
            ) : (
              <Button disabled={ocupado} onClick={() => void aoPublicar()}>
                {alterado || !post ? 'Salvar e publicar' : 'Publicar'}
              </Button>
            )}
            <Button
              type="primary"
              loading={salvar.isPending}
              disabled={ocupado || (!alterado && !!post)}
              onClick={() => void gravar()}
            >
              Salvar
            </Button>
          </Space>
        )}
      </Flex>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={17}>
          <Card>
            <Form.Item name="titulo" rules={[regra(postSchema.shape.titulo)]}>
              <Input
                size="large"
                placeholder="Título do artigo"
                aria-label="Título"
                maxLength={160}
                variant="borderless"
                style={{ fontSize: 24, fontWeight: 600, paddingInline: 0 }}
              />
            </Form.Item>
            <Form.Item name="conteudo" style={{ marginBottom: 0 }}>
              <EditorMarkdown podeEditar={podeEditar} />
            </Form.Item>
          </Card>
        </Col>
        <Col xs={24} xl={7}>
          <Card title="Detalhes">
            <Form.Item
              name="slug"
              label="Endereço (slug)"
              extra="Vazio: feito a partir do título. Mudar o slug quebra links antigos."
              rules={[
                {
                  validator: async (_, v?: string) => {
                    if (v && !slugSchema.safeParse(v).success) {
                      throw new Error('Use só letras minúsculas, números e hífens');
                    }
                  },
                },
              ]}
            >
              <Input placeholder={slugificar(titulo) || 'meu-artigo'} maxLength={120} />
            </Form.Item>
            <Form.Item
              name="resumo"
              label="Resumo"
              extra="Aparece na lista do blog e no compartilhamento."
            >
              <Input.TextArea rows={3} maxLength={300} showCount />
            </Form.Item>
            <Form.Item
              name="tags"
              label="Tags"
              rules={[
                { type: 'array', max: MAXIMO_TAGS, message: `No máximo ${MAXIMO_TAGS} tags` },
              ]}
            >
              <Select
                mode="tags"
                placeholder="Escolha ou digite novas"
                tokenSeparators={[',']}
                maxCount={MAXIMO_TAGS}
                options={tags.map((t) => ({ value: t.nome, label: t.nome }))}
              />
            </Form.Item>
            <Form.Item label="Capa">
              <Capa url={capa?.url ?? null} podeEditar={podeEditar} aoMudar={mudar} />
            </Form.Item>
            {post && (
              <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
                Criado por {post.autor.nome} em {dataHora(post.criadoEm)}.
                <br />
                Atualizado em {dataHora(post.atualizadoEm)}.
                {post.publicadoEm && (
                  <>
                    <br />
                    Publicado em {dataHora(post.publicadoEm)}.
                  </>
                )}
                <br />
                Leitura de {post.tempoLeitura} min.
              </Typography.Paragraph>
            )}
          </Card>
          <Card
            title={
              <Flex justify="space-between" align="center" gap="small" wrap>
                Ao compartilhar
                {podeEditar && (
                  <Space size="small" wrap>
                    <Button size="small" onClick={() => setEscolhendoSprite(true)}>
                      Alterar Sprite
                    </Button>
                    <ColorPicker
                      value={corFundo}
                      disabledAlpha
                      format="hex"
                      presets={[{ label: 'Cores da comunidade', colors: CORES_DE_FUNDO }]}
                      onChangeComplete={(cor) => {
                        setCorFundo(cor.toHexString().slice(0, 7).toLowerCase());
                        setAlterado(true);
                      }}
                    >
                      <Button size="small">Alterar Cor do fundo</Button>
                    </ColorPicker>
                  </Space>
                )}
              </Flex>
            }
            styles={{
              header: { paddingBlock: 12 },
              title: { whiteSpace: 'normal', overflow: 'visible' },
            }}
            style={{ marginTop: 16 }}
          >
            <PreviaDoCompartilhamento
              titulo={titulo.trim()}
              resumo={resumo.trim()}
              slug={slug || slugificar(titulo)}
              spriteId={spriteId}
              corFundo={corFundo}
              publicado={status === 'publicado'}
            />
          </Card>
          <EscolhaDoSprite
            aberto={escolhendoSprite}
            atual={spriteId}
            aoEscolher={(id) => {
              setSpriteId(id);
              setAlterado(true);
            }}
            aoFechar={() => setEscolhendoSprite(false)}
          />
        </Col>
      </Row>
    </Form>
  );
}

export function EditorPost() {
  const { id: parametro } = useParams();
  const id = parametro ? Number(parametro) : null;
  const valido = id === null || (Number.isInteger(id) && id > 0);
  const { data: post, isLoading, error } = usePost(valido ? id : null);

  if (!valido || error) {
    return (
      <Result
        status="404"
        title="Artigo não encontrado"
        subTitle={error?.message}
        extra={
          <Link to="/blog">
            <Button>Voltar para os artigos</Button>
          </Link>
        }
      />
    );
  }
  if (id !== null && (isLoading || !post)) return <Card loading />;
  // A new version from the server remounts the form with the saved values.
  return (
    <Formulario
      key={post ? `${post.id}-${post.atualizadoEm}-${post.status}` : 'novo'}
      post={post ?? null}
    />
  );
}
